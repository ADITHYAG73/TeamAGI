// Pure lesson-session reducer: (Session, Event) → Session. No I/O; persistence is a thin hook.
// idle/interacting → submitted → feedback → (retry | advance) … → complete
import { LESSON_BY_ID } from './content';
import { TRACKS } from './tracks';
import type { AnswerPayload, EvalResult, LessonId, Progress, Session } from './types';

export type SessionEvent =
  | { type: 'SET_ANSWER'; answer: AnswerPayload }
  | { type: 'HINT' }
  | { type: 'SUBMITTED'; result: EvalResult }
  | { type: 'RETRY' }
  | { type: 'ADVANCE' }
  | { type: 'GOTO'; stepIndex: number }
  | { type: 'BACK' };

export function startSession(lessonId: LessonId, stepIndex = 0, carried: Session['carried'] = {}): Session {
  return { lessonId, stepIndex, phase: 'answering', attempt: 1, hintsUsed: 0, answer: null, result: null, carried };
}

const freshStep = (s: Session, stepIndex: number): Session => ({
  ...s,
  stepIndex,
  phase: 'answering',
  attempt: 1,
  hintsUsed: 0,
  answer: null,
  result: null,
});

export function sessionReducer(s: Session, e: SessionEvent): Session {
  const lesson = LESSON_BY_ID[s.lessonId];
  const step = lesson.steps[Math.min(s.stepIndex, lesson.steps.length - 1)];
  switch (e.type) {
    case 'SET_ANSWER':
      if (s.phase !== 'answering') return s;
      return { ...s, answer: e.answer };
    case 'HINT':
      if (s.phase !== 'answering' || s.hintsUsed >= step.hints.length) return s;
      return { ...s, hintsUsed: s.hintsUsed + 1 };
    case 'SUBMITTED':
      if (s.phase !== 'answering' || !s.answer) return s;
      return {
        ...s,
        phase: 'feedback',
        result: e.result,
        carried: { ...s.carried, [step.id]: s.answer },
      };
    case 'RETRY':
      if (s.phase !== 'feedback') return s;
      return { ...s, phase: 'answering', attempt: s.attempt + 1, result: null };
    case 'ADVANCE':
      if (s.phase !== 'feedback') return s;
      if (s.stepIndex >= lesson.steps.length - 1) return { ...s, phase: 'complete' };
      return freshStep(s, s.stepIndex + 1);
    case 'GOTO':
      if (e.stepIndex < 0 || e.stepIndex >= lesson.steps.length) return s;
      return freshStep(s, e.stepIndex);
    case 'BACK':
      if (s.stepIndex === 0) return s;
      return freshStep(s, s.stepIndex - 1);
  }
}

/** Lesson order inside a track: units in order, lessons in unit order. */
export const TRACK_LESSON_ORDER: readonly (readonly LessonId[])[] = TRACKS.map((t) =>
  t.units.flatMap((u) => u.lessonIds),
);

/** The track's ordered lesson ids, or [] when the lesson is not in any track. */
function trackOrderFor(lessonId: LessonId): readonly LessonId[] {
  return TRACK_LESSON_ORDER.find((ids) => ids.includes(lessonId)) ?? [];
}

/**
 * Track-aware unlocking: the first lesson of every track is open from the start; within a
 * track, lesson N+1 unlocks once lesson N is completed. Completion (not mastery) is the gate.
 */
export function isUnlocked(lessonId: LessonId, completed: LessonId[]): boolean {
  const order = trackOrderFor(lessonId);
  const i = order.indexOf(lessonId);
  if (i <= 0) return true;
  return completed.includes(order[i - 1]);
}

export function completeLesson(p: Progress, lessonId: LessonId): Progress {
  return {
    ...p,
    completed: p.completed.includes(lessonId) ? p.completed : [...p.completed, lessonId],
    session: null,
  };
}

/**
 * Record a lesson as completed the moment its session reaches the 'complete' phase, keeping the
 * session so the completion sheet stays on screen. Without this, completion was only saved when
 * the learner pressed Next / Back to map on that sheet; leaving any other way (browser back,
 * bottom nav, reload, opening another lesson) lost it. Returns the same object when nothing changes.
 */
export function reconcileCompletion(p: Progress): Progress {
  const s = p.session;
  if (!s || s.phase !== 'complete' || p.completed.includes(s.lessonId)) return p;
  return { ...p, completed: [...p.completed, s.lessonId] };
}

/**
 * The lesson to point the learner at next: the first incomplete, unlocked lesson walking the
 * tracks in order. Null once every lesson in every track is complete.
 */
export function nextLessonId(completed: LessonId[]): LessonId | null {
  for (const order of TRACK_LESSON_ORDER) {
    for (const id of order) {
      if (!completed.includes(id) && isUnlocked(id, completed)) return id;
    }
  }
  return null;
}
