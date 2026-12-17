// Content pack: the lemonade-10 dataset and the eleven-lesson modular curriculum.
// Data only — no functions, no JSX. Evaluation lives in evaluator.ts.
import type { Day, Lesson, LessonId, MisconceptionTag } from './types';

export const CONTENT_VERSION = 'tracks-v2';

/** lemonade-10 — the same ten days in every lesson. Day 7 is the deliberate outlier. */
export const DAYS: Day[] = [
  { day: 1, tempC: 18, price: 2.0, cups: 12, soldOut: false },
  { day: 2, tempC: 20, price: 2.0, cups: 15, soldOut: false },
  { day: 3, tempC: 22, price: 2.5, cups: 18, soldOut: false },
  { day: 4, tempC: 23, price: 2.0, cups: 20, soldOut: false },
  { day: 5, tempC: 24, price: 3.0, cups: 26, soldOut: true },
  { day: 6, tempC: 26, price: 2.5, cups: 30, soldOut: true },
  { day: 7, tempC: 27, price: 4.0, cups: 22, soldOut: false },
  { day: 8, tempC: 29, price: 3.0, cups: 38, soldOut: true },
  { day: 9, tempC: 31, price: 3.5, cups: 44, soldOut: true },
  { day: 10, tempC: 33, price: 3.0, cups: 49, soldOut: true },
];

/** The new, unseen day used across L2 and L3. */
export const DAY_11 = { tempC: 26, price: 2.5 };

/** Plot domains shared by every lesson (same canvas, same colours). */
export const DOMAINS = {
  cups: { x: [15, 36] as [number, number], y: [0, 56] as [number, number] },
  plane: { x: [1.5, 4.5] as [number, number], y: [16, 35] as [number, number] },
};

/** Two stacked neurons (AND) that separate all ten days — L3 Check visual. */
export const STACK_TWO = [
  { wTemp: 1, wPrice: 0, bias: -23.5 }, // hot enough
  { wTemp: 1, wPrice: -3.5, bias: -13.4 }, // hot enough for the price
];

/**
 * Authored fallback feedback per misconception. Used when the Coach is offline,
 * slow or erroring. `quoted` is used when the learner's own words can be quoted.
 */
export const FALLBACK_FEEDBACK: Record<MisconceptionTag, { text: string; quoted?: string }> = {
  REG_SLOPE_INTERCEPT_SWAP: {
    text: 'Swap those two: the slope is how steep the line is — extra cups per extra degree. The intercept is where the line crosses 0 °C. Drag one handle and watch which number moves.',
  },
  REG_BEST_FIT_MUST_TOUCH_ALL: {
    text: 'Real days are noisy — day 7 had a $4 price the line knows nothing about. "Best" means the smallest total error across all ten days, not zero error on each one.',
  },
  REG_CONFIDENT_EXTRAPOLATION: {
    text: 'The line was only fit between 18 and 33 °C. Far outside that range it is a guess dressed up as a number. Treat predictions beyond the data as shaky, not exact.',
  },
  CLS_PERFECT_SEPARATION: {
    text: "You're treating the line as a perfect wall. It isn't: Day 7 (27 °C, $4.00) was hot but didn't sell out. A boundary is the best compromise, not a perfect split — that's why the model gives a probability instead of a promise.",
  },
  CLS_LABEL_AS_FEATURE: {
    text: 'Careful: "sold out" is what we\'re trying to predict, so it can\'t be the reason. The model only sees temperature and price. Use those: 26 °C at $2.50 lands just above the line, on the hotter, sold-out side.',
    quoted: 'You said "{quote}" — but "sold out" is what we\'re predicting, so it can\'t be the reason. The model only sees temperature and price: 26 °C at $2.50 lands just above the line, on the hotter side.',
  },
  CLS_BOUNDARY_SIDE_FLIPPED: {
    text: 'You got the call right, but your reason is backwards: you said 26 is above the line — above the line means hotter, not colder. Hot day, big batch. Your instinct about the line was right; just flip which side is which.',
    quoted:
      'You got the call right, but your reason is backwards: you said "{quote}" — above the line means hotter, not colder. Hot day, big batch. Your instinct about the line was right; just flip which side is which.',
  },
  CLS_CONFIDENT_ON_BORDERLINE: {
    text: "Right side of the line, but that's too sure. 26 °C sits just past the boundary, so the model gives a probability, not a promise. Close to the line means low confidence; the farther a day is from the line, the surer the call.",
    quoted: 'Right side of the line, but "{quote}" is too sure. 26 °C sits just past the boundary, so the model gives a probability, not a promise. The farther from the line, the surer the call.',
  },
  NEURON_BIAS_AS_WEIGHT: {
    text: 'The bias is not multiplied by any input — it is added on its own. Weights tilt the boundary; the bias slides it. Move only the bias and watch the line shift without turning.',
  },
  NEURON_ACTIVATION_COSMETIC: {
    text: 'Without the activation, stacking neurons just adds straight lines — and a sum of straight lines is still one straight line. The squashing step is what lets two neurons bend the boundary.',
  },
  NEURON_SIGN_IGNORED: {
    text: 'Watch the sign: a negative weight on price means a higher price pushes z down. 1×30 − 2×3 − 20 = 4, not 16.',
  },
  TRAIN_LR_ALWAYS_FASTER: {
    text: 'A bigger learning rate is faster only up to a point. At 2.0 each step overshoots the bottom of the valley and lands higher on the other side, so loss grows. Try a smaller step, like 0.3, and watch it settle.',
    quoted: 'You said "{quote}" — only up to a point. At 2.0 each step overshoots the bottom of the valley and lands higher on the other side, so loss grows. Try a smaller step and watch it settle.',
  },
  TRAIN_LOSS_IS_ACCURACY: {
    text: "Loss isn't accuracy — it measures how far off the predictions are, so lower is better. When loss shoots up the model is getting worse, not better. Here it climbs because each step is too big and overshoots.",
  },
  TRAIN_GRADIENT_IS_THE_ANSWER: {
    text: "The gradient doesn't hand you the answer — it only says which way is uphill from where you stand. Training steps the other way, a little at a time. At learning rate 2.0 those steps are so big they overshoot the bottom.",
  },
  TOK_HAS_A_PLAN: {
    text: 'There\'s no plan behind "ran" — the model never sees the rest of the sentence. It scores the next token from the words so far, samples one, appends it, and repeats. Each word is a fresh prediction.',
    quoted: 'You said "{quote}" — but there\'s no plan behind "ran". The model scores the next token from the words so far, samples one, appends it, and repeats. Each word is a fresh prediction.',
  },
  TOK_ALWAYS_ARGMAX: {
    text: 'You expected it to always take the tallest bar. It doesn\'t — it samples. "sold" was most likely, but "ran" still had a real 20% chance, so sometimes it wins. Lower the temperature and the top token gets picked almost every time.',
    quoted: 'You said "{quote}" — but it samples. "sold" was most likely, but "ran" still had a real 20% chance, so sometimes it wins. Lower the temperature and the top token wins almost every time.',
  },
  TOK_UNDERSTANDS_MEANING: {
    text: 'The model didn\'t decide "ran" sounded better — it has no idea what lemonade is. It turns the words so far into probabilities and samples one. "ran" held a real share of the bar, and the draw landed there.',
    quoted: 'You said "{quote}" — but it has no idea what lemonade is. It turns the words so far into probabilities and samples one. "ran" held a real share of the bar, and the draw landed there.',
  },
  // backprop
  BACKPROP_UNIFORM_BLAME: {
    text: 'Not every weight caused the error equally. A weight that barely moved the output should barely change; one that strongly pushed the output the wrong way should change more. Backprop gives each weight its own share.',
  },
  BACKPROP_LAST_LAYER_ONLY: {
    text: 'The hidden layer learns too. The error depends on hidden-layer weights through the layers above them, and backprop carries the gradient all the way back so every layer updates.',
  },
  BACKPROP_BRUTE_FORCE: {
    text: 'Trying weights one at a time would be impossibly slow. The chain rule computes every weight\'s sensitivity in a single backward pass: multiply the local slopes from the error back to that weight.',
  },
  BACKPROP_GRADIENT_SIGN: {
    text: 'Check the sign. A negative gradient means increasing the weight lowers the loss, so gradient descent steps against the gradient: w ← w − lr·grad. With dL/dw ≈ −0.21, w should go up.',
  },
  BACKPROP_SKIP_CHAIN: {
    text: 'dz/dw = x is only the last link. The full derivative multiplies every link along the path: dL/dw = (dL/da)·(da/dz)·(dz/dw). Leaving out the loss and activation links gives the wrong answer.',
  },
  BACKPROP_NO_NONLINEARITY: {
    text: 'Without an activation, W₂(W₁x + b₁) + b₂ collapses into a single matrix times x — still one straight boundary. The nonlinear activation between layers is what lets depth bend the boundary; stacking linear layers alone adds nothing.',
  },
  // embeddings
  EMB_LENGTH_MEANS_SIMILAR: {
    text: 'Length and meaning are different things. Cosine similarity compares direction after dividing by each vector\'s length, so scaling a vector up does not make it more or less similar.',
  },
  EMB_SINGLE_NUMBER: {
    text: 'No single coordinate carries the meaning — each word\'s meaning is spread across the whole vector. Compare the vectors as a whole, using the dot product (or cosine) over every dimension.',
  },
  EMB_IGNORE_DIRECTION: {
    text: 'Similarity is about direction, not size. Cosine similarity = dot(a, b) / (|a|·|b|). king and queen point almost the same way (≈ 0.99); king and banana point in opposite directions (≈ −0.73).',
  },
  EMB_AXES_MEANING: {
    text: 'You do not need to know what each axis "means". Individual coordinates rarely have a clean label; similarity is measured geometrically across all dimensions at once, by direction.',
  },
  EMB_ANALOGY_IS_UNDERSTANDING: {
    text: 'The arithmetic works because the difference between "king" and "man" is a direction that also fits "queen" and "woman". It is a statistical pattern learned from text, not evidence that the model understands what royalty is.',
  },
  // attention
  ATT_ONLY_PREVIOUS: {
    text: 'Attention is not limited to the previous word. Each token compares its query with every earlier token\'s key, so the weight can land on a word many positions back.',
  },
  ATT_POSITION_ONLY: {
    text: 'Sentence position is added as extra information, but the weights themselves come from matching the query against each key. A word gets weight because it matches, not because it is nearby.',
  },
  ATT_EQUAL_WEIGHT: {
    text: 'Softmax does not equalise the weights — it exponentiates the scores and normalises them. Unequal scores give unequal weights: here about 0.56, 0.21 and 0.23, still summing to 1.',
  },
  ATT_WEIGHTS_NOT_PROBABILITIES: {
    text: 'The highest score does not get 100%. Softmax spreads probability across every key in proportion to exp(score), so the other keys keep small but non-zero weights.',
  },
  ATT_QKV_SAME: {
    text: 'Query, key and value come from three different learned weight matrices, so they can play different roles: query asks, key offers a match, value carries the content that gets mixed.',
  },
  ATT_QKV_CONFUSED: {
    text: 'Keep the roles straight: the query is what this token is looking for, each key is what a token offers for matching, and the value is the information actually blended, weighted by the match scores.',
  },
  // convolution
  CV_PIXELS_HAVE_LABELS: {
    text: 'Pixels are only numbers — brightness values, not labels. A vision network discovers features like edges by convolving filters over those numbers.',
  },
  CV_SINGLE_PIXEL: {
    text: 'One pixel is not enough to see structure. An edge is a pattern across neighbouring pixels, which is why a filter looks at a small patch at a time.',
  },
  CV_FILTER_SUM_ONLY: {
    text: 'A convolution multiplies matching positions first, then sums. Here 1×1 + 2×0 + 4×0 + 5×(−1) = −4, not the plain sum 12.',
  },
  CV_FILTER_AVERAGE: {
    text: 'A convolution is a weighted sum, not an average. The filter weights 1 and −1 subtract the bottom-right pixel from the top-left one; averaging would divide by 4 and ignore the pattern.',
  },
  CV_IGNORE_NEGATIVE_WEIGHTS: {
    text: 'Negative weights matter. The −1 in the bottom-right multiplies the pixel 5, contributing −5, so the output is 1 − 5 = −4 rather than 1.',
  },
  CV_NO_WEIGHT_SHARING: {
    text: 'Sharing weights is the point of convolution: the same small filter slides over every position, because an edge is useful wherever it appears. That keeps the parameter count tiny compared with one weight per pixel.',
  },
  CV_FILTER_WHOLE_IMAGE: {
    text: 'A convolution filter sees only a small local patch at a time, not the whole image. Stacking layers lets later filters combine those local features into larger patterns.',
  },
  // diffusion
  DIFF_ONE_SHOT: {
    text: 'Standard diffusion does not jump from noise to image in one step. It applies a learned denoiser many times, removing a little noise each step, which makes each step an easier problem.',
  },
  DIFF_MEMORIZE_COPY: {
    text: 'A diffusion model learns a denoising function from noisy examples; it does not store the training set or copy the nearest image. Generation starts from fresh random noise.',
  },
  DIFF_SHARPEN_NOISE: {
    text: 'Sharpening random noise only gives sharper noise. The model learns to predict the noise that was added and subtract it, so real structure emerges over many steps.',
  },
  DIFF_NEEDS_ORIGINAL: {
    text: 'At generation time there is no original clean image — that is what is being generated. The model predicts the noise from the noisy image alone, using what it learned during training.',
  },
  DIFF_REVERSE_ADDS_NOISE: {
    text: 'The forward process adds noise; the reverse process removes it. Generation runs the reverse direction, starting from pure noise and denoising step by step toward an image.',
  },
  DIFF_SMALLER_MODEL: {
    text: 'The same network runs at every denoising step. Splitting generation into many steps does not make the model smaller — it makes each prediction an easier, more local correction.',
  },
  DIFF_NO_NOISY_TRAINING: {
    text: 'Training is all about noisy images: a clean image has noise added at a known level, and the model learns to predict that noise. Without noisy training examples there would be no denoiser to run.',
  },
  // retrieval & RAG
  RAG_KEYWORD_SEARCH: {
    text: 'Retrieval is not keyword matching. Each chunk is stored as an embedding, and the query is matched by direction (cosine similarity) — which is why "I forgot my login" finds "Reset via Settings › Security" even though they share no words.',
  },
  RAG_MODEL_READS_ALL: {
    text: 'The model does not read the whole database on every question — that would be slow, costly and easy to lose in. Retrieval fetches only the top-k chunks by embedding similarity and puts just those in the context.',
  },
  RAG_TOP1_ALWAYS_ENOUGH: {
    text: 'One chunk is rarely enough. A good answer often needs two or three pieces (where to go and what the rule is), so retrieval passes the top-k chunks — but too large a k adds irrelevant context that can distract the model.',
  },
};

/** Human-readable names for misconception chips. */
export const MISCONCEPTION_LABELS: Record<MisconceptionTag, string> = {
  REG_SLOPE_INTERCEPT_SWAP: 'Slope vs intercept',
  REG_BEST_FIT_MUST_TOUCH_ALL: 'Best fit ≠ zero error',
  REG_CONFIDENT_EXTRAPOLATION: 'Over-trusting far predictions',
  CLS_PERFECT_SEPARATION: 'Expecting a perfect split',
  CLS_LABEL_AS_FEATURE: 'Answer used as the reason',
  CLS_BOUNDARY_SIDE_FLIPPED: 'Boundary side flipped',
  CLS_CONFIDENT_ON_BORDERLINE: 'Too sure near the line',
  NEURON_BIAS_AS_WEIGHT: 'Bias vs weight',
  NEURON_ACTIVATION_COSMETIC: 'Activation matters',
  NEURON_SIGN_IGNORED: 'Sign of a weight',
  TRAIN_LR_ALWAYS_FASTER: 'Bigger step ≠ faster',
  TRAIN_LOSS_IS_ACCURACY: 'Loss vs accuracy',
  TRAIN_GRADIENT_IS_THE_ANSWER: 'Gradient = direction only',
  TOK_HAS_A_PLAN: 'No sentence plan',
  TOK_ALWAYS_ARGMAX: 'Sampling, not argmax',
  TOK_UNDERSTANDS_MEANING: 'Counts, not meaning',
  // backprop
  BACKPROP_UNIFORM_BLAME: 'Every weight blamed equally',
  BACKPROP_LAST_LAYER_ONLY: 'Only the last layer learns',
  BACKPROP_BRUTE_FORCE: 'Trying weights one by one',
  BACKPROP_GRADIENT_SIGN: 'Gradient sign flipped',
  BACKPROP_SKIP_CHAIN: 'Skipping the chain rule',
  BACKPROP_NO_NONLINEARITY: 'Activation is not cosmetic',
  // embeddings
  EMB_LENGTH_MEANS_SIMILAR: 'Length ≠ similarity',
  EMB_SINGLE_NUMBER: 'One coordinate ≠ meaning',
  EMB_IGNORE_DIRECTION: 'Direction, not size',
  EMB_AXES_MEANING: 'Axes do not need labels',
  EMB_ANALOGY_IS_UNDERSTANDING: 'Analogy ≠ understanding',
  // attention
  ATT_ONLY_PREVIOUS: 'Attention looks further back',
  ATT_POSITION_ONLY: 'Weight comes from matching',
  ATT_EQUAL_WEIGHT: 'Softmax is not equal weights',
  ATT_WEIGHTS_NOT_PROBABILITIES: 'Top score ≠ 100%',
  ATT_QKV_SAME: 'Q, K and V are different',
  ATT_QKV_CONFUSED: 'Query, key, value roles',
  // convolution
  CV_PIXELS_HAVE_LABELS: 'Pixels are just numbers',
  CV_SINGLE_PIXEL: 'One pixel sees no pattern',
  CV_FILTER_SUM_ONLY: 'Multiply, then sum',
  CV_FILTER_AVERAGE: 'Convolution ≠ average',
  CV_IGNORE_NEGATIVE_WEIGHTS: 'Negative weights matter',
  CV_NO_WEIGHT_SHARING: 'Why filters share weights',
  CV_FILTER_WHOLE_IMAGE: 'Filters look locally',
  // diffusion
  DIFF_ONE_SHOT: 'Denoising takes many steps',
  DIFF_MEMORIZE_COPY: 'Denoiser, not a lookup',
  DIFF_SHARPEN_NOISE: 'Denoise, do not sharpen',
  DIFF_NEEDS_ORIGINAL: 'No clean image at generation',
  DIFF_REVERSE_ADDS_NOISE: 'Reverse removes noise',
  DIFF_SMALLER_MODEL: 'Many steps ≠ smaller model',
  DIFF_NO_NOISY_TRAINING: 'Training uses noisy images',
  // retrieval & RAG
  RAG_KEYWORD_SEARCH: 'Embeddings, not keywords',
  RAG_MODEL_READS_ALL: 'Retrieve, do not read everything',
  RAG_TOP1_ALWAYS_ENOUGH: 'Top-1 is rarely enough',
};

export const CONCEPT_LABELS: Record<string, string> = {
  'reg.fit': 'Fitting a line',
  'reg.error': 'Error & best fit',
  'cls.boundary': 'Decision boundary',
  'cls.probability': 'Probabilities',
  'neuron.weights': 'Weights & bias',
  'neuron.activation': 'Activation',
  'train.gradient': 'Gradient steps',
  'train.lr': 'Learning rate',
  'tok.distribution': 'Next-token odds',
  'tok.sampling': 'Sampling & temperature',
  'nn.chain': 'Chain rule & backprop',
  'nn.nonlinear': 'Why non-linearity',
  'emb.vector': 'Words as vectors',
  'emb.cosine': 'Cosine similarity',
  'att.weights': 'Attention weights',
  'att.context': 'Context & queries/keys/values',
  'cv.filter': 'Convolution filters',
  'cv.feature': 'Feature maps',
  'diff.noise': 'Adding noise',
  'diff.reverse': 'Reverse denoising',
  'rag.embed': 'Embedding chunks & queries',
  'rag.retrieve': 'Top-k retrieval by similarity',
  'rag.ground': 'Grounded answers & citations',
};

// ------------------------------------------------------------------ lessons

const YES = ['^\\s*(yes|yeah|yep|yup|sure)\\b', '\\bwill sell out\\b', '\\bsells? out\\b', '\\bsold out\\b'];
const NO = ['^\\s*(no|nope|nah)\\b', "\\bwon'?t sell out\\b", '\\bwill not sell out\\b', '\\bnot sell out\\b', '\\bwon\'?t\\b', '\\bdoes not sell\\b'];

export const LESSONS: Lesson[] = [
  {
    id: 'regression',
    number: 1,
    title: 'The Line',
    concept: 'Regression',
    summary: 'A model is a line with two knobs.',
    aha: "Nobody told the computer the rule. 'Best fit' is just the line that leaves the smallest total error.",
    steps: [
      {
        id: 'regression.hook',
        kind: 'hook',
        title: 'Make a guess',
        prompt: 'Ten days at a lemonade stand. Tomorrow will be 30 °C. How many cups will you sell?',
        conceptIds: ['reg.fit'],
        interaction: {
          type: 'pick_one',
          visual: { type: 'cups_probe', probeTemp: 30 },
          options: [
            { id: 'a', label: 'About 15 cups', reply: 'That is what the cool days sold. Hotter days sit higher on the chart.' },
            { id: 'b', label: 'About 39 cups', reply: 'Yes — you just ran a model in your head: follow the trend of the dots up to 30 °C.' },
            { id: 'c', label: 'About 60 cups', reply: 'Higher than any day we have seen, even 33 °C sold 49. The trend points lower.' },
            { id: 'd', label: "Can't tell without the rule", reply: 'Nobody has to write the rule down — the pattern in the dots is the rule. Learning it is what a model does.' },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Find 30 °C on the bottom axis.', 'The days at 29 °C and 31 °C sold 38 and 44 cups.'],
        misconceptions: [],
        feedback: {
          correct: 'You followed the trend. Next, you will draw it.',
          partial: '',
          incorrect: 'Look at the days either side of 30 °C.',
        },
        coach: false,
      },
      {
        id: 'regression.explore',
        kind: 'explore',
        title: 'Draw the line',
        prompt: 'Drag the two handles until the red error bars are as short as you can get them overall.',
        conceptIds: ['reg.fit', 'reg.error'],
        interaction: { type: 'plot_line', initial: { slope: 0.5, intercept: 15 } },
        rubric: { type: 'mse_below', threshold: 20 },
        hints: [
          'Tilt it first: hotter days sell more, so the line should climb to the right.',
          'Aim the line through the middle of the cloud. Day 7 will still miss — that is fine.',
        ],
        misconceptions: ['REG_BEST_FIT_MUST_TOUCH_ALL', 'REG_SLOPE_INTERCEPT_SWAP'],
        feedback: {
          correct: 'That is a best-fit line: about 2.5 extra cups for every extra degree.',
          partial: 'Close. A little more tilt or shift will shrink the total error.',
          incorrect: 'The error is still large. Make the line climb with temperature.',
        },
        coach: false,
      },
      {
        id: 'regression.check',
        kind: 'check',
        title: 'What did you build?',
        prompt: 'Your best line still misses day 7 by about 10 cups. Which statement is true?',
        conceptIds: ['reg.error'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'The line is wrong — a good line goes through every dot.',
              tag: 'REG_BEST_FIT_MUST_TOUCH_ALL',
              reply: 'No line can touch all ten dots. Day 7 had a $4 price the line cannot see.',
            },
            {
              id: 'b',
              label: 'It is the best line because its total error is smallest — day 7 can still miss.',
              reply: 'Exactly. Best fit means least total error, not zero error.',
            },
            {
              id: 'c',
              label: 'It proves a 45 °C day sells exactly 77 cups.',
              tag: 'REG_CONFIDENT_EXTRAPOLATION',
              reply: 'We never saw a day above 33 °C. Far outside the data, the line is a guess.',
            },
            {
              id: 'd',
              label: 'The slope is where the line starts; the intercept is how steep it is.',
              tag: 'REG_SLOPE_INTERCEPT_SWAP',
              reply: 'Swapped: slope is the steepness, intercept is where it crosses 0 °C.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Can a straight line pass through ten scattered dots?', '"Best" has to be measured somehow. What did the red bars measure?'],
        misconceptions: ['REG_BEST_FIT_MUST_TOUCH_ALL', 'REG_CONFIDENT_EXTRAPOLATION', 'REG_SLOPE_INTERCEPT_SWAP'],
        feedback: {
          correct: 'Best fit = smallest total error. That is the whole trick.',
          partial: '',
          incorrect: 'Think about what the red bars were measuring.',
        },
        coach: false,
      },
      {
        id: 'regression.code',
        kind: 'code',
        title: 'Code the error',
        prompt: 'Write `mean_squared_error(pred, actual)` — the average squared gap between predictions and actual cups. This is the exact quantity the line you dragged was minimising.',
        conceptIds: ['reg.error', 'reg.fit'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'Pair each prediction with its actual value and subtract to get the gap.',
            'Square every gap so a miss above or below the line counts the same.',
            'Add the squared gaps and divide by the number of days.',
          ],
          starter: `def mean_squared_error(pred, actual):
    """Average of (p - a) ** 2 over all pairs."""
    total = 0.0
    # Fill in: loop over pred and actual, add each squared gap to total
    return total / len(pred)`,
          tests: [
            { name: 'perfect predictions give zero error', code: 'assert abs(mean_squared_error([1, 2, 3], [1, 2, 3])) < 1e-9' },
            { name: 'misses are squared before averaging', code: 'assert abs(mean_squared_error([10, 10], [8, 12]) - 4.0) < 1e-9' },
            { name: 'a miss above and below count the same', code: 'assert abs(mean_squared_error([2, 4], [5, 1]) - mean_squared_error([5, 1], [2, 4])) < 1e-9' },
          ],
          solution: `def mean_squared_error(pred, actual):
    total = 0.0
    for p, a in zip(pred, actual):
        gap = p - a
        total += gap * gap
    return total / len(pred)`,
        },
        rubric: { type: 'tests' },
        hints: ['Loop with `for p, a in zip(pred, actual):`.', 'Add `(p - a) ** 2` for each pair, then divide the total by `len(pred)`.'],
        misconceptions: ['REG_BEST_FIT_MUST_TOUCH_ALL'],
        feedback: {
          correct: 'That is the quantity the line minimised: average squared miss. Lower is better — zero only when every prediction is perfect.',
          partial: 'Some tests pass. Check that you square each gap before averaging.',
          incorrect: 'Not yet — subtract, square, add, then divide by the number of predictions.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'regression.stretch',
      kind: 'check',
      title: 'Drop the outlier',
      prompt:
        'Your best-fit line leaves day 7 (27 °C, $4.00, 22 cups) about 10 cups below the line. Suppose day 7 had never happened and you refit the line on the other nine days. What would change?',
      conceptIds: ['reg.fit', 'reg.error'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'The line gets slightly steeper and fits the other nine days far better — day 7 was the main source of error.',
            reply: 'Yes. Day 7 sits farthest from the line, so it pulls the fit toward itself. Without it the error drops from about 12 to about 2.',
          },
          {
            id: 'b',
            label: 'Nothing — one day out of ten cannot move a best-fit line.',
            reply: 'One day can move it a lot when it sits farthest from the line. Day 7 has the largest residual, so it pulls on both knobs.',
          },
          {
            id: 'c',
            label: 'The new line would pass exactly through all nine remaining dots.',
            tag: 'REG_BEST_FIT_MUST_TOUCH_ALL',
            reply: 'The other nine days are still scattered. Best fit means smallest total error, not zero error.',
          },
          {
            id: 'd',
            label: 'The line would get flatter, because the hottest point was pulling it up.',
            reply: 'Day 7 sits below the line, not above it. Removing it makes the line a little steeper, not flatter.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: [
        'Look at where day 7 sits relative to the line: above it or below it?',
        'The error is built from squared misses — which day misses by the most?',
      ],
      misconceptions: ['REG_BEST_FIT_MUST_TOUCH_ALL'],
      feedback: {
        correct: 'Right: the outlier was doing most of the pulling. Best fit is a compromise, and one far-off day can tilt it.',
        partial: '',
        incorrect: 'Start from day 7: it has the largest residual, so removing it changes the fit.',
      },
      coach: false,
      explanation:
        'Day 7 has the largest residual (about −10 cups), so the squared error is dominated by it. Refit on the other nine days, the slope rises from about 2.50 to 2.59 cups per °C and the error falls from about 12.3 to about 2.0.',
    },
  },
  {
    id: 'classification',
    number: 2,
    title: 'The Boundary',
    concept: 'Classification',
    summary: 'A line that makes a yes/no call.',
    aha: "A classifier doesn't say 'sold out'. It says '65% sold out' — and the boundary is the same kind of line you drew in Lesson 1.",
    steps: [
      {
        id: 'classification.hook',
        kind: 'hook',
        title: 'Sold out?',
        prompt: 'Now temperature goes up the side and price along the bottom. Blue dots sold out. A new day is 26 °C at $2.50 — the "?" dot. Sold out or not?',
        conceptIds: ['cls.boundary'],
        interaction: {
          type: 'tap_to_predict',
          visual: { type: 'boundary_day', newDay: { tempC: 26, price: 2.5 } },
          options: [
            { id: 'yes', label: 'Sold out', reply: 'Good call. It matches day 6 exactly (26 °C, $2.50), and day 6 sold out.' },
            { id: 'no', label: 'Not sold out', reply: 'Look closer: it sits right on day 6 (26 °C, $2.50), which sold out (blue).' },
          ],
        },
        rubric: { type: 'choice', correct: 'yes' },
        hints: ['Higher on the chart = hotter.', 'Which colour are the dots closest to the "?"'],
        misconceptions: [],
        feedback: { correct: 'Now turn that gut call into a line.', partial: '', incorrect: 'Check its neighbours.' },
        coach: false,
      },
      {
        id: 'classification.explore',
        kind: 'explore',
        title: 'Draw the boundary',
        prompt: 'Drag the line so the shaded side (sold out) holds the blue dots. Days on the wrong side get a red ring. Hint: day 7 was hot but cost $4.00.',
        conceptIds: ['cls.boundary'],
        interaction: { type: 'plot_boundary', initial: { slope: 0, intercept: 30 } },
        rubric: { type: 'accuracy_at_least', min: 9 },
        hints: [
          'Start by sliding the line down to about 23.5 °C.',
          'Tilting can catch day 7, but then another day slips. No straight line gets all ten — 9 is the best.',
        ],
        misconceptions: ['CLS_PERFECT_SEPARATION'],
        feedback: {
          correct: '9 out of 10 — the best any straight line can do here. One day always lands on the wrong side.',
          partial: 'Getting there — move the line so fewer dots have red rings.',
          incorrect: 'Most dots are on the wrong side. Slide the line toward the middle.',
        },
        coach: false,
      },
      {
        id: 'classification.explain',
        kind: 'explain',
        title: 'Explain your call',
        prompt: 'A new day: 26 °C at $2.50 — the "?" dot, just above your line. Will it sell out? Should you make a big batch? Explain your call using the line.',
        conceptIds: ['cls.boundary', 'cls.probability'],
        interaction: {
          type: 'explain',
          placeholder: 'Yes / No, because the line…',
          visual: { type: 'boundary_day', newDay: { tempC: 26, price: 2.5 } },
          maxChars: 400,
        },
        // Mirrors the server manifest's required components and boundary rulings.
        rubric: {
          type: 'keywords',
          call: { yes: YES, no: NO, expect: 'yes' },
          components: [
            ['\\babove\\b', '\\bhot(ter)? side\\b', 'sold[- ]?out side', '\\b(past|over|beyond|across) the (line|boundary)\\b', '\\b(hot|hotter|warm|warmer)\\b', '\\bshaded\\b'],
            ['probab', '\\blikely\\b', '\\bchance\\b', '\\bclose\\b', '\\bnear\\b', 'border', '\\d+ ?%', 'percent', '\\bmaybe\\b', '\\bnot (sure|certain|guaranteed)\\b', '\\bjust (above|over|past)\\b'],
          ],
          rules: [
            {
              tag: 'CLS_BOUNDARY_SIDE_FLIPPED',
              pattern:
                '\\babove\\b[^.!?]{0,60}\\b(cold|colder|cool|cooler|chilly)\\b|\\b(cold|colder|cool|cooler|chilly)\\b[^.!?]{0,40}\\babove\\b|\\bbelow\\b[^.!?]{0,60}\\b(hot|hotter|warm|warmer)\\b|\\b(hot|hotter|warm|warmer)\\b[^.!?]{0,40}\\bbelow\\b',
              quote: "\\b\\d+\\s*(?:°\\s*c?|degrees?|c)?\\s+(?:is|'s)\\s+(?:above|below)\\s+the\\s+(?:line|boundary)",
            },
            {
              tag: 'CLS_CONFIDENT_ON_BORDERLINE',
              pattern: '\\b(definitely|certainly|guaranteed|for sure|no doubt|100 ?%|without a doubt|absolutely)\\b',
              quote: '\\b(definitely|certainly|guaranteed|for sure|no doubt|100 ?%|without a doubt|absolutely)\\b',
            },
            {
              tag: 'CLS_LABEL_AS_FEATURE',
              pattern: "\\b(because|since|as) it (sold|sells|will sell) out\\b|\\bsold out,? so (it'?s|it is|it was) (hot|warm)\\b|\\bit sold out so\\b",
              quote: '\\b(because|since|as) it (sold|sells|will sell) out\\b',
              verdict: 'incorrect',
            },
            {
              tag: 'CLS_PERFECT_SEPARATION',
              pattern: '\\bperfect(ly)?\\b|\\bnever (wrong|makes mistakes)\\b|\\b(splits|separates) (all|every)\\b|\\bno mistakes\\b',
            },
          ],
          minWords: 4,
        },
        hints: ['Make a call (yes or no), then use the line: which side is 26 °C on?', 'Higher on this chart means hotter. And how close to the line is it?'],
        misconceptions: ['CLS_BOUNDARY_SIDE_FLIPPED', 'CLS_CONFIDENT_ON_BORDERLINE', 'CLS_LABEL_AS_FEATURE', 'CLS_PERFECT_SEPARATION'],
        feedback: {
          correct: 'Right call, right reason: above the line is the hotter, sold-out side — and close to the line, so it is a likely sell-out, not a promise.',
          partial: 'Right call — now give the reason using the line, and say how sure the model can be.',
          incorrect: 'The "?" day sits just above the line, on the hotter, sold-out side, so the model leans "sold out".',
          labels: { correct: 'Right call, right reason', partial: 'Right call, wrong reason', incorrect: 'Not quite' },
        },
        coach: true,
      },
      {
        id: 'classification.code',
        kind: 'code',
        title: 'Code the probability',
        prompt: 'Turn a raw score `z` into a probability with `sigmoid(z)`, then measure a classifier with `accuracy(pred_labels, true_labels)`.',
        conceptIds: ['cls.probability', 'cls.boundary'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'sigmoid: return 1 / (1 + e^(-z)); a score of 0 maps to 0.5.',
            'accuracy: count positions where the predicted label equals the true label.',
            'Divide the number correct by the total number of examples.',
          ],
          starter: `import math

def sigmoid(z):
    """Squash any score z into a probability between 0 and 1."""
    # Fill in: return 1 / (1 + math.exp(-z))
    return 0.0

def accuracy(pred_labels, true_labels):
    """Fraction of predictions that match the true labels."""
    # Fill in: count matches and divide by len(true_labels)
    return 0.0`,
          tests: [
            { name: 'sigmoid(0) is 0.5 and large z approaches 1', code: 'assert abs(sigmoid(0) - 0.5) < 1e-9\nassert abs(sigmoid(20) - 1.0) < 1e-6' },
            { name: 'sigmoid is symmetric around 0.5', code: 'assert abs(sigmoid(-2) - (1 - sigmoid(2))) < 1e-9' },
            { name: 'accuracy counts matches out of all days', code: 'assert abs(accuracy(["yes", "no", "yes", "yes"], ["yes", "no", "no", "yes"]) - 0.75) < 1e-9' },
          ],
          solution: `import math

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))

def accuracy(pred_labels, true_labels):
    correct = 0
    for p, t in zip(pred_labels, true_labels):
        if p == t:
            correct += 1
    return correct / len(true_labels)`,
        },
        rubric: { type: 'tests' },
        hints: ['For sigmoid, use `1 / (1 + math.exp(-z))`.', 'For accuracy, count `p == t` and divide by `len(true_labels)`.'],
        misconceptions: ['CLS_CONFIDENT_ON_BORDERLINE', 'CLS_PERFECT_SEPARATION'],
        feedback: {
          correct: 'Sigmoid maps any score to a probability, and accuracy counts correct calls out of all days.',
          partial: 'One function is right — check the other against the tests.',
          incorrect: 'Use 1 / (1 + math.exp(-z)) for sigmoid and count matching pairs for accuracy.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'classification.stretch',
      kind: 'check',
      title: 'Why 9 out of 10?',
      prompt:
        'The best straight boundary gets 9 of the 10 days right: day 7 (27 °C, $4.00) did not sell out, while hotter, cheaper days did. Why can no straight boundary get all ten?',
      conceptIds: ['cls.boundary'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'Day 7 sits among sold-out days but has the opposite label, so any straight line that catches it must misplace another day.',
            reply: 'Exactly. This is not a training problem — the two classes cannot be split by one straight line, so the model settles for the best compromise.',
          },
          {
            id: 'b',
            label: 'Because the line has not been trained long enough yet.',
            reply: 'This boundary is not found by training steps — you dragged it. Moving or tilting it always misplaces at least one day.',
          },
          {
            id: 'c',
            label: 'Because the boundary is only allowed to be horizontal.',
            reply: 'Tilted boundaries were allowed too — one can catch day 7, but then day 4 slips to the wrong side. Still 9 out of 10.',
          },
          {
            id: 'd',
            label: 'Because ten days is too few — with more days a straight line would split these ten perfectly.',
            tag: 'CLS_PERFECT_SEPARATION',
            reply: 'More days would not change where these ten sit. Day 7 is on the wrong side of the pattern for any straight line.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: ['Try to tilt the line so it catches day 7. What happens to day 4?', 'A straight line can only divide the plane into two halves.'],
      misconceptions: ['CLS_PERFECT_SEPARATION'],
      feedback: {
        correct: 'Right: the data is not perfectly separable by a straight line, so the best boundary is a compromise — 9 out of 10.',
        partial: '',
        incorrect: 'Think about tilting the line to catch day 7 — another day has to move to the wrong side.',
      },
      coach: false,
      explanation:
        'Day 7 (27 °C, $4.00) is a hot, expensive day that did not sell out, sitting among sold-out days. Any straight line that puts it on the "not sold out" side also puts at least one sold-out day there, so 9 out of 10 is the ceiling.',
    },
  },
  {
    id: 'neuron',
    number: 3,
    title: 'The Neuron',
    concept: 'Perceptron',
    summary: 'The boundary, computed with three knobs.',
    aha: 'A neuron is a line with three knobs and a squashing function. Stack them and straight lines bend into any shape.',
    steps: [
      {
        id: 'neuron.hook',
        kind: 'hook',
        title: 'Compute z',
        prompt: 'A neuron scores a day: z = 1·temp − 2·price − 20. A day is 30 °C at $3.00. What is z?',
        conceptIds: ['neuron.weights'],
        interaction: {
          type: 'pick_one',
          options: [
            { id: 'a', label: 'z = 4', reply: '30 − 6 − 20 = 4. Positive, so the neuron leans "sold out".' },
            { id: 'b', label: 'z = 16', tag: 'NEURON_SIGN_IGNORED', reply: 'The price weight is negative: subtract 2×3, do not add it.' },
            { id: 'c', label: 'z = 24', tag: 'NEURON_BIAS_AS_WEIGHT', reply: 'You left out the bias. It is added on its own: 30 − 6 − 20.' },
            { id: 'd', label: 'z = −4', reply: 'Check the order: 30 − 6 = 24, then 24 − 20 = 4.' },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Multiply each input by its weight first.', '1×30 = 30, −2×3 = −6, then add the bias −20.'],
        misconceptions: ['NEURON_SIGN_IGNORED', 'NEURON_BIAS_AS_WEIGHT'],
        feedback: { correct: 'Weights times inputs, plus bias. That is all z is.', partial: '', incorrect: 'Do it term by term.' },
        coach: false,
      },
      {
        id: 'neuron.explore',
        kind: 'explore',
        title: 'Turn the knobs',
        prompt: 'Use the three sliders to rebuild your Lesson 2 boundary. Weights tilt it, the bias slides it. Get 9 of 10 days right.',
        conceptIds: ['neuron.weights', 'neuron.activation'],
        interaction: { type: 'neuron', initial: { wTemp: 0.5, wPrice: 0, bias: -5 } },
        rubric: { type: 'accuracy_at_least', min: 9 },
        hints: ['Set w_temp to 1 and w_price to 0. Now z = temp + bias.', 'With w_temp = 1, a bias of −23.5 puts the line at 23.5 °C.'],
        misconceptions: ['NEURON_BIAS_AS_WEIGHT', 'NEURON_SIGN_IGNORED'],
        feedback: {
          correct: 'Same boundary as Lesson 2 — now written as weights. The sigmoid turns z into a probability.',
          partial: 'Close — nudge the bias to slide the line.',
          incorrect: 'Most days are on the wrong side. Try w_temp = 1 first.',
        },
        coach: false,
      },
      {
        id: 'neuron.check',
        kind: 'check',
        title: 'Stack them',
        prompt: 'Scrub from 1 neuron to 2 to many. Two neurons get all ten days right. Why can two do what one cannot?',
        conceptIds: ['neuron.activation'],
        interaction: {
          type: 'pick_one',
          visual: { type: 'neuron_stack' },
          options: [
            { id: 'a', label: 'Each neuron is a line; combining two through the activation makes a bent boundary.', reply: 'Yes. Two lines, squashed and combined, make a corner. Many make a curve.' },
            { id: 'b', label: 'The second neuron just has bigger weights.', reply: 'Bigger weights only make the same line steeper or sharper — still one straight line.' },
            {
              id: 'c',
              label: 'The activation is only for display — the sum of two lines bends on its own.',
              tag: 'NEURON_ACTIVATION_COSMETIC',
              reply: 'Two straight lines added together are still a straight line. The squashing is what allows the bend.',
            },
            {
              id: 'd',
              label: 'The bias is a third weight on temperature.',
              tag: 'NEURON_BIAS_AS_WEIGHT',
              reply: 'The bias multiplies nothing — it slides the line. It cannot bend it.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Look at the shape of the shaded region at 2 neurons.', 'What happens if you add two straight lines without squashing?'],
        misconceptions: ['NEURON_ACTIVATION_COSMETIC', 'NEURON_BIAS_AS_WEIGHT'],
        feedback: { correct: 'That is why networks stack neurons.', partial: '', incorrect: 'Look at the corner in the 2-neuron region.' },
        coach: false,
      },
      {
        id: 'neuron.code',
        kind: 'code',
        title: 'Code the neuron',
        prompt: 'Write `neuron_predict(temp, price, w_temp, w_price, bias)` — weights times inputs plus bias, then the sigmoid activation — returning the probability of selling out.',
        conceptIds: ['neuron.weights', 'neuron.activation'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'Compute z = w_temp * temp + w_price * price + bias.',
            'Apply the sigmoid activation: 1 / (1 + e^(-z)).',
            'Return the probability.',
          ],
          starter: `import math

def neuron_predict(temp, price, w_temp, w_price, bias):
    """Return the neuron's probability of selling out for one day."""
    # Fill in: z = w_temp * temp + w_price * price + bias
    # Fill in: return 1 / (1 + math.exp(-z))
    return 0.5`,
          tests: [
            { name: 'weights times inputs plus bias, squashed by sigmoid', code: 'p = neuron_predict(30, 3, 1, -2, -20)\nassert abs(p - (1 / (1 + math.exp(-4)))) < 1e-9' },
            { name: 'a negative price weight lowers the score', code: 'assert neuron_predict(30, 3, 1, 0, -20) > neuron_predict(30, 3, 1, -2, -20)' },
            { name: 'bias slides the boundary to 23.5 degrees', code: 'assert abs(neuron_predict(26, 2.5, 1, 0, -23.5) - 0.9241418199) < 1e-6' },
          ],
          solution: `import math

def neuron_predict(temp, price, w_temp, w_price, bias):
    z = w_temp * temp + w_price * price + bias
    return 1.0 / (1.0 + math.exp(-z))`,
        },
        rubric: { type: 'tests' },
        hints: ['The score `z` is a plain sum of products plus the bias.', 'Use `math.exp(-z)` inside `1 / (1 + ...)` to squash z into (0, 1).'],
        misconceptions: ['NEURON_BIAS_AS_WEIGHT', 'NEURON_SIGN_IGNORED'],
        feedback: {
          correct: 'One neuron: weighted sum, plus bias, squashed to a probability. Stacking and training come next.',
          partial: 'Close — double-check the order of operations and the negative weight.',
          incorrect: 'Compute z = w_temp*temp + w_price*price + bias first, then return 1/(1+math.exp(-z)).',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'neuron.stretch',
      kind: 'check',
      title: 'Remove the squashing',
      prompt:
        'Two neurons are combined to get all ten days right: z₁ = temp − 23.5 and z₂ = temp − 3.5·price − 13.4. If we delete the activation and just add them, z = z₁ + z₂, what boundary do we get?',
      conceptIds: ['neuron.activation', 'neuron.weights'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'Still one straight line — adding two linear scores gives another linear score.',
            reply: 'Exactly. z = 2·temp − 3.5·price − 36.9 is a single straight boundary: no corner, no bend.',
          },
          {
            id: 'b',
            label: 'A corner, like the two-neuron picture.',
            tag: 'NEURON_ACTIVATION_COSMETIC',
            reply: 'The corner came from the activation squashing each neuron before combining. Without it, the two lines simply add into one line.',
          },
          {
            id: 'c',
            label: 'A curve that gets all ten days right.',
            reply: 'Adding two linear expressions cannot curve. Only the nonlinear activation makes bending possible.',
          },
          {
            id: 'd',
            label: 'No boundary at all — the neuron stops producing a number.',
            reply: 'It still produces a number: z = z₁ + z₂ = 2·temp − 3.5·price − 36.9. It is just a single straight boundary again.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: [
        'Write z₁ + z₂ and collect the temp, price and constant terms.',
        'Adding two expressions of the form a·temp + b·price + c gives another a·temp + b·price + c.',
      ],
      misconceptions: ['NEURON_ACTIVATION_COSMETIC'],
      feedback: {
        correct: 'Right: without the activation, stacking collapses back into a single straight boundary.',
        partial: '',
        incorrect: 'Add the two scores term by term and look at the shape of the result.',
      },
      coach: false,
      explanation:
        'z₁ + z₂ = (temp − 23.5) + (temp − 3.5·price − 13.4) = 2·temp − 3.5·price − 36.9 — a single straight boundary. The activation is what makes stacking nonlinear.',
    },
  },
  {
    id: 'training',
    number: 4,
    title: 'Downhill',
    concept: 'Training',
    summary: 'Find the line by stepping downhill.',
    aha: "Training isn't being told the answer. It's taking small steps downhill on a surface you never see directly.",
    steps: [
      {
        id: 'training.hook',
        kind: 'hook',
        title: 'Big steps?',
        prompt: 'Training moves the Lesson 1 line in small steps that lower the error. The learning rate is the step size. What happens if you make it huge?',
        conceptIds: ['train.lr'],
        interaction: {
          type: 'pick_one',
          options: [
            { id: 'a', label: 'Training always finishes faster.', tag: 'TRAIN_LR_ALWAYS_FASTER', reply: 'Try it in the next step — huge steps can leap right over the bottom.' },
            { id: 'b', label: 'Steps overshoot the bottom, and the error can blow up.', reply: 'Exactly what you are about to see.' },
            { id: 'c', label: 'Nothing changes — the gradient already tells it the answer.', tag: 'TRAIN_GRADIENT_IS_THE_ANSWER', reply: 'The gradient only points downhill from here. The step size still matters.' },
            { id: 'd', label: 'Accuracy goes straight to 100%.', tag: 'TRAIN_LOSS_IS_ACCURACY', reply: 'Training lowers the loss — how far off the predictions are — not a % right.' },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Imagine walking down a valley with giant strides.', 'Could a stride be longer than the valley is wide?'],
        misconceptions: ['TRAIN_LR_ALWAYS_FASTER', 'TRAIN_GRADIENT_IS_THE_ANSWER', 'TRAIN_LOSS_IS_ACCURACY'],
        feedback: { correct: 'Let us test it.', partial: '', incorrect: 'Let us test it.' },
        coach: false,
      },
      {
        id: 'training.explore',
        kind: 'explore',
        title: 'Take steps',
        prompt: 'Pick a learning rate and take steps. Watch the line move and the loss fall. Then try 2.0. Get the loss under 14.',
        conceptIds: ['train.gradient', 'train.lr'],
        interaction: { type: 'train', lrChoices: [0.05, 0.3, 0.9, 2], maxSteps: 60 },
        rubric: { type: 'train_loss_below', threshold: 14 },
        hints: ['Learning rate 0.3 and "×10" gets there quickly.', 'If the loss explodes, press Reset and pick a smaller rate.'],
        misconceptions: ['TRAIN_LR_ALWAYS_FASTER'],
        feedback: {
          correct: 'Training found the same line you dragged in Lesson 1 — nobody told it the answer.',
          partial: 'Getting lower — keep stepping.',
          incorrect: 'The loss is still high. Pick a learning rate below 1 and take more steps.',
        },
        coach: false,
      },
      {
        id: 'training.explain',
        kind: 'explain',
        title: 'Why did it explode?',
        prompt: 'You set the learning rate to 2.0 and pressed "Take a step" a few times. The loss shot up instead of going down. Explain what happened, and what you would change.',
        conceptIds: ['train.lr', 'train.gradient'],
        interaction: { type: 'explain', placeholder: 'Each step was…', visual: { type: 'loss_compare' }, maxChars: 400 },
        // Mirrors the server manifest's required components and boundary rulings.
        rubric: {
          type: 'keywords',
          components: [
            ['\\btoo (big|large|high|much|far)\\b', 'overshoot', '\\b(jump|jumps|jumped|jumping|went|goes|bounce[sd]?|bouncing) (over|past|across)\\b', 'diverg', 'explod', '\\bbounc'],
            [
              '\\b(lower|smaller|decrease|reduce|less|shrink|drop)\\b[^.!?]{0,30}\\b(learning rate|lr|step)',
              '\\b(learning rate|lr|step size|steps?)\\b[^.!?]{0,20}\\b(lower|smaller|down|less)\\b',
              '\\b0?\\.\\d+\\b',
            ],
          ],
          rules: [
            {
              tag: 'TRAIN_LR_ALWAYS_FASTER',
              pattern:
                '\\b(bigger|higher|larger|more|increase|increasing|raise|raising)\\b[^.!?]{0,20}\\b(learning rate|lr|steps?)\\b[^.!?]{0,30}\\b(faster|quicker|better|sooner)\\b|\\b(increase|raise|turn up|bump up|double)\\b[^.!?]{0,10}\\b(the )?(learning rate|lr)\\b|\\bnot (big|high|large) enough\\b',
              quote:
                '\\b(bigger|higher|larger|more|increase|raise)\\b[^.!?]{0,20}\\b(learning rate|lr|steps?)\\b[^.!?]{0,30}\\b(faster|quicker|better|sooner)\\b|\\b(increase|raise|turn up|bump up|double)\\b[^.!?]{0,10}\\b(the )?(learning rate|lr)\\b',
              verdict: 'incorrect',
            },
            {
              tag: 'TRAIN_LOSS_IS_ACCURACY',
              pattern:
                '\\bloss\\b[^.!?]{0,30}\\b(accuracy|percent correct|% correct|how (many|much) (it )?got right)\\b|\\b(higher|more|rising|increasing|bigger) loss\\b[^.!?]{0,30}\\b(better|good|improv|learn)|\\bloss (went|goes|going) up\\b[^.!?]{0,30}\\b(better|good|improv|learn)',
              verdict: 'incorrect',
            },
            {
              tag: 'TRAIN_GRADIENT_IS_THE_ANSWER',
              pattern:
                '\\bgradient\\b[^.!?]{0,30}\\b(is|gives|tells|shows)\\b[^.!?]{0,20}\\b(answer|right weights|best weights|solution|correct weights|minimum)\\b|\\b(jump|go|goes|went) (straight|directly) to the (answer|bottom|minimum|best)\\b',
            },
          ],
          minWords: 5,
        },
        hints: ['Picture the valley: what happens if one step is wider than the valley?', 'Then say what you would do to the learning rate.'],
        misconceptions: ['TRAIN_LR_ALWAYS_FASTER', 'TRAIN_LOSS_IS_ACCURACY', 'TRAIN_GRADIENT_IS_THE_ANSWER'],
        feedback: {
          correct: 'Exactly: at 2.0 each step overshoots the bottom and lands higher on the other side. A smaller rate takes shorter steps and the loss settles.',
          partial: 'Partly there — say what the big step did, and what you would change.',
          incorrect: 'Think about a step wider than the valley: where do you land — and what would you change?',
        },
        coach: true,
      },
      {
        id: 'training.code',
        kind: 'code',
        title: 'One step downhill',
        prompt: 'Write `gradient_descent_step(w, grad, lr)` — the update rule: move the weight a little in the opposite direction of the gradient. Repeat it and you get the training loop you just drove.',
        conceptIds: ['train.gradient', 'train.lr'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'The gradient points uphill; subtract a small multiple of it to go downhill.',
            'Multiply the gradient by the learning rate to set the step size.',
            'Return the new weight: w - lr * grad.',
          ],
          starter: `def gradient_descent_step(w, grad, lr):
    """Return the updated weight after one gradient-descent step."""
    # Fill in: step against the gradient by lr
    return w`,
          tests: [
            { name: 'moves opposite the gradient', code: 'assert abs(gradient_descent_step(10.0, 2.0, 0.1) - 9.8) < 1e-9' },
            { name: 'zero gradient leaves w unchanged', code: 'assert abs(gradient_descent_step(3.5, 0.0, 0.5) - 3.5) < 1e-9' },
            { name: 'a larger learning rate takes a bigger step', code: 'assert abs(gradient_descent_step(0.0, 4.0, 0.25) - (-1.0)) < 1e-9\nassert gradient_descent_step(0.0, 4.0, 2.0) < gradient_descent_step(0.0, 4.0, 0.25)' },
          ],
          solution: `def gradient_descent_step(w, grad, lr):
    return w - lr * grad`,
        },
        rubric: { type: 'tests' },
        hints: ['Gradient descent goes against the slope: subtract.', 'Multiply `grad` by `lr` before subtracting.'],
        misconceptions: ['TRAIN_GRADIENT_IS_THE_ANSWER', 'TRAIN_LR_ALWAYS_FASTER'],
        feedback: {
          correct: 'That one line is the engine of training — repeated with the gradient at the new spot, it walks downhill.',
          partial: 'Almost — check the sign: move against the gradient.',
          incorrect: 'The update is w - lr * grad, not w + grad or w - lr.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'training.stretch',
      kind: 'check',
      title: 'Why does it blow up?',
      prompt: 'At learning rate 2.0 the loss climbs higher with every step instead of falling. Why does a huge learning rate make the loss diverge?',
      conceptIds: ['train.lr', 'train.gradient'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'Each step is wider than the valley, so it lands higher on the far side where the slope is steeper — the next step overshoots even further.',
            reply: 'Exactly. Overshoot feeds on itself: a bigger overshoot gives a steeper slope, which gives a bigger next step.',
          },
          {
            id: 'b',
            label: 'Bigger steps always reach the bottom faster, so the loss only looks higher at first.',
            tag: 'TRAIN_LR_ALWAYS_FASTER',
            reply: 'A bigger step is only faster until it overshoots. At 2.0 every step lands higher than the one before it.',
          },
          {
            id: 'c',
            label: 'The loss is really accuracy, so a rising loss just means the steps were large.',
            tag: 'TRAIN_LOSS_IS_ACCURACY',
            reply: 'Loss measures how far off the predictions are, so higher is worse. Here the predictions really are getting worse.',
          },
          {
            id: 'd',
            label: 'The gradient already points at the answer, so the step size cannot change where it lands.',
            tag: 'TRAIN_GRADIENT_IS_THE_ANSWER',
            reply: 'The gradient only points downhill from where you are. With a step of 2.0 you go past the bottom, and the gradient at the new spot points back the other way.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: ['Picture the loss valley: what happens if one step is wider than the valley?', 'After an overshoot, is the next gradient bigger or smaller?'],
      misconceptions: ['TRAIN_LR_ALWAYS_FASTER', 'TRAIN_LOSS_IS_ACCURACY', 'TRAIN_GRADIENT_IS_THE_ANSWER'],
      feedback: {
        correct: 'Right: overshoot feeds on itself — bigger overshoot, steeper slope, bigger next step.',
        partial: '',
        incorrect: 'Follow one step past the bottom of the valley: where do you land, and what does the next gradient look like?',
      },
      coach: false,
      explanation:
        'Gradient descent moves by −learning rate × gradient. When the rate is too large, one step crosses the bottom and lands higher up the other wall; the slope there is steeper, so the next step is even bigger. The loss grows step after step until it diverges.',
    },
  },
  {
    id: 'next-token',
    number: 5,
    title: 'Next Token',
    concept: 'Generation',
    summary: 'The same predictor, fed its own output.',
    aha: "A language model is Lesson 2's classifier fed its own output. Every word is a next-token prediction, one at a time.",
    steps: [
      {
        id: 'next-token.hook',
        kind: 'hook',
        title: 'What comes next?',
        prompt: 'We wrote the ten days as sentences ("it was hot so we sold out .") and counted which word follows which. Given "it was hot so we", what does the model produce?',
        conceptIds: ['tok.distribution'],
        interaction: {
          type: 'pick_one',
          options: [
            { id: 'a', label: 'It already planned the whole sentence and reads it out.', tag: 'TOK_HAS_A_PLAN', reply: 'There is no plan — only a score for the very next word.' },
            { id: 'b', label: 'A probability for every word it knows; then one is picked.', reply: 'Exactly — a classifier with one class per word.' },
            { id: 'c', label: 'The true word, because it understands lemonade.', tag: 'TOK_UNDERSTANDS_MEANING', reply: 'It only knows counts from ten sentences — no meaning involved.' },
            { id: 'd', label: 'Always the single most likely word.', tag: 'TOK_ALWAYS_ARGMAX', reply: 'Often, but not always — it can sample. Temperature controls how often.' },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Remember Lesson 2: a classifier outputs a probability.', 'Here there is one "class" per word.'],
        misconceptions: ['TOK_HAS_A_PLAN', 'TOK_UNDERSTANDS_MEANING', 'TOK_ALWAYS_ARGMAX'],
        feedback: { correct: 'Now drive it yourself.', partial: '', incorrect: 'Let us look inside.' },
        coach: false,
      },
      {
        id: 'next-token.explore',
        kind: 'explore',
        title: 'Generate',
        prompt: 'Tap a bar to add that word, or Sample to let the model pick. Then move the temperature and run 3 generations.',
        conceptIds: ['tok.distribution', 'tok.sampling'],
        interaction: { type: 'token_reveal', context: ['it', 'was'], temperatures: [0.2, 1, 2] },
        rubric: { type: 'tokens', minTokens: 3, minTemperatures: 2 },
        hints: ['Add three words, then try generating at two temperatures.', 'At 0.2 all three runs agree; at 2 they wander.'],
        misconceptions: ['TOK_ALWAYS_ARGMAX'],
        feedback: {
          correct: 'Context in, probabilities out, sample, append, repeat. That is generation.',
          partial: 'Add a few more words and try another temperature.',
          incorrect: 'Tap a bar to add a word first.',
        },
        coach: false,
      },
      {
        id: 'next-token.explain',
        kind: 'explain',
        title: 'Why not the top word?',
        prompt: 'At temperature 1.0 the model continued "It was hot, so we" with "ran", even though "sold" had the tallest bar (45%) and "ran" had only 20%. Why didn’t it pick "sold"? What would make it pick "sold" more often?',
        conceptIds: ['tok.sampling'],
        interaction: {
          type: 'explain',
          placeholder: 'Because the model…',
          visual: {
            type: 'question_bars',
            context: 'It was hot, so we',
            bars: [
              { token: 'sold', p: 0.45 },
              { token: 'ran', p: 0.2 },
              { token: 'other words', p: 0.35 },
            ],
          },
          maxChars: 400,
        },
        // Mirrors the server manifest's required components and boundary rulings.
        rubric: {
          type: 'keywords',
          components: [
            ['sampl', '\\brandom', '\\bchance\\b', 'probab', '\\bdice\\b', '\\broll', '\\bnot always\\b', '\\bluck\\b', '\\d+ ?%'],
            [
              '\\b(lower|reduce|decrease|drop|turn down)\\b[^.!?]{0,20}\\btemp',
              '\\btemp(erature)?\\b[^.!?]{0,20}\\b(lower|down|0|zero|smaller)\\b',
              'sharpen',
              '\\bgreedy\\b',
              '\\bargmax\\b',
            ],
          ],
          rules: [
            {
              tag: 'TOK_ALWAYS_ARGMAX',
              pattern:
                '\\b(always|must|should|supposed to)\\b[^.!?]{0,15}\\b(pick|choose|take|use|go with)\\b[^.!?]{0,10}\\b(the )?(highest|top|most likely|biggest|tallest|largest)\\b|\\b(it\'?s|it is|must be|that\'?s) (a |an )?(bug|broken|glitch)\\b|\\bshould (have )?(picked|chosen|said|gone with) "?sold\\b',
              quote:
                '\\b(always|must|should|supposed to)\\b[^.!?]{0,15}\\b(pick|choose|take|use|go with)\\b[^.!?]{0,10}\\b(the )?(highest|top|most likely|biggest|tallest|largest)\\b|\\b(it\'?s|it is|must be|that\'?s) (a |an )?(bug|broken|glitch)\\b',
              verdict: 'incorrect',
            },
            {
              tag: 'TOK_HAS_A_PLAN',
              pattern:
                "\\bplan(s|ned|ning)?\\b|\\balready knew\\b|\\bknows? (where|how) (the sentence|it'?s going)\\b|\\bwhole sentence\\b|\\bthinking ahead\\b|\\bdecided (the )?(sentence|ending|story)\\b",
              quote: "\\b\\w+ plan(s|ned|ning)?\\b[^.,!?]{0,24}|\\balready knew\\b[^.,!?]{0,20}|\\bwhole sentence\\b",
              verdict: 'incorrect',
            },
            {
              tag: 'TOK_UNDERSTANDS_MEANING',
              pattern:
                '\\bunderstand|\\bit (thought|felt|wanted|liked|preferred|realized|realised|decided)\\b|\\b(sounds|sounded) better\\b|\\bmore (creative|interesting|natural)\\b|\\bknows what\\b',
              quote: '\\bit (thought|felt|wanted|liked|preferred|realized|realised|decided)\\b[^.,!?]{0,24}|\\b(sounds|sounded) better\\b|\\bunderstands?\\b[^.,!?]{0,20}',
              verdict: 'incorrect',
            },
          ],
          minWords: 5,
        },
        hints: ['Does the model always take the tallest bar, or draw from the bars?', 'Which knob reshapes the bars — and which way would you turn it?'],
        misconceptions: ['TOK_ALWAYS_ARGMAX', 'TOK_HAS_A_PLAN', 'TOK_UNDERSTANDS_MEANING'],
        feedback: {
          correct: 'Right: it samples instead of always taking the top bar, so "ran" at 20% still wins sometimes. Lower the temperature and "sold" wins almost every time.',
          partial: 'Partly — explain how the word is picked, and which knob would favour "sold".',
          incorrect: 'The model draws from the bars. What does a 20% bar mean when you draw?',
        },
        coach: true,
      },
      {
        id: 'next-token.code',
        kind: 'code',
        title: 'Temperature and softmax',
        prompt: 'Write `softmax_temperature(logits, temperature)` — divide each logit by the temperature, then turn the scores into probabilities that sum to 1. Lower temperature sharpens the distribution; higher flattens it.',
        conceptIds: ['tok.distribution', 'tok.sampling'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'Divide every logit by the temperature.',
            'Subtract the largest scaled logit so exp() does not overflow.',
            'Exponentiate each scaled logit, sum them, and divide each by the total.',
          ],
          starter: `import math

def softmax_temperature(logits, temperature):
    """Return probabilities for logits at the given temperature."""
    scaled = [z / temperature for z in logits]
    # Fill in: subtract max, exponentiate, and normalise so the probabilities sum to 1
    return [0.0 for _ in logits]`,
          tests: [
            { name: 'probabilities sum to 1', code: 'p = softmax_temperature([2.0, 1.0, 0.0], 1.0)\nassert abs(sum(p) - 1.0) < 1e-9' },
            { name: 'low temperature sharpens toward the top logit', code: 'p = softmax_temperature([2.0, 1.0, 0.0], 0.1)\nassert p[0] > 0.99' },
            { name: 'high temperature flattens the distribution', code: 'p = softmax_temperature([2.0, 1.0, 0.0], 100.0)\nassert max(p) - min(p) < 0.01' },
          ],
          solution: `import math

def softmax_temperature(logits, temperature):
    scaled = [z / temperature for z in logits]
    m = max(scaled)
    exps = [math.exp(z - m) for z in scaled]
    total = sum(exps)
    return [e / total for e in exps]`,
        },
        rubric: { type: 'tests' },
        hints: ['Subtract `max(scaled)` before `math.exp` so big logits do not overflow.', 'After exponentiating, divide every value by the sum.'],
        misconceptions: ['TOK_ALWAYS_ARGMAX'],
        feedback: {
          correct: 'That is temperature in three lines: divide, stabilise, exponentiate, normalise. Low T sharpens, high T flattens.',
          partial: 'Almost — make sure the probabilities sum to 1 and low temperature makes the top bar taller.',
          incorrect: 'Scale by 1/T, subtract the max, exponentiate each value, then divide by the total.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'next-token.stretch',
      kind: 'check',
      title: 'Temperature zero',
      prompt: 'You set temperature to 0 and generate three times from the same prompt. All three outputs are identical. Why does temperature 0 make the output deterministic?',
      conceptIds: ['tok.sampling', 'tok.distribution'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'As temperature approaches 0, the top token takes essentially all the probability, so every sample picks the same word.',
            reply: 'Exactly. Temperature sharpens the bars until the tallest one is about 100% — the draw always lands there.',
          },
          {
            id: 'b',
            label: 'At temperature 0 the model stops sampling and plans the whole sentence in advance.',
            tag: 'TOK_HAS_A_PLAN',
            reply: 'There is still no plan: it predicts one token at a time, appends it, and predicts again. The bars just become certain at each step.',
          },
          {
            id: 'c',
            label: 'It is a coincidence — the model stays random at every temperature.',
            reply: 'At higher temperatures it is random; at 0 the distribution becomes so sharp that the top token is picked almost every time.',
          },
          {
            id: 'd',
            label: 'At temperature 0 the model understands which word fits best, so it always chooses that one.',
            tag: 'TOK_UNDERSTANDS_MEANING',
            reply: 'It is not understanding — it is the maths of temperature reshaping the bars until one token holds all the probability.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: [
        'Remember how temperature reshapes the bars: lower makes the tallest bar taller.',
        'What happens to the other tokens’ probabilities as temperature reaches 0?',
      ],
      misconceptions: ['TOK_HAS_A_PLAN', 'TOK_UNDERSTANDS_MEANING'],
      feedback: {
        correct: 'Right: temperature 0 collapses the distribution onto the top token, so sampling becomes deterministic.',
        partial: '',
        incorrect: 'Think about the bars: what does temperature do to the gap between the tallest bar and the rest?',
      },
      coach: false,
      explanation:
        'Temperature divides the log-probabilities before re-normalising, so p ∝ p^(1/T). As T approaches 0 the tallest bar approaches probability 1 and the others approach 0, so the draw always returns the same token — and the same text follows.',
    },
  },
  {
    id: 'backprop',
    number: 6,
    title: 'Backpropagation',
    concept: 'Backprop',
    summary: 'The chain rule, run backwards, tells every weight how to change.',
    aha: 'Backpropagation is the chain rule applied layer by layer: each weight gets the share of the error it caused, so every layer can learn at once.',
    steps: [
      {
        id: 'backprop.hook',
        kind: 'hook',
        title: 'Who gets the blame?',
        prompt: 'A two-layer network takes a day\'s temperature and price, passes them through a hidden layer, and predicts "sold out". The prediction is wrong. Which weights should change?',
        conceptIds: ['nn.chain'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'Every weight gets the same nudge, because there is one error.',
              tag: 'BACKPROP_UNIFORM_BLAME',
              reply: 'Some weights had a much bigger effect on the output than others. One shared nudge ignores that.',
            },
            {
              id: 'b',
              label: 'Each weight gets a share of the blame based on how much it affected the output — found by working backward with the chain rule.',
              reply: 'Yes. Backpropagation starts at the error and propagates its sensitivity back through every layer.',
            },
            {
              id: 'c',
              label: 'Only the last layer changes; the hidden layer stays fixed.',
              tag: 'BACKPROP_LAST_LAYER_ONLY',
              reply: 'If the hidden layer never changed, it could never learn useful features. Backprop reaches every layer.',
            },
            {
              id: 'd',
              label: 'The network tries each weight one at a time and keeps the best.',
              tag: 'BACKPROP_BRUTE_FORCE',
              reply: 'With millions of weights that would be far too slow. The gradient computes every weight\'s sensitivity in one backward pass.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Think about a chain: the output depends on the hidden layer, which depends on the weights.', 'Which mathematical rule tells you how a change in an early weight changes the final error?'],
        misconceptions: ['BACKPROP_UNIFORM_BLAME', 'BACKPROP_LAST_LAYER_ONLY', 'BACKPROP_BRUTE_FORCE'],
        feedback: {
          correct: 'Now let us compute one share by hand.',
          partial: '',
          incorrect: 'The error depends on every weight through a chain of operations.',
        },
        coach: false,
      },
      {
        id: 'backprop.explore',
        kind: 'explore',
        title: 'Follow the chain',
        prompt: 'A tiny network: z = w·x, a = sigmoid(z), loss = (a − y)² with x = 2, y = 1. Set w = 0.5 in the visual: z = 1, a ≈ 0.731, dL/da = 2(a − y) ≈ −0.538, da/dz = a(1 − a) ≈ 0.197, dz/dw = x = 2. What is dL/dw, and what does one gradient step do to w?',
        conceptIds: ['nn.chain'],
        interaction: {
          type: 'pick_one',
          visual: { type: 'backprop_chain' },
          options: [
            {
              id: 'a',
              label: 'dL/dw ≈ −0.21, so one gradient step (w ← w − η·dL/dw) increases w.',
              reply: 'Right: multiply the three links, −0.538 × 0.197 × 2 ≈ −0.21. The gradient is negative, so stepping against it means going up in w — press Apply step and watch the marker slide right.',
            },
            {
              id: 'b',
              label: 'dL/dw ≈ −0.21, so decrease w to lower the loss.',
              tag: 'BACKPROP_GRADIENT_SIGN',
              reply: 'Careful with the sign: the gradient is negative, so stepping against it means going up in w, not down.',
            },
            {
              id: 'c',
              label: 'dL/dw = 2, because w is multiplied by x = 2.',
              tag: 'BACKPROP_SKIP_CHAIN',
              reply: 'x = 2 is only the last link, dz/dw. You also need how the loss changes with a and how a changes with z.',
            },
            {
              id: 'd',
              label: 'You cannot know without trying different values of w.',
              tag: 'BACKPROP_BRUTE_FORCE',
              reply: 'The chain rule gives the answer directly: multiply the local derivatives along the path.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Multiply the links along the path: dL/dw = (dL/da) · (da/dz) · (dz/dw).', 'dz/dw = x = 2. What is the sign of the product?'],
        misconceptions: ['BACKPROP_GRADIENT_SIGN', 'BACKPROP_SKIP_CHAIN', 'BACKPROP_BRUTE_FORCE'],
        feedback: {
          correct: 'Chain rule: multiply the local slopes along the path, then step against the result.',
          partial: '',
          incorrect: 'Multiply dL/da, da/dz and dz/dw, then check the sign.',
        },
        coach: false,
      },
      {
        id: 'backprop.check',
        kind: 'explain',
        title: 'Why the bend?',
        prompt: 'A two-layer network computes z = W₂(W₁x + b₁) + b₂. If you remove the activation between the layers, what can the network compute, and why do we need the activation?',
        conceptIds: ['nn.nonlinear'],
        interaction: { type: 'explain', placeholder: 'Without the activation, the network…', maxChars: 400 },
        rubric: {
          type: 'keywords',
          components: [
            ['\\blinear\\b', '\\bstraight (line|boundary)\\b', '\\bsingle (matrix|layer|line)\\b', '\\bcollapse', '\\bone (matrix|layer|line)\\b', '\\baffine\\b', '\\bstill (a )?line\\b'],
            ['\\bnon-?linear(ity)?\\b', '\\bactivation\\b', '\\bsigmoid\\b', '\\brelu\\b', '\\bbend\\b', '\\bcurve\\b', '\\bcorner\\b', '\\bwarp\\b'],
          ],
          rules: [
            {
              tag: 'BACKPROP_NO_NONLINEARITY',
              pattern:
                '\\b(activation|non-?linearity|sigmoid|relu)\\b\\s+(is|are)?\\s*(only|just|merely)\\s+(for\\s+)?(show|display|cosmetic|decoration)\\b|\\b(activation|non-?linearity)\\s+(doesn.t|does not|isn.t|is not)\\s+(matter|needed|necessary|important)\\b|\\b(activation|non-?linearity)\\s+(is\\s+)?(unnecessary|irrelevant|pointless)\\b|\\bstack(ing)?\\b[^.!?]{0,30}\\b(automatically|on its own)\\b[^.!?]{0,20}\\b(bend|curve|more powerful)\\b|\\b(just|only)\\s+add(ing)? (more )?layers\\b[^.!?]{0,30}\\b(enough|bends?|curves?)\\b',
              quote: '\\b(activation|non-?linearity)\\s+(doesn.t|does not|isn.t|is not)\\s+(matter|needed|necessary|important)\\b',
              verdict: 'incorrect',
            },
          ],
          minWords: 5,
        },
        hints: ['Multiply two matrices: W₂W₁ is still one matrix.', 'What can a single straight boundary do that a curved one cannot?'],
        misconceptions: ['BACKPROP_NO_NONLINEARITY'],
        feedback: {
          correct: 'Exactly: without activation the layers collapse into one linear map, so the depth buys nothing. The activation bends the space between layers.',
          partial: 'Partly — say what the stacked layers collapse to, and what the activation adds.',
          incorrect: 'Write out W₂(W₁x): it is just another linear function unless an activation sits between them.',
        },
        coach: false,
      },
      {
        id: 'backprop.code',
        kind: 'code',
        title: 'Code the chain rule',
        prompt: 'Write `linear_grad(xs, ys, w, b)` returning `(dL/dw, dL/db)` for mean squared error L = mean((w·x + b − y)²). Each term\'s gradient is 2·(pred − y) times x for w and times 1 for b.',
        conceptIds: ['nn.chain', 'nn.nonlinear'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'For each pair (x, y): compute pred = w * x + b and err = pred - y.',
            'Accumulate 2 * err * x into dw and 2 * err into db.',
            'Divide both totals by the number of examples and return (dw, db).',
          ],
          starter: `def linear_grad(xs, ys, w, b):
    """Return (dL/dw, dL/db) for L = mean((w*x + b - y) ** 2)."""
    n = len(xs)
    dw = 0.0
    db = 0.0
    # Fill in: loop over xs and ys, accumulate the chain-rule terms
    return dw / n, db / n`,
          tests: [
            { name: 'zero error gives zero gradient', code: 'assert linear_grad([1, 2], [3, 4], 1, 2) == (0.0, 0.0)' },
            { name: 'chain rule on a single point', code: 'dw, db = linear_grad([2], [4], 1, 0)\nassert abs(dw - (-8.0)) < 1e-9\nassert abs(db - (-4.0)) < 1e-9' },
            {
              name: 'stepping against the gradient lowers the loss',
              code: 'xs, ys = [1, 2, 3], [2, 4, 7]\ndef loss(w, b):\n    return sum((w * x + b - y) ** 2 for x, y in zip(xs, ys)) / len(xs)\ndw, db = linear_grad(xs, ys, 0.0, 0.0)\nassert loss(0.0 - 0.1 * dw, 0.0 - 0.1 * db) < loss(0.0, 0.0)',
            },
          ],
          solution: `def linear_grad(xs, ys, w, b):
    n = len(xs)
    dw = 0.0
    db = 0.0
    for x, y in zip(xs, ys):
        err = w * x + b - y
        dw += 2 * err * x
        db += 2 * err
    return dw / n, db / n`,
        },
        rubric: { type: 'tests' },
        hints: ['Loop with `for x, y in zip(xs, ys):` and compute `err = w * x + b - y`.', 'Accumulate `dw += 2 * err * x` and `db += 2 * err`, then divide each by `n`.'],
        misconceptions: ['BACKPROP_GRADIENT_SIGN', 'BACKPROP_SKIP_CHAIN'],
        feedback: {
          correct: 'That is one backward step of a tiny network: chain rule, summed over the data.',
          partial: 'Some tests pass. Check both the chain-rule terms and the division by n.',
          incorrect: 'For each point, err = w*x + b - y; add 2*err*x to dw and 2*err to db, then divide by n.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'backprop.stretch',
      kind: 'check',
      title: 'The vanishing slope',
      prompt: 'A deep network uses sigmoid activations. In the chain rule, each sigmoid link contributes a factor a(1 − a), which is at most 0.25. What happens to the gradient in the earliest layers after many layers?',
      conceptIds: ['nn.chain'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'The factors multiply, so the gradient shrinks roughly by 0.25 per layer and becomes tiny in early layers.',
            reply: 'Exactly — this is the vanishing-gradient problem. ReLU activations and residual connections help the signal survive.',
          },
          {
            id: 'b',
            label: 'The gradient grows exponentially because there are more layers to multiply.',
            tag: 'BACKPROP_GRADIENT_SIGN',
            reply: 'Each factor is at most 0.25 — less than 1 — so multiplying many of them shrinks the gradient, not grows it.',
          },
          {
            id: 'c',
            label: 'Nothing changes: backprop gives every layer the same gradient.',
            tag: 'BACKPROP_UNIFORM_BLAME',
            reply: 'Each layer gets its own share, found by multiplying the local derivatives along the path.',
          },
          {
            id: 'd',
            label: 'The earliest layers learn faster because they are closer to the input.',
            tag: 'BACKPROP_LAST_LAYER_ONLY',
            reply: 'The backward pass starts at the output; by the time the gradient reaches early layers it has been multiplied by many small factors.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: ['What is the largest value of a(1 − a) for a sigmoid output a?', 'Multiplying many numbers below 1 makes the product small.'],
      misconceptions: ['BACKPROP_GRADIENT_SIGN', 'BACKPROP_UNIFORM_BLAME', 'BACKPROP_LAST_LAYER_ONLY'],
      feedback: {
        correct: 'Right: many small factors multiply into a vanishing gradient — which is why ReLU and residual connections matter.',
        partial: '',
        incorrect: 'Each sigmoid link contributes a factor at most 0.25, and the chain rule multiplies them.',
      },
      coach: false,
      explanation:
        'For a sigmoid, da/dz = a(1 − a) ≤ 0.25. Backprop multiplies one such factor per layer, so after L layers the gradient carries a factor of at most 0.25^L — tiny for deep stacks. ReLU (derivative 1 when active) and residual connections keep the signal alive.',
    },
  },
  {
    id: 'embeddings',
    number: 7,
    title: 'Embeddings',
    concept: 'Embeddings',
    summary: 'Words become vectors, so meaning becomes geometry.',
    aha: 'An embedding turns each word into a list of numbers, and meaning becomes direction: similar words point the same way, and analogies are vector arithmetic.',
    steps: [
      {
        id: 'embeddings.hook',
        kind: 'hook',
        title: 'Words as points',
        prompt: 'A model turns each word into a list of numbers (a vector). Which two words should have vectors pointing in a similar direction?',
        conceptIds: ['emb.vector'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'Words whose vectors have the same length.',
              tag: 'EMB_LENGTH_MEANS_SIMILAR',
              reply: 'Length only says how big the vector is. Similarity comes from the direction it points.',
            },
            {
              id: 'b',
              label: 'Words used in similar contexts — like "king" and "queen" — so their directions are close.',
              reply: 'Yes. Embeddings are learned from which words appear near which, so words with similar neighbours end up pointing the same way.',
            },
            {
              id: 'c',
              label: 'Words that share the same first number in their vector.',
              tag: 'EMB_SINGLE_NUMBER',
              reply: 'No single coordinate holds the meaning. Each word is described by all its numbers together.',
            },
            {
              id: 'd',
              label: 'Words that start with the same letter, since vectors follow spelling.',
              reply: 'Embeddings are learned from context, not spelling. "king" and "queen" are close; "king" and "kite" need not be.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Think about how an embedding is learned: from the words that appear nearby.', 'Meaning lives in the direction of the whole vector, not in one coordinate.'],
        misconceptions: ['EMB_LENGTH_MEANS_SIMILAR', 'EMB_SINGLE_NUMBER'],
        feedback: {
          correct: 'Now measure that closeness numerically.',
          partial: '',
          incorrect: 'Similarity is about direction, learned from context.',
        },
        coach: false,
      },
      {
        id: 'embeddings.explore',
        kind: 'explore',
        title: 'Measure the angle',
        prompt: 'Two-dimensional embeddings: king = [0.8, 0.6], queen = [0.7, 0.7], banana = [−0.9, 0.1]. Cosine similarity is the dot product divided by the product of the lengths. Drag the tips or press ×2 length, then pick the true statement.',
        conceptIds: ['emb.cosine', 'emb.vector'],
        interaction: {
          type: 'pick_one',
          visual: { type: 'embed_plane' },
          options: [
            {
              id: 'a',
              label: 'cos(king, queen) ≈ 0.99 and cos(king, banana) ≈ −0.73; doubling queen to [1.4, 1.4] leaves its cosine with king at 0.99.',
              reply: 'Right: king·queen = 0.98, |king| = 1, |queen| ≈ 0.99, so cos ≈ 0.99. king·banana = −0.66 gives cos ≈ −0.73: opposite directions. Doubling a vector doubles both dot product and length, so the cosine is unchanged.',
            },
            {
              id: 'b',
              label: 'Doubling queen to [1.4, 1.4] pushes cos(king, queen) closer to 1, because the vector is now bigger.',
              tag: 'EMB_LENGTH_MEANS_SIMILAR',
              reply: 'Length only says how big a vector is. Press ×2 length: the dot product doubles and ‖b‖ doubles, so the cosine stays 0.990 — cosine compares direction, not size.',
            },
            {
              id: 'c',
              label: 'They are equally close because both vectors have length about 1.',
              tag: 'EMB_IGNORE_DIRECTION',
              reply: 'Length only says how big a vector is. Cosine similarity divides the lengths out and compares direction, which is where meaning lives.',
            },
            {
              id: 'd',
              label: 'You cannot compare them until you know what each axis means.',
              tag: 'EMB_AXES_MEANING',
              reply: 'Individual axes rarely have clean labels. Similarity is measured geometrically across all dimensions at once.',
            },
            {
              id: 'e',
              label: 'Only the first number matters: king starts with 0.8 and queen with 0.7, so they are close.',
              tag: 'EMB_SINGLE_NUMBER',
              reply: 'No single coordinate carries the meaning. Use the whole vector: dot product over every dimension, divided by both lengths.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['king·queen = 0.8×0.7 + 0.6×0.7. Divide by |king|·|queen|.', 'A negative dot product means the vectors point in opposite directions; press ×2 length and watch the cosine stay put.'],
        misconceptions: ['EMB_LENGTH_MEANS_SIMILAR', 'EMB_IGNORE_DIRECTION', 'EMB_AXES_MEANING', 'EMB_SINGLE_NUMBER'],
        feedback: {
          correct: 'Cosine turns "points the same way" into a number between −1 and 1.',
          partial: '',
          incorrect: 'Compute the dot product, then divide by the product of the vector lengths.',
        },
        coach: false,
      },
      {
        id: 'embeddings.check',
        kind: 'explain',
        title: 'King minus man plus woman',
        prompt: 'It is often said that vector("king") − vector("man") + vector("woman") lands near vector("queen"). Explain why vector arithmetic can capture an analogy like this — and what it does not mean.',
        conceptIds: ['emb.cosine', 'emb.vector'],
        interaction: { type: 'explain', placeholder: 'Subtracting man from king leaves…', maxChars: 400 },
        rubric: {
          type: 'keywords',
          components: [
            ['\\bdirection\\b', '\\bvector\\b', '\\boffset\\b', '\\bdifference\\b', '\\barithmetic\\b', '\\bsubtract\\b', '\\bminus\\b', '\\badd\\b', '\\bsame (direction|offset|gap)\\b'],
            ['\\bnot\\b[^.!?]{0,25}\\b(understand|meaning|reason|think|know|conscious)\\b', '\\bapproximate', '\\broughly\\b', '\\bnear(by)?\\b', '\\bstatistic', '\\bco-?occur', '\\bpattern', '\\bdoesn.t (really )?understand\\b', '\\bnot exact\\b', '\\bclose to\\b', '\\bsimilar\\b'],
          ],
          rules: [],
          minWords: 5,
        },
        hints: ['Focus on the difference: what does subtracting "man" from "king" leave behind?', 'Is the result exact, or a statistical regularity learned from lots of text?'],
        misconceptions: ['EMB_ANALOGY_IS_UNDERSTANDING', 'EMB_AXES_MEANING'],
        feedback: {
          correct: 'Right: the difference between "king" and "man" is a direction ("royalty"), and adding it to "woman" lands near "queen". It is a statistical regularity of word co-occurrence, not understanding.',
          partial: 'Partly — say what vector subtraction captures, and that the result is approximate rather than true understanding.',
          incorrect: 'Think of the vectors as directions: the step from man to king, applied to woman, lands near queen — a pattern from text, not comprehension.',
        },
        coach: false,
      },
      {
        id: 'embeddings.code',
        kind: 'code',
        title: 'Code cosine similarity',
        prompt: 'Write `cosine_similarity(a, b)`: the dot product divided by the product of the vectors\' lengths. Return 0.0 if either vector has zero length.',
        conceptIds: ['emb.cosine', 'emb.vector'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'Compute the dot product: the sum of a[i] * b[i].',
            'Compute each vector\'s length: the square root of the sum of squares.',
            'Divide the dot product by the product of lengths; return 0.0 if either length is 0.',
          ],
          starter: `import math

def cosine_similarity(a, b):
    """Return the cosine of the angle between vectors a and b."""
    dot = 0.0
    # Fill in: compute the dot product and both lengths, then divide
    # return 0.0 if either vector has zero length
    return 0.0`,
          tests: [
            { name: 'same direction gives 1', code: 'assert abs(cosine_similarity([1, 0], [2, 0]) - 1.0) < 1e-9' },
            {
              name: 'perpendicular is 0, opposite is -1, zero vector is 0',
              code: 'assert abs(cosine_similarity([1, 0], [0, 1])) < 1e-9\nassert abs(cosine_similarity([1, 0], [-1, 0]) + 1.0) < 1e-9\nassert cosine_similarity([0, 0], [1, 1]) == 0.0',
            },
            {
              name: 'king is closer to queen than to banana',
              code: 'assert cosine_similarity([0.8, 0.6], [0.7, 0.7]) > cosine_similarity([0.8, 0.6], [-0.9, 0.1])',
            },
          ],
          solution: `import math

def cosine_similarity(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    len_a = math.sqrt(sum(x * x for x in a))
    len_b = math.sqrt(sum(y * y for y in b))
    if len_a == 0.0 or len_b == 0.0:
        return 0.0
    return dot / (len_a * len_b)`,
        },
        rubric: { type: 'tests' },
        hints: ['The dot product is `sum(x * y for x, y in zip(a, b))`.', 'A vector\'s length is `math.sqrt(sum(x * x for x in v))`; guard against a zero length.'],
        misconceptions: ['EMB_IGNORE_DIRECTION', 'EMB_LENGTH_MEANS_SIMILAR'],
        feedback: {
          correct: 'That is cosine similarity: dot product normalised by both lengths, so only direction matters.',
          partial: 'Some tests pass. Check the zero-length guard and that you divide by both lengths.',
          incorrect: 'Compute dot = sum(a[i]*b[i]), len_a = sqrt(sum(a[i]^2)), len_b likewise, then dot / (len_a * len_b).',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'embeddings.stretch',
      kind: 'check',
      title: 'Why ignore length?',
      prompt: 'Suppose king = [0.8, 0.6] and king_twice = [1.6, 1.2]. What is cosine_similarity(king, king_twice), and why does cosine ignore vector length?',
      conceptIds: ['emb.cosine'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: '1.0 — cosine divides out both lengths, so scaling a vector does not change its direction or similarity.',
            reply: 'Exactly: doubling a vector doubles both the dot product and the lengths, so the ratio stays 1.0.',
          },
          {
            id: 'b',
            label: '0.5 — doubling the numbers halves the similarity.',
            tag: 'EMB_LENGTH_MEANS_SIMILAR',
            reply: 'Cosine normalises by length; scaling a vector leaves the angle — and the similarity — unchanged.',
          },
          {
            id: 'c',
            label: '0.0 — they are different points, so the similarity is zero.',
            reply: 'Cosine measures the angle between vectors, not the distance between points. Same direction means similarity 1.0.',
          },
          {
            id: 'd',
            label: 'It depends on what each axis means, which we do not know.',
            tag: 'EMB_AXES_MEANING',
            reply: 'The axes do not need labels: cosine similarity is computed from the numbers alone.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: ['king·king_twice = 0.8×1.6 + 0.6×1.2. What is each length?', 'Scaling a vector changes its length but not its direction.'],
      misconceptions: ['EMB_LENGTH_MEANS_SIMILAR', 'EMB_AXES_MEANING'],
      feedback: {
        correct: 'Right: cosine similarity is scale-invariant, which is why it compares direction rather than magnitude.',
        partial: '',
        incorrect: 'Cosine = dot / (|a|·|b|). Doubling a vector doubles both numerator and denominator.',
      },
      coach: false,
      explanation:
        'king·king_twice = 0.8×1.6 + 0.6×1.2 = 2.0, |king| = 1 and |king_twice| = 2, so cosine = 2.0 / (1 × 2) = 1.0. Using direction rather than raw distance means frequent words, whose vectors can be larger, do not automatically look "similar" to everything.',
    },
  },
  {
    id: 'attention',
    number: 8,
    title: 'Attention',
    concept: 'Attention',
    summary: 'Each token looks back and weighs which earlier tokens matter.',
    aha: 'Attention is a weighted lookup: each token asks a question (query), compares it to every earlier token\'s label (key), and mixes their contents (values) by how well they match.',
    steps: [
      {
        id: 'attention.hook',
        kind: 'hook',
        title: 'What does "it" mean?',
        prompt: '"The animal didn\'t cross the street because it was too tired." What should the token "it" pay most attention to, and how does a transformer decide?',
        conceptIds: ['att.weights', 'att.context'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'Only the word right before it, because attention only looks one step back.',
              tag: 'ATT_ONLY_PREVIOUS',
              reply: 'Attention can look at every earlier token, not just the previous one — that is how "it" can reach "animal".',
            },
            {
              id: 'b',
              label: 'It compares its query with every earlier token\'s key, and puts the most weight on "animal".',
              reply: 'Yes. Query–key matching produces a weight for each earlier token, and here "animal" fits "it" best.',
            },
            {
              id: 'c',
              label: 'The position in the sentence alone decides — words at the start always get the most weight.',
              tag: 'ATT_POSITION_ONLY',
              reply: 'Position is added as information, but the weights come from matching the query against each key.',
            },
            {
              id: 'd',
              label: 'A human labelled which word "it" refers to during training.',
              reply: 'No labels are needed for attention: the query–key match is learned from data, not annotated by hand.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Attention lets a word look at every earlier word, not just its neighbour.', 'Think about what the word "it" is searching for: an animal.'],
        misconceptions: ['ATT_ONLY_PREVIOUS', 'ATT_POSITION_ONLY'],
        feedback: {
          correct: 'Now let us turn that matching into numbers.',
          partial: '',
          incorrect: 'Each token compares its query with every earlier key and weights them by the match.',
        },
        coach: false,
      },
      {
        id: 'attention.explore',
        kind: 'explore',
        title: 'Weigh the keys',
        prompt: 'An attention head scores words with dot products. Drag the query on the pad to q = [1, 0]. Keys: animal = [1, 0.2], street = [0, 1], tired = [0.1, 0.9]. Scores q·k are 1.0, 0.0, 0.1; after softmax (T = 1) the weights are 0.5636, 0.2073, 0.2291 — summing to 1.000. Which statement is right?',
        conceptIds: ['att.weights'],
        interaction: {
          type: 'pick_one',
          visual: { type: 'attention_dial' },
          options: [
            {
              id: 'a',
              label: '"animal" gets the largest weight (≈ 0.56) because its key aligns most with the query — yet the other keys still keep 0.21 and 0.23.',
              reply: 'Right: animal·q = 1.0 is the highest score, so softmax gives it the largest share of the attention (0.5636). The others are not zero: 0.2073 and 0.2291, summing to 1.',
            },
            {
              id: 'b',
              label: '"tired" gets the largest weight because it is closest to "it" in the sentence.',
              tag: 'ATT_POSITION_ONLY',
              reply: 'Position is not what sets the weight. "tired" has a small score (0.1), so its weight is only about 0.23.',
            },
            {
              id: 'c',
              label: 'All three get equal weight (1/3 each) because softmax always evens them out.',
              tag: 'ATT_EQUAL_WEIGHT',
              reply: 'Softmax turns scores into probabilities, but unequal scores give unequal weights: here 0.56, 0.21 and 0.23.',
            },
            {
              id: 'd',
              label: '"animal" gets 100% weight because its score is highest, and the others get 0%.',
              tag: 'ATT_WEIGHTS_NOT_PROBABILITIES',
              reply: 'Softmax does not zero out the others. It spreads probability across every key in proportion to exp(score).',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Compare each key to the query with the dot product: 1×1 + 0×0.2 = 1.0.', 'Softmax makes weights positive and sum to 1, but it does not make them equal or zero.'],
        misconceptions: ['ATT_POSITION_ONLY', 'ATT_EQUAL_WEIGHT', 'ATT_WEIGHTS_NOT_PROBABILITIES'],
        feedback: {
          correct: 'High match, high weight — but the other keys keep a share too.',
          partial: '',
          incorrect: 'Compute the dot products, then remember softmax keeps every key with a non-zero weight.',
        },
        coach: false,
      },
      {
        id: 'attention.check',
        kind: 'check',
        title: 'Query, key, value',
        prompt: 'Each token produces three vectors: a query, a key and a value. What is each one for?',
        conceptIds: ['att.weights', 'att.context'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'Query = what this token is looking for; key = what each token offers to match; value = the information actually mixed in, weighted by the match scores.',
              reply: 'Exactly. Query–key matching produces the weights, and the weights decide how much of each value flows into the output.',
            },
            {
              id: 'b',
              label: 'They are three copies of the same vector, so splitting them changes nothing.',
              tag: 'ATT_QKV_SAME',
              reply: 'They come from three different learned weight matrices, so they play different roles.',
            },
            {
              id: 'c',
              label: 'Query is the token\'s position, key is its word, value is its probability.',
              tag: 'ATT_QKV_CONFUSED',
              reply: 'Keep the roles straight: query asks, key offers a match, value carries the content that gets blended.',
            },
            {
              id: 'd',
              label: 'The values are the attention weights, and the keys are the outputs.',
              tag: 'ATT_QKV_CONFUSED',
              reply: 'The weights come from query–key matching, and they decide how much of each value is mixed.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Query = what am I looking for; key = what do I offer; value = what do I pass along.', 'The weights come from query–key matching, and they decide how much of each value is mixed.'],
        misconceptions: ['ATT_QKV_SAME', 'ATT_QKV_CONFUSED'],
        feedback: {
          correct: 'That is the whole attention block: match queries to keys, then mix values by the weights.',
          partial: '',
          incorrect: 'Query asks, key offers a match, value carries the information that gets mixed.',
        },
        coach: false,
      },
      {
        id: 'attention.code',
        kind: 'code',
        title: 'Code attention weights',
        prompt: 'Write `attention_weights(query, keys)` — score each key with the dot product of query and key, then apply softmax so the weights are positive and sum to 1. Return one weight per key.',
        conceptIds: ['att.weights', 'att.context'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'Compute score[i] = dot(query, keys[i]) for each key.',
            'Subtract the largest score, exponentiate each score, and sum them.',
            'Divide each exponentiated score by the total and return the list of weights.',
          ],
          starter: `import math

def attention_weights(query, keys):
    """Return softmax(dot(query, key)) for each key."""
    scores = [0.0 for _ in keys]
    # Fill in: fill scores with dot(query, key), then apply softmax
    return []`,
          tests: [
            {
              name: 'weights are probabilities that sum to 1',
              code: 'w = attention_weights([1, 0], [[1, 0.2], [0, 1], [0.1, 0.9]])\nassert abs(sum(w) - 1.0) < 1e-9\nassert all(x > 0 for x in w)',
            },
            {
              name: 'the best-matching key gets the largest weight',
              code: 'w = attention_weights([1, 0], [[1, 0.2], [0, 1], [0.1, 0.9]])\nassert w[0] > w[1] and w[0] > w[2]\nassert abs(w[0] - 0.5636) < 0.001',
            },
            {
              name: 'equal scores give equal weights',
              code: 'w = attention_weights([0, 0], [[1, 0], [0, 1]])\nassert abs(w[0] - 0.5) < 1e-9 and abs(w[1] - 0.5) < 1e-9',
            },
          ],
          solution: `import math

def attention_weights(query, keys):
    scores = [sum(q * k for q, k in zip(query, key)) for key in keys]
    m = max(scores)
    exps = [math.exp(s - m) for s in scores]
    total = sum(exps)
    return [e / total for e in exps]`,
        },
        rubric: { type: 'tests' },
        hints: ['Dot product: `sum(q * k for q, k in zip(query, key))`.', 'Subtract `max(scores)` before `math.exp` to avoid overflow, then divide by the sum.'],
        misconceptions: ['ATT_EQUAL_WEIGHT', 'ATT_WEIGHTS_NOT_PROBABILITIES'],
        feedback: {
          correct: 'Dot products score the match, softmax turns the scores into weights — the core of one attention head.',
          partial: 'Some tests pass. Check the dot product and that the weights sum to 1.',
          incorrect: 'Score each key with dot(query, key), subtract the max, exponentiate, then divide by the total.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'attention.stretch',
      kind: 'check',
      title: 'Why divide by √d?',
      prompt: 'In real transformers each score is dot(q, k) / √d, where d is the vector size (say 64). Why divide by √d?',
      conceptIds: ['att.weights'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'Larger vectors give larger dot products; dividing by √d keeps scores in a range where softmax stays sensitive instead of saturating on one token.',
            reply: 'Exactly. For random vectors of size d, dot products have standard deviation ≈ √d, so scaling by 1/√d keeps score variance near 1.',
          },
          {
            id: 'b',
            label: 'To make the weights add up to 1; softmax cannot do that on its own.',
            reply: 'Softmax already normalises the weights to sum to 1. The scaling keeps the scores themselves from growing too large.',
          },
          {
            id: 'c',
            label: 'To force all attention weights to be equal.',
            tag: 'ATT_EQUAL_WEIGHT',
            reply: 'Scaling keeps the weights from collapsing onto one token; it does not make them equal.',
          },
          {
            id: 'd',
            label: 'To remove the need for queries and keys.',
            tag: 'ATT_QKV_SAME',
            reply: 'Queries and keys are still essential — they are what produce the scores being scaled.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: ['How big is the dot product of two random d-dimensional vectors?', 'What happens to softmax when one score is much larger than the rest?'],
      misconceptions: ['ATT_EQUAL_WEIGHT', 'ATT_QKV_SAME'],
      feedback: {
        correct: 'Right: the 1/√d scaling keeps softmax out of saturation and preserves useful gradients.',
        partial: '',
        incorrect: 'Bigger dot products make softmax put nearly all weight on one key; 1/√d controls the scale.',
      },
      coach: false,
      explanation:
        'For random vectors of size d, dot products have standard deviation ≈ √d. Without scaling, scores for d = 64 are roughly 8× larger, so softmax saturates and puts almost all weight on one key, giving tiny gradients. Dividing by √d keeps score variance near 1.',
    },
  },
  {
    id: 'convolution',
    number: 9,
    title: 'Convolution',
    concept: 'Convolution',
    summary: 'Slide small filters over an image to find features.',
    aha: 'A convolution slides a small filter over the image, multiplying and adding: each filter turns raw pixel numbers into a map of where its pattern appears.',
    steps: [
      {
        id: 'convolution.hook',
        kind: 'hook',
        title: 'Finding an edge',
        prompt: 'A photo is a grid of brightness numbers, 0 (black) to 255 (white). How does a vision network find the edge of a cup in that grid?',
        conceptIds: ['cv.filter'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'It compares the whole image to a stored picture of a cup.',
              tag: 'CV_FILTER_WHOLE_IMAGE',
              reply: 'Networks build up edges and textures from small local patterns; they do not look up whole stored pictures.',
            },
            {
              id: 'b',
              label: 'It slides small filters over the image; each filter responds to a local pattern such as an edge.',
              reply: 'Yes. Each filter is a tiny grid of weights, and its output map shows where its pattern occurs.',
            },
            {
              id: 'c',
              label: 'Each pixel already carries a label like "cup" or "table".',
              tag: 'CV_PIXELS_HAVE_LABELS',
              reply: 'Pixels are only numbers — brightness values, not labels. The network discovers features from those numbers.',
            },
            {
              id: 'd',
              label: 'It only needs the single brightest pixel in the image.',
              tag: 'CV_SINGLE_PIXEL',
              reply: 'One pixel is not enough to see structure. An edge is a pattern across neighbouring pixels.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Think about how an edge looks locally: a change in brightness between neighbouring pixels.', 'A filter is a small grid of weights that slides across the image.'],
        misconceptions: ['CV_FILTER_WHOLE_IMAGE', 'CV_PIXELS_HAVE_LABELS', 'CV_SINGLE_PIXEL'],
        feedback: {
          correct: 'Now run one filter by hand.',
          partial: '',
          incorrect: 'Vision networks start from small local patterns like edges, found by sliding filters.',
        },
        coach: false,
      },
      {
        id: 'convolution.explore',
        kind: 'explore',
        title: 'Convolve by hand',
        prompt: 'A 3×3 brightness image [[1, 2, 3], [4, 5, 6], [7, 8, 9]] is multiplied element-by-element with a 2×2 filter and summed. Move the window to the top-left position (it starts there): the patch is [[1, 2], [4, 5]] and the diagonal filter is [[1, 0], [0, −1]]. What is the output at the top-left position, and what does the filter detect?',
        conceptIds: ['cv.filter', 'cv.feature'],
        interaction: {
          type: 'pick_one',
          visual: { type: 'conv_window' },
          options: [
            {
              id: 'a',
              label: '−4 — the filter responds to brightness falling from top-left to bottom-right (a diagonal edge).',
              reply: 'Right: 1×1 + 2×0 + 4×0 + 5×(−1) = 1 − 5 = −4, the running sum shown in the visual. The filter compares the top-left pixel with the bottom-right one — and because the same filter slides everywhere, all four outputs are −4.',
            },
            {
              id: 'b',
              label: '12 — the sum of the four patch values.',
              tag: 'CV_FILTER_SUM_ONLY',
              reply: 'A convolution multiplies matching positions first, then sums: 1×1 + 2×0 + 4×0 + 5×(−1) = −4, not the plain sum 12.',
            },
            {
              id: 'c',
              label: '3 — the average of the four patch values.',
              tag: 'CV_FILTER_AVERAGE',
              reply: 'A convolution is a weighted sum, not an average. The weights 1 and −1 subtract the bottom-right pixel from the top-left one.',
            },
            {
              id: 'd',
              label: '1 — the top-left pixel, since the other weights are zero or negative.',
              tag: 'CV_IGNORE_NEGATIVE_WEIGHTS',
              reply: 'Negative weights matter: the −1 multiplies the pixel 5, contributing −5, so the output is 1 − 5 = −4.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Multiply matching positions: 1×1 + 2×0 + 4×0 + 5×(−1).', 'The filter has a positive weight top-left and a negative weight bottom-right.'],
        misconceptions: ['CV_FILTER_SUM_ONLY', 'CV_FILTER_AVERAGE', 'CV_IGNORE_NEGATIVE_WEIGHTS'],
        feedback: {
          correct: 'Multiply, sum, slide — that is a convolution. The output grid is the feature map.',
          partial: '',
          incorrect: 'Multiply each patch value by the matching filter weight, then add them all up.',
        },
        coach: false,
      },
      {
        id: 'convolution.check',
        kind: 'check',
        title: 'Why share weights?',
        prompt: 'A 64×64 image fed to a fully connected layer of 1,000 units needs about 4 million weights. A 3×3 convolution filter has just 9 weights, shared across every position. Why is weight sharing useful for images?',
        conceptIds: ['cv.filter', 'cv.feature'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'The same pattern (like an edge) is useful anywhere in the image, and sharing one small filter keeps the parameter count tiny.',
              reply: 'Exactly. Translation-invariant features plus far fewer parameters — that is why convolutions dominate vision.',
            },
            {
              id: 'b',
              label: 'Each pixel needs its own private weight to be understood.',
              tag: 'CV_NO_WEIGHT_SHARING',
              reply: 'That is the fully connected approach, with millions of weights. Sharing a small filter is what makes convolution efficient.',
            },
            {
              id: 'c',
              label: 'A filter has to see the entire image at once to detect an edge.',
              tag: 'CV_FILTER_WHOLE_IMAGE',
              reply: 'A filter sees only a small local patch at a time. Stacking layers lets later filters combine those local features.',
            },
            {
              id: 'd',
              label: 'Convolution only works on 3×3 images.',
              reply: 'The filter is 3×3, not the image. Convolution slides over any image size.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['How many weights does a 3×3 filter have? How many would a fully connected layer need?', 'Does an edge look different when it appears in the top-left versus the bottom-right?'],
        misconceptions: ['CV_NO_WEIGHT_SHARING', 'CV_FILTER_WHOLE_IMAGE'],
        feedback: {
          correct: 'One small filter, reused everywhere: fewer weights and the same feature found wherever it appears.',
          partial: '',
          incorrect: 'Sharing weights exploits the fact that image patterns are useful at any location.',
        },
        coach: false,
      },
      {
        id: 'convolution.code',
        kind: 'code',
        title: 'Code a 2-D convolution',
        prompt: 'Write `convolve2d(image, kernel)` that slides a 2-D kernel over a 2-D image and returns the valid output grid (no padding). Each output cell is the sum of image[i+di][j+dj] * kernel[di][dj].',
        conceptIds: ['cv.filter', 'cv.feature'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'Output height = len(image) - len(kernel) + 1; output width = len(image[0]) - len(kernel[0]) + 1.',
            'For each output position (i, j), multiply the overlapping patch by the kernel element by element and sum.',
            'Append each sum to the output row, then return the grid of rows.',
          ],
          starter: `def convolve2d(image, kernel):
    """Return the valid 2-D convolution of image with kernel."""
    kh, kw = len(kernel), len(kernel[0])
    out = []
    # Fill in: loop over every valid top-left position, sum the elementwise product
    return out`,
          tests: [
            { name: 'a 1x1 kernel scales every pixel', code: 'img = [[1, 2], [3, 4]]\nassert convolve2d(img, [[2]]) == [[2, 4], [6, 8]]' },
            { name: 'diagonal filter on the 3x3 patch gives all -4', code: 'patch = [[1, 2, 3], [4, 5, 6], [7, 8, 9]]\nassert convolve2d(patch, [[1, 0], [0, -1]]) == [[-4, -4], [-4, -4]]' },
            {
              name: 'output shape shrinks by kernel size minus one',
              code: 'out = convolve2d([[1] * 4 for _ in range(4)], [[1, 0, 0], [0, 1, 0], [0, 0, 1]])\nassert len(out) == 2 and len(out[0]) == 2\nassert out[0][0] == 3',
            },
          ],
          solution: `def convolve2d(image, kernel):
    kh, kw = len(kernel), len(kernel[0])
    h, w = len(image), len(image[0])
    out = []
    for i in range(h - kh + 1):
        row = []
        for j in range(w - kw + 1):
            total = 0
            for di in range(kh):
                for dj in range(kw):
                    total += image[i + di][j + dj] * kernel[di][dj]
            row.append(total)
        out.append(row)
    return out`,
        },
        rubric: { type: 'tests' },
        hints: ['Loop `i` from 0 to `len(image) - kh` and `j` from 0 to `len(image[0]) - kw`.', 'Inside, sum `image[i + di][j + dj] * kernel[di][dj]` for every `di, dj`.'],
        misconceptions: ['CV_FILTER_SUM_ONLY', 'CV_IGNORE_NEGATIVE_WEIGHTS'],
        feedback: {
          correct: 'That is the exact operation a vision network repeats with learned filters.',
          partial: 'Some tests pass. Check the output bounds and the multiply-then-sum order.',
          incorrect: 'For each output cell, multiply the overlapping patch by the kernel and sum; do not include cells that run past the edge.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'convolution.stretch',
      kind: 'check',
      title: 'Stacking filters',
      prompt: 'A first convolution layer has 32 filters; a second layer reads its 32 feature maps. What does the second layer detect?',
      conceptIds: ['cv.feature'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'Combinations of the first layer\'s simple features — edges arranged into corners, textures and object parts.',
            reply: 'Exactly. Each layer combines the previous layer\'s feature maps into larger, more complex patterns.',
          },
          {
            id: 'b',
            label: 'Only the same edges again, because every filter is 3×3.',
            reply: 'A 3×3 filter over several feature maps sees combinations: edges in specific arrangements become corners, curves and textures.',
          },
          {
            id: 'c',
            label: 'It has to look at the whole image at once, so it stops using filters.',
            tag: 'CV_FILTER_WHOLE_IMAGE',
            reply: 'Each filter still looks at a local patch — just across several feature maps at once.',
          },
          {
            id: 'd',
            label: 'Nothing useful unless every pixel gets its own weight.',
            tag: 'CV_NO_WEIGHT_SHARING',
            reply: 'Shared filters still stack effectively: a small set of weights reused across the image builds up rich features layer by layer.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: ['What can you build by combining edge maps from the first layer?', 'Think about how a corner is made of two edges meeting.'],
      misconceptions: ['CV_FILTER_WHOLE_IMAGE', 'CV_NO_WEIGHT_SHARING'],
      feedback: {
        correct: 'Right: early layers find edges, later layers compose them into parts and objects.',
        partial: '',
        incorrect: 'Later filters read multiple feature maps from earlier layers, so they detect combinations of simple features.',
      },
      coach: false,
      explanation:
        'Early filters respond to simple local patterns (edges, colour blobs). Stacked convolution layers combine those maps, so later filters see larger patterns built from earlier ones — corners, textures and eventually object parts — while still sharing a small number of weights.',
    },
  },
  {
    id: 'diffusion',
    number: 10,
    title: 'Diffusion',
    concept: 'Diffusion Models',
    summary: 'Learn to undo noise, one small step at a time, and you can generate images.',
    aha: 'A diffusion model does not draw an image in one go — it learns to remove a little noise at a time, so generating is just denoising from pure static.',
    steps: [
      {
        id: 'diffusion.hook',
        kind: 'hook',
        title: 'From static to image',
        prompt: 'A diffusion model generates an image starting from pure random noise. What is the core skill it learns during training?',
        conceptIds: ['diff.noise', 'diff.reverse'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'To map noise straight to a finished image in one jump.',
              tag: 'DIFF_ONE_SHOT',
              reply: 'Standard diffusion does not jump from noise to image in one step; it learns many small denoising steps.',
            },
            {
              id: 'b',
              label: 'To look at a noisy image and predict the noise that was added, so it can subtract a little of it.',
              reply: 'Yes. Training adds known noise to real images and asks the model to predict it; generation reverses that process step by step.',
            },
            {
              id: 'c',
              label: 'To store the training images and copy the nearest one.',
              tag: 'DIFF_MEMORIZE_COPY',
              reply: 'It learns a denoising function, not a lookup table. It does not need to store the training set.',
            },
            {
              id: 'd',
              label: 'To sharpen the noise until edges appear.',
              tag: 'DIFF_SHARPEN_NOISE',
              reply: 'Sharpening random noise only makes sharper noise. The model predicts structured noise to remove, revealing structure step by step.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Training adds noise to real images; what is the model asked to predict?', 'Generation runs the process in reverse, starting from pure noise.'],
        misconceptions: ['DIFF_ONE_SHOT', 'DIFF_MEMORIZE_COPY', 'DIFF_SHARPEN_NOISE'],
        feedback: {
          correct: 'Now compare the forward and reverse processes.',
          partial: '',
          incorrect: 'The core skill is predicting added noise, then subtracting it step by step.',
        },
        coach: false,
      },
      {
        id: 'diffusion.explore',
        kind: 'explore',
        title: 'Forward vs reverse',
        prompt: 'Forward: take a real image x₀ and mix in noise, x_t = √α·x₀ + √(1−α)·ε, until α = 0 gives pure noise (drag α or press Add noise). Reverse: start from pure noise and apply the learned denoiser many times (press Denoise). Why is generation iterative?',
        conceptIds: ['diff.noise', 'diff.reverse'],
        interaction: {
          type: 'pick_one',
          visual: { type: 'diffusion_grid' },
          options: [
            {
              id: 'a',
              label: 'Each reverse step removes only a little noise; repeating the small denoising step turns static into a coherent image.',
              reply: 'Exactly. Every step solves an easy subproblem — remove a bit of noise — and together they build the image, just as the Denoise button steps α from 0 to 1.',
            },
            {
              id: 'b',
              label: 'Because at generation time the model needs the original clean image to reverse the noise.',
              tag: 'DIFF_NEEDS_ORIGINAL',
              reply: 'There is no clean image at generation time — that is the point. The model predicts the noise from the noisy image alone.',
            },
            {
              id: 'c',
              label: 'Because each reverse step adds more noise until an image appears.',
              tag: 'DIFF_REVERSE_ADDS_NOISE',
              reply: 'Reverse goes from noise toward data: it removes noise. The forward process is the one that adds it.',
            },
            {
              id: 'd',
              label: 'One big denoising step would work equally well; the loop is only for show.',
              tag: 'DIFF_ONE_SHOT',
              reply: 'Predicting the final clean image from pure noise in one jump is far harder; many small steps each solve an easier subproblem.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['What does each reverse step do to the amount of noise?', 'Is a single huge jump from noise to image easier or harder than many small corrections?'],
        misconceptions: ['DIFF_NEEDS_ORIGINAL', 'DIFF_REVERSE_ADDS_NOISE', 'DIFF_ONE_SHOT'],
        feedback: {
          correct: 'Forward adds noise, reverse removes it — and small reverse steps are what make generation learnable.',
          partial: '',
          incorrect: 'Reverse denoising removes a little noise per step, starting from pure noise.',
        },
        coach: false,
      },
      {
        id: 'diffusion.check',
        kind: 'check',
        title: 'Why small steps?',
        prompt: 'Generating a sharp 512×512 image directly from pure noise in one shot means mapping a random vector to one of enormously many possible images — a very hard, multi-modal problem. What does splitting generation into many small denoising steps buy?',
        conceptIds: ['diff.reverse', 'diff.noise'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'Each step only has to make a small, easy correction using the current partially-denoised image, so the model can guide the next step.',
              reply: 'Exactly. Conditioning on the current noisy image turns one impossible jump into a sequence of tractable corrections.',
            },
            {
              id: 'b',
              label: 'It makes the model smaller, because each step only processes a few pixels.',
              tag: 'DIFF_SMALLER_MODEL',
              reply: 'The same network runs at every step; splitting the work does not shrink the model.',
            },
            {
              id: 'c',
              label: 'It guarantees the output is exactly one of the training images.',
              tag: 'DIFF_MEMORIZE_COPY',
              reply: 'Diffusion generates new images by denoising fresh random noise; it does not copy a training example.',
            },
            {
              id: 'd',
              label: 'It removes the need to train on noisy images at all.',
              tag: 'DIFF_NO_NOISY_TRAINING',
              reply: 'Training is exactly about noisy images: the model learns to predict the noise that was added to a clean image.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Compare one huge leap from noise to image with many small corrections.', 'Each step can look at the partially-denoised image to decide what to fix next.'],
        misconceptions: ['DIFF_SMALLER_MODEL', 'DIFF_MEMORIZE_COPY', 'DIFF_NO_NOISY_TRAINING'],
        feedback: {
          correct: 'Many easy conditional steps beat one impossible unconditional jump — that is why diffusion works so well.',
          partial: '',
          incorrect: 'Small steps make each prediction easier and let the model use the current noisy image as a guide.',
        },
        coach: false,
      },
      {
        id: 'diffusion.code',
        kind: 'code',
        title: 'Code the forward noise',
        prompt: 'Write `forward_noise(image, noise, alpha)` — the forward diffusion formula for a list of pixel values: √alpha · image + √(1 − alpha) · noise. At alpha = 1 the result is the clean image; at alpha = 0 it is pure noise.',
        conceptIds: ['diff.noise', 'diff.reverse'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'Compute the two weights: math.sqrt(alpha) and math.sqrt(1 - alpha).',
            'For each pixel, combine weight_img * pixel + weight_noise * noise_pixel.',
            'Return the list of noisy pixel values.',
          ],
          starter: `import math

def forward_noise(image, noise, alpha):
    """Mix an image with noise: sqrt(alpha) * image + sqrt(1 - alpha) * noise."""
    # Fill in: compute both square-root weights, then mix element by element
    return list(image)`,
          tests: [
            { name: 'alpha = 1 returns the clean image', code: 'assert forward_noise([10.0, 20.0], [3.0, 4.0], 1.0) == [10.0, 20.0]' },
            { name: 'alpha = 0 returns pure noise', code: 'assert forward_noise([10.0, 20.0], [3.0, 4.0], 0.0) == [3.0, 4.0]' },
            {
              name: 'alpha = 0.25 keeps half the image',
              code: 'out = forward_noise([10.0, 20.0], [0.0, 0.0], 0.25)\nassert abs(out[0] - 5.0) < 1e-9 and abs(out[1] - 10.0) < 1e-9',
            },
          ],
          solution: `import math

def forward_noise(image, noise, alpha):
    w_img = math.sqrt(alpha)
    w_noise = math.sqrt(1 - alpha)
    return [w_img * x + w_noise * e for x, e in zip(image, noise)]`,
        },
        rubric: { type: 'tests' },
        hints: ['Use `math.sqrt(alpha)` and `math.sqrt(1 - alpha)`.', 'Multiply each image pixel by the first weight and each noise value by the second, then add.'],
        misconceptions: ['DIFF_REVERSE_ADDS_NOISE', 'DIFF_NEEDS_ORIGINAL'],
        feedback: {
          correct: 'That is the forward process in one line: a controlled mix of image and noise.',
          partial: 'Some tests pass. Check both square-root weights and the order of the mix.',
          incorrect: 'Return sqrt(alpha)*pixel + sqrt(1-alpha)*noise for each pair of values.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'diffusion.stretch',
      kind: 'check',
      title: 'Classifier-free guidance',
      prompt: 'At generation time, a text-conditioned diffusion model predicts noise twice at each step: once with the prompt and once without it (unconditional). It then extrapolates: pred = uncond + scale · (cond − uncond), with scale > 1. What does a larger scale do?',
      conceptIds: ['diff.reverse'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'Pushes the image further toward what the prompt describes, often trading some diversity or realism for prompt adherence.',
            reply: 'Exactly. Guidance amplifies the conditional direction, so the result matches the prompt more strongly.',
          },
          {
            id: 'b',
            label: 'Removes the prompt from the process entirely.',
            reply: 'The unconditional prediction is subtracted but the conditional direction is scaled up — the prompt guides the step more strongly, not less.',
          },
          {
            id: 'c',
            label: 'Adds more noise to the forward process.',
            tag: 'DIFF_REVERSE_ADDS_NOISE',
            reply: 'Guidance only steers the reverse (denoising) step; it does not change the forward noising process.',
          },
          {
            id: 'd',
            label: 'Guarantees the result is an exact training image matching the prompt.',
            tag: 'DIFF_MEMORIZE_COPY',
            reply: 'Guidance steers generation from fresh noise; it does not look up or copy training images.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: ['Look at the formula: what happens to the difference cond − uncond as scale grows?', 'What is the trade-off of following the prompt more strongly?'],
      misconceptions: ['DIFF_REVERSE_ADDS_NOISE', 'DIFF_MEMORIZE_COPY'],
      feedback: {
        correct: 'Right: larger guidance means stronger prompt adherence, usually with less diversity and a risk of oversaturation.',
        partial: '',
        incorrect: 'Scaling (cond − uncond) amplifies the prompt direction, pushing the image toward the prompt.',
      },
      coach: false,
      explanation:
        'Classifier-free guidance steers each denoising step along the direction from the unconditional prediction to the conditional one. A guidance scale above 1 amplifies that direction, making the output match the prompt more strongly; too high and images can look oversaturated or less diverse.',
    },
  },
  {
    id: 'rag',
    number: 11,
    title: 'Retrieval & RAG',
    concept: 'Vector databases',
    summary: 'Store meaning as vectors, retrieve the best chunks, and ground the answer in them.',
    aha: 'RAG = embed every chunk, retrieve the top-k most similar ones to the question, and hand them to the model as context so the answer is grounded in real text you can cite.',
    steps: [
      {
        id: 'rag.hook',
        kind: 'hook',
        title: 'How does a chatbot read the docs?',
        prompt: 'A company wants its chatbot to answer questions about its own help centre. The docs are too long to paste into every prompt and change every week. What does RAG (retrieval-augmented generation) do?',
        conceptIds: ['rag.retrieve', 'rag.ground'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'On every question the model reads the entire document database from start to finish.',
              tag: 'RAG_MODEL_READS_ALL',
              reply: 'Reading everything on every question would be slow, costly and easy to lose in. RAG retrieves only the few chunks most similar to the question and puts those in the context.',
            },
            {
              id: 'b',
              label: 'Before answering, it embeds the question, retrieves the most similar chunks from a vector database, and puts them in the model\'s context to ground the answer.',
              reply: 'Yes. Retrieval finds the relevant chunks by embedding similarity; generation answers from those chunks and can cite them.',
            },
            {
              id: 'c',
              label: 'It searches the docs for chunks that contain the exact keywords from the question.',
              tag: 'RAG_KEYWORD_SEARCH',
              reply: 'Keyword search misses paraphrases. Embedding retrieval matches meaning: "I forgot my login" can find "Reset via Settings › Security" with no shared words.',
            },
            {
              id: 'd',
              label: 'It fine-tunes the model on the documents so the knowledge is stored in the weights.',
              reply: 'Fine-tuning bakes knowledge into weights, which goes stale and cannot cite sources. RAG keeps the documents outside the model, so they stay fresh and every answer can point to its evidence.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'b' },
        hints: ['Think about a library: you do not read every book — you look up the few pages that answer the question.', 'What does the "R" in RAG stand for, and where does the retrieved text go?'],
        misconceptions: ['RAG_MODEL_READS_ALL', 'RAG_KEYWORD_SEARCH'],
        feedback: {
          correct: 'Now see retrieval happen on the embedding map.',
          partial: '',
          incorrect: 'RAG retrieves a few relevant chunks by embedding similarity and gives them to the model as context.',
        },
        coach: false,
      },
      {
        id: 'rag.explore',
        kind: 'explore',
        title: 'Match meaning, not words',
        prompt: 'On the map, press the preset query “I forgot my login”. It shares no words with “Reset via Settings › Security” (chunk C1), yet C1 ranks #1 with cosine ≈ 0.99. Drag the query around and try other presets. Why did a word-free match win?',
        conceptIds: ['rag.embed', 'rag.retrieve'],
        interaction: {
          type: 'pick_one',
          visual: { type: 'rag_map' },
          options: [
            {
              id: 'a',
              label: 'Embeddings put texts with the same meaning near each other, so retrieval scores similarity by direction (cosine) — not by shared words.',
              reply: 'Right: the query and C1 point in almost the same direction, so cosine ≈ 0.99. A keyword search would have missed it because no words overlap.',
            },
            {
              id: 'b',
              label: 'The retriever fell back to keyword matching and matched the word "login" inside C1.',
              tag: 'RAG_KEYWORD_SEARCH',
              reply: 'C1 is "Reset via Settings › Security" — it contains neither "forgot" nor "login". The match came from the embedding vectors, not shared words.',
            },
            {
              id: 'c',
              label: 'C1 ranked first only because it is listed first in the database.',
              tag: 'RAG_MODEL_READS_ALL',
              reply: 'Order comes from the cosine score, not storage order. Drag the query toward "Refund policy" and watch C3 climb to #1.',
            },
            {
              id: 'd',
              label: 'The model read every chunk and chose the best one.',
              tag: 'RAG_MODEL_READS_ALL',
              reply: 'The retriever picks the top-k by similarity before the model sees anything; the model only reads those k chunks in the context.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Compare the directions of the query vector and each chunk vector, not their text.', 'Cosine similarity = dot / (‖a‖·‖b‖); larger means the vectors point more nearly the same way.'],
        misconceptions: ['RAG_KEYWORD_SEARCH', 'RAG_MODEL_READS_ALL'],
        feedback: {
          correct: 'Retrieval is a similarity search in embedding space — meaning, not spelling.',
          partial: '',
          incorrect: 'The query and chunk are compared as vectors by cosine similarity, so texts with the same meaning match even with no shared words.',
        },
        coach: false,
      },
      {
        id: 'rag.check',
        kind: 'check',
        title: 'How many chunks?',
        prompt: 'The retriever passes the top-k chunks (k = 3 in the map) into the context sent to the model. What is the trade-off in choosing k?',
        conceptIds: ['rag.retrieve', 'rag.ground'],
        interaction: {
          type: 'pick_one',
          options: [
            {
              id: 'a',
              label: 'Too small a k can miss a piece of evidence the answer needs; too large a k adds irrelevant chunks that distract the model and cost tokens.',
              reply: 'Exactly. With k = 1 the answer may lack the second detail; with k = 4 the shipping chunk sneaks in. Good RAG picks a k that covers the evidence without flooding the context.',
            },
            {
              id: 'b',
              label: 'k = 1 is always best, because the single most similar chunk is the only one that matters.',
              tag: 'RAG_TOP1_ALWAYS_ENOUGH',
              reply: 'One chunk is rarely enough: the answer here needs both where to go (C1) and the password rule (C2). Retrieval passes several chunks so the model can combine them.',
            },
            {
              id: 'c',
              label: 'k should be every chunk in the database, so the model has all the facts.',
              tag: 'RAG_MODEL_READS_ALL',
              reply: 'Passing everything defeats retrieval: it is slow, expensive, and irrelevant chunks crowd out the useful ones. Retrieval exists to narrow the context to what is likely relevant.',
            },
            {
              id: 'd',
              label: 'k only changes how fast the database is queried; it has no effect on the answer.',
              tag: 'RAG_TOP1_ALWAYS_ENOUGH',
              reply: 'k decides which evidence reaches the model. Change k in the map from 1 to 4 and watch the context box and the cited answer change.',
            },
          ],
        },
        rubric: { type: 'choice', correct: 'a' },
        hints: ['Look at the context box in the map when k = 1 versus k = 4.', 'What does the model lose if the needed chunk is not in the top-k? What does it lose if unrelated chunks are?'],
        misconceptions: ['RAG_TOP1_ALWAYS_ENOUGH', 'RAG_MODEL_READS_ALL'],
        feedback: {
          correct: 'Right: k balances recall (enough evidence) against noise and cost.',
          partial: '',
          incorrect: 'k trades missing evidence against irrelevant context — too few chunks miss facts, too many distract the model.',
        },
        coach: false,
      },
      {
        id: 'rag.code',
        kind: 'code',
        title: 'Code top-k retrieval',
        prompt: 'Write `retrieve(query_vec, chunk_vecs, k)` that returns the indices of the `k` chunks most similar to `query_vec`, best match first, using cosine similarity (a helper is already written).',
        conceptIds: ['rag.retrieve', 'rag.embed'],
        interaction: {
          type: 'code',
          language: 'python',
          pseudocode: [
            'Score every chunk: score = cosine(query_vec, chunk_vecs[i]) together with its index i.',
            'Sort the (score, index) pairs by score, highest first.',
            'Return the indices of the first k pairs as a list.',
          ],
          starter: `import math

def cosine(a, b):
    """Return the cosine similarity between vectors a and b."""
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)

def retrieve(query_vec, chunk_vecs, k):
    """Return the indices of the k chunks most similar to query_vec, best first."""
    # Fill in: score every chunk with cosine(), sort highest first, return the first k indices
    return []`,
          tests: [
            {
              name: 'the most similar chunk comes first',
              code: 'assert retrieve([1, 0], [[0, 1], [1, 0], [0.7, 0.7]], 1) == [1]',
            },
            {
              name: 'returns k indices in descending similarity',
              code: 'r = retrieve([0.8, 0.6], [[-0.9, 0.1], [0.7, 0.7], [0.8, 0.6]], 2)\nassert r == [2, 1]',
            },
            {
              name: 'k larger than the number of chunks returns them all',
              code: 'r = retrieve([1, 0], [[1, 0], [0, 1]], 5)\nassert sorted(r) == [0, 1] and r[0] == 0',
            },
          ],
          solution: `import math

def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)

def retrieve(query_vec, chunk_vecs, k):
    scored = [(cosine(query_vec, chunk), i) for i, chunk in enumerate(chunk_vecs)]
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [i for _, i in scored[:k]]`,
        },
        rubric: { type: 'tests' },
        hints: ['Build a list of pairs: `[(cosine(query_vec, c), i) for i, c in enumerate(chunk_vecs)]`.', 'Sort with `scored.sort(key=lambda pair: pair[0], reverse=True)` and return `[i for _, i in scored[:k]]`.'],
        misconceptions: ['RAG_KEYWORD_SEARCH', 'RAG_TOP1_ALWAYS_ENOUGH'],
        feedback: {
          correct: 'That is a vector-database query in miniature: score by cosine, sort, keep the top k.',
          partial: 'Some tests pass. Check that you sort by score descending and return indices (not vectors).',
          incorrect: 'Score each chunk with cosine(query_vec, chunk), sort the (score, index) pairs highest first, and return the first k indices.',
        },
        coach: false,
      },
    ],
    stretch: {
      id: 'rag.stretch',
      kind: 'check',
      title: 'Why chunk at all?',
      prompt: 'A help centre has long articles. Instead of embedding each whole article as one vector, RAG splits each article into small chunks (a few sentences each) and embeds every chunk. Why?',
      conceptIds: ['rag.embed', 'rag.retrieve'],
      interaction: {
        type: 'pick_one',
        options: [
          {
            id: 'a',
            label: 'One vector per article blurs many topics together; small chunks give sharper matches and let the context hold just the relevant passage.',
            reply: 'Exactly. Chunking keeps each embedding focused on one idea, so the top-k hits are precise and fit the context window.',
          },
          {
            id: 'b',
            label: 'Because embeddings can only represent a few sentences at a time and fail on longer text.',
            reply: 'Embedding models can embed long text — the problem is that a long vector averages many topics, so it matches everything weakly.',
          },
          {
            id: 'c',
            label: 'So the retriever can search for exact keywords inside each chunk.',
            tag: 'RAG_KEYWORD_SEARCH',
            reply: 'Chunking is not about keyword search. Each chunk is still matched by embedding similarity; smaller chunks simply have sharper, single-topic vectors.',
          },
          {
            id: 'd',
            label: 'So the model reads every chunk and picks the answer itself.',
            tag: 'RAG_MODEL_READS_ALL',
            reply: 'The retriever picks the top-k chunks by similarity; the model only reads those few in its context.',
          },
        ],
      },
      rubric: { type: 'choice', correct: 'a' },
      hints: ['Think about what a single vector for a 2,000-word article has to summarise.', 'What happens to a similarity score when the vector averages ten different topics?'],
      misconceptions: ['RAG_KEYWORD_SEARCH', 'RAG_MODEL_READS_ALL'],
      feedback: {
        correct: 'Right: smaller chunks mean sharper embeddings, more precise retrieval and a cleaner context.',
        partial: '',
        incorrect: 'A whole-article vector averages many topics; small chunks keep each vector focused so top-k retrieval is precise.',
      },
      coach: false,
      explanation:
        'An embedding compresses its text into one direction. A long article about passwords, refunds and shipping averages those topics, so its vector points only loosely toward any single question. Chunking gives each passage its own focused vector: cosine similarity is sharper, the top-k hits are more precise, and only the relevant passages fit in the context window.',
    },
  },
];

export const LESSON_BY_ID: Record<LessonId, Lesson> = Object.fromEntries(LESSONS.map((l) => [l.id, l])) as Record<LessonId, Lesson>;

export function findStep(stepId: string) {
  for (const l of LESSONS) {
    const i = l.steps.findIndex((s) => s.id === stepId);
    if (i >= 0) return { lesson: l, step: l.steps[i], index: i };
  }
  return null;
}
