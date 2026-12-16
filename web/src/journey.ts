// Shareable journey summary + share/copy helper. Pure, derived only from real progress/attempts.
import { LESSONS } from './content';
import { conceptMastery, masteryBand, type MasteryBand } from './math';
import type { AttemptRecord, LessonId } from './types';

export interface LessonProgress {
  id: LessonId;
  title: string;
  completed: boolean;
  /** Average concept mastery for this lesson's concepts (0 when not demonstrated). */
  mastery: number;
  band: MasteryBand;
  /** True only when a stretch attempt for this lesson was graded correct. */
  stretchPassed: boolean;
}

/** Per-lesson progress derived from the learner's own completed list and attempts. */
export function lessonProgress(completed: LessonId[], attempts: AttemptRecord[]): LessonProgress[] {
  const mastery = conceptMastery(attempts, LESSONS);
  return LESSONS.map((l) => {
    const concepts = [...new Set(l.steps.flatMap((s) => s.conceptIds))];
    const avg = concepts.length ? concepts.reduce((a, c) => a + (mastery[c] ?? 0), 0) / concepts.length : 0;
    return {
      id: l.id,
      title: l.title,
      completed: completed.includes(l.id),
      mastery: avg,
      band: masteryBand(avg),
      stretchPassed: attempts.some((a) => a.stepId === `${l.id}.stretch` && a.outcome === 'correct'),
    };
  });
}

/**
 * Short plain-text summary for sharing. Claims only what the learner demonstrated:
 * lesson bands come from actual attempts, and the mastery line lists completed lessons only.
 */
export function buildJourneySummary(completed: LessonId[], attempts: AttemptRecord[]): string {
  const rows = lessonProgress(completed, attempts);
  const done = rows.filter((r) => r.completed);
  const solid = done.filter((r) => r.band === 'Solid').length;
  const stretchPassed = done.filter((r) => r.stretchPassed).length;
  const finishedAll = done.length === LESSONS.length;

  const lines: string[] = [];
  if (finishedAll) {
    lines.push(`I just finished the TeamAGI journey: all ${LESSONS.length} lessons across 4 tracks.`);
    lines.push(`${solid}/${LESSONS.length} lessons solid.`);
  } else if (done.length > 0) {
    lines.push(`I'm working through the TeamAGI journey — ${LESSONS.length} lessons across 4 tracks.`);
    lines.push(`${done.length}/${LESSONS.length} lessons done · ${solid}/${LESSONS.length} lessons solid.`);
  } else {
    lines.push(`I'm starting the TeamAGI journey — ${LESSONS.length} lessons across 4 tracks.`);
  }
  if (done.length > 0) {
    lines.push(`Mastery: ${done.map((r) => `${r.title} — ${r.band}`).join(' · ')}`);
  }
  if (stretchPassed > 0) {
    lines.push(`Stretch challenges solved: ${stretchPassed}/${LESSONS.length}.`);
  }
  return lines.join('\n');
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'unavailable';

/** Some browsers leave clipboard.writeText pending (e.g. an unanswered permission prompt). */
export const CLIPBOARD_TIMEOUT_MS = 1500;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/**
 * Share via the Web Share API when available; otherwise copy to the clipboard; otherwise try a
 * legacy textarea copy. Returns what actually happened so the UI can confirm honestly.
 */
export async function shareJourney(
  text: string,
  nav: Navigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
  clipboardTimeoutMs: number = CLIPBOARD_TIMEOUT_MS,
): Promise<ShareOutcome> {
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({ title: 'TeamAGI', text });
      return 'shared';
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
      // Any other failure: fall through to clipboard.
    }
  }
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await withTimeout(Promise.resolve(nav.clipboard.writeText(text)), clipboardTimeoutMs);
      return 'copied';
    } catch {
      // Rejected or timed out: fall through to the legacy copy path.
    }
  }
  if (doc && typeof doc.execCommand === 'function' && doc.body) {
    try {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.select();
      const ok = doc.execCommand('copy');
      doc.body.removeChild(ta);
      if (ok) return 'copied';
    } catch {
      // Ignore and report unavailable.
    }
  }
  return 'unavailable';
}
