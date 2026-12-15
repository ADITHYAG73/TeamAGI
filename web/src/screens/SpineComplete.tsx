import { CONCEPT_LABELS, LESSONS } from '../content';
import { MasteryRow } from './MasteryRow';
import { conceptMastery } from '../math';
import type { AttemptRecord } from '../types';
import { SpinePicture } from '../visuals';

export function SpineComplete({ attempts, onMap }: { attempts: AttemptRecord[]; onMap: () => void }) {
  const mastery = conceptMastery(attempts, LESSONS);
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
      </main>
      <footer className="action-bar">
        <button type="button" className="btn primary wide" onClick={onMap}>
          Back to map
        </button>
      </footer>
    </div>
  );
}
