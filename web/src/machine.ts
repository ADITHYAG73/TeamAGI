// Pure lesson-session reducer: (Session, Event) → Session. No I/O; persistence is a thin hook.
// idle/interacting → submitted → feedback → (retry | advance) … → complete
import { LESSONS, LESSON_BY_ID } from './content';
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

/** Lessons unlock by attempts (completion), never by mastery. */
export function isUnlocked(lessonId: LessonId, completed: LessonId[]): boolean {
  const i = LESSONS.findIndex((l) => l.id === lessonId);
  return i === 0 || completed.includes(LESSONS[i - 1].id);
}

export function completeLesson(p: Progress, lessonId: LessonId): Progress {
  return {
    ...p,
    completed: p.completed.includes(lessonId) ? p.completed : [...p.completed, lessonId],
    session: null,
  };
}

/** The lesson the Map should point at: first unlocked, not completed. */
export function nextLessonId(completed: LessonId[]): LessonId | null {
  return LESSONS.find((l) => !completed.includes(l.id))?.id ?? null;
}
