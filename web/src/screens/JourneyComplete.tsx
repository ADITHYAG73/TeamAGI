// #/done — "Your journey": mastery, badges, share + a real "Keep going" list of all four tracks.
// Every number is derived from the learner's own completed lessons and attempts.
import { useEffect, useState } from 'react';
import { CONCEPT_LABELS, LESSON_BY_ID, LESSONS } from '../content';
import { haptic, playComplete } from '../feedbackFx';
import { buildJourneySummary, shareJourney, type ShareOutcome } from '../journey';
import { isUnlocked } from '../machine';
import { conceptMastery } from '../math';
import type { SocialProfile } from '../socialStore';
import { TRACKS, trackLessonIds } from '../tracks';
import type { AttemptRecord, LessonId } from '../types';
import { Badges } from './Badges';
import { MasteryRow } from './MasteryRow';
import { SocialShare } from './SocialShare';
import { TrackIcon, trackAccentClass } from './TrackIcon';
import { Mascot } from '../Mascot';
import { JourneyPicture } from '../visuals';

const SHARE_MESSAGES: Record<ShareOutcome, string> = {
  shared: 'Shared.',
  copied: 'Copied — paste it anywhere.',
  cancelled: 'Sharing cancelled.',
  unavailable: 'Sharing isn’t available in this browser. Select the text below to copy it.',
};

export function JourneyComplete({
  completed,
  attempts,
  onMap,
  onOpen,
  social,
  onNeedProfile,
}: {
  completed: LessonId[];
  attempts: AttemptRecord[];
  onMap: () => void;
  onOpen: (id: LessonId) => void;
  social?: SocialProfile | null;
  onNeedProfile?: () => void;
}) {
  const mastery = conceptMastery(attempts, LESSONS);
  const [shareOutcome, setShareOutcome] = useState<ShareOutcome | null>(null);
  const summary = buildJourneySummary(completed, attempts);
  const allDone = LESSONS.every((l) => completed.includes(l.id));

  useEffect(() => {
    if (allDone) {
      playComplete();
      haptic('complete');
    }
  }, [allDone]);

  async function onShare() {
    setShareOutcome(await shareJourney(summary));
  }

  return (
    <div className="screen journey-done">
      <main className="welcome-body">
        <div className="journey-hero">
          <Mascot mood={allDone ? 'celebrate' : 'happy'} size={112} label="Pip cheering on your journey" />
          <p className="brand">Your journey</p>
          <h1>{allDone ? 'Every track, complete.' : 'Look how far you’ve come.'}</h1>
        </div>
        <p className="lead">
          {allDone
            ? `All ${LESSONS.length} lessons across Classical ML, Deep Learning, Language and Vision — from a line of best fit to denoising an image.`
            : `${completed.length} of ${LESSONS.length} lessons done. Pick up any track below — every lesson you’ve finished stays open to replay.`}
        </p>
        <JourneyPicture />
        <ul className="mastery-list">
          {Object.entries(mastery).map(([c, v]) => (
            <MasteryRow key={c} label={CONCEPT_LABELS[c] ?? c} value={v} />
          ))}
        </ul>

        {social && (
          <section className="share-block" aria-labelledby="badges-title">
            <h2 id="badges-title">Your badges</h2>
            <p className="caption">Earned from what you finished — stored on your leaderboard profile.</p>
            <Badges unlocked={social.player?.badges ?? []} />
          </section>
        )}

        <section className="share-block" aria-labelledby="share-title">
          <h2 id="share-title">Share your journey</h2>
          <p className="caption">A short summary built from your own progress — nothing you didn’t demonstrate.</p>
          <button type="button" className="btn secondary wide" onClick={() => void onShare()} aria-label="Share your journey summary">
            Share your journey
          </button>
          <p className={`share-status${shareOutcome === 'copied' || shareOutcome === 'shared' ? ' ok' : ''}`} role="status" aria-live="polite">
            {shareOutcome ? SHARE_MESSAGES[shareOutcome] : ''}
          </p>
          {shareOutcome === 'unavailable' && (
            <p className="share-fallback-text" tabIndex={0} aria-label="Journey summary to copy">
              {summary}
            </p>
          )}
          {onNeedProfile && (
            <SocialShare
              profile={social ?? null}
              onNeedProfile={onNeedProfile}
              blurb={`I just finished the TeamAGI journey: all ${LESSONS.length} lessons across 4 tracks.`}
            />
          )}
        </section>

        <section className="keep-going" aria-labelledby="keep-going-title">
          <h2 id="keep-going-title">Keep going</h2>
          <p className="caption">Four tracks, {LESSONS.length} lessons — replay any finished lesson or continue where you left off.</p>
          <ul className="track-list">
            {TRACKS.map((track) => {
              const ids = trackLessonIds(track);
              const done = ids.filter((id) => completed.includes(id)).length;
              const pct = ids.length ? Math.round((done / ids.length) * 100) : 0;
              return (
                <li key={track.id} className={`track-card ${trackAccentClass(track)}`}>
                  <div className="track-head">
                    <span className="track-icon" aria-hidden="true">
                      <TrackIcon icon={track.icon} />
                    </span>
                    <div className="track-head-text">
                      <h3>{track.title}</h3>
                      <p className="track-tagline">{track.tagline}</p>
                    </div>
                    <span className="track-count" aria-label={`${done} of ${ids.length} lessons done`}>
                      {done}/{ids.length}
                    </span>
                  </div>
                  <div className="track-bar" aria-hidden="true">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  <ul className="track-lessons">
                    {ids.map((id) => {
                      const l = LESSON_BY_ID[id];
                      const isDone = completed.includes(id);
                      const unlocked = isUnlocked(id, completed);
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            className={'track-lesson' + (isDone ? ' done' : '') + (!unlocked ? ' locked' : '')}
                            disabled={!unlocked}
                            onClick={() => onOpen(id)}
                            aria-label={`${l.title}${isDone ? ', completed' : unlocked ? '' : ', locked'}`}
                          >
                            <span className="track-lesson-dot" aria-hidden="true">
                              {isDone ? '✓' : unlocked ? l.number : '🔒'}
                            </span>
                            <span className="track-lesson-title">{l.title}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
      <footer className="action-bar">
        <button type="button" className="btn primary wide" onClick={onMap}>
          Back to map
        </button>
      </footer>
    </div>
  );
}
