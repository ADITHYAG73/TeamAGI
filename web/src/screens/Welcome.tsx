import { LESSONS } from '../content';
import { Mascot } from '../Mascot';
import { TRACKS, trackLessonIds } from '../tracks';
import { TrackIcon, trackAccentClass } from './TrackIcon';

const SHORT_TRACK_LABEL: Record<string, string> = {
  'classical-ml': 'Classical ML',
  'deep-learning': 'Deep Learning',
  nlp: 'Language',
  'computer-vision': 'Vision',
};

export function Welcome({ onStart }: { onStart: () => void }) {
  return (
    <div className="screen welcome">
      <main className="welcome-body o5">
        <div className="welcome-hero">
          <Mascot mood="happy" size={150} className="welcome-mascot" label="Pip waving hello" />
          <p className="brand">TeamAGI</p>
          <h1>
            Learn AI
            <br />
            by <em>doing</em>.
          </h1>
          <p className="welcome-sub">{LESSONS.length} tiny lessons. Real Python.</p>
        </div>

        <ul className="beats" aria-label="How you learn">
          <li className="beat">
            <span className="beat-art" aria-hidden="true">
              <svg viewBox="0 0 46 34" width="38" height="30">
                <g fill="#60a5fa">
                  <circle cx="7" cy="26" r="2.5" />
                  <circle cx="15" cy="22" r="2.5" />
                  <circle cx="23" cy="19" r="2.5" />
                  <circle cx="31" cy="12" r="2.5" />
                  <circle cx="39" cy="7" r="2.5" />
                </g>
                <line x1="3" y1="29" x2="43" y2="5" stroke="#eef3fb" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
            <span className="beat-label">Drag it</span>
            <span className="beat-sub">a line</span>
          </li>
          <li className="beat">
            <span className="beat-art" aria-hidden="true">
              <svg viewBox="0 0 46 34" width="38" height="30">
                <rect x="4" y="4" width="38" height="26" rx="5" fill="#0f1a2c" stroke="#2a3b58" />
                <text x="9" y="21" fill="#2dd4bf" fontSize="8" fontFamily="monospace">
                  def f(x):
                </text>
              </svg>
            </span>
            <span className="beat-label">Code it</span>
            <span className="beat-sub">Python</span>
          </li>
          <li className="beat">
            <span className="beat-art" aria-hidden="true">
              <svg viewBox="0 0 46 34" width="38" height="30">
                <rect x="4" y="4" width="38" height="20" rx="8" fill="#16243a" stroke="#2a3b58" />
                <path d="M12 24l-2 5 7-5" fill="#16243a" />
                <circle cx="15" cy="14" r="1.6" fill="#f5a524" />
                <circle cx="23" cy="14" r="1.6" fill="#f5a524" />
                <circle cx="31" cy="14" r="1.6" fill="#f5a524" />
              </svg>
            </span>
            <span className="beat-label">Ask it</span>
            <span className="beat-sub">the Coach</span>
          </li>
        </ul>

        <button
          type="button"
          className="btn primary wide welcome-cta"
          style={{ height: 58, minHeight: 58, flex: '0 0 auto', paddingTop: 0, paddingBottom: 0 }}
          onClick={onStart}
        >
          Start learning
        </button>

        <ul className="track-chips welcome-tracks" aria-label="Four tracks">
          {TRACKS.map((t) => (
            <li key={t.id} className={`track-chip ${trackAccentClass(t)}`}>
              <span className="track-chip-icon" aria-hidden="true">
                <TrackIcon icon={t.icon} size={14} />
              </span>
              <span>{SHORT_TRACK_LABEL[t.id] ?? t.title}</span>
              <span className="track-chip-count">{trackLessonIds(t).length}</span>
            </li>
          ))}
        </ul>
        <p className="welcome-footnote">About 15 minutes · no sign-up · progress stays on your phone</p>
      </main>
    </div>
  );
}
