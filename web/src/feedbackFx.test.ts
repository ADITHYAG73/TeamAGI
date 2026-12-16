import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetForTests,
  haptic,
  initAudio,
  isHapticsEnabled,
  isSoundEnabled,
  playComplete,
  playCorrect,
  playTap,
  playWrong,
  setHapticsEnabled,
  setSoundEnabled,
} from './feedbackFx';

const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
const vibrateDescriptor = Object.getOwnPropertyDescriptor(navigator, 'vibrate');

function setWindowAudio(value: unknown): void {
  Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value });
}

function setVibrate(value: unknown): void {
  Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value });
}

interface MockOscillator {
  type: OscillatorType;
  frequency: { setValueAtTime: ReturnType<typeof vi.fn> };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onended: null;
}

class MockAudioContext {
  state: AudioContextState = 'running';
  currentTime = 2;
  destination = {};
  oscillators: MockOscillator[] = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  close = vi.fn(async () => {
    this.state = 'closed';
  });
  createGain = vi.fn(() => ({
    gain: {
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }));
  createOscillator = vi.fn((): MockOscillator => {
    const oscillator: MockOscillator = {
      type: 'sine' as OscillatorType,
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    };
    this.oscillators.push(oscillator);
    return oscillator;
  });
}

beforeEach(() => {
  localStorage.clear();
  __resetForTests();
  setWindowAudio(undefined);
  setVibrate(undefined);
});

afterEach(() => {
  __resetForTests();
  vi.restoreAllMocks();
  if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
  else Reflect.deleteProperty(window, 'AudioContext');
  if (vibrateDescriptor) Object.defineProperty(navigator, 'vibrate', vibrateDescriptor);
  else Reflect.deleteProperty(navigator, 'vibrate');
});

describe('feedback preferences', () => {
  it('defaults sound and haptics on', () => {
    expect(isSoundEnabled()).toBe(true);
    expect(isHapticsEnabled()).toBe(true);
  });

  it('persists the sound toggle', () => {
    setSoundEnabled(false);
    expect(isSoundEnabled()).toBe(false);
    expect(localStorage.getItem('teamagi.sound')).toBe('false');
    setSoundEnabled(true);
    expect(localStorage.getItem('teamagi.sound')).toBe('true');
  });

  it('persists the haptics toggle', () => {
    setHapticsEnabled(false);
    expect(isHapticsEnabled()).toBe(false);
    expect(localStorage.getItem('teamagi.haptics')).toBe('false');
    setHapticsEnabled(true);
    expect(localStorage.getItem('teamagi.haptics')).toBe('true');
  });

  it('does not throw when localStorage is unavailable', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => {
      setSoundEnabled(false);
      setHapticsEnabled(false);
    }).not.toThrow();
    expect(isSoundEnabled()).toBe(false);
    expect(isHapticsEnabled()).toBe(false);
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).toHaveBeenCalled();
  });
});

describe('audio feedback', () => {
  it('is a safe no-op without AudioContext', () => {
    expect(() => {
      initAudio();
      playTap();
      playCorrect();
      playWrong();
      playComplete();
    }).not.toThrow();
  });

  it('survives an AudioContext constructor failure', () => {
    setWindowAudio(class {
      constructor() {
        throw new Error('audio denied');
      }
    });
    expect(() => {
      initAudio();
      playCorrect();
    }).not.toThrow();
  });

  it('creates audio lazily and synthesizes each cue', () => {
    setWindowAudio(MockAudioContext);
    expect(() => {
      initAudio();
      playTap();
      playCorrect();
      playWrong();
      playComplete();
    }).not.toThrow();
  });

  it('resumes a suspended context without throwing', () => {
    class SuspendedAudioContext extends MockAudioContext {
      constructor() {
        super();
        this.state = 'suspended';
      }
    }
    setWindowAudio(SuspendedAudioContext);
    expect(() => initAudio()).not.toThrow();
  });

  it('does not initialize audio while sound is disabled', () => {
    setWindowAudio(MockAudioContext);
    setSoundEnabled(false);
    expect(() => playComplete()).not.toThrow();
  });
});

describe('haptic feedback', () => {
  it('is a safe no-op without navigator.vibrate', () => {
    expect(() => {
      haptic('tap');
      haptic('correct');
      haptic('wrong');
      haptic('complete');
    }).not.toThrow();
  });

  it('uses vibration patterns when supported', () => {
    const vibrate = vi.fn(() => true);
    setVibrate(vibrate);
    haptic('tap');
    haptic('correct');
    haptic('wrong');
    haptic('complete');
    expect(vibrate).toHaveBeenCalledTimes(4);
    expect(vibrate).toHaveBeenNthCalledWith(1, 8);
    expect(vibrate).toHaveBeenNthCalledWith(2, [18, 35, 28]);
  });

  it('respects the haptics toggle', () => {
    const vibrate = vi.fn(() => true);
    setVibrate(vibrate);
    setHapticsEnabled(false);
    haptic('tap');
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('contains vibration implementation errors', () => {
    setVibrate(() => {
      throw new Error('vibration denied');
    });
    expect(() => haptic('wrong')).not.toThrow();
  });
});
