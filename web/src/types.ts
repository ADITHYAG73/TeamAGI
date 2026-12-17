// Shared types for the TeamAGI web client.
// Content is data only (no functions/JSX); evaluation logic lives in evaluator.ts.

export const LESSON_IDS = [
  'regression',
  'classification',
  'neuron',
  'training',
  'next-token',
  'backprop',
  'embeddings',
  'attention',
  'convolution',
  'diffusion',
  'rag',
] as const;
export type LessonId = (typeof LESSON_IDS)[number];

export const MISCONCEPTION_TAGS = [
  'REG_SLOPE_INTERCEPT_SWAP',
  'REG_BEST_FIT_MUST_TOUCH_ALL',
  'REG_CONFIDENT_EXTRAPOLATION',
  'CLS_PERFECT_SEPARATION',
  'CLS_LABEL_AS_FEATURE',
  'CLS_BOUNDARY_SIDE_FLIPPED',
  'CLS_CONFIDENT_ON_BORDERLINE',
  'NEURON_BIAS_AS_WEIGHT',
  'NEURON_ACTIVATION_COSMETIC',
  'NEURON_SIGN_IGNORED',
  'TRAIN_LR_ALWAYS_FASTER',
  'TRAIN_LOSS_IS_ACCURACY',
  'TRAIN_GRADIENT_IS_THE_ANSWER',
  'TOK_HAS_A_PLAN',
  'TOK_ALWAYS_ARGMAX',
  'TOK_UNDERSTANDS_MEANING',
  // backprop
  'BACKPROP_UNIFORM_BLAME',
  'BACKPROP_LAST_LAYER_ONLY',
  'BACKPROP_BRUTE_FORCE',
  'BACKPROP_GRADIENT_SIGN',
  'BACKPROP_SKIP_CHAIN',
  'BACKPROP_NO_NONLINEARITY',
  // embeddings
  'EMB_LENGTH_MEANS_SIMILAR',
  'EMB_SINGLE_NUMBER',
  'EMB_IGNORE_DIRECTION',
  'EMB_AXES_MEANING',
  'EMB_ANALOGY_IS_UNDERSTANDING',
  // attention
  'ATT_ONLY_PREVIOUS',
  'ATT_POSITION_ONLY',
  'ATT_EQUAL_WEIGHT',
  'ATT_WEIGHTS_NOT_PROBABILITIES',
  'ATT_QKV_SAME',
  'ATT_QKV_CONFUSED',
  // convolution
  'CV_PIXELS_HAVE_LABELS',
  'CV_SINGLE_PIXEL',
  'CV_FILTER_SUM_ONLY',
  'CV_FILTER_AVERAGE',
  'CV_IGNORE_NEGATIVE_WEIGHTS',
  'CV_NO_WEIGHT_SHARING',
  'CV_FILTER_WHOLE_IMAGE',
  // diffusion
  'DIFF_ONE_SHOT',
  'DIFF_MEMORIZE_COPY',
  'DIFF_SHARPEN_NOISE',
  'DIFF_NEEDS_ORIGINAL',
  'DIFF_REVERSE_ADDS_NOISE',
  'DIFF_SMALLER_MODEL',
  'DIFF_NO_NOISY_TRAINING',
  // retrieval & RAG
  'RAG_KEYWORD_SEARCH',
  'RAG_MODEL_READS_ALL',
  'RAG_TOP1_ALWAYS_ENOUGH',
] as const;
export type MisconceptionTag = (typeof MISCONCEPTION_TAGS)[number];

export function isMisconceptionTag(v: unknown): v is MisconceptionTag {
  return typeof v === 'string' && (MISCONCEPTION_TAGS as readonly string[]).includes(v);
}

export type ConceptId =
  | 'reg.fit'
  | 'reg.error'
  | 'cls.boundary'
  | 'cls.probability'
  | 'neuron.weights'
  | 'neuron.activation'
  | 'train.gradient'
  | 'train.lr'
  | 'tok.distribution'
  | 'tok.sampling'
  | 'nn.chain'
  | 'nn.nonlinear'
  | 'emb.vector'
  | 'emb.cosine'
  | 'att.weights'
  | 'att.context'
  | 'cv.filter'
  | 'cv.feature'
  | 'diff.noise'
  | 'diff.reverse'
  | 'rag.embed'
  | 'rag.retrieve'
  | 'rag.ground';

export interface Day {
  day: number;
  tempC: number;
  price: number;
  cups: number;
  soldOut: boolean;
}

// ---------- Answers ----------

export type AnswerPayload =
  | { kind: 'choice'; optionId: string }
  | { kind: 'line'; slope: number; intercept: number }
  | { kind: 'boundary'; slope: number; intercept: number }
  | { kind: 'weights'; wTemp: number; wPrice: number; bias: number }
  | { kind: 'training'; lrsTried: number[]; bestLoss: number; diverged: boolean; steps: number }
  | { kind: 'tokens'; tokens: string[]; temperatures: number[] }
  | { kind: 'free_text'; text: string };

export type AnswerKind = AnswerPayload['kind'];

// ---------- Content ----------

export interface Option {
  id: string;
  label: string;
  /** Misconception fired when this (wrong) option is chosen. */
  tag?: MisconceptionTag;
  /** Short authored reply shown when this option is picked. */
  reply: string;
}

export type Visual =
  | { type: 'cups_probe'; probeTemp: number }
  | { type: 'boundary_day'; newDay: { tempC: number; price: number } }
  | { type: 'neuron_stack' }
  | { type: 'loss_compare' }
  | { type: 'token_prompt'; context: string[] }
  | { type: 'question_bars'; context: string; bars: { token: string; p: number }[] }
  | { type: 'backprop_chain' }
  | { type: 'embed_plane' }
  | { type: 'attention_dial' }
  | { type: 'conv_window' }
  | { type: 'diffusion_grid' }
  | { type: 'rag_map' };

export interface CodeTest {
  name: string;
  /** Python statements (e.g. `assert ...`) run after the learner's code. */
  code: string;
}

export interface CodeInteraction {
  type: 'code';
  language: 'python';
  pseudocode: string[];
  starter: string;
  tests: CodeTest[];
  solution: string;
}

export type Interaction =
  | { type: 'pick_one'; options: Option[]; visual?: Visual }
  | { type: 'tap_to_predict'; options: Option[]; visual: Visual }
  | { type: 'plot_line'; initial: { slope: number; intercept: number } }
  | { type: 'plot_boundary'; initial: { slope: number; intercept: number } }
  | { type: 'neuron'; initial: { wTemp: number; wPrice: number; bias: number } }
  | { type: 'train'; lrChoices: number[]; maxSteps: number }
  | { type: 'token_reveal'; context: string[]; temperatures: number[] }
  | { type: 'explain'; placeholder: string; visual?: Visual; maxChars: number }
  | CodeInteraction;

export interface KeywordRule {
  tag: MisconceptionTag;
  /** Regex source (case-insensitive). */
  pattern: string;
  /** Optional regex whose match is quoted back as evidence. */
  quote?: string;
  /** Verdict this misconception forces (mirrors the server's boundary rulings). Default 'partial'. */
  verdict?: 'partial' | 'incorrect';
}

export type Rubric =
  | { type: 'choice'; correct: string }
  | { type: 'mse_below'; threshold: number }
  | { type: 'accuracy_at_least'; min: number }
  | { type: 'train_loss_below'; threshold: number }
  | { type: 'tokens'; minTokens: number; minTemperatures: number }
  | { type: 'tests' }
  | {
      type: 'keywords';
      /** If present, the answer must make a yes/no call. */
      call?: { yes: string[]; no: string[]; expect: 'yes' | 'no' };
      /** Required reasoning components; each is an any-of list of regex sources. All must hit for 'correct'. */
      components: string[][];
      rules: KeywordRule[];
      minWords: number;
    };

export type StepKind = 'hook' | 'explore' | 'check' | 'explain' | 'code';

export interface StepFeedback {
  correct: string;
  partial: string;
  incorrect: string;
  /** Verdict headline overrides, e.g. "Right call, wrong reason". */
  labels?: Partial<Record<Outcome, string>>;
}

export interface Step {
  id: string;
  kind: StepKind;
  title: string;
  prompt: string;
  conceptIds: ConceptId[];
  interaction: Interaction;
  rubric: Rubric;
  hints: string[];
  misconceptions: MisconceptionTag[];
  feedback: StepFeedback;
  /** Explain steps call the Coach. */
  coach: boolean;
}

/**
 * Optional "Try a harder one" challenge after a lesson. Same shape as a Step (pick_one + choice
 * rubric, per-option reply, hints) so the existing local evaluator grades it unchanged — plus a
 * short explanation. Stretches are never sent to the Coach and never gate lesson completion.
 */
export type StretchQuestion = Step & { explanation: string };

export interface Lesson {
  id: LessonId;
  number: number;
  title: string;
  concept: string;
  summary: string;
  /** Four steps: hook, explore, check/explain, code. */
  steps: Step[];
  aha: string;
  stretch?: StretchQuestion;
}

// ---------- Tracks & units ----------

export type TrackId = 'classical-ml' | 'deep-learning' | 'nlp' | 'computer-vision';

export interface Unit {
  id: string;
  title: string;
  description: string;
  lessonIds: LessonId[];
}

export interface Track {
  id: TrackId;
  title: string;
  tagline: string;
  description: string;
  /** Simple icon key (e.g. 'regression', 'network', 'language', 'vision'). */
  icon: string;
  /** Accent colour token or hex (e.g. 'amber', 'violet', 'blue', 'teal'). */
  accent: string;
  units: Unit[];
}

// ---------- Evaluation & learner model ----------

export type Outcome = 'correct' | 'partial' | 'incorrect';

export interface EvalResult {
  outcome: Outcome;
  score: number;
  tags: MisconceptionTag[];
  message: string;
  label: string;
  evidenceQuote?: string;
  /** Live metric for explore steps (e.g. "Error 14.2"). */
  metric?: string;
}

export interface AttemptRecord {
  id: string;
  learnerId: string;
  lessonId: LessonId;
  stepId: string;
  conceptIds: ConceptId[];
  attemptNumber: number;
  answer: AnswerPayload;
  outcome: Outcome;
  score: number;
  misconceptionTags: MisconceptionTag[];
  hintsUsed: number;
  latencyMs: number;
  evaluator: 'local' | 'llm' | 'fallback';
  contentHash: string;
  at: number;
}

// ---------- Coach API contract (docs/ARCHITECTURE.md §3.4) ----------

export type Verdict = 'correct' | 'partially_correct' | 'incorrect' | 'unclear';
/** Server contract: continue | retry | remediate | challenge. Older aliases tolerated by the parser. */
export type NextAction = 'continue' | 'retry' | 'remediate' | 'challenge';
/** Server sources are live | cache | cache_fallback | stub; local_fallback is client-only (offline/error). */
export type FeedbackSource = 'live' | 'cache' | 'cache_fallback' | 'stub' | 'local_fallback';

export interface FeedbackRequest {
  contract_version: '1';
  lesson_id: LessonId;
  step_id: string;
  answer: { kind: 'free_text'; text: string };
  learner_context: {
    recent_misconceptions: MisconceptionTag[];
    mastery: Record<string, number>;
    attempt_number: number;
    hint_used: boolean;
  };
}

export interface FeedbackResponse {
  contract_version: string;
  verdict: Verdict;
  feedback_text: string;
  detected_misconception: {
    tag: MisconceptionTag | 'other';
    confidence: number;
    evidence_quote: string;
  } | null;
  next_step: { action: NextAction; step_id: string | null; reason: string } | null;
  confidence?: number;
  source: FeedbackSource;
  provider?: string;
  model?: string;
  latency_ms?: number;
  degraded: boolean;
}

export type CoachState =
  | { status: 'idle' }
  | { status: 'loading'; slow: boolean }
  | { status: 'done'; response: FeedbackResponse }
  | { status: 'fallback'; response: FeedbackResponse; reason: 'offline' | 'timeout' | 'error' | 'rate_limited' };

// ---------- Session ----------

export interface StepDraft {
  answer: AnswerPayload | null;
}

export interface Session {
  lessonId: LessonId;
  stepIndex: number;
  phase: 'answering' | 'feedback' | 'complete';
  attempt: number;
  hintsUsed: number;
  answer: AnswerPayload | null;
  result: EvalResult | null;
  /** Last explore answers per step id, used to carry the learner's own model forward. */
  carried: Record<string, AnswerPayload>;
}

export interface Progress {
  learnerId: string;
  welcomeSeen: boolean;
  completed: LessonId[];
  session: Session | null;
  /** The learner's own models (explore answers), carried across lessons. */
  carried?: Record<string, AnswerPayload>;
}
