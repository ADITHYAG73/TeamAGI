// Local social profile + offline-tolerant event queue (docs/MULTIPLAYER.md §4).
// The profile lives in the IndexedDB `meta` store under key "social" (localStorage/memory via
// Store's fallbacks). Events are queued locally and flushed sequentially when online; the UI
// never waits on the network.
import { newId, type Store } from './storage';
import { LESSON_IDS, type AttemptRecord } from './types';
import {
  isTransientFailure,
  SocialApi,
  todayUtc,
  type EventResult,
  type LeaderboardResponse,
  type LeaderboardScope,
  type PlayerSummary,
  type SocialEvent,
  type SocialEventKind,
  type SocialResult,
  type SquadSummary,
} from './social';

export const SOCIAL_META_KEY = 'social';
export const MAX_PENDING_EVENTS = 200;

export interface SocialProfile {
  playerId: string;
  token: string;
  handle: string;
  squadCode?: string;
  cachedLeaderboard?: Partial<Record<LeaderboardScope, LeaderboardResponse>>;
  pendingEvents: SocialEvent[];
  /** Latest PlayerSummary from the server (optional cache so points/badges render offline). */
  player?: PlayerSummary;
  /** Latest SquadSummary from the server (optional cache for the squad sheet). */
  squad?: SquadSummary;
}

/** Validate a record loaded from storage; returns null when it is not a usable profile. */
export function sanitizeProfile(raw: unknown): SocialProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.playerId !== 'string' || !r.playerId) return null;
  if (typeof r.token !== 'string' || !r.token) return null;
  if (typeof r.handle !== 'string' || !r.handle) return null;
  const pending = Array.isArray(r.pendingEvents)
    ? r.pendingEvents
        .filter((e): e is SocialEvent => !!e && typeof e === 'object' && typeof (e as SocialEvent).event_id === 'string' && typeof (e as SocialEvent).kind === 'string' && typeof (e as SocialEvent).ref === 'string')
        .map((e) => ({ event_id: e.event_id, kind: e.kind, ref: e.ref }))
    : [];
  return {
    playerId: r.playerId,
    token: r.token,
    handle: r.handle,
    ...(typeof r.squadCode === 'string' && r.squadCode ? { squadCode: r.squadCode } : {}),
    ...(r.cachedLeaderboard && typeof r.cachedLeaderboard === 'object' ? { cachedLeaderboard: r.cachedLeaderboard as SocialProfile['cachedLeaderboard'] } : {}),
    ...(r.player && typeof r.player === 'object' ? { player: r.player as PlayerSummary } : {}),
    ...(r.squad && typeof r.squad === 'object' ? { squad: r.squad as SquadSummary } : {}),
    pendingEvents: pending.slice(-MAX_PENDING_EVENTS),
  };
}

// ---------------------------------------------------------------- pure queue operations

/**
 * Add an event to the queue unless an event with the same event_id or the same (kind, ref) is
 * already pending. Caps the queue at MAX_PENDING_EVENTS (oldest dropped first). Returns the
 * same array reference when nothing changed, so callers can detect a no-op.
 */
export function enqueueEvent(pending: readonly SocialEvent[], event: SocialEvent): SocialEvent[] {
  if (pending.some((e) => e.event_id === event.event_id || (e.kind === event.kind && e.ref === event.ref))) {
    return pending as SocialEvent[];
  }
  const next = [...pending, { event_id: event.event_id, kind: event.kind, ref: event.ref }];
  return next.length > MAX_PENDING_EVENTS ? next.slice(next.length - MAX_PENDING_EVENTS) : next;
}

export function makeEvent(kind: SocialEventKind, ref: string): SocialEvent {
  return { event_id: newId(), kind, ref };
}

// ---------------------------------------------------------------- backfill from local progress

/** The subset of local progress/attempts needed to derive achievement events. */
export interface LocalProgressSnapshot {
  completed?: readonly string[];
  attempts?: readonly Pick<AttemptRecord, 'lessonId' | 'stepId' | 'outcome'>[];
}

export type ProgressEventKind = Exclude<SocialEventKind, 'daily_active'>;
export interface ProgressEvent {
  kind: ProgressEventKind;
  ref: string;
}

const LESSON_ID_SET: ReadonlySet<string> = new Set<string>(LESSON_IDS);

/**
 * Derive the achievement events implied by local progress and attempts, for replay when a
 * leaderboard profile is created after the learner already has progress (or when reconciling).
 *
 * - `lesson_complete` only for lessons in `progress.completed` (never inferred from attempts).
 * - `stretch_solved` for a correct `<lesson>.stretch` attempt (once per lesson).
 * - `explain_correct` for a correct `<lesson>.explain` attempt (once per lesson).
 *
 * Mirrors the live recording rules in App.tsx; the server dedupes by (kind, ref) so replaying
 * events it already awarded is safe. Output is deduped and deterministic.
 */
export function deriveProgressEvents(local: LocalProgressSnapshot | null | undefined): ProgressEvent[] {
  if (!local) return [];
  const out: ProgressEvent[] = [];
  const seen = new Set<string>();
  const push = (kind: ProgressEventKind, ref: string) => {
    const key = `${kind}:${ref}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, ref });
  };

  for (const id of local.completed ?? []) {
    if (typeof id === 'string' && LESSON_ID_SET.has(id)) push('lesson_complete', id);
  }
  for (const a of local.attempts ?? []) {
    if (!a || a.outcome !== 'correct' || !LESSON_ID_SET.has(a.lessonId)) continue;
    if (a.stepId === `${a.lessonId}.stretch`) push('stretch_solved', a.lessonId);
    else if (a.stepId === `${a.lessonId}.explain`) push('explain_correct', a.lessonId);
  }
  return out;
}

/** True when the server's latest PlayerSummary for this player already records the event. */
function isSynced(player: PlayerSummary | undefined, ev: ProgressEvent): boolean {
  if (!player) return false;
  if (ev.kind === 'lesson_complete') return player.lessons_completed.includes(ev.ref);
  if (ev.kind === 'stretch_solved') return player.stretches_solved.includes(ev.ref);
  return player.explains_correct.includes(ev.ref);
}

export interface FlushOutcome {
  /** Events still queued (failed or never attempted). */
  pending: SocialEvent[];
  sent: number;
  /** True when a transient failure stopped the pass early. */
  stopped: boolean;
}

/**
 * Send queued events one at a time, in order. Successful events are removed; failed events stay
 * queued. A transient failure (offline/timeout/rate limit/server) stops the pass so we don't
 * hammer the server; a permanent rejection (e.g. invalid_event) is kept but does not block the
 * events behind it.
 */
export async function flushQueue(
  pending: readonly SocialEvent[],
  send: (e: SocialEvent) => Promise<SocialResult<EventResult>>,
): Promise<FlushOutcome> {
  const remaining: SocialEvent[] = [];
  let sent = 0;
  let stopped = false;
  for (let i = 0; i < pending.length; i++) {
    const ev = pending[i];
    if (stopped) {
      remaining.push(ev);
      continue;
    }
    const res = await send(ev);
    if (res.ok) {
      sent++;
    } else {
      remaining.push(ev);
      if (isTransientFailure(res.reason)) stopped = true;
    }
  }
  return { pending: remaining, sent, stopped };
}

// ---------------------------------------------------------------- controller

export interface SocialControllerOptions {
  api?: SocialApi;
  online?: () => boolean;
  now?: () => number;
}

export class SocialController {
  private profile: SocialProfile | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly store: Store;
  private readonly api: SocialApi;
  private readonly isOnline: () => boolean;
  private readonly now: () => number;
  private flushPromise: Promise<void> | null = null;
  private persistChain: Promise<void> = Promise.resolve();

  constructor(store: Store, opts: SocialControllerOptions = {}) {
    this.store = store;
    this.api = opts.api ?? new SocialApi({ online: opts.online });
    this.isOnline = opts.online ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));
    this.now = opts.now ?? (() => Date.now());
  }

  /** Load the persisted profile (if any). Never throws. */
  async init(): Promise<SocialProfile | null> {
    try {
      const raw = await this.store.getSocial();
      this.profile = sanitizeProfile(raw);
    } catch (err) {
      console.warn('[social] failed to load profile', err);
      this.profile = null;
    }
    this.notify();
    return this.profile;
  }

  getProfile(): SocialProfile | null {
    return this.profile;
  }

  /** Resolves once all queued local persistence writes have finished. */
  persistSettled(): Promise<void> {
    return this.persistChain;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch (err) {
        console.warn('[social] listener failed', err);
      }
    }
  }

  private persist(p: SocialProfile | null) {
    // Serialize writes so an older snapshot never overwrites a newer one.
    this.persistChain = this.persistChain.then(async () => {
      try {
        if (p) await this.store.putSocial(p);
        else await this.store.deleteSocial();
      } catch (err) {
        console.warn('[social] persist failed', err);
      }
    });
  }

  private setProfile(p: SocialProfile | null) {
    this.profile = p;
    this.persist(p);
    this.notify();
  }

  private withPlayer(p: SocialProfile, player: PlayerSummary): SocialProfile {
    const squadCode = player.squad?.code ?? undefined;
    return {
      ...p,
      handle: player.handle,
      player,
      ...(squadCode ? { squadCode } : {}),
      ...(player.squad ? {} : { squadCode: undefined, squad: undefined }),
    };
  }

  private applyMe(p: SocialProfile, player: PlayerSummary, squad: SquadSummary | null): SocialProfile {
    const next = this.withPlayer(p, player);
    if (squad) return { ...next, squad, squadCode: squad.code };
    return { ...next, squad: undefined, squadCode: player.squad?.code };
  }

  /**
   * Create a profile (opt-in). On success stores the token locally, queues daily_active, and
   * replays achievement events derived from any local progress/attempts the learner already has
   * (so past lessons, stretches and explain steps count on the new profile).
   */
  async createProfile(rawHandle: string, local?: LocalProgressSnapshot | null): Promise<SocialResult<{ player: PlayerSummary; token: string }>> {
    const res = await this.api.createPlayer(rawHandle);
    if (!res.ok) return res;
    const { player, token, squad } = res.value;
    const profile: SocialProfile = {
      playerId: player.player_id,
      token,
      handle: player.handle,
      ...(squad?.code ?? player.squad?.code ? { squadCode: squad?.code ?? player.squad?.code } : {}),
      ...(squad ? { squad } : {}),
      player,
      pendingEvents: [],
    };
    this.setProfile(profile);
    // Queue everything before flushing so one pass sends backfill + daily_active together.
    const backfilled = this.enqueueProgress(local);
    const daily = this.recordEvent('daily_active', todayUtc(this.now()));
    if (backfilled > 0 && !daily) void this.flush();
    return { ok: true, value: { player, token } };
  }

  async updateHandle(rawHandle: string): Promise<SocialResult<PlayerSummary>> {
    const p = this.profile;
    if (!p) return { ok: false, reason: 'no_profile' };
    const res = await this.api.updateHandle(p.token, rawHandle);
    if (!res.ok) return res;
    const cur = this.profile;
    if (cur && cur.token === p.token) this.setProfile(this.applyMe(cur, res.value.player, res.value.squad));
    return { ok: true, value: res.value.player };
  }

  async deleteProfile(): Promise<SocialResult<void>> {
    const p = this.profile;
    if (!p) return { ok: true, value: undefined };
    const res = await this.api.deleteProfile(p.token);
    if (res.ok || res.reason === 'unauthorized' || res.reason === 'not_found') {
      if (this.profile?.token === p.token) this.setProfile(null);
      return { ok: true, value: undefined };
    }
    return res;
  }

  /** Forget the local profile + queue without calling the server (used by "erase everything"). */
  resetLocal() {
    if (this.profile) this.setProfile(null);
  }

  /** Refresh the player (and squad) from the server. Clears the local profile if the token is rejected. */
  async refreshMe(): Promise<SocialResult<PlayerSummary>> {
    const p = this.profile;
    if (!p) return { ok: false, reason: 'no_profile' };
    const res = await this.api.getMe(p.token);
    if (res.ok) {
      const cur = this.profile;
      if (cur && cur.token === p.token) this.setProfile(this.applyMe(cur, res.value.player, res.value.squad));
      return { ok: true, value: res.value.player };
    }
    if (res.reason === 'unauthorized' && this.profile?.token === p.token) this.setProfile(null);
    return res;
  }

  /**
   * Enqueue a social event (no-op when there is no profile or the same kind+ref is already
   * pending) and kick off a background flush. Returns true when an event was queued.
   */
  recordEvent(kind: SocialEventKind, ref: string): boolean {
    const p = this.profile;
    if (!p || !ref) return false;
    const pending = enqueueEvent(p.pendingEvents, makeEvent(kind, ref));
    if (pending === p.pendingEvents) return false;
    this.setProfile({ ...p, pendingEvents: pending });
    void this.flush();
    return true;
  }

  /** Enqueue achievement events derived from local progress that the server hasn't recorded. */
  private enqueueProgress(local: LocalProgressSnapshot | null | undefined): number {
    const p = this.profile;
    if (!p) return 0;
    let pending = p.pendingEvents;
    let added = 0;
    for (const ev of deriveProgressEvents(local)) {
      if (isSynced(p.player, ev)) continue;
      const next = enqueueEvent(pending, makeEvent(ev.kind, ev.ref));
      if (next !== pending) {
        pending = next;
        added++;
      }
    }
    if (added > 0) this.setProfile({ ...p, pendingEvents: pending });
    return added;
  }

  /**
   * Replay local achievements not yet reflected in the synced player summary (e.g. progress made
   * before a profile existed, or events lost before a fix). Server dedupes by (kind, ref), so
   * repeat sends are safe. Returns the number of events newly queued.
   */
  reconcileProgress(local: LocalProgressSnapshot | null | undefined): number {
    const added = this.enqueueProgress(local);
    if (added > 0) void this.flush();
    return added;
  }

  /** Flush queued events once; concurrent callers share the same pass. Never throws. */
  flush(): Promise<void> {
    if (this.flushPromise) return this.flushPromise;
    const run = this.runFlush().finally(() => {
      if (this.flushPromise === run) this.flushPromise = null;
    });
    this.flushPromise = run;
    return run;
  }

  private async runFlush(): Promise<void> {
    try {
      if (!this.profile || !this.isOnline()) return;
      const attempted = new Set<string>();
      // Loop so events enqueued while a request is in flight are also sent in this pass.
      for (let pass = 0; pass < 10; pass++) {
        const p = this.profile;
        if (!p || !this.isOnline()) return;
        const batch = p.pendingEvents.filter((e) => !attempted.has(e.event_id));
        if (batch.length === 0) return;
        for (const e of batch) attempted.add(e.event_id);
        const token = p.token;
        const outcome = await flushQueue(batch, async (ev) => {
          const res = await this.api.postEvent(token, ev);
          if (res.ok) {
            const cur = this.profile;
            if (cur && cur.token === token) {
              // Remove only the event that was just awarded; keep anything recorded concurrently.
              const pending = cur.pendingEvents.filter((e) => e.event_id !== ev.event_id);
              this.setProfile({ ...this.withPlayer(cur, res.value.player), pendingEvents: pending });
            }
          }
          return res;
        });
        // A transient failure stopped the pass: leave the rest queued for the next trigger.
        if (outcome.stopped) return;
      }
    } catch (err) {
      console.warn('[social] flush failed', err);
    }
  }

  // ---------------------------------------------------------------- squads

  async createSquad(name: string): Promise<SocialResult<SquadSummary>> {
    const p = this.profile;
    if (!p) return { ok: false, reason: 'no_profile' };
    const res = await this.api.createSquad(p.token, name);
    if (!res.ok) return res;
    const cur = this.profile;
    if (cur && cur.token === p.token) this.setProfile({ ...cur, squad: res.value.squad, squadCode: res.value.squad.code });
    return { ok: true, value: res.value.squad };
  }

  async joinSquad(rawCode: string): Promise<SocialResult<SquadSummary>> {
    const p = this.profile;
    if (!p) return { ok: false, reason: 'no_profile' };
    const res = await this.api.joinSquad(p.token, rawCode);
    if (!res.ok) return res;
    const cur = this.profile;
    if (cur && cur.token === p.token) this.setProfile({ ...cur, squad: res.value.squad, squadCode: res.value.squad.code });
    return { ok: true, value: res.value.squad };
  }

  async leaveSquad(): Promise<SocialResult<void>> {
    const p = this.profile;
    if (!p) return { ok: false, reason: 'no_profile' };
    const res = await this.api.leaveSquad(p.token);
    if (!res.ok) return res;
    const cur = this.profile;
    if (cur && cur.token === p.token) this.setProfile({ ...cur, squad: undefined, squadCode: undefined });
    return { ok: true, value: undefined };
  }

  async refreshSquad(): Promise<SocialResult<SquadSummary | null>> {
    const p = this.profile;
    if (!p) return { ok: false, reason: 'no_profile' };
    const res = await this.api.getMySquad(p.token);
    if (!res.ok) return res;
    const cur = this.profile;
    if (cur && cur.token === p.token) {
      this.setProfile(res.value.squad ? { ...cur, squad: res.value.squad, squadCode: res.value.squad.code } : { ...cur, squad: undefined, squadCode: undefined });
    }
    return { ok: true, value: res.value.squad };
  }

  // ---------------------------------------------------------------- leaderboard

  async fetchLeaderboard(scope: LeaderboardScope, opts: { limit?: number } = {}): Promise<SocialResult<LeaderboardResponse>> {
    const p = this.profile;
    const code = scope === 'squad' ? p?.squadCode : undefined;
    if (scope === 'squad' && !code) return { ok: false, reason: 'no_squad' };
    const res = await this.api.getLeaderboard({ scope, code, limit: opts.limit ?? 50, token: p?.token });
    if (res.ok && p) {
      const cur = this.profile;
      if (cur && cur.token === p.token) {
        this.setProfile({ ...cur, cachedLeaderboard: { ...(cur.cachedLeaderboard ?? {}), [scope]: res.value } });
      }
    }
    return res;
  }
}
