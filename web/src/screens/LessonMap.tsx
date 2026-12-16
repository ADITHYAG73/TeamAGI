import { CONCEPT_LABELS, LESSONS } from '../content';
import { isUnlocked, nextLessonId } from '../machine';
import { conceptMastery, masteryBand } from '../math';
import type { SocialProfile } from '../socialStore';
import type { AttemptRecord, LessonId, Progress } from '../types';
import { SocialCard } from './SocialCard';

export function LessonMap({
  progress,
  attempts,
  onOpen,
  onSettings,
  updateReady,
  onUpdate,
  social,
  onOpenProfile,
  onLeaderboard,
  onOpenSquad,
}: {
  progress: Progress;
  attempts: AttemptRecord[];
  onOpen: (id: LessonId) => void;
  onSettings: () => void;
  updateReady: boolean;
  onUpdate: () => void;
  social: SocialProfile | null;
  onOpenProfile: () => void;
  onLeaderboard: () => void;
  onOpenSquad: () => void;
}) {
  const mastery = conceptMastery(attempts, LESSONS);
  const s = progress.session;
  const resumeLesson = s ? LESSONS.find((l) => l.id === s.lessonId) : null;
  const next = nextLessonId(progress.completed);
  const allDone = next === null;
  return (
    <div className="screen map">
      <header className="map-top">
        <div>
          <p className="brand">TeamAGI</p>
          <h1>The spine</h1>
        </div>
        <button type="button" className="icon-btn" aria-label="Settings and about" onClick={onSettings}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="2" />
            <path
              d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>

      <main className="map-body">
        {resumeLesson && s && (
          <button type="button" className="resume-card" onClick={() => onOpen(resumeLesson.id)}>
            <span className="resume-kicker">Pick up</span>
            <span className="resume-title">
              {resumeLesson.title} · step {Math.min(s.stepIndex + 1, 3)}
            </span>
            <span className="resume-cta" aria-hidden="true">
              →
            </span>
          </button>
        )}
        {allDone && !resumeLesson && (
          <div className="resume-card done">
            <span className="resume-kicker">Spine complete</span>
            <span className="resume-title">Replay any lesson below.</span>
          </div>
        )}

        <ol className="spine">
          {LESSONS.map((l) => {
            const done = progress.completed.includes(l.id);
            const unlocked = isUnlocked(l.id, progress.completed);
            const active = l.id === (s?.lessonId ?? next);
            const concepts = [...new Set(l.steps.flatMap((st) => st.conceptIds))];
            const avg = concepts.reduce((a, c) => a + (mastery[c] ?? 0), 0) / concepts.length;
            const state = done ? 'done' : active && unlocked ? 'active' : unlocked ? 'open' : 'locked';
            return (
              <li key={l.id} className={`node node-${state}`}>
                <button
                  type="button"
                  className="node-btn"
                  disabled={!unlocked}
                  onClick={() => onOpen(l.id)}
                  aria-label={`Lesson ${l.number}: ${l.title}, ${l.concept}. ${done ? 'Completed' : unlocked ? 'Unlocked' : 'Locked'}`}
                >
                  <span className="node-dot" aria-hidden="true">
                    {done ? (
                      <svg viewBox="0 0 24 24" width="20" height="20">
                        <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : unlocked ? (
                      l.number
                    ) : (
                      <svg viewBox="0 0 24 24" width="16" height="16">
                        <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" />
                        <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2.2" />
                      </svg>
                    )}
                  </span>
                  <span className="node-text">
                    <span className="node-concept">{l.concept}</span>
                    <span className="node-title">{l.title}</span>
                    <span className="node-summary">{l.summary}</span>
                    {done && (
                      <span className="node-mastery">
                        {masteryBand(avg)} · {concepts.map((c) => CONCEPT_LABELS[c]).join(', ')}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="map-social">
          <SocialCard profile={social} onOpenProfile={onOpenProfile} onLeaderboard={onLeaderboard} onOpenSquad={onOpenSquad} />
        </div>
        <p className="footnote">Add to Home Screen to play offline.</p>
      </main>

      {updateReady && (
        <div className="toast" role="status">
          Update ready
          <button type="button" className="btn small" onClick={onUpdate}>
            Refresh
          </button>
        </div>
      )}
    </div>
  );
}
