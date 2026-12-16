import { describe, expect, it } from 'vitest';
import { findStep, LESSON_BY_ID, LESSONS } from './content';
import { evaluate, localFallbackResponse } from './evaluator';
import { conceptMastery } from './math';
import { MISCONCEPTION_TAGS, type AttemptRecord } from './types';

const step = (id: string) => {
  const s = findStep(id);
  if (!s) throw new Error('missing step ' + id);
  return s.step;
};

const DEMO = "Yes, 26 is above the line, so it's a cold day and nobody will buy lemonade.";

describe('content integrity', () => {
  it('10 lessons × 4 steps, unique ids, Hook → Explore → Check/Explain → Code', () => {
    expect(LESSONS).toHaveLength(10);
    const ids = LESSONS.flatMap((l) => l.steps.map((s) => s.id));
    expect(new Set(ids).size).toBe(40);
    for (const l of LESSONS) {
      expect(l.steps).toHaveLength(4);
      expect(l.steps.map((s) => s.kind)).toEqual(['hook', 'explore', l.steps[2].kind, 'code']);
      expect(['check', 'explain']).toContain(l.steps[2].kind);
      for (const s of l.steps) {
        expect(s.id.startsWith(l.id + '.')).toBe(true);
        expect(s.hints.length).toBeGreaterThan(0);
        for (const t of s.misconceptions) expect(MISCONCEPTION_TAGS).toContain(t);
      }
      const code = l.steps[3];
      expect(code.coach).toBe(false);
      expect(code.rubric.type).toBe('tests');
      expect(code.interaction.type).toBe('code');
      if (code.interaction.type === 'code') {
        expect(code.interaction.language).toBe('python');
        expect(code.interaction.pseudocode.length).toBeGreaterThan(0);
        expect(code.interaction.tests.length).toBeGreaterThan(0);
        expect(code.interaction.starter.trim().length).toBeGreaterThan(0);
        expect(code.interaction.solution.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('only the Explain steps of L2, L4, L5 call the Coach', () => {
    const coach = LESSONS.flatMap((l) => l.steps.filter((s) => s.coach).map((s) => s.id));
    expect(coach).toEqual(['classification.explain', 'training.explain', 'next-token.explain']);
  });

  it('every choice rubric points at a real option', () => {
    for (const l of LESSONS)
      for (const s of l.steps) {
        if (s.rubric.type !== 'choice') continue;
        const it = s.interaction;
        const opts = it.type === 'pick_one' || it.type === 'tap_to_predict' ? it.options : [];
        expect(opts.map((o) => o.id)).toContain(s.rubric.correct);
      }
  });
});

describe('local evaluator', () => {
  it('demo answer: right call, wrong reason, boundary side flipped, quotes the learner', () => {
    const s = step('classification.explain');
    const r = evaluate(s, { kind: 'free_text', text: DEMO });
    expect(r.outcome).toBe('partial');
    expect(r.label).toBe('Right call, wrong reason');
    expect(r.tags).toContain('CLS_BOUNDARY_SIDE_FLIPPED');
    expect(r.evidenceQuote).toBe('26 is above the line');
    const fb = localFallbackResponse(s, r);
    expect(fb.feedback_text).toContain('"26 is above the line"');
    expect(fb.feedback_text).toContain('above the line means hotter');
    expect(fb.verdict).toBe('partially_correct');
    expect(fb.degraded).toBe(true);
    expect(fb.feedback_text.split(/\s+/).length).toBeLessThanOrEqual(55);
  });

  it('L2 explain: right reason is correct; wrong call is incorrect', () => {
    const s = step('classification.explain');
    expect(evaluate(s, { kind: 'free_text', text: 'Yes — it is above the line, on the hot side, but close to it, so it will probably sell out.' }).outcome).toBe('correct');
    // Right side but no probability → partial (server ruling: needs both components).
    expect(evaluate(s, { kind: 'free_text', text: 'Yes — it is above the line, so it is hot enough to sell out.' }).outcome).toBe('partial');
    // Using the label as the reason is incorrect (server ruling).
    expect(evaluate(s, { kind: 'free_text', text: 'Yes, because it sold out on day 6.' }).outcome).toBe('incorrect');
    expect(evaluate(s, { kind: 'free_text', text: "No, it won't sell out because the price is high." }).outcome).toBe('incorrect');
    const sure = evaluate(s, { kind: 'free_text', text: 'Yes, it will definitely sell out because it is hot.' });
    expect(sure.outcome).toBe('partial');
    expect(sure.tags).toContain('CLS_CONFIDENT_ON_BORDERLINE');
  });

  it('L4 explain needs overshoot + smaller rate; flags "always faster"', () => {
    const s = step('training.explain');
    expect(evaluate(s, { kind: 'free_text', text: 'The step is too big so it overshoots the bottom. I would lower the learning rate to 0.3.' }).outcome).toBe('correct');
    expect(evaluate(s, { kind: 'free_text', text: 'The step is too big so it overshoots the bottom and bounces higher.' }).outcome).toBe('partial');
    const r = evaluate(s, { kind: 'free_text', text: 'A bigger learning rate is always faster so it should work.' });
    expect(r.tags).toContain('TRAIN_LR_ALWAYS_FASTER');
    expect(r.outcome).toBe('incorrect');
  });

  it('L5 explain: sampling + lower temperature is correct; argmax/plan flagged', () => {
    const s = step('next-token.explain');
    expect(evaluate(s, { kind: 'free_text', text: 'It samples from the probabilities, so ran can still win. Lower the temperature to pick sold more often.' }).outcome).toBe('correct');
    expect(evaluate(s, { kind: 'free_text', text: 'It always picks the highest bar, so this must be a bug.' }).outcome).toBe('incorrect');
    expect(evaluate(s, { kind: 'free_text', text: 'The model plans a different sentence each time it runs.' }).tags).toContain('TOK_HAS_A_PLAN');
  });

  it('explore rubrics grade the learner model, not a fixed answer', () => {
    expect(evaluate(step('regression.explore'), { kind: 'line', slope: 2.5, intercept: -36 }).outcome).toBe('correct');
    expect(evaluate(step('regression.explore'), { kind: 'line', slope: 0.5, intercept: 15 }).outcome).toBe('incorrect');
    expect(evaluate(step('classification.explore'), { kind: 'boundary', slope: 0, intercept: 23.5 }).outcome).toBe('correct');
    expect(evaluate(step('neuron.explore'), { kind: 'weights', wTemp: 0.5, wPrice: 0, bias: -5 }).outcome).toBe('incorrect');
    expect(evaluate(step('training.explore'), { kind: 'training', lrsTried: [0.3], bestLoss: 12.4, diverged: false, steps: 30 }).outcome).toBe('correct');
    expect(evaluate(step('next-token.explore'), { kind: 'tokens', tokens: ['hot', 'so', 'we'], temperatures: [0.2, 2] }).outcome).toBe('correct');
  });

  it('tests rubric: a submitted free_text code answer is correct; empty or wrong kind is not', () => {
    const s = step('regression.code');
    expect(s.rubric.type).toBe('tests');
    expect(evaluate(s, { kind: 'free_text', text: 'def mean_squared_error(pred, actual):\n    return 0.0' }).outcome).toBe('correct');
    expect(evaluate(s, { kind: 'free_text', text: '   ' }).outcome).toBe('incorrect');
    expect(evaluate(s, { kind: 'choice', optionId: 'a' }).outcome).toBe('incorrect');
  });

  it('wrong choices fire their tag; hints reduce score', () => {
    const s = step('regression.check');
    const wrong = evaluate(s, { kind: 'choice', optionId: 'a' });
    expect(wrong.tags).toEqual(['REG_BEST_FIT_MUST_TOUCH_ALL']);
    expect(evaluate(s, { kind: 'choice', optionId: 'b' }, { hintsUsed: 1, attempt: 1 }).score).toBeCloseTo(0.9);
  });
});

describe('stretch challenges', () => {
  it('every lesson has a well-formed pick_one stretch, separate from the 4 core steps', () => {
    for (const l of LESSONS) {
      expect(l.steps).toHaveLength(4);
      const s = l.stretch;
      expect(s, `${l.id} stretch`).toBeDefined();
      if (!s) continue;
      expect(s.id).toBe(`${l.id}.stretch`);
      expect(s.interaction.type).toBe('pick_one');
      expect(s.rubric.type).toBe('choice');
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.prompt.length).toBeGreaterThan(20);
      expect(s.explanation.length).toBeGreaterThan(20);
      expect(s.hints.length).toBeGreaterThan(0);
      expect(s.coach).toBe(false); // never calls /api/feedback
      for (const t of s.misconceptions) expect(MISCONCEPTION_TAGS).toContain(t);
      if (s.interaction.type !== 'pick_one' || s.rubric.type !== 'choice') continue;
      const ids = s.interaction.options.map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(s.rubric.correct);
      for (const o of s.interaction.options) {
        expect(o.label.length).toBeGreaterThan(0);
        expect(o.reply.length).toBeGreaterThan(0);
        if (o.tag) expect(MISCONCEPTION_TAGS).toContain(o.tag);
      }
      // The stretch is not one of the graded lesson steps, so findStep/session logic ignores it.
      expect(findStep(s.id)).toBeNull();
      expect(l.steps.map((st) => st.id)).not.toContain(s.id);
    }
  });

  it('the local evaluator grades stretches: correct option correct, wrong options incorrect with their own reply/tag', () => {
    for (const l of LESSONS) {
      const s = l.stretch;
      if (!s || s.interaction.type !== 'pick_one' || s.rubric.type !== 'choice') throw new Error('missing stretch ' + l.id);
      const correct = s.rubric.correct;
      const right = s.interaction.options.find((o) => o.id === correct);
      const r = evaluate(s, { kind: 'choice', optionId: correct });
      expect(r.outcome).toBe('correct');
      expect(r.message).toBe(right?.reply);
      for (const o of s.interaction.options.filter((x) => x.id !== correct)) {
        const w = evaluate(s, { kind: 'choice', optionId: o.id });
        expect(w.outcome).toBe('incorrect');
        expect(w.message).toBe(o.reply);
        expect(w.tags).toEqual(o.tag ? [o.tag] : []);
      }
    }
  });

  it('a recorded stretch attempt counts toward mastery, and skipping the stretch does not dilute it', () => {
    const reg = LESSON_BY_ID.regression;
    const stretch = reg.stretch;
    if (!stretch) throw new Error('missing regression stretch');
    const none = conceptMastery([], LESSONS);
    expect(none['reg.error']).toBe(0);
    const attempt: AttemptRecord = {
      id: 's1',
      learnerId: 'x',
      lessonId: 'regression',
      stepId: stretch.id,
      conceptIds: stretch.conceptIds,
      attemptNumber: 1,
      answer: { kind: 'choice', optionId: stretch.rubric.type === 'choice' ? stretch.rubric.correct : 'a' },
      outcome: 'correct',
      score: 1,
      misconceptionTags: [],
      hintsUsed: 0,
      latencyMs: 1,
      evaluator: 'local',
      contentHash: 't',
      at: 1,
    };
    const withStretch = conceptMastery([attempt], LESSONS);
    // reg.error is on 3 core steps (explore, check, code); the attempted stretch adds a fourth, fully-correct step.
    expect(withStretch['reg.error']).toBeCloseTo(1 / 4);
    // Concepts the stretch doesn't tag are untouched.
    expect(withStretch['tok.sampling']).toBe(0);
  });
});
