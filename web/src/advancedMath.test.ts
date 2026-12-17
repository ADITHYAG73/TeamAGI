import { describe, expect, it } from 'vitest';
import {
  attentionScores,
  attentionWeights,
  backpropChain,
  backpropLoss,
  backpropStep,
  blendNoise,
  blendValues,
  convolve2d,
  cosine,
  diffusionNoise,
  rankChunks,
  softmax,
  snapDirection,
  topK,
} from './advancedMath';

describe('backprop chain rule', () => {
  it('matches the hand-computed chain at x=2, w=0.5, y=1', () => {
    const b = backpropChain(0.5);
    expect(b.z).toBeCloseTo(1, 10);
    expect(b.a).toBeCloseTo(0.7310585786, 8);
    expect(b.loss).toBeCloseTo(0.0723294881, 8);
    expect(b.dLda).toBeCloseTo(-0.5378828428, 8);
    expect(b.dadz).toBeCloseTo(0.1966119332, 8);
    expect(b.dzdw).toBe(2);
    expect(b.dLdw).toBeCloseTo(-0.2115084, 6);
    // product of the three links
    expect(b.dLdw).toBeCloseTo(b.dLda * b.dadz * 2, 12);
  });

  it('one gradient step lowers the loss and moves w up when the gradient is negative', () => {
    const w = 0.5;
    const next = backpropStep(w, 0.5);
    expect(next).toBeGreaterThan(w);
    expect(next).toBeCloseTo(w - 0.5 * backpropChain(w).dLdw, 12);
    expect(backpropLoss(next)).toBeLessThan(backpropLoss(w));
  });

  it('loss curve is decreasing on [0, 1.5]', () => {
    for (let w = 0; w < 1.5; w += 0.25) {
      expect(backpropLoss(w + 0.25)).toBeLessThan(backpropLoss(w));
    }
  });
});

describe('embeddings & cosine', () => {
  it('cos(king, queen) ≈ 0.990 and cos(king, banana) ≈ −0.729', () => {
    expect(cosine([0.8, 0.6], [0.7, 0.7])).toBeCloseTo(0.98995, 4);
    expect(cosine([0.8, 0.6], [-0.9, 0.1])).toBeCloseTo(-0.72885, 4);
  });

  it('doubling a vector leaves cosine unchanged: cos(king, 2·king) = 1 and cos(king, 2·queen) = cos(king, queen)', () => {
    expect(cosine([0.8, 0.6], [1.6, 1.2])).toBeCloseTo(1, 10);
    expect(cosine([0.8, 0.6], [1.4, 1.4])).toBeCloseTo(cosine([0.8, 0.6], [0.7, 0.7]), 10);
  });

  it('zero vectors have cosine 0', () => {
    expect(cosine([0, 0], [1, 2])).toBe(0);
  });

  it('snapDirection snaps to 15° steps and clamps length', () => {
    const [x, y] = snapDirection([0.99, 0.06]);
    expect(Math.hypot(x, y)).toBeCloseTo(0.994, 2);
    expect(Math.atan2(y, x)).toBeCloseTo(0, 5); // snapped to 0°
    const [sx, sy] = snapDirection([0.73, 0.68]);
    expect(Math.atan2(sy, sx)).toBeCloseTo((45 * Math.PI) / 180, 5);
    const [cx, cy] = snapDirection([5, 5]);
    expect(Math.hypot(cx, cy)).toBeCloseTo(1.25, 3);
  });
});

describe('attention softmax', () => {
  it('q = [1, 0] gives scores 1.0, 0.0, 0.1 and weights 0.5636, 0.2073, 0.2291', () => {
    const keys = [
      [1, 0.2],
      [0, 1],
      [0.1, 0.9],
    ];
    expect(attentionScores([1, 0], keys)).toEqual([1, 0, 0.1]);
    const w = attentionWeights([1, 0], keys);
    expect(w[0]).toBeCloseTo(0.5636, 4);
    expect(w[1]).toBeCloseTo(0.2073, 4);
    expect(w[2]).toBeCloseTo(0.2291, 4);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('softmax is stable for large scores and keeps every weight positive', () => {
    const w = softmax([1000, 1000, 999]);
    expect(w.every((x) => x > 0)).toBe(true);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(w[0]).toBeCloseTo(w[1], 10);
    expect(w[0]).toBeGreaterThan(w[2]);
  });

  it('low temperature sharpens, high temperature evens out', () => {
    const scores = [1, 0, 0.1];
    const cold = softmax(scores, 0.1);
    const hot = softmax(scores, 3);
    expect(cold[0]).toBeGreaterThan(0.99);
    expect(hot[0]).toBeLessThan(0.45);
    expect(hot[0]).toBeGreaterThan(1 / 3);
  });

  it('blends value vectors by weight', () => {
    const out = blendValues([0.5, 0.5], [
      [1, 0],
      [0, 2],
    ]);
    expect(out).toEqual([0.5, 1]);
  });
});

describe('convolution (cross-correlation)', () => {
  const img = [
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
  ];

  it('diagonal kernel gives all −4 (matches the code lab)', () => {
    expect(convolve2d(img, [[1, 0], [0, -1]])).toEqual([
      [-4, -4],
      [-4, -4],
    ]);
  });

  it('vertical-edge kernel gives all −3 and blur gives the 2×2 patch averages', () => {
    expect(convolve2d(img, [[1, 0], [-1, 0]])).toEqual([
      [-3, -3],
      [-3, -3],
    ]);
    expect(convolve2d(img, [[0.25, 0.25], [0.25, 0.25]])).toEqual([
      [3, 4],
      [6, 7],
    ]);
  });

  it('output shape is (H−kh+1)×(W−kw+1)', () => {
    const out = convolve2d(img, [[1]]);
    expect(out).toHaveLength(3);
    expect(out[0]).toHaveLength(3);
    expect(convolve2d([[1, 1, 1, 1], [1, 1, 1, 1], [1, 1, 1, 1], [1, 1, 1, 1]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]])).toEqual([
      [3, 3],
      [3, 3],
    ]);
  });
});

describe('diffusion blend', () => {
  it('alpha = 1 is the clean value and alpha = 0 is pure noise', () => {
    expect(blendNoise(1, -0.4, 1)).toBeCloseTo(1, 10);
    expect(blendNoise(-1, 0.3, 0)).toBeCloseTo(0.3, 10);
  });

  it('alpha = 0.25 halves the signal and adds half the noise', () => {
    expect(blendNoise(1, 0, 0.25)).toBeCloseTo(0.5, 10);
    expect(blendNoise(-1, 0.5, 0.25)).toBeCloseTo(-0.5 + 0.5 * Math.sqrt(0.75), 10);
  });

  it('clamps to [−1, 1] and deterministic noise stays in range', () => {
    expect(blendNoise(1, 1, 0.5)).toBe(1);
    expect(blendNoise(-1, -1, 0.5)).toBe(-1);
    for (let i = 0; i < 64; i++) {
      const n = diffusionNoise(i);
      expect(n).toBeGreaterThanOrEqual(-1);
      expect(n).toBeLessThanOrEqual(1);
      expect(diffusionNoise(i)).toBe(n); // deterministic
    }
  });
});

describe('RAG retrieval', () => {
  const chunks = [
    [0.85, 0.6], // C1 reset via settings
    [0.8, 0.15], // C2 password length
    [-0.45, -0.75], // C3 refund
    [-0.8, 0.2], // C4 shipping
    [0.55, -0.15], // C5 change email
  ];

  it('ranks the password-reset chunk first for the password query, top-3 = C1, C2, C5', () => {
    const q = [0.78, 0.42];
    const ranked = rankChunks(q, chunks);
    expect(ranked.map((r) => r.index)).toEqual([0, 1, 4, 3, 2]);
    expect(ranked[0].score).toBeCloseTo(0.9927, 3);
    expect(topK(q, chunks, 3)).toEqual([0, 1, 4]);
  });

  it('a word-free paraphrase ("I forgot my login") still retrieves C1 first', () => {
    expect(topK([0.84, 0.42], chunks, 1)).toEqual([0]);
  });

  it('a refund query retrieves the refund chunk first', () => {
    expect(topK([-0.45, -0.75], chunks, 1)).toEqual([2]);
  });

  it('k larger than the number of chunks returns all indices', () => {
    const r = topK([1, 0], [[1, 0], [0, 1]], 5);
    expect(r).toEqual([0, 1]);
  });
});
