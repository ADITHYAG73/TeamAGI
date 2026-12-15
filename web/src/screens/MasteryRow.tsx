import { masteryBand } from '../math';

export function MasteryRow({ label, value }: { label: string; value: number }) {
  const band = masteryBand(value);
  return (
    <li className="mastery-row">
      <span className="mastery-label">{label}</span>
      <span className="mastery-track" aria-hidden="true">
        <span className={`mastery-fill band-${band.replace(' ', '-').toLowerCase()}`} style={{ width: `${Math.round(value * 100)}%` }} />
      </span>
      <span className="mastery-band">{band}</span>
    </li>
  );
}
