import { useState } from 'react';
import { CONCEPT_LABELS, LESSONS } from '../content';
import { buildJourneySummary, shareJourney, type ShareOutcome } from '../journey';
import { MasteryRow } from './MasteryRow';
import { conceptMastery } from '../math';
import type { SocialProfile } from '../socialStore';
import type { AttemptRecord, LessonId } from '../types';
import { SpinePicture } from '../visuals';
import { Badges } from './Badges';
import { SocialShare } from './SocialShare';

/** Planned tracks — NOT built yet. Plain list items: no buttons, no navigation. */
const ROADMAP: { title: string; description: string }[] = [
  { title: 'Deep Learning', description: 'Planned: layers, backpropagation, and training a small network.' },
  { title: 'NLP', description: 'Planned: embeddings, attention, and transformers.' },
  { title: 'Computer Vision', description: 'Planned: images as numbers, convolutions, and vision models.' },
];

const SHARE_MESSAGES: Record<ShareOutcome, string> = {
  shared: 'Shared.',
  copied: 'Copied — paste it anywhere.',
  cancelled: 'Sharing cancelled.',
  unavailable: 'Sharing isn’t available in this browser. Select the text below to copy it.',
};

export function SpineComplete({
  completed,
  attempts,
  onMap,
  social,
  onNeedProfile,
}: {
  completed: LessonId[];
  attempts: AttemptRecord[];
  onMap: () => void;
  social?: SocialProfile | null;
  onNeedProfile?: () => void;
}) {
  const mastery = conceptMastery(attempts, LESSONS);
  const [shareOutcome, setShareOutcome] = useState<ShareOutcome | null>(null);
  const summary = buildJourneySummary(completed, attempts);

  async function onShare() {
    setShareOutcome(await shareJourney(summary));
  }

  return (
    <div className="screen spine-done">
      <main className="welcome-body">
        <p className="brand">Spine complete</p>
        <h1>One idea, five times.</h1>
        <SpinePicture />
        <p className="lead">
          A dot became a line. The line became a boundary, the boundary a neuron, training found its weights — and fed its own output, it writes the next word.
        </p>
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
              blurb="I just finished the TeamAGI spine: line → boundary → neuron → training → next token."
            />
          )}
        </section>

        <section className="roadmap" aria-labelledby="roadmap-title">
          <h2 id="roadmap-title">What’s next on the spine</h2>
          <p className="caption">Planned only — these lessons are not built yet and can’t be played.</p>
          <ul className="roadmap-list">
            {ROADMAP.map((r) => (
              <li key={r.title} className="roadmap-card">
                <div className="roadmap-head">
                  <h3>{r.title}</h3>
                  <span className="chip chip-muted">Planned</span>
                </div>
                <p>{r.description}</p>
              </li>
            ))}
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
