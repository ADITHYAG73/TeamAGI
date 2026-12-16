// Mobile-app bottom navigation: Learn · Leaderboard · Squad · Profile.
import type { ReactNode } from 'react';

export type NavTab = 'learn' | 'leaderboard' | 'squad' | 'profile';

export function BottomNav({
  active,
  onLearn,
  onLeaderboard,
  onSquad,
  onProfile,
}: {
  active: NavTab | null;
  onLearn: () => void;
  onLeaderboard: () => void;
  onSquad: () => void;
  onProfile: () => void;
}) {
  const items: { id: NavTab; label: string; onClick: () => void; icon: ReactNode }[] = [
    {
      id: 'learn',
      label: 'Learn',
      onClick: onLearn,
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M4 11.5L12 4l8 7.5" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6.5 10v8.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V10" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: 'leaderboard',
      label: 'Leaderboard',
      onClick: onLeaderboard,
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M8 4h8v5a4 4 0 0 1-8 0z" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
          <path d="M8 6H5v1.5A2.5 2.5 0 0 0 7.5 10M16 6h3v1.5A2.5 2.5 0 0 1 16.5 10M12 13v3.5M8.5 20h7M9.5 16.5h5V20h-5z" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: 'squad',
      label: 'Squad',
      onClick: onSquad,
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <circle cx="9" cy="8.5" r="3" fill="none" stroke="currentColor" strokeWidth="2.1" />
          <circle cx="16.5" cy="9.5" r="2.3" fill="none" stroke="currentColor" strokeWidth="2.1" />
          <path d="M3.5 19c.5-3 2.7-4.5 5.5-4.5s5 1.5 5.5 4.5M15 14.8c2.4.1 4.3 1.4 4.8 3.7" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'profile',
      label: 'Profile',
      onClick: onProfile,
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <circle cx="12" cy="8.5" r="3.4" fill="none" stroke="currentColor" strokeWidth="2.1" />
          <path d="M5 19.5c.7-3.4 3.4-5.2 7-5.2s6.3 1.8 7 5.2" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={'nav-item' + (active === it.id ? ' on' : '')}
          aria-current={active === it.id ? 'page' : undefined}
          onClick={it.onClick}
        >
          <span className="nav-icon" aria-hidden="true">
            {it.icon}
          </span>
          <span className="nav-label">{it.label}</span>
        </button>
      ))}
    </nav>
  );
}
