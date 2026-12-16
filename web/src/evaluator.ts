// Deterministic local evaluator (instant verdict, no network) + authored fallback builder.
import { DAYS, FALLBACK_FEEDBACK } from './content';
import { attemptScore, boundaryCorrect, isDiverged, lineMse, neuronCorrect, round } from './math';
import type { AnswerPayload, EvalResult, FeedbackResponse, KeywordRule, MisconceptionTag, Outcome, Rubric, Step } from './types';

const DEFAULT_LABELS: Record<Outcome, string> = { correct: 'Nice!', partial: 'Almost', incorrect: 'Not quite' };

export const verdictLabel = (step: Step, outcome: Outcome) => step.feedback.labels?.[outcome] ?? DEFAULT_LABELS[outcome];

function result(step: Step, outcome: Outcome, message: string, extra: Partial<EvalResult> = {}, hints = 0, attempt = 1): EvalResult {
  return {
    outcome,
    score: attemptScore(outcome, hints, attempt),
    tags: [],
    message,
    label: verdictLabel(step, outcome),
    ...extra,
  };
}

const re = (src: string) => new RegExp(src, 'i');
const firstIndex = (text: string, patterns: string[]) => {
  let best = -1;
  for (const p of patterns) {
    const m = re(p).exec(text);
    if (m && (best < 0 || m.index < best)) best = m.index;
  }
  return best;
};

/** Trim a quote to at most `maxWords` words (style rule: quote ≤ 8 words). */
export function shortQuote(s: string, maxWords = 8): string {
  const words = s.trim().replace(/\s+/g, ' ').split(' ');
  return words.slice(0, maxWords).join(' ');
}

export interface KeywordAnalysis {
  call: 'yes' | 'no' | null;
  callOk: boolean | null;
  /** Number of required components hit (out of components.length). */
  componentsHit: number;
  goodHit: boolean;
  allGood: boolean;
  fired: { tag: MisconceptionTag; quote?: string; verdict: 'partial' | 'incorrect' }[];
  words: number;
}

export function analyzeText(rubric: Extract<Rubric, { type: 'keywords' }>, text: string): KeywordAnalysis {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  let call: 'yes' | 'no' | null = null;
  if (rubric.call) {
    const y = firstIndex(text, rubric.call.yes);
    const n = firstIndex(text, rubric.call.no);
    if (y >= 0 && (n < 0 || y < n)) call = 'yes';
    else if (n >= 0) call = 'no';
  }
  const fired = rubric.rules
    .filter((r: KeywordRule) => re(r.pattern).test(text))
    .map((r) => {
      const m = r.quote ? re(r.quote).exec(text) : null;
      return { tag: r.tag, quote: m ? shortQuote(m[0]) : undefined, verdict: r.verdict ?? ('partial' as const) };
    });
  const componentsHit = rubric.components.filter((anyOf) => anyOf.some((g) => re(g).test(text))).length;
  return {
    call,
    callOk: rubric.call ? call === rubric.call.expect : null,
    componentsHit,
    goodHit: componentsHit > 0,
    allGood: componentsHit === rubric.components.length,
    fired,
    words,
  };
}

export interface EvalContext {
  hintsUsed: number;
  attempt: number;
}

/** Grade an answer for a step. Pure and synchronous. */
export function evaluate(step: Step, answer: AnswerPayload, ctx: EvalContext = { hintsUsed: 0, attempt: 1 }): EvalResult {
  const { rubric } = step;
  const h = ctx.hintsUsed;
  const at = ctx.attempt;
  switch (rubric.type) {
    case 'choice': {
      if (answer.kind !== 'choice') break;
      const it = step.interaction;
      const opts = it.type === 'pick_one' || it.type === 'tap_to_predict' ? it.options : [];
      const opt = opts.find((o) => o.id === answer.optionId);
      const ok = answer.optionId === rubric.correct;
      return result(step, ok ? 'correct' : 'incorrect', opt?.reply ?? (ok ? step.feedback.correct : step.feedback.incorrect), { tags: opt?.tag ? [opt.tag] : [] }, h, at);
    }
    case 'mse_below': {
      if (answer.kind !== 'line') break;
      const mse = lineMse(answer.slope, answer.intercept, DAYS);
      const metric = `Error ${round(mse, 1)}`;
      const tags: MisconceptionTag[] = answer.slope <= 0 ? ['REG_SLOPE_INTERCEPT_SWAP'] : [];
      if (mse <= rubric.threshold) return result(step, 'correct', step.feedback.correct, { metric }, h, at);
      if (mse <= rubric.threshold * 2.5) return result(step, 'partial', step.feedback.partial, { metric, tags }, h, at);
      return result(step, 'incorrect', step.feedback.incorrect, { metric, tags }, h, at);
    }
    case 'accuracy_at_least': {
      let n: number;
      if (answer.kind === 'boundary') n = boundaryCorrect(answer.slope, answer.intercept, DAYS);
      else if (answer.kind === 'weights') n = neuronCorrect(answer, DAYS);
      else break;
      const metric = `${n}/10 right`;
      if (n >= rubric.min) return result(step, 'correct', step.feedback.correct, { metric }, h, at);
      if (n >= rubric.min - 2) return result(step, 'partial', step.feedback.partial, { metric }, h, at);
      return result(step, 'incorrect', step.feedback.incorrect, { metric }, h, at);
    }
    case 'train_loss_below': {
      if (answer.kind !== 'training') break;
      const metric = `Best loss ${isDiverged(answer.bestLoss) ? '∞' : round(answer.bestLoss, 1)}`;
      if (answer.bestLoss <= rubric.threshold) return result(step, 'correct', step.feedback.correct, { metric }, h, at);
      if (answer.bestLoss <= rubric.threshold * 4) return result(step, 'partial', step.feedback.partial, { metric }, h, at);
      const tags: MisconceptionTag[] = answer.diverged && answer.lrsTried.every((lr) => lr > 1) ? ['TRAIN_LR_ALWAYS_FASTER'] : [];
      return result(step, 'incorrect', step.feedback.incorrect, { metric, tags }, h, at);
    }
    case 'tokens': {
      if (answer.kind !== 'tokens') break;
      const temps = new Set(answer.temperatures).size;
      const metric = `${answer.tokens.length} words · ${temps} temperature${temps === 1 ? '' : 's'}`;
      if (answer.tokens.length >= rubric.minTokens && temps >= rubric.minTemperatures) return result(step, 'correct', step.feedback.correct, { metric }, h, at);
      if (answer.tokens.length > 0) return result(step, 'partial', step.feedback.partial, { metric }, h, at);
      return result(step, 'incorrect', step.feedback.incorrect, { metric }, h, at);
    }
    case 'tests': {
      // Code steps are executed and verified by the Python sandbox (PySandbox). The player only
      // submits once every test passed, so a submitted free_text code answer is a pass.
      if (answer.kind !== 'free_text') break;
      if (!answer.text.trim()) break;
      return result(step, 'correct', step.feedback.correct, {}, h, at);
    }
    case 'keywords': {
      if (answer.kind !== 'free_text') break;
      const a = analyzeText(rubric, answer.text);
      const tags = a.fired.map((f) => f.tag);
      const evidenceQuote = a.fired.find((f) => f.quote)?.quote;
      let outcome: Outcome;
      if (a.words < rubric.minWords && !a.goodHit) {
        return result(step, 'incorrect', 'Write a full sentence so there is a reason to check.', { tags }, h, at);
      }
      // Boundary rulings (same as the server manifest): a misconception decides the verdict;
      // otherwise all required components → correct, some → partial, none → incorrect.
      if (rubric.call && a.callOk === false) outcome = 'incorrect';
      else if (a.fired.some((f) => f.verdict === 'incorrect')) outcome = 'incorrect';
      else if (tags.length > 0) outcome = 'partial';
      else if (a.allGood && (!rubric.call || a.call !== null)) outcome = 'correct';
      else if (a.goodHit || a.call !== null) outcome = 'partial';
      else outcome = 'incorrect';
      // The verdict card stays short; the Coach card (live or fallback) carries the diagnosis.
      return result(step, outcome, step.feedback[outcome], { tags, evidenceQuote }, h, at);
    }
  }
  return result(step, 'incorrect', 'That answer does not fit this step.', {}, h, at);
}

/** Authored feedback for a misconception, quoting the learner when we can. */
export function fallbackText(tag: MisconceptionTag, quote?: string): string {
  const f = FALLBACK_FEEDBACK[tag];
  if (quote && f.quoted) return f.quoted.replace('{quote}', quote);
  return f.text;
}

const OUTCOME_TO_VERDICT = { correct: 'correct', partial: 'partially_correct', incorrect: 'incorrect' } as const;

/** Build a contract-shaped response from the local evaluation (offline / error path). */
export function localFallbackResponse(step: Step, local: EvalResult): FeedbackResponse {
  const tag = local.tags[0];
  return {
    contract_version: '1',
    verdict: OUTCOME_TO_VERDICT[local.outcome],
    feedback_text: tag ? fallbackText(tag, local.evidenceQuote) : step.feedback[local.outcome],
    detected_misconception: tag ? { tag, confidence: 0.6, evidence_quote: local.evidenceQuote ?? '' } : null,
    next_step:
      local.outcome === 'correct'
        ? { action: 'continue', step_id: null, reason: 'Answer meets the rubric' }
        : { action: 'retry', step_id: step.id, reason: tag ? 'Misconception detected locally' : 'Reason incomplete' },
    source: 'local_fallback',
    degraded: true,
  };
}
