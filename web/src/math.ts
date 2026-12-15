// Pure, deterministic math behind every lesson. No DOM, no I/O.
import type { AttemptRecord, ConceptId, Day, Lesson } from './types';

// ---------------------------------------------------------------- utils

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const snap = (v: number, step: number) => Math.round(v / step) * step;
export const round = (v: number, dp = 2) => {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
};
export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// ---------------------------------------------------------------- L1 regression

/** Mean squared error of cups ≈ slope·temp + intercept. */
export function lineMse(slope: number, intercept: number, days: Day[]): number {
  return mean(days.map((d) => (slope * d.tempC + intercept - d.cups) ** 2));
}

export function residuals(slope: number, intercept: number, days: Day[]): number[] {
  return days.map((d) => d.cups - (slope * d.tempC + intercept));
}

/** Ordinary least squares fit (closed form). */
export function fitLine(days: Day[]): { slope: number; intercept: number; mse: number } {
  const mx = mean(days.map((d) => d.tempC));
  const my = mean(days.map((d) => d.cups));
  let sxy = 0;
  let sxx = 0;
  for (const d of days) {
    sxy += (d.tempC - mx) * (d.cups - my);
    sxx += (d.tempC - mx) ** 2;
  }
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  return { slope, intercept, mse: lineMse(slope, intercept, days) };
}

/** Slope/intercept from two points (used by the two drag handles). */
export function lineFromPoints(x1: number, y1: number, x2: number, y2: number) {
  const slope = (y2 - y1) / (x2 - x1);
  return { slope, intercept: y1 - slope * x1 };
}

// ---------------------------------------------------------------- L2 boundary
// Plot: x = price, y = temperature. Boundary: temp = slope·price + intercept.
// Above the line (hotter than the boundary for that price) ⇒ predicted "sold out".

export function boundaryMargin(d: { tempC: number; price: number }, slope: number, intercept: number) {
  return d.tempC - (slope * d.price + intercept);
}

export function boundaryPredicts(d: { tempC: number; price: number }, slope: number, intercept: number) {
  return boundaryMargin(d, slope, intercept) > 0;
}

export function boundaryCorrect(slope: number, intercept: number, days: Day[]): number {
  return days.filter((d) => boundaryPredicts(d, slope, intercept) === d.soldOut).length;
}

/** A classifier's output is a probability: logistic of the signed distance (°C). */
export function boundaryProbability(d: { tempC: number; price: number }, slope: number, intercept: number, scaleC = 4) {
  return sigmoid(boundaryMargin(d, slope, intercept) / scaleC);
}

/** Brute-force the best a single straight boundary can do on the data. */
export function bestLinearAccuracy(days: Day[]): number {
  let best = 0;
  for (let slope = -10; slope <= 10; slope += 0.25) {
    for (let intercept = -30; intercept <= 50; intercept += 0.25) {
      best = Math.max(best, boundaryCorrect(slope, intercept, days));
    }
  }
  return best;
}

// ---------------------------------------------------------------- L3 neuron

export interface Weights {
  wTemp: number;
  wPrice: number;
  bias: number;
}

export function neuronZ(w: Weights, d: { tempC: number; price: number }) {
  return w.wTemp * d.tempC + w.wPrice * d.price + w.bias;
}

export function neuronCorrect(w: Weights, days: Day[]): number {
  return days.filter((d) => neuronZ(w, d) > 0 === d.soldOut).length;
}

/** Two stacked neurons combined with AND (both must fire). */
export function stackCorrect(neurons: Weights[], days: Day[]): number {
  return days.filter((d) => neurons.every((n) => neuronZ(n, d) > 0) === d.soldOut).length;
}

// ---------------------------------------------------------------- geometry

export type Pt = [number, number];

/** Clip a convex polygon to the half-plane a·x + b·y + c ≥ 0 (Sutherland–Hodgman). */
export function clipHalfPlane(poly: Pt[], a: number, b: number, c: number): Pt[] {
  const out: Pt[] = [];
  const f = (p: Pt) => a * p[0] + b * p[1] + c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = f(p);
    const fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

/** Segment of the line a·x + b·y + c = 0 inside the rectangle, or null. */
export function lineInRect(a: number, b: number, c: number, x0: number, x1: number, y0: number, y1: number): [Pt, Pt] | null {
  const pts: Pt[] = [];
  const push = (p: Pt) => {
    if (p[0] >= x0 - 1e-9 && p[0] <= x1 + 1e-9 && p[1] >= y0 - 1e-9 && p[1] <= y1 + 1e-9) {
      if (!pts.some((q) => Math.abs(q[0] - p[0]) < 1e-9 && Math.abs(q[1] - p[1]) < 1e-9)) pts.push(p);
    }
  };
  if (Math.abs(b) > 1e-12) {
    push([x0, -(a * x0 + c) / b]);
    push([x1, -(a * x1 + c) / b]);
  }
  if (Math.abs(a) > 1e-12) {
    push([-(b * y0 + c) / a, y0]);
    push([-(b * y1 + c) / a, y1]);
  }
  return pts.length >= 2 ? [pts[0], pts[1]] : null;
}

// ---------------------------------------------------------------- L4 training
// Gradient descent on the Lesson 1 line, with temperature centred and scaled:
//   cups ≈ w·x + b, x = (temp − 25)/5. Loss = mean squared error.
// Scaling keeps the loss bowl round, so the learning rate alone decides whether
// steps converge (lr < ~1) or overshoot and explode (lr > ~1.05).

export const TRAIN_CENTER = 25;
export const TRAIN_SCALE = 5;
export interface TrainPoint {
  w: number;
  b: number;
  loss: number;
}

const tx = (t: number) => (t - TRAIN_CENTER) / TRAIN_SCALE;

export function trainLoss(w: number, b: number, days: Day[]): number {
  return mean(days.map((d) => (w * tx(d.tempC) + b - d.cups) ** 2));
}

export function trainGrad(w: number, b: number, days: Day[]): [number, number] {
  let gw = 0;
  let gb = 0;
  for (const d of days) {
    const e = w * tx(d.tempC) + b - d.cups;
    gw += 2 * e * tx(d.tempC);
    gb += 2 * e;
  }
  return [gw / days.length, gb / days.length];
}

export function gdStep(p: TrainPoint, lr: number, days: Day[]): TrainPoint {
  const [gw, gb] = trainGrad(p.w, p.b, days);
  const w = p.w - lr * gw;
  const b = p.b - lr * gb;
  return { w, b, loss: trainLoss(w, b, days) };
}

export function runGd(start: { w: number; b: number }, lr: number, steps: number, days: Day[]): TrainPoint[] {
  const path: TrainPoint[] = [{ ...start, loss: trainLoss(start.w, start.b, days) }];
  for (let i = 0; i < steps; i++) {
    const next = gdStep(path[path.length - 1], lr, days);
    path.push(next);
    if (!Number.isFinite(next.loss) || next.loss > 1e12) break;
  }
  return path;
}

export const DIVERGE_LOSS = 1e5;
export const isDiverged = (loss: number) => !Number.isFinite(loss) || loss > DIVERGE_LOSS;

/** Convert training params back to the Lesson 1 line (cups per °C). */
export function trainToLine(w: number, b: number) {
  const slope = w / TRAIN_SCALE;
  return { slope, intercept: b - slope * TRAIN_CENTER };
}

// ---------------------------------------------------------------- L5 tiny language model

export type Distribution = { token: string; p: number }[];

export function lemonadeSentences(days: Day[]): string[] {
  return days.map((d) => {
    const feel = d.tempC < 21 ? 'cool' : d.tempC < 26 ? 'warm' : 'hot';
    const pricey = d.price >= 4 ? ' but the price was high' : '';
    // Day 8 is written "ran out" so the vocabulary has a second way to say sold out.
    const outcome = d.soldOut ? (d.day === 8 ? 'so we ran out' : 'so we sold out') : 'so we did not sell out';
    return `it was ${feel}${pricey} ${outcome} .`;
  });
}

export interface TinyLm {
  vocab: string[];
  counts: Map<string, Map<string, number>>; // context key → next-token counts
}

const ORDER_WEIGHTS = [0.05, 0.1, 0.25, 0.6]; // unigram, 1-, 2-, 3-token contexts

export function buildTinyLm(sentences: string[]): TinyLm {
  const counts = new Map<string, Map<string, number>>();
  const vocab = new Set<string>();
  const bump = (key: string, tok: string) => {
    let m = counts.get(key);
    if (!m) counts.set(key, (m = new Map()));
    m.set(tok, (m.get(tok) ?? 0) + 1);
  };
  for (const s of sentences) {
    const toks = s.split(/\s+/).filter(Boolean);
    toks.forEach((t, i) => {
      vocab.add(t);
      for (let n = 0; n <= 3; n++) {
        if (i - n < 0) break;
        bump(n + '|' + toks.slice(i - n, i).join(' '), t);
      }
    });
  }
  return { vocab: [...vocab].sort(), counts };
}

/** Interpolated n-gram: P(next | last ≤3 tokens). Deterministic, sums to 1, sorted desc. */
export function nextTokenDistribution(lm: TinyLm, context: string[]): Distribution {
  const probs = new Map<string, number>();
  let wsum = 0;
  for (let n = 0; n <= 3; n++) {
    if (n > context.length) break;
    const m = lm.counts.get(n + '|' + context.slice(context.length - n).join(' '));
    if (!m) continue;
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    const w = ORDER_WEIGHTS[n];
    wsum += w;
    for (const [tok, c] of m) probs.set(tok, (probs.get(tok) ?? 0) + (w * c) / total);
  }
  const dist = [...probs.entries()].map(([token, p]) => ({ token, p: p / wsum }));
  dist.sort((a, b) => b.p - a.p || a.token.localeCompare(b.token));
  return dist;
}

/** Temperature scaling: p_i ∝ p_i^(1/T). T → 0 is argmax; T = 1 unchanged; T > 1 flatter. */
export function applyTemperature(dist: Distribution, t: number): Distribution {
  if (dist.length === 0) return dist;
  if (t <= 0.01) return dist.map((d, i) => ({ token: d.token, p: i === 0 ? 1 : 0 }));
  const logits = dist.map((d) => Math.log(Math.max(d.p, 1e-12)) / t);
  const mx = Math.max(...logits);
  const ex = logits.map((l) => Math.exp(l - mx));
  const z = ex.reduce((a, b) => a + b, 0);
  return dist.map((d, i) => ({ token: d.token, p: ex[i] / z }));
}

/** Small seeded PRNG so "random" generations are reproducible. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleToken(dist: Distribution, r: number): string {
  let acc = 0;
  for (const d of dist) {
    acc += d.p;
    if (r < acc) return d.token;
  }
  return dist[dist.length - 1].token;
}

export function generate(lm: TinyLm, context: string[], t: number, seed: number, maxTokens = 14): string[] {
  const rng = mulberry32(seed);
  const out = [...context];
  for (let i = 0; i < maxTokens; i++) {
    const tok = sampleToken(applyTemperature(nextTokenDistribution(lm, out), t), rng());
    out.push(tok);
    if (tok === '.') break;
  }
  return out.slice(context.length);
}

// ---------------------------------------------------------------- mastery

export const HINT_PENALTY = 0.1;
export const RETRY_PENALTY = 0.05;

/** Score for one attempt: correct 1.0 minus small hint/retry penalties; partial 0.5; incorrect 0. */
export function attemptScore(outcome: 'correct' | 'partial' | 'incorrect', hintsUsed: number, attemptNumber: number) {
  if (outcome === 'incorrect') return 0;
  if (outcome === 'partial') return 0.5;
  return clamp(1 - HINT_PENALTY * hintsUsed - RETRY_PENALTY * Math.max(0, attemptNumber - 1), 0.6, 1);
}

/** Best score per step id. */
export function stepScores(attempts: AttemptRecord[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const a of attempts) m.set(a.stepId, Math.max(m.get(a.stepId) ?? 0, a.score));
  return m;
}

/**
 * conceptMastery = mean(best step score) over steps tagged with the concept (unattempted = 0).
 * Optional stretch challenges are included only when attempted, so skipping one never lowers
 * mastery, while a recorded stretch attempt does count toward its concepts.
 */
export function conceptMastery(attempts: AttemptRecord[], lessons: Lesson[]): Record<ConceptId, number> {
  const best = stepScores(attempts);
  const sums = new Map<ConceptId, { s: number; n: number }>();
  for (const l of lessons) {
    for (const st of l.steps) {
      for (const c of st.conceptIds) {
        const e = sums.get(c) ?? { s: 0, n: 0 };
        e.s += best.get(st.id) ?? 0;
        e.n += 1;
        sums.set(c, e);
      }
    }
    if (l.stretch) {
      const sc = best.get(l.stretch.id);
      if (sc !== undefined) {
        for (const c of l.stretch.conceptIds) {
          const e = sums.get(c) ?? { s: 0, n: 0 };
          e.s += sc;
          e.n += 1;
          sums.set(c, e);
        }
      }
    }
  }
  const out = {} as Record<ConceptId, number>;
  for (const [c, { s, n }] of sums) out[c] = n ? s / n : 0;
  return out;
}

export type MasteryBand = 'Shaky' | 'Getting it' | 'Solid';
export function masteryBand(m: number): MasteryBand {
  return m >= 0.8 ? 'Solid' : m >= 0.5 ? 'Getting it' : 'Shaky';
}

/** Bucket mastery to quarters before it leaves the device. */
export const bucketMastery = (m: number) => Math.round(clamp(m, 0, 1) * 4) / 4;
