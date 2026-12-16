import { BADGES } from '../social';

/** Badge grid from PlayerSummary.badges — unlocked and (optionally) locked states with labels. */
export function Badges({
  unlocked,
  showLocked = true,
  compact = false,
}: {
  unlocked: readonly string[];
  showLocked?: boolean;
  compact?: boolean;
}) {
  const set = new Set(unlocked);
  const list = showLocked ? BADGES : BADGES.filter((b) => set.has(b.id));
  if (list.length === 0) return null;
  return (
    <ul className={'badges' + (compact ? ' badges-compact' : '')} aria-label="Badges">
      {list.map((b) => {
        const on = set.has(b.id);
        return (
          <li
            key={b.id}
            className={'badge' + (on ? ' unlocked' : ' locked')}
            title={b.description}
            aria-label={`${b.label}${on ? ', unlocked' : ', locked'}`}
          >
            <span className="badge-mark" aria-hidden="true">
              {on ? (
                <svg viewBox="0 0 24 24" width="14" height="14">
                  <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="12" height="12">
                  <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2.2" />
                </svg>
              )}
            </span>
            <span className="badge-label">{b.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
