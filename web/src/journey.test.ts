import { describe, expect, it } from 'vitest';
import { LESSONS } from './content';
import { buildJourneySummary, lessonProgress, shareJourney } from './journey';
import { attemptScore } from './math';
import type { AttemptRecord, LessonId, Outcome } from './types';

const rec = (lessonId: LessonId, stepId: string, outcome: Outcome, conceptIds: string[]): AttemptRecord => ({
  id: `${stepId}-${outcome}`,
  learnerId: 'x',
  lessonId,
  stepId,
  conceptIds: conceptIds as AttemptRecord['conceptIds'],
  attemptNumber: 1,
  answer: { kind: 'choice', optionId: 'a' },
  outcome,
  score: attemptScore(outcome, 0, 1),
  misconceptionTags: [],
  hintsUsed: 0,
  latencyMs: 1,
  evaluator: 'local',
  contentHash: 't',
  at: 1,
});

/** Attempts that complete the given lessons; `wrongStepIds` marks steps incorrect. */
function attemptsFor(lessonIds: LessonId[], wrongStepIds: string | string[] = []): AttemptRecord[] {
  const wrong = new Set(Array.isArray(wrongStepIds) ? wrongStepIds : [wrongStepIds]);
  const out: AttemptRecord[] = [];
  for (const l of LESSONS.filter((x) => lessonIds.includes(x.id))) {
    for (const s of l.steps) out.push(rec(l.id, s.id, wrong.has(s.id) ? 'incorrect' : 'correct', s.conceptIds));
  }
  return out;
}

const ALL: LessonId[] = LESSONS.map((l) => l.id);

describe('journey summary', () => {
  it('full journey with one imperfect lesson: states 10/11 solid and never overclaims', () => {
    const attempts = attemptsFor(ALL, ['next-token.explain', 'next-token.code']);
    const text = buildJourneySummary(ALL, attempts);
    expect(text).toContain('I just finished the TeamAGI journey: all 11 lessons across 4 tracks.');
    expect(text).toContain('10/11 lessons solid.');
    expect(text).toContain('The Line — Solid');
    expect(text).toContain('Next Token — Getting it');
    expect(text).not.toContain('Next Token — Solid');
    expect(text.toLowerCase()).not.toContain('spine');
  });

  it('partial progress lists only completed lessons and their real bands', () => {
    const attempts = attemptsFor(['regression']);
    const text = buildJourneySummary(['regression'], attempts);
    expect(text).toContain("I'm working through the TeamAGI journey");
    expect(text).toContain('1/11 lessons done · 1/11 lessons solid.');
    expect(text).toContain('The Line — Solid');
    expect(text).not.toContain('The Boundary');
    expect(text).not.toContain('Next Token');
  });

  it('no completed lessons: no mastery claims at all', () => {
    const text = buildJourneySummary([], []);
    expect(text).toContain("I'm starting the TeamAGI journey");
    expect(text).toContain('11 lessons');
    expect(text).not.toContain('Mastery:');
    expect(text).not.toContain('solid');
    expect(text.toLowerCase()).not.toContain('spine');
  });

  it('mentions stretch challenges only when one was actually solved', () => {
    const base = attemptsFor(['regression']);
    const stretchId = 'regression.stretch';
    const wrong = [...base, rec('regression', stretchId, 'incorrect', ['reg.fit', 'reg.error'])];
    expect(buildJourneySummary(['regression'], wrong)).not.toContain('Stretch');
    const right = [...base, rec('regression', stretchId, 'correct', ['reg.fit', 'reg.error'])];
    const text = buildJourneySummary(['regression'], right);
    expect(text).toContain('Stretch challenges solved: 1/11.');
    expect(lessonProgress(['regression'], right)[0].stretchPassed).toBe(true);
    expect(lessonProgress(['regression'], wrong)[0].stretchPassed).toBe(false);
  });
});

describe('shareJourney', () => {
  const text = 'I just finished the TeamAGI journey.';

  it('uses navigator.share when available and reports cancellation honestly', async () => {
    const calls: ShareData[] = [];
    const nav = {
      share: async (d: ShareData) => {
        calls.push(d);
      },
    } as unknown as Navigator;
    expect(await shareJourney(text, nav)).toBe('shared');
    expect(calls[0]).toEqual({ title: 'TeamAGI', text });

    const aborting = {
      share: async () => {
        throw Object.assign(new Error('cancelled'), { name: 'AbortError' });
      },
    } as unknown as Navigator;
    expect(await shareJourney(text, aborting)).toBe('cancelled');
  });

  it('falls back to clipboard.writeText and returns copied', async () => {
    let copied = '';
    const nav = {
      clipboard: {
        writeText: async (t: string) => {
          copied = t;
        },
      },
    } as unknown as Navigator;
    expect(await shareJourney(text, nav)).toBe('copied');
    expect(copied).toBe(text);
  });

  it('times out a hanging clipboard write and falls back instead of hanging the UI', async () => {
    const hanging = { clipboard: { writeText: () => new Promise<void>(() => {}) } } as unknown as Navigator;
    const doc = {
      body: { appendChild: () => {}, removeChild: () => {} },
      createElement: () => ({ value: '', setAttribute: () => {}, style: {}, select: () => {} }),
      execCommand: () => true,
    } as unknown as Document;
    expect(await shareJourney(text, hanging, doc, 10)).toBe('copied');
    expect(await shareJourney(text, hanging, undefined, 10)).toBe('unavailable');
  });

  it('falls through to legacy copy, then reports unavailable', async () => {
    const doc = {
      body: { appendChild: () => {}, removeChild: () => {} },
      createElement: () => ({ value: '', setAttribute: () => {}, style: {}, select: () => {} }),
      execCommand: () => true,
    } as unknown as Document;
    const noClipboard = {} as unknown as Navigator;
    expect(await shareJourney(text, noClipboard, doc)).toBe('copied');

    const failingDoc = { ...doc, execCommand: () => false } as unknown as Document;
    expect(await shareJourney(text, noClipboard, failingDoc)).toBe('unavailable');
    expect(await shareJourney(text, noClipboard, undefined)).toBe('unavailable');
  });
});
