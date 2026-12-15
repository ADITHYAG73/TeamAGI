// Content pack: the lemonade-10 dataset and the five-lesson spine.
// Data only — no functions, no JSX. Evaluation lives in evaluator.ts.
import type { Day, Lesson, LessonId, MisconceptionTag } from './types';

export const CONTENT_VERSION = 'spine-v1';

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
];

export const LESSON_BY_ID: Record<LessonId, Lesson> = Object.fromEntries(LESSONS.map((l) => [l.id, l])) as Record<LessonId, Lesson>;

export function findStep(stepId: string) {
  for (const l of LESSONS) {
    const i = l.steps.findIndex((s) => s.id === stepId);
    if (i >= 0) return { lesson: l, step: l.steps[i], index: i };
  }
  return null;
}
