// Small inline SVG icons for the four curriculum tracks (no icon library).
import type { Track } from '../types';

export function trackAccentClass(track: Pick<Track, 'accent'>): string {
  return `accent-${track.accent}`;
}

export function TrackIcon({ icon, size = 22 }: { icon: string; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (icon) {
    case 'regression':
      return (
        <svg {...common}>
          <path d="M4 19L20 6" />
          <circle cx="7" cy="15" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="12" cy="13" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="16" cy="8" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'network':
      return (
        <svg {...common}>
          <circle cx="5" cy="12" r="2.2" />
          <circle cx="12" cy="6" r="2.2" />
          <circle cx="12" cy="18" r="2.2" />
          <circle cx="19" cy="12" r="2.2" />
          <path d="M7 11l3-4M7 13l3 4M14 7l3 4M14 17l3-4" />
        </svg>
      );
    case 'language':
      return (
        <svg {...common}>
          <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V16H6.5A2.5 2.5 0 0 1 4 13.5z" />
          <path d="M8 8.5h8M8 11.5h5" />
        </svg>
      );
    case 'vision':
      return (
        <svg {...common}>
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M12 3l2.2 6.3L20.5 12l-6.3 2.2L12 21l-2.2-6.8L3.5 12l6.3-2.7z" />
        </svg>
      );
  }
}
