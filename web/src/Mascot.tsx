import { useId, type JSX } from 'react';
import './mascot.css';

export type MascotMood = 'idle' | 'happy' | 'oops' | 'thinking' | 'celebrate' | 'sleepy';

export function Mascot({
  mood = 'idle',
  size = 96,
  className,
  label = 'Pip, your learning buddy',
}: {
  mood?: MascotMood;
  size?: number;
  className?: string;
  label?: string;
}): JSX.Element {
  const id = useId().replace(/:/g, '');
  const bodyGradient = `pip-body-${id}`;
  const bellyGradient = `pip-belly-${id}`;
  const shineGradient = `pip-shine-${id}`;
  const classes = ['mascot', `mascot--${mood}`, className].filter(Boolean).join(' ');
  const happyEyes = mood === 'happy' || mood === 'celebrate';

  return (
    <svg
      className={classes}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      role="img"
      aria-label={label}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={bodyGradient} x1="28" y1="24" x2="94" y2="105" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8CF5D4" />
          <stop offset="0.48" stopColor="#54D9C2" />
          <stop offset="1" stopColor="#7189ED" />
        </linearGradient>
        <radialGradient id={bellyGradient} cx="0" cy="0" r="1" gradientTransform="translate(48 67) rotate(56) scale(42 37)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#DFFFF4" stopOpacity="0.72" />
          <stop offset="1" stopColor="#B7F7E8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={shineGradient} x1="38" y1="30" x2="62" y2="51" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" stopOpacity="0.75" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
      </defs>

      <ellipse className="mascot__shadow" cx="60" cy="108" rx="29" ry="5" fill="#091A2B" fillOpacity="0.24" />

      {mood === 'celebrate' && (
        <g className="mascot__sparkles" aria-hidden="true">
          <path className="mascot__sparkle mascot__sparkle--one" d="M17 28L19.4 33.6L25 36L19.4 38.4L17 44L14.6 38.4L9 36L14.6 33.6L17 28Z" fill="#FFE58A" />
          <path className="mascot__sparkle mascot__sparkle--two" d="M103 43L105 47L109 49L105 51L103 55L101 51L97 49L101 47L103 43Z" fill="#FFB8D9" />
          <circle className="mascot__sparkle mascot__sparkle--three" cx="96" cy="20" r="3.5" fill="#A9C5FF" />
        </g>
      )}

      <g className="mascot__body-group">
        <g className="mascot__tuft">
          <path d="M60 29C59 20 62 13 69 9" stroke="#54D9C2" strokeWidth="4" strokeLinecap="round" />
          <path d="M67 13C68 5 77 4 82 7C80 15 73 18 67 13Z" fill="#9AF2B8" />
          <path d="M69 13L78 8" stroke="#3BAE8B" strokeWidth="1.5" strokeLinecap="round" />
        </g>

        <g className="mascot__arm mascot__arm--left">
          <path d="M32 70C23 70 19 76 18 82" stroke="#65DCC8" strokeWidth="7" strokeLinecap="round" />
          <circle cx="17.5" cy="83" r="4" fill="#8CEBD5" />
        </g>
        <g className="mascot__arm mascot__arm--right">
          <path d="M88 70C97 70 101 76 102 82" stroke="#78CFC5" strokeWidth="7" strokeLinecap="round" />
          <circle cx="102.5" cy="83" r="4" fill="#91E3D5" />
        </g>

        <path
          className="mascot__body"
          d="M60 24C78 24 91 35 94 53C97 70 94 91 81 100C70 108 50 108 38 100C25 91 23 72 26 54C29 35 42 24 60 24Z"
          fill={`url(#${bodyGradient})`}
          stroke="#C4FFF0"
          strokeOpacity="0.32"
          strokeWidth="1.5"
        />
        <path d="M60 24C78 24 91 35 94 53C97 70 94 91 81 100C70 108 50 108 38 100C25 91 23 72 26 54C29 35 42 24 60 24Z" fill={`url(#${bellyGradient})`} />
        <path className="mascot__highlight" d="M39 43C42 34 51 30 59 30C50 34 45 40 42 49C40 54 34 51 39 43Z" fill={`url(#${shineGradient})`} />

        <g className="mascot__face">
          {mood === 'sleepy' ? (
            <g className="mascot__sleepy-eyes" stroke="#173B50" strokeWidth="3.5" strokeLinecap="round">
              <path d="M39 60C43 64 48 64 51 60" />
              <path d="M69 60C73 64 78 64 81 60" />
            </g>
          ) : happyEyes ? (
            <g className="mascot__happy-eyes" stroke="#173B50" strokeWidth="4" strokeLinecap="round">
              <path d="M38 61C41 55 48 55 51 61" />
              <path d="M69 61C72 55 79 55 82 61" />
            </g>
          ) : (
            <g className="mascot__eyes">
              <g className="mascot__eye">
                <ellipse cx="45" cy="59" rx="8.5" ry={mood === 'oops' ? 8 : 10} fill="#F7FFFD" />
                <ellipse className="mascot__pupil" cx={mood === 'thinking' ? 47 : 45} cy={mood === 'oops' ? 62 : 60} rx="4" ry="5" fill="#173B50" />
                <circle cx={mood === 'thinking' ? 48.5 : 46.5} cy="57.5" r="1.4" fill="white" />
              </g>
              <g className="mascot__eye">
                <ellipse cx="75" cy="59" rx="8.5" ry={mood === 'oops' ? 8 : 10} fill="#F7FFFD" />
                <ellipse className="mascot__pupil" cx={mood === 'thinking' ? 77 : 75} cy={mood === 'oops' ? 62 : 60} rx="4" ry="5" fill="#173B50" />
                <circle cx={mood === 'thinking' ? 78.5 : 76.5} cy="57.5" r="1.4" fill="white" />
              </g>
            </g>
          )}

          <ellipse className="mascot__cheek" cx="35" cy="73" rx="6" ry="3" fill="#FF9EB5" fillOpacity={happyEyes ? 0.55 : 0.25} />
          <ellipse className="mascot__cheek" cx="85" cy="73" rx="6" ry="3" fill="#FF9EB5" fillOpacity={happyEyes ? 0.55 : 0.25} />

          {mood === 'happy' || mood === 'celebrate' ? (
            <g className="mascot__mouth">
              <path d="M49 72C52 84 68 84 71 72C64 75 56 75 49 72Z" fill="#173B50" />
              <path d="M55 79C58 76 63 76 66 79C63 82 58 82 55 79Z" fill="#FF9EB5" />
            </g>
          ) : mood === 'oops' ? (
            <path className="mascot__mouth" d="M53 80C56 75 64 75 67 80" stroke="#173B50" strokeWidth="3" strokeLinecap="round" />
          ) : mood === 'thinking' ? (
            <path className="mascot__mouth" d="M55 77C59 75 63 76 66 78" stroke="#173B50" strokeWidth="3" strokeLinecap="round" />
          ) : mood === 'sleepy' ? (
            <ellipse className="mascot__mouth" cx="60" cy="77" rx="4" ry="3" fill="#173B50" fillOpacity="0.85" />
          ) : (
            <path className="mascot__mouth" d="M52 74C56 80 64 80 68 74" stroke="#173B50" strokeWidth="3" strokeLinecap="round" />
          )}
        </g>
      </g>
    </svg>
  );
}
