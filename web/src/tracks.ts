// Curriculum tracks: four modular paths over the eleven lessons.
// Data + lookup helpers only — screens render these; content.ts holds the lessons themselves.
import type { LessonId, Track, TrackId, Unit } from './types';

export const TRACKS: Track[] = [
  {
    id: 'classical-ml',
    title: 'Classical ML',
    tagline: 'Lines, boundaries and neurons that learn from data.',
    description:
      'The discriminative side of machine learning: fit a line to data, draw a decision boundary, turn it into a neuron, then let gradient descent find the weights for you.',
    icon: 'regression',
    accent: 'amber',
    units: [
      {
        id: 'regression',
        title: 'Regression',
        description: 'Predict a number from data: fit a best line, measure its error, and train its weights step by step.',
        lessonIds: ['regression', 'training'],
      },
      {
        id: 'classification',
        title: 'Classification',
        description: 'Predict a yes/no answer: draw a boundary, turn scores into probabilities, and stack neurons.',
        lessonIds: ['classification', 'neuron'],
      },
    ],
  },
  {
    id: 'deep-learning',
    title: 'Deep Learning',
    tagline: 'Stack neurons and learn every weight with the chain rule.',
    description:
      'How layered networks learn: backpropagation carries the error backwards through the chain rule, and non-linear activations let depth bend straight lines into complex boundaries.',
    icon: 'network',
    accent: 'violet',
    units: [
      {
        id: 'networks',
        title: 'Networks',
        description: 'Many neurons in layers, trained together: the chain rule, why non-linearity matters, and the code to take a gradient step.',
        lessonIds: ['backprop'],
      },
    ],
  },
  {
    id: 'nlp',
    title: 'Generative AI · Language',
    tagline: 'How machines turn words into tokens, vectors and context.',
    description:
      'The generative side of AI for language: generate one token at a time, represent meaning as vectors, let attention weigh which words in the context matter most, and retrieve the right chunks with RAG.',
    icon: 'language',
    accent: 'blue',
    units: [
      {
        id: 'tokens',
        title: 'Tokens',
        description: 'Next-token prediction: a probability for every word, sampling and temperature, then one word at a time.',
        lessonIds: ['next-token'],
      },
      {
        id: 'meaning',
        title: 'Meaning',
        description: 'Embeddings: words as vectors, cosine similarity as closeness of meaning, and vector arithmetic for analogies.',
        lessonIds: ['embeddings'],
      },
      {
        id: 'attention',
        title: 'Attention',
        description: 'Attention weights, queries/keys/values, and why a token\'s meaning depends on its context.',
        lessonIds: ['attention'],
      },
      {
        id: 'retrieval',
        title: 'Retrieval',
        description: 'Vector databases and RAG: embed text as vectors, retrieve the top-k most similar chunks, and ground the model\'s answer in them.',
        lessonIds: ['rag'],
      },
    ],
  },
  {
    id: 'computer-vision',
    title: 'Generative AI · Vision',
    tagline: 'From pixels and filters to denoising noise into images.',
    description:
      'The generative side of AI for images: convolutions turn pixel grids into feature maps, and diffusion models learn to remove noise step by step until an image appears.',
    icon: 'vision',
    accent: 'teal',
    units: [
      {
        id: 'seeing',
        title: 'Seeing',
        description: 'Images as numbers: convolution filters slide over pixels to produce feature maps that respond to edges and patterns.',
        lessonIds: ['convolution'],
      },
      {
        id: 'generating',
        title: 'Generating',
        description: 'Diffusion models: forward noising versus reverse denoising, and why generation is iterative.',
        lessonIds: ['diffusion'],
      },
    ],
  },
];

export const TRACK_BY_ID: Record<TrackId, Track> = Object.fromEntries(
  TRACKS.map((t) => [t.id, t]),
) as Record<TrackId, Track>;

/** All lesson ids in a track, in unit order. */
export function trackLessonIds(track: Track): LessonId[] {
  return track.units.flatMap((u) => u.lessonIds);
}

/** The track that contains the given lesson, or null if none does. */
export function trackForLesson(id: LessonId): Track | null {
  return TRACKS.find((t) => t.units.some((u) => u.lessonIds.includes(id))) ?? null;
}

/** The unit that contains the given lesson, or null if none does. */
export function unitForLesson(id: LessonId): Unit | null {
  for (const track of TRACKS) {
    for (const unit of track.units) {
      if (unit.lessonIds.includes(id)) return unit;
    }
  }
  return null;
}
