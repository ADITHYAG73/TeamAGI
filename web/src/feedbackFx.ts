/** Soft, synthesized UI feedback. Safe to import and call in SSR, tests, and older browsers. */

export type HapticKind = 'tap' | 'correct' | 'wrong' | 'complete';

const SOUND_KEY = 'teamagi.sound';
const HAPTICS_KEY = 'teamagi.haptics';

let audioContext: AudioContext | null = null;
let soundEnabled = readPreference(SOUND_KEY, true);
let hapticsEnabled = readPreference(HAPTICS_KEY, true);

function readPreference(key: string, fallback: boolean): boolean {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const value = localStorage.getItem(key);
    return value === null ? fallback : value !== 'false';
  } catch {
    return fallback;
  }
}

function writePreference(key: string, value: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, String(value));
  } catch {
    // Storage can be unavailable in private browsing or sandboxed iframes.
  }
}

/** Create or resume audio. Call from a pointer/key handler to satisfy browser autoplay rules. */
export function initAudio(): void {
  try {
    if (audioContext?.state === 'closed') audioContext = null;
    if (!audioContext) {
      if (typeof window === 'undefined') return;
      const audioWindow = window as typeof window & {
        webkitAudioContext?: typeof AudioContext;
      };
      const Context = window.AudioContext ?? audioWindow.webkitAudioContext;
      if (!Context) return;
      audioContext = new Context();
    }
    if (audioContext.state === 'suspended') {
      const resumed = audioContext.resume();
      // A rejected resume must not become an unhandled promise rejection.
      void resumed.catch(() => undefined);
    }
  } catch {
    audioContext = null;
  }
}

interface ToneOptions {
  frequency: number;
  start: number;
  duration: number;
  volume: number;
  type?: OscillatorType;
}

function tone(context: AudioContext, options: ToneOptions): void {
  const { frequency, start, duration, volume, type = 'sine' } = options;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const end = start + duration;

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.018, duration / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(end + 0.015);
  oscillator.onended = () => {
    try {
      oscillator.disconnect();
      gain.disconnect();
    } catch {
      // Some lightweight Web Audio implementations do not support disconnect.
    }
  };
}

function playNotes(notes: Array<Omit<ToneOptions, 'start'> & { offset: number }>): void {
  if (!soundEnabled) return;
  try {
    initAudio();
    if (!audioContext || audioContext.state === 'closed') return;
    const now = audioContext.currentTime;
    for (const { offset, ...note } of notes) {
      tone(audioContext, { ...note, start: now + offset });
    }
  } catch {
    // Feedback is enhancement only: never interrupt the learning interaction.
  }
}

/** A warm major-third chime. */
export function playCorrect(): void {
  playNotes([
    { frequency: 523.25, offset: 0, duration: 0.16, volume: 0.075, type: 'sine' },
    { frequency: 659.25, offset: 0.105, duration: 0.24, volume: 0.085, type: 'triangle' },
  ]);
}

/** Two rounded, low triangle tones rather than a punitive buzzer. */
export function playWrong(): void {
  playNotes([
    { frequency: 196, offset: 0, duration: 0.13, volume: 0.045, type: 'triangle' },
    { frequency: 174.61, offset: 0.115, duration: 0.18, volume: 0.04, type: 'triangle' },
  ]);
}

/** A tiny tactile-sounding tick for taps and snaps. */
export function playTap(): void {
  playNotes([{ frequency: 740, offset: 0, duration: 0.045, volume: 0.025, type: 'sine' }]);
}

/** A compact ascending C-major fanfare. */
export function playComplete(): void {
  playNotes([
    { frequency: 523.25, offset: 0, duration: 0.16, volume: 0.065, type: 'triangle' },
    { frequency: 659.25, offset: 0.11, duration: 0.16, volume: 0.07, type: 'triangle' },
    { frequency: 783.99, offset: 0.22, duration: 0.18, volume: 0.075, type: 'triangle' },
    { frequency: 1046.5, offset: 0.34, duration: 0.32, volume: 0.08, type: 'sine' },
  ]);
}

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  correct: [18, 35, 28],
  wrong: [45, 35, 45],
  complete: [20, 30, 20, 30, 55],
};

export function haptic(kind: HapticKind): void {
  if (!hapticsEnabled) return;
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    // Vibration may be denied by permissions policy or the host browser.
  }
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
  writePreference(SOUND_KEY, enabled);
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
  writePreference(HAPTICS_KEY, enabled);
}

export function isHapticsEnabled(): boolean {
  return hapticsEnabled;
}

/** Reset module state without changing the visitor's stored preferences. */
export function __resetForTests(): void {
  try {
    if (audioContext && audioContext.state !== 'closed') {
      const closed = audioContext.close();
      void closed.catch(() => undefined);
    }
  } catch {
    // Ignore incomplete mocks and already-closed contexts.
  }
  audioContext = null;
  soundEnabled = true;
  hapticsEnabled = true;
}
