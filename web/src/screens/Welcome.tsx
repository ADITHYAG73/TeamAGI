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
      <main className="welcome-body">
        <div className="welcome-hero">
          <Mascot mood="happy" size={132} label="Pip waving hello" />
          <p className="brand">TeamAGI</p>
          <h1>Learn AI by doing it.</h1>
          <p className="lead">
            {LESSONS.length} hands-on lessons across {TRACKS.length} tracks — fit a line, train a neuron, predict the next word, search by meaning and
            denoise an image. About fifteen minutes, at your own pace.
          </p>
        </div>

        <ul className="track-chips" aria-label="Four tracks">
          {TRACKS.map((t) => (
            <li key={t.id} className={`track-chip ${trackAccentClass(t)}`}>
              <span className="track-chip-icon" aria-hidden="true">
                <TrackIcon icon={t.icon} size={16} />
              </span>
              <span>{SHORT_TRACK_LABEL[t.id] ?? t.title}</span>
              <span className="track-chip-count">{trackLessonIds(t).length}</span>
            </li>
          ))}
        </ul>

        <ul className="welcome-points">
          <li>
            <span className="point-icon point-amber" aria-hidden="true">
              ✦
            </span>
            Drag, slide, tap and write real Python — every idea is something you move and run.
          </li>
          <li>
            <span className="point-icon point-violet" aria-hidden="true">
              ✦
            </span>
            A Coach reads what you write and answers in plain words.
          </li>
          <li>
            <span className="point-icon point-teal" aria-hidden="true">
              ✦
            </span>
            Lessons work offline — code labs load Python once. No account — progress stays on this device.
          </li>
        </ul>
      </main>
      <footer className="action-bar">
        <button type="button" className="btn primary wide" onClick={onStart}>
          Start learning
        </button>
      </footer>
    </div>
  );
}
