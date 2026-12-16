// Guards the UI copy: no "spine", "planned" or "coming soon" wording in learner-facing chrome.
import { describe, expect, it } from 'vitest';
import { BADGES } from './social';

const SCREEN_FILES = import.meta.glob('./screens/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const ROOT_FILES = import.meta.glob(['./App.tsx', './LessonPlayer.tsx', './journey.ts', './StretchView.tsx', './visuals.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const UI_FILES: Record<string, string> = { ...ROOT_FILES, ...SCREEN_FILES };

describe('learner-facing copy', () => {
  it('has no spine / planned / coming soon wording in UI source files', () => {
    expect(Object.keys(UI_FILES).length).toBeGreaterThan(15);
    for (const [file, src] of Object.entries(UI_FILES)) {
      expect(src, `${file} mentions "spine"`).not.toMatch(/spine/i);
      expect(src, `${file} mentions "planned"`).not.toMatch(/\bplanned\b/i);
      expect(src, `${file} mentions "coming soon"`).not.toMatch(/coming soon/i);
    }
  });

  it('badge labels and descriptions avoid spine / planned / coming soon wording', () => {
    for (const b of BADGES) {
      expect(`${b.label} ${b.description}`).not.toMatch(/spine/i);
      expect(`${b.label} ${b.description}`).not.toMatch(/\bplanned\b/i);
      expect(`${b.label} ${b.description}`).not.toMatch(/coming soon/i);
    }
  });

  it('the old SpineComplete screen is gone (replaced by JourneyComplete)', () => {
    const screens = import.meta.glob('./screens/*.tsx');
    expect(Object.keys(screens)).toContain('./screens/JourneyComplete.tsx');
    expect(Object.keys(screens)).not.toContain('./screens/SpineComplete.tsx');
  });
});
