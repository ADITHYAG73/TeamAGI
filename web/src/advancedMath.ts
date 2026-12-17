// Pure math helpers behind the advanced-lesson interactive visuals (backprop, embeddings,
// attention, convolution, diffusion, RAG). Kept free of React so they can be unit-tested and
// so the visuals' numbers match the Python code labs exactly.

// ------------------------------------------------------------------ backpropagation

export function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

export interface BackpropChain {
  w: number;
  x: number;
  y: number;
  /** z = w·x */
  z: number;
  /** a = sigmoid(z) */
  a: number;
  /** L = (a − y)² */
  loss: number;
  /** dL/da = 2(a − y) */
  dLda: number;
  /** da/dz = a(1 − a) */
  dadz: number;
  /** dz/dw = x */
  dzdw: number;
  /** dL/dw = dL/da · da/dz · dz/dw */
  dLdw: number;
}

/** The chain x → z = w·x → a = σ(z) → L = (a − y)² with all local derivatives. */
export function backpropChain(w: number, x = 2, y = 1): BackpropChain {
  const z = w * x;
  const a = sigmoid(z);
  const loss = (a - y) ** 2;
  const dLda = 2 * (a - y);
  const dadz = a * (1 - a);
  const dzdw = x;
  return { w, x, y, z, a, loss, dLda, dadz, dzdw, dLdw: dLda * dadz * dzdw };
}

/** One gradient-descent step on w: w ← w − lr · dL/dw. */
export function backpropStep(w: number, lr: number, x = 2, y = 1): number {
  return w - lr * backpropChain(w, x, y).dLdw;
}

/** Loss as a function of w alone (for the L(w) curve). */
export function backpropLoss(w: number, x = 2, y = 1): number {
  return (sigmoid(w * x) - y) ** 2;
}

// ------------------------------------------------------------------ embeddings & similarity

export function dot(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) s += a[i] * b[i];
  return s;
}

export function norm(a: readonly number[]): number {
  return Math.sqrt(dot(a, a));
}

/** Cosine similarity: dot(a, b) / (‖a‖·‖b‖); 0 when either vector has zero length. */
export function cosine(a: readonly number[], b: readonly number[]): number {
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return 0;
  return dot(a, b) / (na * nb);
}

export function scaleVector(v: readonly number[], factor: number): [number, number] {
  return [v[0] * factor, v[1] * factor];
}

/** Snap an angle in radians to the nearest multiple of `stepRad`. */
export function snapAngle(angle: number, stepRad: number): number {
  return Math.round(angle / stepRad) * stepRad;
}

/** Snap a 2-D vector to the nearest 15° direction, keeping its length clamped to [minLen, maxLen]. */
export function snapDirection(v: readonly [number, number], minLen = 0.3, maxLen = 1.25, stepDeg = 15): [number, number] {
  const len = Math.min(maxLen, Math.max(minLen, Math.hypot(v[0], v[1])));
  const step = (stepDeg * Math.PI) / 180;
  const a = snapAngle(Math.atan2(v[1], v[0]), step);
  return [round3(len * Math.cos(a)), round3(len * Math.sin(a))];
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

// ------------------------------------------------------------------ attention

/** Numerically stable softmax with optional temperature: exp((s − max)/T) / Σ. */
export function softmax(scores: readonly number[], temperature = 1): number[] {
  const t = Math.max(1e-6, temperature);
  const m = Math.max(...scores);
  const exps = scores.map((s) => Math.exp((s - m) / t));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / total);
}

/** Raw attention scores: q · k for each key. */
export function attentionScores(q: readonly number[], keys: readonly (readonly number[])[]): number[] {
  return keys.map((k) => dot(q, k));
}

/** Attention weights: softmax(q · k / temperature). */
export function attentionWeights(q: readonly number[], keys: readonly (readonly number[])[], temperature = 1): number[] {
  return softmax(attentionScores(q, keys), temperature);
}

/** Weighted blend of value vectors: Σ wᵢ · vᵢ. */
export function blendValues(weights: readonly number[], values: readonly (readonly number[])[]): number[] {
  const dim = values[0]?.length ?? 0;
  const out = new Array<number>(dim).fill(0);
  for (let i = 0; i < values.length; i++) {
    for (let d = 0; d < dim; d++) out[d] += weights[i] * values[i][d];
  }
  return out;
}

// ------------------------------------------------------------------ convolution

/**
 * 2-D "convolution" as deep learning uses it — cross-correlation (no kernel flip):
 * out[i][j] = Σ image[i+di][j+dj] · kernel[di][dj], valid positions only.
 * Output shape: (H − kh + 1) × (W − kw + 1).
 */
export function convolve2d(image: readonly (readonly number[])[], kernel: readonly (readonly number[])[]): number[][] {
  const kh = kernel.length;
  const kw = kernel[0]?.length ?? 0;
  const h = image.length;
  const w = image[0]?.length ?? 0;
  const out: number[][] = [];
  for (let i = 0; i <= h - kh; i++) {
    const row: number[] = [];
    for (let j = 0; j <= w - kw; j++) {
      let total = 0;
      for (let di = 0; di < kh; di++) for (let dj = 0; dj < kw; dj++) total += image[i + di][j + dj] * kernel[di][dj];
      row.push(total);
    }
    out.push(row);
  }
  return out;
}

// ------------------------------------------------------------------ diffusion

/** Forward diffusion mix: x_t = √α · x₀ + √(1 − α) · ε, clamped to [−1, 1]. */
export function blendNoise(x0: number, eps: number, alpha: number): number {
  const a = Math.min(1, Math.max(0, alpha));
  const v = Math.sqrt(a) * x0 + Math.sqrt(1 - a) * eps;
  return Math.min(1, Math.max(-1, v));
}

/** Deterministic pseudo-noise in [−1, 1] for cell index i (same every render / session). */
export function diffusionNoise(i: number): number {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  const f = x - Math.floor(x);
  return f * 2 - 1;
}

// ------------------------------------------------------------------ RAG retrieval

export interface RankedChunk {
  index: number;
  score: number;
}

/** Rank chunk vectors by cosine similarity to the query vector, highest first (ties keep order). */
export function rankChunks(query: readonly number[], chunks: readonly (readonly number[])[]): RankedChunk[] {
  return chunks
    .map((c, index) => ({ index, score: cosine(query, c) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

/** Indices of the top-k highest-cosine chunks, in descending-score order. */
export function topK(query: readonly number[], chunks: readonly (readonly number[])[], k: number): number[] {
  return rankChunks(query, chunks)
    .slice(0, Math.max(0, Math.floor(k)))
    .map((r) => r.index);
}
