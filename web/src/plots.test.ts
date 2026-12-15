import { describe, expect, it } from 'vitest';
import { DAYS, DAY_11 } from './content';
import { boundaryCorrect, boundaryProbability } from './math';
import { day11Probability } from './plots';

describe('L2 day 11 label', () => {
  it('day 11 is 26 °C at $2.50, the same point as day 6 (which sold out)', () => {
    const day6 = DAYS.find((d) => d.day === 6)!;
    expect(DAY_11).toEqual({ tempC: day6.tempC, price: day6.price });
    expect(DAY_11).toEqual({ tempC: 26, price: 2.5 });
    expect(day6.soldOut).toBe(true);
  });

  it('labels the probability at $2.50, not $3.00 (matters for a tilted boundary)', () => {
    // Tilted boundary that scores 9/10: temp = 3.5·price + 13.4.
    expect(boundaryCorrect(3.5, 13.4, DAYS)).toBe(9);
    const p = day11Probability(3.5, 13.4);
    // margin = 26 − (3.5·2.5 + 13.4) = 3.85 °C → σ(3.85/4) ≈ 0.724 → label "72%".
    expect(p).toBeCloseTo(1 / (1 + Math.exp(-3.85 / 4)), 10);
    expect(Math.round(p * 100)).toBe(72);
    // The old bug evaluated (26 °C, $3.00): margin 2.1 → 63%. Guard against regressions.
    expect(Math.round(boundaryProbability({ tempC: 26, price: 3 }, 3.5, 13.4) * 100)).toBe(63);
    expect(p).toBe(boundaryProbability(DAY_11, 3.5, 13.4));
  });

  it('a flat boundary below 26 °C puts day 11 on the sold-out side with < certainty', () => {
    const p = day11Probability(0, 23.5);
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThan(0.95);
    expect(day11Probability(0, 28)).toBeLessThan(0.5);
  });
});
