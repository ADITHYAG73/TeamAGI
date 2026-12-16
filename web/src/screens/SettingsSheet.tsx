import { useState } from 'react';
import { CONCEPT_LABELS, CONTENT_VERSION, LESSONS, MISCONCEPTION_LABELS } from '../content';
import { haptic, isHapticsEnabled, isSoundEnabled, playTap, setHapticsEnabled, setSoundEnabled } from '../feedbackFx';
import { MasteryRow } from './MasteryRow';
import { TRACKS } from '../tracks';
import { conceptMastery } from '../math';
import type { Store } from '../storage';
import type { AttemptRecord, MisconceptionTag } from '../types';

export function SettingsSheet({
  store,
  attempts,
  onClose,
  onReset,
  onOpenProfile,
}: {
  store: Store;
  attempts: AttemptRecord[];
  onClose: () => void;
  onReset: () => void;
  onOpenProfile?: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [sound, setSound] = useState(() => isSoundEnabled());
  const [haptics, setHaptics] = useState(() => isHapticsEnabled());
  const mastery = conceptMastery(attempts, LESSONS);

  const toggleSound = () => {
    const next = !sound;
    setSoundEnabled(next);
    setSound(next);
    if (next) {
      playTap();
      haptic('tap');
    }
  };
  const toggleHaptics = () => {
    const next = !haptics;
    setHapticsEnabled(next);
    setHaptics(next);
    if (next) haptic('tap');
  };
  // Open misconceptions: fired on a step whose best score is still below 1.
  const best = new Map<string, number>();
  for (const a of attempts) best.set(a.stepId, Math.max(best.get(a.stepId) ?? 0, a.score));
  const open = new Set<MisconceptionTag>();
  for (const a of attempts) if ((best.get(a.stepId) ?? 0) < 1) a.misconceptionTags.forEach((t) => open.add(t));

  const exportData = async () => {
    const data = await store.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'teamagi-progress.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h1 id="settings-title">Progress & about</h1>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        <h2 className="sheet-sub">What you’ve got</h2>
        <ul className="mastery-list">
          {Object.entries(mastery).map(([c, v]) => (
            <MasteryRow key={c} label={CONCEPT_LABELS[c] ?? c} value={v} />
          ))}
        </ul>
        {open.size > 0 && (
          <>
            <h2 className="sheet-sub">Still open</h2>
            <div className="chips">
              {[...open].map((t) => (
                <span key={t} className="chip chip-warn">
                  {MISCONCEPTION_LABELS[t]}
                </span>
              ))}
            </div>
          </>
        )}
        <h2 className="sheet-sub">Sound &amp; feel</h2>
        <div className="toggle-list">
          <label className="toggle-row">
            <span className="toggle-text">
              <span className="toggle-title">Sound effects</span>
              <span className="toggle-sub">Soft chimes for answers and lesson wins</span>
            </span>
            <input type="checkbox" role="switch" className="toggle-input" checked={sound} onChange={toggleSound} aria-label="Sound effects" />
            <span className="toggle-track" aria-hidden="true">
              <span className="toggle-thumb" />
            </span>
          </label>
          <label className="toggle-row">
            <span className="toggle-text">
              <span className="toggle-title">Haptics</span>
              <span className="toggle-sub">Gentle vibration on supported phones</span>
            </span>
            <input type="checkbox" role="switch" className="toggle-input" checked={haptics} onChange={toggleHaptics} aria-label="Haptics" />
            <span className="toggle-track" aria-hidden="true">
              <span className="toggle-thumb" />
            </span>
          </label>
        </div>
        <h2 className="sheet-sub">About</h2>
        <p className="small-print">
          TeamAGI teaches AI in {LESSONS.length} hands-on lessons across {TRACKS.length} tracks. Every answer is graded on this device. Only the three Explain answers are sent to the
          Coach — with step ids and bucketed progress, never your name, email or device details. No account; progress lives in this browser ({store.backend}).
          Content {CONTENT_VERSION}.
        </p>
        {onOpenProfile && (
          <>
            <h2 className="sheet-sub">Multiplayer</h2>
            <button type="button" className="btn secondary wide" onClick={onOpenProfile}>
              Leaderboard profile, badges & squads
            </button>
          </>
        )}
        <div className="btn-col">
          <button type="button" className="btn secondary wide" onClick={exportData}>
            Export my progress (JSON)
          </button>
          {confirm ? (
            <button type="button" className="btn danger wide" onClick={onReset}>
              Yes, erase everything
            </button>
          ) : (
            <button type="button" className="btn ghost wide" onClick={() => setConfirm(true)}>
              Reset progress
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
