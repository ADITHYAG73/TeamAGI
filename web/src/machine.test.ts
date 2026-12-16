import { describe, expect, it } from 'vitest';
import { feedbackCacheKey, fetchPublicConfig, parseFeedbackResponse, requestFeedback } from './api';
import { evaluate } from './evaluator';
import { LESSON_BY_ID, LESSONS } from './content';
import { completeLesson, isUnlocked, nextLessonId, reconcileCompletion, sessionReducer, startSession } from './machine';
import { Store } from './storage';
import type { EvalResult, FeedbackRequest } from './types';

const ok: EvalResult = { outcome: 'correct', score: 1, tags: [], message: '', label: '' };

describe('session state machine', () => {
  it('answering → feedback → advance through every step → complete', () => {
    const lesson = LESSON_BY_ID.regression;
    let s = startSession('regression');
    s = sessionReducer(s, { type: 'SUBMITTED', result: ok });
    expect(s.phase).toBe('answering'); // cannot submit without an answer
    for (let i = 0; i < lesson.steps.length; i++) {
      s = sessionReducer(s, { type: 'SET_ANSWER', answer: { kind: 'choice', optionId: 'b' } });
      s = sessionReducer(s, { type: 'SUBMITTED', result: ok });
      expect(s.phase).toBe('feedback');
      s = sessionReducer(s, { type: 'ADVANCE' });
    }
    expect(s.phase).toBe('complete');
    expect(s.stepIndex).toBe(lesson.steps.length - 1);
  });

  it('retry bumps the attempt and keeps the step; hints are capped', () => {
    let s = startSession('classification');
    s = sessionReducer(s, { type: 'HINT' });
    s = sessionReducer(s, { type: 'HINT' });
    s = sessionReducer(s, { type: 'HINT' });
    expect(s.hintsUsed).toBe(LESSON_BY_ID.classification.steps[0].hints.length);
    s = sessionReducer(s, { type: 'SET_ANSWER', answer: { kind: 'choice', optionId: 'no' } });
    s = sessionReducer(s, { type: 'SUBMITTED', result: { ...ok, outcome: 'incorrect' } });
    s = sessionReducer(s, { type: 'RETRY' });
    expect(s).toMatchObject({ phase: 'answering', attempt: 2, stepIndex: 0 });
    // Answers are ignored while showing feedback.
    s = sessionReducer(s, { type: 'SUBMITTED', result: ok });
    const frozen = sessionReducer(s, { type: 'SET_ANSWER', answer: { kind: 'choice', optionId: 'x' } });
    expect(frozen).toBe(s);
  });

  it('submitted explore answers are carried forward (learner model reused later)', () => {
    let s = startSession('classification', 1);
    s = sessionReducer(s, { type: 'SET_ANSWER', answer: { kind: 'boundary', slope: 1, intercept: 20 } });
    s = sessionReducer(s, { type: 'SUBMITTED', result: ok });
    expect(s.carried['classification.explore']).toEqual({ kind: 'boundary', slope: 1, intercept: 20 });
    s = sessionReducer(s, { type: 'GOTO', stepIndex: 1 });
    expect(s).toMatchObject({ stepIndex: 1, phase: 'answering', attempt: 1, answer: null });
  });

  it('track-aware unlocking: each track starts open, then unlocks by completion in order', () => {
    // First lesson of every track is unlocked from the start.
    for (const first of ['regression', 'backprop', 'next-token', 'convolution'] as const) {
      expect(isUnlocked(first, [])).toBe(true);
    }
    // Later lessons in a track stay locked until their predecessor is completed.
    expect(isUnlocked('training', [])).toBe(false);
    expect(isUnlocked('classification', [])).toBe(false);
    const p = completeLesson({ learnerId: 'x', welcomeSeen: true, completed: [], session: startSession('regression') }, 'regression');
    expect(p.session).toBeNull();
    expect(isUnlocked('training', p.completed)).toBe(true);
    expect(isUnlocked('classification', p.completed)).toBe(false);
    expect(nextLessonId([])).toBe('regression');
    expect(nextLessonId(p.completed)).toBe('training');
    expect(nextLessonId(['regression', 'training', 'classification', 'neuron'])).toBe('backprop');
    expect(nextLessonId(LESSONS.map((l) => l.id))).toBeNull();
  });

  it('a lesson counts as completed as soon as its session reaches complete (no Next/Back tap needed)', () => {
    // Regression: completion used to be saved only from the completion sheet's buttons, so leaving
    // via browser back / bottom nav / opening another lesson kept "4/4 steps done" but locked the next lesson.
    let s = startSession('regression', LESSON_BY_ID.regression.steps.length - 1);
    s = sessionReducer(s, { type: 'SET_ANSWER', answer: { kind: 'free_text', text: 'def f(): pass' } });
    s = sessionReducer(s, { type: 'SUBMITTED', result: ok });
    s = sessionReducer(s, { type: 'ADVANCE' });
    expect(s.phase).toBe('complete');
    const before = { learnerId: 'x', welcomeSeen: true, completed: [], session: s };
    const after = reconcileCompletion(before);
    expect(after.completed).toEqual(['regression']);
    expect(after.session).toBe(s); // completion sheet stays on screen
    expect(isUnlocked('training', after.completed)).toBe(true);
    // Idempotent and a no-op for unfinished sessions.
    expect(reconcileCompletion(after)).toBe(after);
    const mid = { ...before, session: startSession('regression', 1) };
    expect(reconcileCompletion(mid)).toBe(mid);
    expect(reconcileCompletion({ ...before, session: null })).toEqual({ ...before, session: null });
  });
});

describe('coach client', () => {
  const req: FeedbackRequest = {
    contract_version: '1',
    lesson_id: 'classification',
    step_id: 'classification.explain',
    answer: { kind: 'free_text', text: "Yes, 26 is above the line, so it's a cold day and nobody will buy lemonade." },
    learner_context: { recent_misconceptions: ['CLS_BOUNDARY_SIDE_FLIPPED'], mastery: { 'cls.boundary': 0.5 }, attempt_number: 1, hint_used: false },
  };

  it('parses a valid contract response and rejects junk', () => {
    const body = {
      contract_version: '1',
      verdict: 'partially_correct',
      feedback_text: 'You said "26 is above the line" — above the line means hotter.',
      detected_misconception: { tag: 'CLS_BOUNDARY_SIDE_FLIPPED', confidence: 0.9, evidence_quote: '26 is above the line' },
      next_step: { action: 'remediate', step_id: 'classification.explore', reason: 'Boundary side flipped' },
      source: 'live',
      degraded: false,
    };
    const r = parseFeedbackResponse(body);
    expect(r?.detected_misconception?.tag).toBe('CLS_BOUNDARY_SIDE_FLIPPED');
    expect(r?.degraded).toBe(false);
    expect(parseFeedbackResponse({ verdict: 'great', feedback_text: 'x' })).toBeNull();
    // Server enums: unclear verdict, challenge action; older aliases tolerated.
    expect(parseFeedbackResponse({ ...body, verdict: 'unclear', next_step: { action: 'challenge', step_id: null, reason: '' } })).toMatchObject({
      verdict: 'unclear',
      next_step: { action: 'challenge' },
    });
    expect(parseFeedbackResponse({ ...body, next_step: { action: 'advance', step_id: null, reason: '' } })?.next_step?.action).toBe('continue');
    expect(parseFeedbackResponse({ ...body, source: 'stub', degraded: true })?.degraded).toBe(true);
    expect(parseFeedbackResponse({ ...body, detected_misconception: { tag: 'MADE_UP' } })?.detected_misconception).toBeNull();
  });

  it('maps offline, 429, 5xx, and timeout to fallback reasons', async () => {
    expect(await requestFeedback(req, { online: false })).toEqual({ ok: false, reason: 'offline' });
    const status = (n: number) => (async () => new Response('{}', { status: n })) as unknown as typeof fetch;
    expect((await requestFeedback(req, { online: true, fetchImpl: status(429) })).ok).toBe(false);
    expect(await requestFeedback(req, { online: true, fetchImpl: status(429) })).toMatchObject({ reason: 'rate_limited' });
    expect(await requestFeedback(req, { online: true, fetchImpl: status(502) })).toMatchObject({ reason: 'error' });
    const hang = ((_: unknown, init: RequestInit) =>
      new Promise((_, rej) => init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch;
    expect(await requestFeedback(req, { online: true, fetchImpl: hang, timeoutMs: 20 })).toMatchObject({ reason: 'timeout' });
  });

  it('public config is tolerant: parses coach_live, returns null on offline/error/malformed', async () => {
    expect(await fetchPublicConfig({ online: false })).toBeNull();
    const okFetch = (async () => new Response(JSON.stringify({ features: { coach_live: true } }), { status: 200 })) as unknown as typeof fetch;
    expect(await fetchPublicConfig({ online: true, fetchImpl: okFetch })).toEqual({ coachLive: true });
    const stubFetch = (async () => new Response(JSON.stringify({ features: { coach_live: false } }), { status: 200 })) as unknown as typeof fetch;
    expect(await fetchPublicConfig({ online: true, fetchImpl: stubFetch })).toEqual({ coachLive: false });
    const errFetch = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    expect(await fetchPublicConfig({ online: true, fetchImpl: errFetch })).toBeNull();
    const throwFetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await fetchPublicConfig({ online: true, fetchImpl: throwFetch })).toBeNull();
    const junkFetch = (async () => new Response('{}', { status: 200 })) as unknown as typeof fetch;
    expect(await fetchPublicConfig({ online: true, fetchImpl: junkFetch })).toBeNull();
  });

  it('cache key normalises whitespace and case', () => {
    const b = { ...req, answer: { kind: 'free_text' as const, text: '  YES, 26 is above   the line, so it\'s a cold day and nobody will buy lemonade. ' } };
    expect(feedbackCacheKey(b)).toBe(feedbackCacheKey(req));
  });
});

describe('storage', () => {
  it('memory store persists progress, attempts and feedback; reset clears', async () => {
    const s = Store.inMemory();
    const p = await s.loadProgress();
    expect(p.completed).toEqual([]);
    await s.saveProgress({ ...p, welcomeSeen: true });
    expect((await s.loadProgress()).welcomeSeen).toBe(true);
    const step = LESSON_BY_ID.regression.steps[0];
    const r = evaluate(step, { kind: 'choice', optionId: 'b' });
    await s.addAttempt({
      id: 'a1', learnerId: p.learnerId, lessonId: 'regression', stepId: step.id, conceptIds: step.conceptIds, attemptNumber: 1,
      answer: { kind: 'choice', optionId: 'b' }, outcome: r.outcome, score: r.score, misconceptionTags: [], hintsUsed: 0, latencyMs: 5,
      evaluator: 'local', contentHash: 'v', at: 1,
    });
    expect(await s.listAttempts()).toHaveLength(1);
    await s.resetAll();
    expect(await s.listAttempts()).toHaveLength(0);
    expect((await s.loadProgress()).welcomeSeen).toBe(false);
  });
});
