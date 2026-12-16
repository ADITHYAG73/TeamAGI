// Focused "Try a harder one" stretch challenge. Graded locally with the same evaluator as the
// lesson steps — never calls /api/feedback — and returns to the Lesson Complete sheet.
import { useRef, useState } from 'react';
import { CONTENT_VERSION, MISCONCEPTION_LABELS } from './content';
import { evaluate } from './evaluator';
import { InlineCode } from './inlineCode';
import { PickOne } from './primitives';
import { newId } from './storage';
import type { AttemptRecord, EvalResult, Lesson, StretchQuestion } from './types';

export interface StretchViewProps {
  lesson: Lesson;
  stretch: StretchQuestion;
  learnerId: string;
  attempts: AttemptRecord[];
  onAttempt: (a: AttemptRecord) => void;
  onClose: () => void;
}

export function StretchView({ lesson, stretch, learnerId, attempts, onAttempt, onClose }: StretchViewProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<EvalResult | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const shownAt = useRef(Date.now());
  const feedbackRef = useRef<HTMLDivElement>(null);

  const attemptNumber = attempts.filter((a) => a.stepId === stretch.id).length + 1;
  const inFeedback = result !== null;

  function submit() {
    if (!picked || inFeedback) return;
    const r = evaluate(stretch, { kind: 'choice', optionId: picked }, { hintsUsed, attempt: attemptNumber });
    console.debug('[stretch] local verdict', stretch.id, r.outcome);
    setResult(r);
    onAttempt({
      id: newId(),
      learnerId,
      lessonId: lesson.id,
      stepId: stretch.id,
      conceptIds: stretch.conceptIds,
      attemptNumber,
      answer: { kind: 'choice', optionId: picked },
      outcome: r.outcome,
      score: r.score,
      misconceptionTags: r.tags,
      hintsUsed,
      latencyMs: Math.round(Date.now() - shownAt.current),
      evaluator: 'local',
      contentHash: CONTENT_VERSION,
      at: Date.now(),
    });
    requestAnimationFrame(() => {
      const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      feedbackRef.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'end' });
    });
  }

  function retry() {
    setResult(null);
    shownAt.current = Date.now();
  }

  return (
    <div className="player stretch-view">
      <header className="player-top">
        <button type="button" className="icon-btn back" aria-label="Back to lesson complete" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="progress-wrap">
          <div className="progress-title">
            L{lesson.number} · {lesson.title} · Stretch
          </div>
          <div className="segments" role="progressbar" aria-valuemin={1} aria-valuemax={1} aria-valuenow={1} aria-label="Stretch challenge">
            <span className="seg-bar current" />
          </div>
        </div>
      </header>

      <main className="player-body">
        <p className="step-kind">Stretch · optional</p>
        <h1 className="step-title" id="stretch-title">
          {stretch.title}
        </h1>
        <p className="step-prompt">
          <InlineCode text={stretch.prompt} />
        </p>

        <PickOne
          name={stretch.id}
          options={stretch.interaction.type === 'pick_one' ? stretch.interaction.options : []}
          value={picked}
          onChange={setPicked}
          locked={inFeedback}
          verdict={inFeedback ? (result.outcome === 'correct' ? 'correct' : 'incorrect') : null}
        />

        {hintsUsed > 0 && (
          <div className="hints" aria-live="polite">
            {stretch.hints.slice(0, hintsUsed).map((h, i) => (
              <p key={i} className="hint">
                <span className="hint-tag">Hint {i + 1}</span> <InlineCode text={h} />
              </p>
            ))}
          </div>
        )}

        <div ref={feedbackRef} className="feedback-anchor" aria-live="polite">
          {inFeedback && result && (
            <section className={`verdict verdict-${result.outcome}`}>
              <h2>{result.label}</h2>
              <p>{result.message}</p>
              {result.tags.length > 0 && (
                <div className="chips">
                  {result.tags.map((t) => (
                    <span key={t} className="chip chip-warn">
                      {MISCONCEPTION_LABELS[t]}
                    </span>
                  ))}
                </div>
              )}
              <div className="stretch-explain">
                <h3>Why</h3>
                <p>{stretch.explanation}</p>
              </div>
            </section>
          )}
        </div>
      </main>

      <footer className="action-bar">
        {!inFeedback ? (
          <>
            <button type="button" className="btn ghost" onClick={() => setHintsUsed((n) => Math.min(stretch.hints.length, n + 1))} disabled={hintsUsed >= stretch.hints.length}>
              Hint{hintsUsed < stretch.hints.length ? ` (${stretch.hints.length - hintsUsed})` : ''}
            </button>
            <button type="button" className="btn primary" onClick={submit} disabled={!picked}>
              Check
            </button>
          </>
        ) : (
          <>
            {result?.outcome !== 'correct' && (
              <button type="button" className="btn ghost" onClick={retry}>
                Try again
              </button>
            )}
            <button type="button" className="btn primary" onClick={onClose}>
              Done
            </button>
          </>
        )}
      </footer>
    </div>
  );
}
