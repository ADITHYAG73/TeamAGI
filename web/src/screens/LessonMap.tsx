import { useState } from 'react';
import { CONCEPT_LABELS, LESSON_BY_ID, LESSONS } from '../content';
import { isUnlocked, nextLessonId } from '../machine';
import { conceptMastery, masteryBand } from '../math';
import { Mascot, type MascotMood } from '../Mascot';
import type { SocialProfile } from '../socialStore';
import { TRACKS, trackLessonIds } from '../tracks';
import type { AttemptRecord, LessonId, Progress, Track } from '../types';
import { SocialCard } from './SocialCard';
import { TrackIcon, trackAccentClass } from './TrackIcon';

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Distinct steps of a lesson that have at least one recorded attempt (stretches excluded). */
function attemptedStepCount(attempts: AttemptRecord[], lessonId: LessonId, totalSteps: number): number {
  const ids = new Set<string>();
  for (const a of attempts) {
    if (a.lessonId === lessonId && !a.stepId.endsWith('.stretch')) ids.add(a.stepId);
  }
  return Math.min(ids.size, totalSteps);
}

function ProgressRing({ pct, label }: { pct: number; label: string }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(1, pct)));
  return (
    <span className="progress-ring">
      <svg viewBox="0 0 44 44" role="img" aria-label={label}>
        <circle className="progress-ring-bg" cx="22" cy="22" r={r} />
        <circle className="progress-ring-fg" cx="22" cy="22" r={r} strokeDasharray={c} strokeDashoffset={offset} />
      </svg>
      <span className="progress-ring-text" aria-hidden="true">
        {Math.round(pct * 100)}%
      </span>
    </span>
  );
}

function TrackCard({
  track,
  progress,
  attempts,
  mastery,
  activeId,
  onOpen,
}: {
  track: Track;
  progress: Progress;
  attempts: AttemptRecord[];
  mastery: Record<string, number>;
  activeId: LessonId | null;
  onOpen: (id: LessonId) => void;
}) {
  const ids = trackLessonIds(track);
  const doneCount = ids.filter((id) => progress.completed.includes(id)).length;
  const pct = ids.length ? doneCount / ids.length : 0;
  const trackMasteryValues = ids.flatMap((id) => {
    const l = LESSON_BY_ID[id];
    return [...new Set(l.steps.flatMap((s) => s.conceptIds))].map((c) => mastery[c] ?? 0);
  });
  const trackAvg = trackMasteryValues.length ? trackMasteryValues.reduce((a, b) => a + b, 0) / trackMasteryValues.length : 0;
  const allDone = doneCount === ids.length;
  // Lesson numbers are track-local (1..n), matching the dots shown inside this track.
  const trackPos = new Map(ids.map((id, i) => [id, i + 1]));
  const trackMeta =
    doneCount === 0 ? 'Not started yet' : doneCount < ids.length ? 'In progress' : `${masteryBand(trackAvg)} overall`;
  const [open, setOpen] = useState(false);
  const [openUnit, setOpenUnit] = useState<string | null>(null);

  return (
    <section className={`track-card ${trackAccentClass(track)}${allDone ? ' track-complete' : ''}${open ? ' track-open' : ''}`} aria-labelledby={`track-${track.id}`}>
      <button
        type="button"
        className="track-head track-toggle"
        aria-expanded={open}
        aria-controls={`track-body-${track.id}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="track-icon" aria-hidden="true">
          <TrackIcon icon={track.icon} />
        </span>
        <span className="track-head-text">
          <h2 id={`track-${track.id}`}>{track.title}</h2>
          <span className="track-tagline">{track.tagline}</span>
        </span>
        <ProgressRing pct={pct} label={`${track.title}: ${doneCount} of ${ids.length} lessons done`} />
        <span className={`track-chevron${open ? ' open' : ''}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
      <div className="track-bar" aria-hidden="true">
        <span style={{ width: `${Math.round(pct * 100)}%` }} />
      </div>
      <p className="track-meta">
        <span>
          {doneCount}/{ids.length} lessons
        </span>
        <span aria-hidden="true">·</span>
        <span>{trackMeta}</span>
        <span className="track-tap-hint" aria-hidden="true">{open ? 'Tap to close' : 'Tap to open'}</span>
      </p>

      {open && (
        <div id={`track-body-${track.id}`} className="track-body">
          {track.units.map((unit) => {
            const unitOpen = openUnit === unit.id;
            const unitDone = unit.lessonIds.filter((id) => progress.completed.includes(id)).length;
            return (
              <div key={unit.id} className={`unit-block${unitOpen ? ' unit-open' : ''}`}>
                <button
                  type="button"
                  className="unit-title unit-toggle"
                  aria-expanded={unitOpen}
                  aria-controls={`unit-${unit.id}`}
                  onClick={() => setOpenUnit((v) => (v === unit.id ? null : unit.id))}
                >
                  <span>{unit.title}</span>
                  <span className="unit-count">
                    {unitDone}/{unit.lessonIds.length}
                  </span>
                  <span className={`unit-chevron${unitOpen ? ' open' : ''}`} aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="15" height="15">
                      <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </button>
                {unitOpen && (
                  <ol id={`unit-${unit.id}`} className="track-lessons">
                    {unit.lessonIds.map((id) => {
              const l = LESSON_BY_ID[id];
              const pos = trackPos.get(id) ?? l.number;
              const done = progress.completed.includes(id);
              const unlocked = isUnlocked(id, progress.completed);
              const active = id === activeId;
              const concepts = [...new Set(l.steps.flatMap((st) => st.conceptIds))];
              const avg = concepts.length ? concepts.reduce((a, c) => a + (mastery[c] ?? 0), 0) / concepts.length : 0;
              const stepsDone = attemptedStepCount(attempts, id, l.steps.length);
              const state = done ? 'done' : active && unlocked ? 'active' : unlocked ? 'open' : 'locked';
              return (
                <li key={id} className={`lesson-row lesson-${state}`}>
                  <button
                    type="button"
                    className="lesson-btn"
                    disabled={!unlocked}
                    onClick={() => onOpen(id)}
                    aria-label={`Lesson ${pos}: ${l.title}, ${l.concept}. ${done ? 'Completed' : unlocked ? (active ? 'Next up' : 'Unlocked') : 'Locked'}`}
                  >
                    <span className="lesson-dot" aria-hidden="true">
                      {done ? (
                        <svg viewBox="0 0 24 24" width="18" height="18">
                          <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : unlocked ? (
                        pos
                      ) : (
                        <svg viewBox="0 0 24 24" width="15" height="15">
                          <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" />
                          <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2.2" />
                        </svg>
                      )}
                    </span>
                    <span className="lesson-text">
                      <span className="lesson-top">
                        <span className="lesson-title">{l.title}</span>
                        {done && avg > 0 ? (
                          <span className={`mastery-pill band-${masteryBand(avg).replace(' ', '-').toLowerCase()}`}>{masteryBand(avg)}</span>
                        ) : active && unlocked ? (
                          <span className="lesson-badge">Up next</span>
                        ) : null}
                      </span>
                      <span className="lesson-concept">
                        {l.concept} · {l.summary}
                      </span>
                      <span className="lesson-progress">
                        {done
                          ? `${l.steps.length} of ${l.steps.length} steps · ${concepts.map((c) => CONCEPT_LABELS[c]).join(', ')}`
                          : unlocked
                            ? `${stepsDone}/${l.steps.length} steps done`
                            : `Finish the lesson before it to unlock`}
                      </span>
                    </span>
                  </button>
                </li>
              );
                    })}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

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
  onDone,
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
  onDone?: () => void;
}) {
  const mastery = conceptMastery(attempts, LESSONS);
  // A finished session (completion sheet left without tapping Next/Back) is not resumable.
  const s = progress.session && progress.session.phase !== 'complete' ? progress.session : null;
  const resumeLesson = s ? LESSONS.find((l) => l.id === s.lessonId) : null;
  const next = nextLessonId(progress.completed);
  const nextLesson = next ? LESSON_BY_ID[next] : null;
  const allDone = next === null;
  const activeId = s?.lessonId ?? next;
  const doneCount = LESSONS.filter((l) => progress.completed.includes(l.id)).length;
  const handle = social?.handle ?? 'Learner';
  const points = social?.player?.points_week ?? 0;
  const streak = social?.player?.streak ?? 0;
  const mood: MascotMood = allDone ? 'celebrate' : resumeLesson ? 'happy' : 'idle';

  return (
    <div className="screen map">
      <header className="map-top">
        <div className="home-greeting">
          <p className="brand">TeamAGI</p>
          <h1>
            {greetingForHour(new Date().getHours())}, {handle}
          </h1>
          <p className="home-sub">{allDone ? 'You finished every track — replay anything below.' : 'Pick a track and keep going.'}</p>
        </div>
        <div className="home-mascot" aria-hidden="true">
          <Mascot mood={mood} size={82} />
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
        <div className="stat-strip" aria-label="Your progress">
          <button type="button" className="stat-chip stat-btn" onClick={onOpenProfile}>
            <span className="stat-ico" aria-hidden="true">
              ★
            </span>
            <span className="stat-val">{points}</span>
            <span className="stat-lbl">pts this week</span>
          </button>
          <span className="stat-chip">
            <span className="stat-ico stat-flame" aria-hidden="true">
              ●
            </span>
            <span className="stat-val">{streak}</span>
            <span className="stat-lbl">day streak</span>
          </span>
          <span className="stat-chip">
            <span className="stat-ico" aria-hidden="true">
              ✓
            </span>
            <span className="stat-val">
              {doneCount}/{LESSONS.length}
            </span>
            <span className="stat-lbl">lessons</span>
          </span>
        </div>

        {resumeLesson && s && (
          <button type="button" className="resume-card" onClick={() => onOpen(resumeLesson.id)}>
            <span className="resume-text">
              <span className="resume-kicker">Pick up where you left off</span>
              <span className="resume-title">{resumeLesson.title}</span>
              <span className="resume-sub">
                Step {Math.min(s.stepIndex + 1, resumeLesson.steps.length)} of {resumeLesson.steps.length} · {resumeLesson.concept}
              </span>
            </span>
            <span className="resume-cta" aria-hidden="true">
              →
            </span>
          </button>
        )}
        {!resumeLesson && nextLesson && (
          <button type="button" className="resume-card start" onClick={() => onOpen(nextLesson.id)}>
            <span className="resume-text">
              <span className="resume-kicker">{doneCount === 0 ? 'Start here' : 'Up next'}</span>
              <span className="resume-title">{nextLesson.title}</span>
              <span className="resume-sub">
                {nextLesson.concept} · {nextLesson.steps.length} steps
              </span>
            </span>
            <span className="resume-cta" aria-hidden="true">
              →
            </span>
          </button>
        )}
        {allDone && !resumeLesson && (
          <button type="button" className="resume-card done" onClick={onDone}>
            <span className="resume-text">
              <span className="resume-kicker">Journey complete</span>
              <span className="resume-title">See your journey</span>
              <span className="resume-sub">Mastery, badges and share card — or replay any lesson below.</span>
            </span>
            <span className="resume-cta" aria-hidden="true">
              →
            </span>
          </button>
        )}

        <div className="tracks">
          {TRACKS.map((track) => (
            <TrackCard key={track.id} track={track} progress={progress} attempts={attempts} mastery={mastery} activeId={activeId} onOpen={onOpen} />
          ))}
        </div>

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
