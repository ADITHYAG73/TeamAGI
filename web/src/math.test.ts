import { describe, expect, it } from 'vitest';
import { DAYS, DAY_11, LESSONS, STACK_TWO } from './content';
import {
  applyTemperature,
  attemptScore,
  bestLinearAccuracy,
  boundaryCorrect,
  boundaryProbability,
  buildTinyLm,
  clipHalfPlane,
  conceptMastery,
  fitLine,
  generate,
  isDiverged,
  lemonadeSentences,
  lineMse,
  masteryBand,
  neuronCorrect,
  nextTokenDistribution,
  runGd,
  stackCorrect,
  trainToLine,
} from './math';
import type { AttemptRecord } from './types';

describe('L1 regression', () => {
  it('OLS fit on lemonade-10 is about 2.5 cups per °C, intercept about −36', () => {
    const f = fitLine(DAYS);
    expect(f.slope).toBeCloseTo(2.5026, 3);
    expect(f.intercept).toBeCloseTo(-35.92, 1);
    expect(f.mse).toBeCloseTo(12.3, 1);
    // Hook answer: 30 °C ≈ 39 cups.
    expect(Math.round(f.slope * 30 + f.intercept)).toBe(39);
  });

  it('the best line still misses day 7 by roughly 10 cups (the outlier)', () => {
    const f = fitLine(DAYS);
    const d7 = DAYS[6];
    expect(d7.cups - (f.slope * d7.tempC + f.intercept)).toBeCloseTo(-9.65, 1);
  });

  it('any other line has larger MSE than the OLS line', () => {
    const f = fitLine(DAYS);
    for (const [ds, di] of [[0.1, 0], [0, 1], [-0.2, 3]]) {
      expect(lineMse(f.slope + ds, f.intercept + di, DAYS)).toBeGreaterThan(f.mse);
    }
  });
});

describe('L2 boundary / L3 neuron', () => {
  it('no straight boundary separates all ten days — 9 is the best', () => {
    expect(bestLinearAccuracy(DAYS)).toBe(9);
    expect(boundaryCorrect(0, 23.5, DAYS)).toBe(9); // misses day 7
    expect(boundaryCorrect(3.5, 13.4, DAYS)).toBe(9); // tilted: catches day 7, misses day 4
  });

  it('day 11 (26 °C, $2.50) is above a good boundary with a probability, not certainty', () => {
    const p = boundaryProbability(DAY_11, 0, 23.5);
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThan(0.95);
  });

  it('a neuron reproduces the boundary; two stacked neurons get all ten', () => {
    expect(neuronCorrect({ wTemp: 1, wPrice: 0, bias: -23.5 }, DAYS)).toBe(9);
    expect(stackCorrect(STACK_TWO, DAYS)).toBe(10);
    // Hook arithmetic: z = 1·30 − 2·3 − 20 = 4.
    expect(1 * 30 - 2 * 3 - 20).toBe(4);
  });

  it('clips a rectangle to a half-plane', () => {
    const sq: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2]];
    const half = clipHalfPlane(sq, 0, 1, -1); // y ≥ 1
    const ys = half.map((p) => p[1]);
    expect(Math.min(...ys)).toBeCloseTo(1);
    expect(half.length).toBe(4);
  });
});

describe('L4 gradient descent', () => {
  it('learning rate 0.3 converges to the OLS line', () => {
    const path = runGd({ w: 0, b: 0 }, 0.3, 60, DAYS);
    const last = path[path.length - 1];
    expect(last.loss).toBeLessThan(14);
    const line = trainToLine(last.w, last.b);
    const f = fitLine(DAYS);
    expect(line.slope).toBeCloseTo(f.slope, 1);
  });

  it('loss decreases monotonically at a small rate', () => {
    const path = runGd({ w: 0, b: 0 }, 0.05, 20, DAYS);
    for (let i = 1; i < path.length; i++) expect(path[i].loss).toBeLessThan(path[i - 1].loss);
  });

  it('learning rates above ~1 overshoot and explode (1.1 slowly, 2.0 fast)', () => {
    const slow = runGd({ w: 0, b: 0 }, 1.1, 60, DAYS);
    expect(isDiverged(slow[slow.length - 1].loss)).toBe(true);
    const fast = runGd({ w: 0, b: 0 }, 2, 60, DAYS);
    expect(fast[3].loss).toBeGreaterThan(fast[0].loss);
    expect(fast.findIndex((p) => isDiverged(p.loss))).toBeLessThan(slow.findIndex((p) => isDiverged(p.loss)));
  });

  it('learning rate 0.9 still converges (oscillating), just under the edge', () => {
    const path = runGd({ w: 0, b: 0 }, 0.9, 60, DAYS);
    expect(path[path.length - 1].loss).toBeLessThan(14);
  });
});

describe('L5 tiny LM', () => {
  const lm = buildTinyLm(lemonadeSentences(DAYS));

  it('distribution sums to 1 and is sorted', () => {
    const d = nextTokenDistribution(lm, ['it', 'was']);
    expect(d.reduce((a, b) => a + b.p, 0)).toBeCloseTo(1, 9);
    expect(d[0].token).toBe('hot'); // 5 of 10 days
    for (let i = 1; i < d.length; i++) expect(d[i].p).toBeLessThanOrEqual(d[i - 1].p);
  });

  it('context matters: after "hot so we" sold is likely; after "cool so we" did is', () => {
    expect(nextTokenDistribution(lm, ['hot', 'so', 'we'])[0].token).toBe('sold');
    expect(nextTokenDistribution(lm, ['cool', 'so', 'we'])[0].token).toBe('did');
    // "ran" exists as a less likely alternative after "hot so we".
    const hot = nextTokenDistribution(lm, ['hot', 'so', 'we']);
    const ran = hot.find((d) => d.token === 'ran');
    expect(ran && ran.p).toBeGreaterThan(0.1);
    expect(ran && ran.p).toBeLessThan(hot[0].p);
  });

  it('temperature: low → argmax-like, high → flatter (higher entropy)', () => {
    const d = nextTokenDistribution(lm, ['it', 'was']);
    const H = (x: { p: number }[]) => -x.reduce((a, b) => a + (b.p > 0 ? b.p * Math.log(b.p) : 0), 0);
    const cold = applyTemperature(d, 0.2);
    const hot = applyTemperature(d, 2);
    expect(cold[0].p).toBeGreaterThan(0.9); // (0.5/0.3)^5 ≈ 13× the runner-up
    expect(H(hot)).toBeGreaterThan(H(d));
    expect(H(d)).toBeGreaterThan(H(cold));
  });

  it('generation is deterministic per seed; low temperature runs agree', () => {
    const a = generate(lm, ['it', 'was'], 0.2, 11);
    expect(generate(lm, ['it', 'was'], 0.2, 11)).toEqual(a);
    expect(generate(lm, ['it', 'was'], 0.2, 22)).toEqual(a);
    expect(a[a.length - 1]).toBe('.');
    const hot = [11, 22, 33].map((s) => generate(lm, ['it', 'was'], 2, s).join(' '));
    expect(new Set(hot).size).toBeGreaterThan(1);
  });
});

describe('mastery', () => {
  const rec = (stepId: string, outcome: AttemptRecord['outcome'], hints = 0, attempt = 1): AttemptRecord => ({
    id: stepId + attempt + outcome,
    learnerId: 'x',
    lessonId: 'regression',
    stepId,
    conceptIds: [],
    attemptNumber: attempt,
    answer: { kind: 'choice', optionId: 'a' },
    outcome,
    score: attemptScore(outcome, hints, attempt),
    misconceptionTags: [],
    hintsUsed: hints,
    latencyMs: 0,
    evaluator: 'local',
    contentHash: 't',
    at: 0,
  });

  it('scores: correct 1 minus penalties, partial 0.5, incorrect 0', () => {
    expect(attemptScore('correct', 0, 1)).toBe(1);
    expect(attemptScore('correct', 1, 2)).toBeCloseTo(0.85);
    expect(attemptScore('correct', 9, 9)).toBe(0.6);
    expect(attemptScore('partial', 0, 1)).toBe(0.5);
    expect(attemptScore('incorrect', 0, 1)).toBe(0);
  });

  it('concept mastery = mean of best step scores; unattempted counts 0', () => {
    // reg.error is on regression.explore, regression.check and regression.code
    const m = conceptMastery([rec('regression.explore', 'incorrect'), rec('regression.explore', 'correct', 0, 2)], LESSONS);
    expect(m['reg.error']).toBeCloseTo(0.95 / 3);
    expect(m['tok.sampling']).toBe(0);
    expect(masteryBand(0.4)).toBe('Shaky');
    expect(masteryBand(0.6)).toBe('Getting it');
    expect(masteryBand(0.85)).toBe('Solid');
  });
});
