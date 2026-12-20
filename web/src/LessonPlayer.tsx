// Lesson Player: one step per view. Top: back + progress segments. Middle: the step.
// Bottom thumb-zone action bar. Local verdict is instant; Explain steps also ask the Coach.
// Code steps render the in-browser Python sandbox and unlock Continue once every test passes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { feedbackCacheKey, requestFeedback, type CoachFailure } from './api';
import { CONCEPT_LABELS, CONTENT_VERSION, LESSONS, MISCONCEPTION_LABELS } from './content';
import { evaluate, fallbackText, localFallbackResponse, verdictLabel } from './evaluator';
import { haptic, playComplete, playCorrect, playWrong } from './feedbackFx';
import { InlineCode } from './inlineCode';
import type { SessionEvent } from './machine';
import { attemptScore, bucketMastery, conceptMastery } from './math';
import { Mascot, type MascotMood } from './Mascot';
import { PySandbox, type SandboxResult } from './PySandbox';
import { MasteryRow } from './screens/MasteryRow';
import { canSubmit, initialAnswer, StepBody } from './screens/StepViews';
import { Badges } from './screens/Badges';
import { SocialShare } from './screens/SocialShare';
import { newId, type Store } from './storage';
import { StretchView } from './StretchView';
import type { SocialProfile } from './socialStore';
import type { AnswerPayload, AttemptRecord, CoachState, FeedbackRequest, FeedbackResponse, Lesson, MisconceptionTag, Session } from './types';

export interface LessonPlayerProps {
  lesson: Lesson;
  session: Session;
  learnerId: string;
  attempts: AttemptRecord[];
  online: boolean;
  store: Store;
  dispatch: (e: SessionEvent) => void;
  onAttempt: (a: AttemptRecord) => void;
  onExit: () => void;
  onComplete: (lessonId: Lesson['id'], next: 'map' | 'next') => void;
  /** Opt-in leaderboard profile (for the share card + badges on the complete sheet). */
  social?: SocialProfile | null;
  onNeedProfile?: () => void;
  /** Suggested next lesson after this one (track-aware); null when the journey is complete. */
  nextLesson?: Lesson | null;
  /** From GET /api/config: false when the server has no live Coach model. */
  coachLive?: boolean | null;
}

const SLOW_MS = 4000;
const STEP_KIND_LABEL: Record<string, string> = {
  hook: 'Predict',
  explore: 'Explore',
  check: 'Check',
  explain: 'Explain',
  code: 'Code',
};

export function LessonPlayer(props: LessonPlayerProps) {
  const { lesson, session } = props;
  const step = lesson.steps[Math.min(session.stepIndex, lesson.steps.length - 1)];
  const isCode = step.interaction.type === 'code';
  const isLastStep = session.stepIndex === lesson.steps.length - 1;
  const [coach, setCoach] = useState<CoachState>({ status: 'idle' });
  const [retryTip, setRetryTip] = useState<string | null>(null);
  const [stretchOpen, setStretchOpen] = useState(false);
  // Latest editor text, kept in a ref (not state): re-rendering the whole player on every keystroke
  // made the sandbox's controlled <textarea> drop characters under fast typing.
  const codeTextRef = useRef<string | null>(null);
  const onCodeChange = useCallback((code: string) => {
    codeTextRef.current = code;
  }, []);
  const [codeResult, setCodeResult] = useState<SandboxResult | null>(null);
  const [codeFailed, setCodeFailed] = useState(false);
  const coachToken = useRef(0);
  const attemptIdRef = useRef<string | null>(null);
  const startedAt = useRef(Date.now());
  const feedbackRef = useRef<HTMLDivElement>(null);
  const wasOffline = useRef(!props.online);

  const dispatch = props.dispatch;

  // Reset per-step UI state when the step changes.
  useEffect(() => {
    coachToken.current++;
    setCoach({ status: 'idle' });
    setRetryTip(null);
    setStretchOpen(false);
    codeTextRef.current = null;
    setCodeResult(null);
    setCodeFailed(false);
    startedAt.current = Date.now();
    window.scrollTo({ top: 0 });
  }, [lesson.id, session.stepIndex]);

  useEffect(() => {
    if (session.phase !== 'feedback') return;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    feedbackRef.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'end' });
  }, [session.phase, coach.status]);

  useEffect(() => {
    if (!props.online) wasOffline.current = true;
  }, [props.online]);

  const answer = session.answer ?? initialAnswer(step);

  async function askCoach(text: string, localTags: MisconceptionTag[], attemptId: string, base: AttemptRecord) {
    const token = ++coachToken.current;
    const mastery = conceptMastery(props.attempts, LESSONS);
    const recent: MisconceptionTag[] = [];
    for (const t of [...localTags, ...[...props.attempts].reverse().flatMap((a) => a.misconceptionTags)]) {
      if (!recent.includes(t)) recent.push(t);
      if (recent.length >= 3) break;
    }
    const req: FeedbackRequest = {
      contract_version: '1',
      lesson_id: lesson.id,
      step_id: step.id,
      answer: { kind: 'free_text', text },
      learner_context: {
        recent_misconceptions: recent,
        mastery: Object.fromEntries(step.conceptIds.map((c) => [c, bucketMastery(mastery[c] ?? 0)])),
        attempt_number: session.attempt,
        hint_used: session.hintsUsed > 0,
      },
    };
    const local = evaluate(step, { kind: 'free_text', text }, { hintsUsed: session.hintsUsed, attempt: session.attempt });
    const fallback = (reason: CoachFailure) => {
      if (token !== coachToken.current) return;
      setCoach({ status: 'fallback', response: localFallbackResponse(step, local), reason });
      props.onAttempt({ ...base, id: attemptId, evaluator: 'fallback' });
    };
    const key = feedbackCacheKey(req);
    const cached = await props.store.getFeedback(key);
    if (cached && token === coachToken.current) {
      setCoach({ status: 'done', response: { ...cached.response, source: cached.response.source === 'live' ? 'cache' : cached.response.source } });
      return;
    }
    if (!navigator.onLine) return fallback('offline');
    setCoach({ status: 'loading', slow: false });
    const slowTimer = setTimeout(() => {
      if (token === coachToken.current) setCoach((c) => (c.status === 'loading' ? { status: 'loading', slow: true } : c));
    }, SLOW_MS);
    const res = await requestFeedback(req);
    clearTimeout(slowTimer);
    if (token !== coachToken.current) return;
    if (!res.ok) return fallback(res.reason);
    setCoach({ status: 'done', response: res.response });
    if (res.response.source === 'live' || res.response.source === 'cache') void props.store.putFeedback(key, res.response);
    const llmTag = res.response.detected_misconception?.tag;
    const tags = [...base.misconceptionTags];
    if (llmTag && llmTag !== 'other' && step.misconceptions.includes(llmTag) && !tags.includes(llmTag)) tags.push(llmTag);
    props.onAttempt({ ...base, id: attemptId, misconceptionTags: tags, evaluator: res.response.degraded ? 'fallback' : 'llm' });
  }

  function submit() {
    if (!answer || !canSubmit(answer) || session.phase !== 'answering') return;
    const t0 = performance.now();
    const result = evaluate(step, answer, { hintsUsed: session.hintsUsed, attempt: session.attempt });
    const latency = performance.now() - t0;
    console.debug('[player] local verdict', step.id, result.outcome, `${latency.toFixed(1)}ms`);
    dispatch({ type: 'SET_ANSWER', answer });
    dispatch({ type: 'SUBMITTED', result });
    const id = newId();
    attemptIdRef.current = id;
    const record: AttemptRecord = {
      id,
      learnerId: props.learnerId,
      lessonId: lesson.id,
      stepId: step.id,
      conceptIds: step.conceptIds,
      attemptNumber: session.attempt,
      answer,
      outcome: result.outcome,
      score: result.score,
      misconceptionTags: result.tags,
      hintsUsed: session.hintsUsed,
      latencyMs: Math.round(Date.now() - startedAt.current),
      evaluator: 'local',
      contentHash: CONTENT_VERSION,
      at: Date.now(),
    };
    props.onAttempt(record);
    if (result.outcome === 'correct') {
      playCorrect();
      haptic('correct');
    } else {
      playWrong();
      haptic('wrong');
    }
    if (step.coach && answer.kind === 'free_text') void askCoach(answer.text, result.tags, id, record);
  }

  // Code step: PySandbox runs the step's tests; all-passed submits the step (never calls Coach).
  const onCodeResult = useCallback(
    (res: SandboxResult) => {
      setCodeResult(res);
      if (!isCode) return;
      const code = codeTextRef.current ?? '';
      const codeAnswer: AnswerPayload = { kind: 'free_text', text: code };
      if (!res.allPassed) {
        setCodeFailed(true);
        // Record the failed run so mastery reflects it: some tests passing is partial, none is incorrect.
        const outcome = res.passed > 0 ? 'partial' : 'incorrect';
        props.onAttempt({
          id: newId(),
          learnerId: props.learnerId,
          lessonId: lesson.id,
          stepId: step.id,
          conceptIds: step.conceptIds,
          attemptNumber: session.attempt,
          answer: codeAnswer,
          outcome,
          score: attemptScore(outcome, session.hintsUsed, session.attempt),
          misconceptionTags: [],
          hintsUsed: session.hintsUsed,
          latencyMs: Math.round(Date.now() - startedAt.current),
          evaluator: 'local',
          contentHash: CONTENT_VERSION,
          at: Date.now(),
        });
        playWrong();
        haptic('wrong');
        return;
      }
      setCodeFailed(false);
      const result = evaluate(step, codeAnswer, { hintsUsed: session.hintsUsed, attempt: session.attempt });
      console.debug('[player] code verdict', step.id, result.outcome, `${res.passed}/${res.total}`);
      dispatch({ type: 'SET_ANSWER', answer: codeAnswer });
      dispatch({ type: 'SUBMITTED', result });
      const id = newId();
      attemptIdRef.current = id;
      props.onAttempt({
        id,
        learnerId: props.learnerId,
        lessonId: lesson.id,
        stepId: step.id,
        conceptIds: step.conceptIds,
        attemptNumber: session.attempt,
        answer: codeAnswer,
        outcome: result.outcome,
        score: result.score,
        misconceptionTags: result.tags,
        hintsUsed: session.hintsUsed,
        latencyMs: Math.round(Date.now() - startedAt.current),
        evaluator: 'local',
        contentHash: CONTENT_VERSION,
        at: Date.now(),
      });
      playCorrect();
      haptic('correct');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isCode, step, session.hintsUsed, session.attempt, lesson.id, props.learnerId, dispatch, props.onAttempt],
  );

  function retryCoach() {
    const a = session.answer;
    const rec = props.attempts.find((x) => x.id === attemptIdRef.current);
    if (a?.kind === 'free_text' && rec && session.result) void askCoach(a.text, session.result.tags, rec.id, rec);
  }

  function retry() {
    const tag = session.result?.tags[0];
    setRetryTip(tag ? fallbackText(tag) : null);
    coachToken.current++;
    setCoach({ status: 'idle' });
    dispatch({ type: 'RETRY' });
  }

  function retryCode() {
    setCodeFailed(false);
    const el = document.querySelector<HTMLTextAreaElement>('.pysb-editor');
    el?.focus();
  }

  // ---------------------------------------------------------------- render

  if (session.phase === 'complete') {
    if (stretchOpen && lesson.stretch) {
      return (
        <StretchView
          lesson={lesson}
          stretch={lesson.stretch}
          learnerId={props.learnerId}
          attempts={props.attempts}
          onAttempt={props.onAttempt}
          onClose={() => setStretchOpen(false)}
        />
      );
    }
    return (
      <LessonComplete
        lesson={lesson}
        attempts={props.attempts}
        onReview={() => dispatch({ type: 'GOTO', stepIndex: 1 })}
        onStretch={lesson.stretch ? () => setStretchOpen(true) : undefined}
        onDone={(n) => props.onComplete(lesson.id, n)}
        social={props.social ?? null}
        onNeedProfile={props.onNeedProfile}
        nextLesson={props.nextLesson ?? null}
      />
    );
  }

  const r = session.result;
  const inFeedback = session.phase === 'feedback' && r;
  const verdictForPick = inFeedback ? (r.outcome === 'correct' ? 'correct' : 'incorrect') : null;
  const coachSaysReview = coach.status === 'done' && coach.response.next_step?.action === 'remediate';
  const canReview = inFeedback && r.outcome !== 'correct' && session.stepIndex > 1;
  const verdictMood: MascotMood = inFeedback && r ? (r.outcome === 'correct' ? 'happy' : 'oops') : 'idle';

  return (
    <div className="player">
      <header className="player-top">
        <button type="button" className="icon-btn back" aria-label="Back to lesson map" onClick={props.onExit}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="progress-wrap">
          <div className="progress-title">
            L{lesson.number} · {lesson.title}
          </div>
          <div
            className="segments"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={lesson.steps.length}
            aria-valuenow={session.stepIndex + 1}
            aria-label={`Step ${session.stepIndex + 1} of ${lesson.steps.length}`}
          >
            {lesson.steps.map((s, i) => (
              <span key={s.id} className={'seg-bar' + (i < session.stepIndex ? ' done' : i === session.stepIndex ? ' current' : '')} />
            ))}
          </div>
        </div>
      </header>

      <main className="player-body" key={step.id}>
        <p className="step-kind">{STEP_KIND_LABEL[step.kind] ?? step.kind}</p>
        <h1 className="step-title">{step.title}</h1>
        <p className="step-prompt">
          <InlineCode text={step.prompt} />
        </p>

        {retryTip && session.phase === 'answering' && (
          <div className="tip" role="note">
            <strong>Remember:</strong> {retryTip}
          </div>
        )}

        {isCode && step.interaction.type === 'code' ? (
          <PySandbox
            pseudocode={step.interaction.pseudocode}
            starter={step.interaction.starter}
            tests={step.interaction.tests}
            solution={step.interaction.solution}
            hints={step.hints}
            onCodeChange={onCodeChange}
            onResult={onCodeResult}
          />
        ) : (
          <StepBody step={step} answer={answer} onAnswer={(a) => dispatch({ type: 'SET_ANSWER', answer: a })} locked={!!inFeedback} verdict={verdictForPick} carried={session.carried} />
        )}

        {!isCode && session.hintsUsed > 0 && (
          <div className="hints" aria-live="polite">
            {step.hints.slice(0, session.hintsUsed).map((h, i) => (
              <p key={i} className="hint">
                <span className="hint-tag">Hint {i + 1}</span> <InlineCode text={h} />
              </p>
            ))}
          </div>
        )}

        {isCode && !inFeedback && !codeFailed && !codeResult && (
          <p className="code-gate-hint" role="note">
            Write your Python and run the tests — Continue unlocks when every test passes.
          </p>
        )}

        <div ref={feedbackRef} className="feedback-anchor" aria-live="polite">
          {inFeedback && (
            <section className={`verdict verdict-${r.outcome} pop-in`}>
              <div className="verdict-head">
                <Mascot mood={verdictMood} size={56} />
                <h2>{r.label}</h2>
              </div>
              {/* On Coach steps the Coach card carries the explanation; avoid saying it twice. */}
              {(!step.coach || coach.status === 'idle' || coach.status === 'loading') && <p>{r.message}</p>}
              {r.metric && <p className="verdict-metric">{r.metric}</p>}
              {!step.coach && r.tags.length > 0 && (
                <div className="chips">
                  {r.tags.map((t) => (
                    <span key={t} className="chip chip-warn">
                      {MISCONCEPTION_LABELS[t]}
                    </span>
                  ))}
                </div>
              )}
              {r.outcome === 'correct' && isLastStep && <p className="aha">“{lesson.aha}”</p>}
            </section>
          )}
          {isCode && codeFailed && !inFeedback && (() => {
            const partial = !!codeResult && codeResult.passed > 0 && !codeResult.allPassed;
            return (
              <section className={`verdict verdict-${partial ? 'partial' : 'incorrect'} pop-in`} role="status">
                <div className="verdict-head">
                  <Mascot mood={partial ? 'thinking' : 'oops'} size={56} />
                  <h2>
                    {partial && codeResult
                      ? `${verdictLabel(step, 'partial')} — ${codeResult.passed} of ${codeResult.total} tests passed`
                      : verdictLabel(step, 'incorrect')}
                  </h2>
                </div>
                <p>{(partial && step.feedback.partial) || step.feedback.incorrect}</p>
                {codeResult && (
                  <p className="verdict-metric">
                    {codeResult.passed} / {codeResult.total} tests passed — fix the code and run the tests again.
                  </p>
                )}
              </section>
            );
          })()}
          {inFeedback && step.coach && (
            <CoachCard state={coach} online={props.online} wasOffline={wasOffline.current} onRetry={retryCoach} coachLive={props.coachLive ?? null} />
          )}
          {inFeedback && (canReview || coachSaysReview) && (
            <section className="next-card">
              <h3>Next step</h3>
              <p>{coachSaysReview && coach.status === 'done' ? coach.response.next_step?.reason || 'Worth another look.' : 'Want another look at the idea before moving on?'}</p>
              <button type="button" className="btn secondary wide" onClick={() => dispatch({ type: 'GOTO', stepIndex: 1 })}>
                Review this idea
              </button>
            </section>
          )}
        </div>
      </main>

      <footer className="action-bar">
        {isCode && !inFeedback ? (
          <>
            {codeFailed && (
              <button type="button" className="btn ghost" onClick={retryCode}>
                Try again
              </button>
            )}
            <button type="button" className="btn primary" disabled aria-describedby="code-gate-note">
              Continue
            </button>
            <span id="code-gate-note" className="sr-only">
              Run the tests and pass all of them to continue.
            </span>
          </>
        ) : !inFeedback ? (
          <>
            <button type="button" className="btn ghost" onClick={() => dispatch({ type: 'HINT' })} disabled={session.hintsUsed >= step.hints.length}>
              Hint{step.hints.length - session.hintsUsed > 0 ? ` (${step.hints.length - session.hintsUsed})` : ''}
            </button>
            <button type="button" className="btn primary" onClick={submit} disabled={!canSubmit(answer)}>
              Check
            </button>
          </>
        ) : (
          <>
            {r.outcome !== 'correct' && (
              <button type="button" className="btn ghost" onClick={retry}>
                Try again
              </button>
            )}
            <button type="button" className="btn primary" onClick={() => dispatch({ type: 'ADVANCE' })}>
              {isLastStep ? 'Finish lesson' : 'Continue'}
            </button>
          </>
        )}
      </footer>
    </div>
  );
}

// ------------------------------------------------------------------ Coach card

function sourceChip(r: FeedbackResponse) {
  if (r.source === 'live' && !r.degraded) return <span className="chip chip-live">Live</span>;
  if (r.source === 'cache') return <span className="chip">Saved</span>;
  return <span className="chip chip-muted">Quick take</span>;
}

export function CoachCard({
  state,
  online,
  wasOffline,
  onRetry,
  coachLive = null,
}: {
  state: CoachState;
  online: boolean;
  wasOffline: boolean;
  onRetry: () => void;
  coachLive?: boolean | null;
}) {
  if (state.status === 'idle') return null;
  if (state.status === 'loading') {
    return (
      <section className="coach coach-loading" aria-busy="true">
        <header>
          <span className="coach-name">Coach</span>
          {coachLive === false && <span className="chip chip-muted">Quick take</span>}
        </header>
        <div className="coach-thinking">
          <Mascot mood="thinking" size={46} />
          <div className="coach-skeleton">
            <div className="skeleton" />
            <div className="skeleton short" />
          </div>
        </div>
        <p className="muted">
          {state.slow ? 'Still working on it…' : coachLive === false ? 'Coach is in quick-take mode…' : 'Coach is reading your answer…'}
        </p>
      </section>
    );
  }
  const r = state.response;
  const tag = r.detected_misconception?.tag;
  const isFallback = state.status === 'fallback';
  return (
    <section className={'coach' + (isFallback ? ' coach-fallback' : '')}>
      <header>
        <span className="coach-name">Coach</span>
        {isFallback ? <span className="chip chip-muted">Quick take</span> : sourceChip(r)}
      </header>
      {isFallback && (
        <p className="coach-pre">{state.reason === 'offline' ? 'Offline — here’s the quick take:' : 'Coach is taking a break. Here’s the quick take:'}</p>
      )}
      <p className="coach-text">{r.feedback_text}</p>
      {tag && tag !== 'other' && (
        <div className="chips">
          <span className="chip chip-warn">{MISCONCEPTION_LABELS[tag]}</span>
        </div>
      )}
      {isFallback && (
        <button type="button" className="btn secondary wide" onClick={onRetry} disabled={!online}>
          {!online ? 'Coach needs a connection' : wasOffline ? 'Coach is back — get feedback' : 'Try Coach again'}
        </button>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ Lesson complete sheet

function LessonComplete({
  lesson,
  attempts,
  onReview,
  onStretch,
  onDone,
  social,
  onNeedProfile,
  nextLesson,
}: {
  lesson: Lesson;
  attempts: AttemptRecord[];
  onReview: () => void;
  onStretch?: () => void;
  onDone: (n: 'map' | 'next') => void;
  social: SocialProfile | null;
  onNeedProfile?: () => void;
  nextLesson: Lesson | null;
}) {
  const mastery = conceptMastery(attempts, LESSONS);
  const concepts = [...new Set(lesson.steps.flatMap((s) => s.conceptIds))];
  const weak = concepts.filter((c) => (mastery[c] ?? 0) < 0.6);

  useEffect(() => {
    playComplete();
    haptic('complete');
  }, []);

  return (
    <div className="sheet-backdrop">
      <section className="sheet complete-sheet" role="dialog" aria-modal="true" aria-labelledby="lc-title">
        <div className="complete-hero">
          <Mascot mood="celebrate" size={116} label="Pip celebrating your finished lesson" />
          <p className="step-kind">Lesson {lesson.number} complete</p>
          <h1 id="lc-title">{lesson.title}</h1>
        </div>
        <p className="aha">“{lesson.aha}”</p>
        <ul className="mastery-list">
          {concepts.map((c) => (
            <MasteryRow key={c} label={CONCEPT_LABELS[c]} value={mastery[c] ?? 0} />
          ))}
        </ul>
        {weak.length > 0 && (
          <button type="button" className="btn secondary wide" onClick={onReview}>
            Review: {CONCEPT_LABELS[weak[0]]}
          </button>
        )}
        {onStretch && (
          <button type="button" className="btn secondary wide" onClick={onStretch}>
            Try a harder one
          </button>
        )}
        {social && (
          <div className="lesson-complete-badges">
            <Badges unlocked={social.player?.badges ?? []} compact />
          </div>
        )}
        {onNeedProfile && (
          <SocialShare profile={social} onNeedProfile={onNeedProfile} blurb={`I just finished “${lesson.title}” on TeamAGI.`} />
        )}
        <div className="btn-col">
          <button type="button" className="btn primary wide" onClick={() => onDone('next')}>
            {nextLesson ? `Next: ${nextLesson.title}` : 'See your journey'}
          </button>
          <button type="button" className="btn ghost wide" onClick={() => onDone('map')}>
            Back to map
          </button>
        </div>
      </section>
    </div>
  );
}
