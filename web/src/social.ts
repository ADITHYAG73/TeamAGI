// Multiplayer/social client (docs/MULTIPLAYER.md §1, §2, §4).
// Typed same-origin `/api` client with an 8 s timeout and contract error mapping, plus pure
// helpers (handle validation, invite-code parsing, share URLs, countdown, badges) used by the UI
// and unit tests. The player token is only ever placed in the Authorization header — never in a
// URL, log line, or share link.

export const SOCIAL_TIMEOUT_MS = 8_000;

// ---------------------------------------------------------------- contract types

export type SocialEventKind = 'lesson_complete' | 'stretch_solved' | 'explain_correct' | 'daily_active';
export const SOCIAL_EVENT_KINDS: readonly SocialEventKind[] = ['lesson_complete', 'stretch_solved', 'explain_correct', 'daily_active'];
export const isSocialEventKind = (v: unknown): v is SocialEventKind =>
  typeof v === 'string' && (SOCIAL_EVENT_KINDS as readonly string[]).includes(v);

export interface SocialEvent {
  event_id: string;
  kind: SocialEventKind;
  ref: string;
}

export interface PlayerSummary {
  player_id: string;
  handle: string;
  points_week: number;
  points_total: number;
  lessons_completed: string[];
  stretches_solved: string[];
  explains_correct: string[];
  streak: number;
  badges: string[];
  squad: { name: string; code: string } | null;
  created_at: string;
}

export interface SquadMember {
  handle: string;
  points_week: number;
  is_you: boolean;
}

export interface SquadSummary {
  name: string;
  code: string;
  members: SquadMember[];
  member_count: number;
  created_at: string;
}

export type LeaderboardScope = 'global' | 'squad';

export interface LeaderboardEntry {
  rank: number;
  player_id: string;
  handle: string;
  points: number;
  lessons_completed: number;
  stretches_solved: number;
  streak: number;
  is_you: boolean;
  /** Optional: not in the core contract, tolerated when the server includes it. */
  badges?: string[];
}

export interface LeaderboardResponse {
  scope: LeaderboardScope;
  week: string;
  week_start: string;
  resets_at: string;
  generated_at: string;
  squad: { name: string; code: string; members: number } | null;
  entries: LeaderboardEntry[];
}

export interface CreatePlayerResponse {
  player: PlayerSummary;
  token: string;
  squad: SquadSummary | null;
}

export interface MeResponse {
  player: PlayerSummary;
  squad: SquadSummary | null;
}

export interface EventResult {
  awarded: number;
  duplicate: boolean;
  player: PlayerSummary;
}

// ---------------------------------------------------------------- errors & results

export type SocialErrorReason =
  | 'offline'
  | 'timeout'
  | 'network'
  | 'rate_limited'
  | 'handle_taken'
  | 'invalid_handle'
  | 'squad_not_found'
  | 'squad_full'
  | 'invalid_event'
  | 'invalid_request'
  | 'unauthorized'
  | 'not_found'
  | 'conflict'
  | 'server'
  | 'social_disabled'
  | 'bad_response'
  | 'error'
  | 'no_profile'
  | 'no_squad';

export type SocialResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: SocialErrorReason; status?: number; message?: string };

const TRANSIENT: ReadonlySet<SocialErrorReason> = new Set<SocialErrorReason>(['offline', 'timeout', 'network', 'rate_limited', 'server']);
/** True when retrying the same request later could succeed. */
export const isTransientFailure = (r: SocialErrorReason): boolean => TRANSIENT.has(r);

const KNOWN_CODES: ReadonlySet<string> = new Set([
  'handle_taken',
  'invalid_handle',
  'squad_not_found',
  'squad_full',
  'invalid_event',
  'invalid_request',
  'rate_limited',
  'unauthorized',
  'not_found',
  'social_disabled',
]);

export function mapHttpError(status: number, code?: string): SocialErrorReason {
  if (code === 'social_disabled') return 'social_disabled';
  if (status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'unauthorized';
  if (status >= 500) return 'server';
  if (code && KNOWN_CODES.has(code)) return code as SocialErrorReason;
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 400) return 'invalid_request';
  return 'error';
}

const ERROR_MESSAGES: Partial<Record<SocialErrorReason, string>> = {
  offline: 'You’re offline. This will work again when you reconnect.',
  timeout: 'The server took too long to answer. Try again.',
  network: 'Couldn’t reach the server. Check your connection and try again.',
  rate_limited: 'Too many requests — wait a minute and try again.',
  handle_taken: 'That handle is already taken. Pick another.',
  invalid_handle: 'Handles are 3–20 characters: letters, digits, spaces, _ or -.',
  squad_not_found: 'No squad with that code. Check the code and try again.',
  squad_full: 'That squad is full (20 members max).',
  invalid_event: 'That event was rejected by the server.',
  invalid_request: 'Something in that request wasn’t valid.',
  unauthorized: 'Your profile is no longer valid on the server. Create a new one.',
  not_found: 'Not found.',
  conflict: 'That conflicts with something already there.',
  server: 'The server had a problem. Try again in a moment.',
  social_disabled: 'Multiplayer is turned off on this server right now. Lessons still work.',
  bad_response: 'The server sent an unexpected response.',
  error: 'Something went wrong. Try again.',
  no_profile: 'Create a profile first.',
  no_squad: 'You’re not in a squad yet.',
};

export function socialErrorMessage(reason: SocialErrorReason): string {
  return ERROR_MESSAGES[reason] ?? ERROR_MESSAGES.error!;
}

// ---------------------------------------------------------------- parsing (untrusted bodies)

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function parsePlayerSummary(body: unknown): PlayerSummary | null {
  if (!isObj(body) || typeof body.player_id !== 'string' || typeof body.handle !== 'string') return null;
  const sq = body.squad;
  return {
    player_id: body.player_id,
    handle: body.handle,
    points_week: num(body.points_week),
    points_total: num(body.points_total),
    lessons_completed: strArr(body.lessons_completed),
    stretches_solved: strArr(body.stretches_solved),
    explains_correct: strArr(body.explains_correct),
    streak: num(body.streak),
    badges: strArr(body.badges),
    squad: isObj(sq) && typeof sq.name === 'string' && typeof sq.code === 'string' ? { name: sq.name, code: sq.code } : null,
    created_at: str(body.created_at),
  };
}

export function parseSquadSummary(body: unknown): SquadSummary | null {
  if (!isObj(body) || typeof body.name !== 'string' || typeof body.code !== 'string') return null;
  const members: SquadMember[] = Array.isArray(body.members)
    ? body.members.filter(isObj).map((m) => ({ handle: str(m.handle), points_week: num(m.points_week), is_you: m.is_you === true }))
    : [];
  return {
    name: body.name,
    code: body.code,
    members,
    member_count: num(body.member_count, members.length),
    created_at: str(body.created_at),
  };
}

export function parseLeaderboardResponse(body: unknown): LeaderboardResponse | null {
  if (!isObj(body) || !Array.isArray(body.entries)) return null;
  const scope = body.scope === 'squad' ? 'squad' : body.scope === 'global' ? 'global' : null;
  if (!scope) return null;
  const entries: LeaderboardEntry[] = [];
  for (const raw of body.entries) {
    if (!isObj(raw) || typeof raw.handle !== 'string') continue;
    const e: LeaderboardEntry = {
      rank: num(raw.rank),
      player_id: str(raw.player_id),
      handle: raw.handle,
      points: num(raw.points),
      lessons_completed: num(raw.lessons_completed),
      stretches_solved: num(raw.stretches_solved),
      streak: num(raw.streak),
      is_you: raw.is_you === true,
    };
    if (Array.isArray(raw.badges)) e.badges = strArr(raw.badges);
    entries.push(e);
  }
  const sq = body.squad;
  return {
    scope,
    week: str(body.week),
    week_start: str(body.week_start),
    resets_at: str(body.resets_at),
    generated_at: str(body.generated_at),
    squad: isObj(sq) && typeof sq.name === 'string' && typeof sq.code === 'string' ? { name: sq.name, code: sq.code, members: num(sq.members) } : null,
    entries,
  };
}

export function parseCreatePlayerResponse(body: unknown): CreatePlayerResponse | null {
  if (!isObj(body)) return null;
  const player = parsePlayerSummary(body.player);
  if (!player || typeof body.token !== 'string' || body.token.length === 0) return null;
  return { player, token: body.token, squad: body.squad == null ? null : parseSquadSummary(body.squad) };
}

export function parseMeResponse(body: unknown): MeResponse | null {
  if (!isObj(body)) return null;
  const player = parsePlayerSummary(body.player);
  if (!player) return null;
  return { player, squad: body.squad == null ? null : parseSquadSummary(body.squad) };
}

export function parseEventResult(body: unknown): EventResult | null {
  if (!isObj(body)) return null;
  const player = parsePlayerSummary(body.player);
  if (!player) return null;
  return { awarded: num(body.awarded), duplicate: body.duplicate === true, player };
}

export function parseSquadEnvelope(body: unknown): { squad: SquadSummary | null } | null {
  if (!isObj(body) || !('squad' in body)) return null;
  if (body.squad == null) return { squad: null };
  const squad = parseSquadSummary(body.squad);
  return squad ? { squad } : null;
}

// ---------------------------------------------------------------- API client

export interface SocialApiOptions {
  /** Same-origin by default. */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Injectable for tests; defaults to navigator.onLine. */
  online?: () => boolean;
}

const defaultOnline = (): boolean => (typeof navigator === 'undefined' ? true : navigator.onLine);

export class SocialApi {
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly online: () => boolean;

  constructor(opts: SocialApiOptions = {}) {
    this.base = (opts.baseUrl ?? '').replace(/\/+$/, '');
    this.fetchImpl = opts.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = opts.timeoutMs ?? SOCIAL_TIMEOUT_MS;
    this.online = opts.online ?? defaultOnline;
  }

  private async request<T>(
    method: string,
    path: string,
    o: { token?: string; body?: unknown; parse: (b: unknown) => T | null },
  ): Promise<SocialResult<T>> {
    if (!this.online()) return { ok: false, reason: 'offline' };
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (o.token) headers.Authorization = `Bearer ${o.token}`;
    if (o.body !== undefined) headers['Content-Type'] = 'application/json';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    const started = Date.now();
    try {
      const res = await this.fetchImpl(`${this.base}${path}`, {
        method,
        headers,
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: ctrl.signal,
      });
      if (res.status === 204) {
        console.debug('[social]', method, path, res.status, `${Date.now() - started}ms`);
        return { ok: true, value: undefined as T };
      }
      if (!res.ok) {
        let code: string | undefined;
        let message: string | undefined;
        try {
          const j = (await res.json()) as { error?: { code?: unknown; message?: unknown } };
          if (typeof j?.error?.code === 'string') code = j.error.code;
          if (typeof j?.error?.message === 'string') message = j.error.message;
        } catch {
          /* non-JSON error body */
        }
        const reason = mapHttpError(res.status, code);
        console.debug('[social]', method, path, res.status, reason, `${Date.now() - started}ms`);
        return { ok: false, reason, status: res.status, message };
      }
      let json: unknown;
      try {
        json = await res.json();
      } catch {
        return { ok: false, reason: 'bad_response', status: res.status };
      }
      const parsed = o.parse(json);
      if (parsed === null) {
        console.debug('[social]', method, path, res.status, 'bad_response', `${Date.now() - started}ms`);
        return { ok: false, reason: 'bad_response', status: res.status };
      }
      console.debug('[social]', method, path, res.status, `${Date.now() - started}ms`);
      return { ok: true, value: parsed };
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      const aborted = name === 'AbortError';
      console.debug('[social]', method, path, aborted ? 'timeout' : 'network');
      if (aborted) return { ok: false, reason: 'timeout' };
      return { ok: false, reason: this.online() ? 'network' : 'offline' };
    } finally {
      clearTimeout(timer);
    }
  }

  createPlayer(handle: string) {
    return this.request<CreatePlayerResponse>('POST', '/api/players', { body: { handle }, parse: parseCreatePlayerResponse });
  }

  getMe(token: string) {
    return this.request<MeResponse>('GET', '/api/players/me', { token, parse: parseMeResponse });
  }

  updateHandle(token: string, handle: string) {
    return this.request<MeResponse>('PATCH', '/api/players/me', { token, body: { handle }, parse: parseMeResponse });
  }

  deleteProfile(token: string) {
    return this.request<void>('DELETE', '/api/players/me', { token, parse: () => undefined });
  }

  postEvent(token: string, event: SocialEvent) {
    const body: SocialEvent = { event_id: event.event_id, kind: event.kind, ref: event.ref };
    return this.request<EventResult>('POST', '/api/players/me/events', { token, body, parse: parseEventResult });
  }

  createSquad(token: string, name: string) {
    return this.request<{ squad: SquadSummary }>('POST', '/api/squads', { token, body: { name }, parse: parseSquadEnvelope as (b: unknown) => { squad: SquadSummary } | null });
  }

  joinSquad(token: string, code: string) {
    return this.request<{ squad: SquadSummary }>('POST', '/api/squads/join', {
      token,
      body: { code },
      parse: parseSquadEnvelope as (b: unknown) => { squad: SquadSummary } | null,
    });
  }

  leaveSquad(token: string) {
    return this.request<{ squad: SquadSummary | null }>('POST', '/api/squads/leave', { token, body: {}, parse: parseSquadEnvelope });
  }

  getMySquad(token: string) {
    return this.request<{ squad: SquadSummary | null }>('GET', '/api/squads/me', { token, parse: parseSquadEnvelope });
  }

  getLeaderboard(opts: { scope: LeaderboardScope; code?: string; limit?: number; token?: string }) {
    const q = new URLSearchParams();
    q.set('scope', opts.scope);
    if (opts.code) q.set('code', opts.code);
    if (opts.limit !== undefined) q.set('limit', String(Math.max(1, Math.min(50, Math.round(opts.limit)))));
    return this.request<LeaderboardResponse>('GET', `/api/leaderboard?${q.toString()}`, {
      token: opts.token,
      parse: parseLeaderboardResponse,
    });
  }
}

// ---------------------------------------------------------------- handle validation

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
const HANDLE_RE = /^[A-Za-z0-9 _-]+$/;
const RESERVED_HANDLES = new Set(['admin', 'teamagi', 'null', 'undefined']);

export type HandleError = 'too_short' | 'too_long' | 'bad_chars' | 'reserved';
export type HandleCheck = { ok: true; value: string } | { ok: false; error: HandleError };

export const HANDLE_ERROR_TEXT: Record<HandleError, string> = {
  too_short: `Use at least ${HANDLE_MIN} characters.`,
  too_long: `Use at most ${HANDLE_MAX} characters.`,
  bad_chars: 'Only letters, digits, spaces, _ and - are allowed.',
  reserved: 'That name is reserved. Pick another.',
};

export function validateHandle(raw: string): HandleCheck {
  const value = (raw ?? '').trim();
  if (value.length < HANDLE_MIN) return { ok: false, error: 'too_short' };
  if (value.length > HANDLE_MAX) return { ok: false, error: 'too_long' };
  if (!HANDLE_RE.test(value)) return { ok: false, error: 'bad_chars' };
  if (RESERVED_HANDLES.has(value.toLowerCase())) return { ok: false, error: 'reserved' };
  return { ok: true, value };
}

// ---------------------------------------------------------------- squad names

export const SQUAD_NAME_MIN = 2;
export const SQUAD_NAME_MAX = 24;

export function validateSquadName(raw: string): { ok: true; value: string } | { ok: false; error: 'too_short' | 'too_long' } {
  const value = (raw ?? '').trim();
  if (value.length < SQUAD_NAME_MIN) return { ok: false, error: 'too_short' };
  if (value.length > SQUAD_NAME_MAX) return { ok: false, error: 'too_long' };
  return { ok: true, value };
}

// ---------------------------------------------------------------- invite codes

export const INVITE_CODE_LENGTH = 6;
const INVITE_CODE_RE = /^[A-Z0-9]{6}$/;

/**
 * Accepts a bare code ("ab12cd"), "#/join/AB12CD", or a full invite URL
 * ("https://host/#/join/AB12CD") and returns the canonical uppercase code, or null.
 */
export function normalizeInviteCode(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  const m = /(?:^|[#/])join\/([A-Za-z0-9]+)\/?(?:[?#].*)?$/i.exec(s);
  if (m) s = m[1];
  else if (/(?:^|[#/])join\//i.test(s)) return null;
  s = s.toUpperCase();
  return INVITE_CODE_RE.test(s) ? s : null;
}

// ---------------------------------------------------------------- share URLs

export function normalizeBase(base?: string): string {
  const b = (base ?? (typeof location !== 'undefined' ? location.origin : '')).trim();
  return b.replace(/\/+$/, '');
}

/** Public share-card URL (server-rendered OpenGraph page). Never includes the token. */
export function shareUrlForPlayer(playerId: string, base?: string): string {
  return `${normalizeBase(base)}/share/${encodeURIComponent(playerId)}`;
}

export function linkedinShareUrl(playerId: string, base?: string): string {
  return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrlForPlayer(playerId, base))}`;
}

export function inviteLink(code: string, base?: string): string {
  return `${normalizeBase(base)}/#/join/${encodeURIComponent(code.toUpperCase())}`;
}

export function linkedinInviteShareUrl(code: string, base?: string): string {
  return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(inviteLink(code, base))}`;
}

// ---------------------------------------------------------------- weekly reset & countdown

const DAY_MS = 86_400_000;

/** Next Monday 00:00:00.000 UTC strictly after `now`. */
export function weekResetAt(now: Date | number = Date.now()): Date {
  const d = new Date(now);
  const startOfDay = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const deltaDays = (1 - d.getUTCDay() + 7) % 7;
  let reset = startOfDay + deltaDays * DAY_MS;
  if (reset <= d.getTime()) reset += 7 * DAY_MS;
  return new Date(reset);
}

/** Milliseconds until the weekly reset; uses the server's resets_at when it is still in the future. */
export function msUntilReset(resetsAt: string | number | Date | undefined, now: number = Date.now()): number {
  if (resetsAt !== undefined && resetsAt !== null && resetsAt !== '') {
    const t = typeof resetsAt === 'number' ? resetsAt : new Date(resetsAt).getTime();
    if (Number.isFinite(t) && t > now) return t - now;
  }
  return Math.max(0, weekResetAt(now).getTime() - now);
}

export function formatCountdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

/** UTC date as YYYY-MM-DD (the ref for daily_active). */
export function todayUtc(now: number | Date = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- badges

export interface BadgeDef {
  id: string;
  label: string;
  description: string;
}

export const BADGES: readonly BadgeDef[] = [
  { id: 'first_line', label: 'First line', description: 'Finished The Line' },
  { id: 'boundary_breaker', label: 'Boundary breaker', description: 'Finished The Boundary' },
  { id: 'neuron_whisperer', label: 'Neuron whisperer', description: 'Finished The Neuron' },
  { id: 'downhill', label: 'Downhill', description: 'Finished Downhill' },
  { id: 'token_teller', label: 'Token teller', description: 'Finished Next Token' },
  { id: 'spine_complete', label: 'Spine complete', description: 'Finished all five lessons' },
  { id: 'stretch_solver', label: 'Stretch solver', description: 'Solved a stretch challenge' },
  { id: 'stretch_master', label: 'Stretch master', description: 'Solved all five stretches' },
  { id: 'streak_3', label: '3-day streak', description: 'Learned three days in a row' },
  { id: 'squad_starter', label: 'Squad starter', description: 'Created or joined a squad' },
];

export const BADGE_LABELS: Record<string, string> = Object.fromEntries(BADGES.map((b) => [b.id, b.label]));

export function badgeLabel(id: string): string {
  return BADGE_LABELS[id] ?? id;
}

// ---------------------------------------------------------------- copy / share helpers

const CLIPBOARD_TIMEOUT_MS = 1500;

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

/** Copy text to the clipboard with a timeout and a legacy textarea fallback. */
export async function copyText(
  text: string,
  nav: Navigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
  clipboardTimeoutMs: number = CLIPBOARD_TIMEOUT_MS,
): Promise<boolean> {
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await withTimeout(Promise.resolve(nav.clipboard.writeText(text)), clipboardTimeoutMs);
      return true;
    } catch {
      /* fall through */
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
      if (ok) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

export type LinkShareOutcome = 'shared' | 'copied' | 'cancelled' | 'unavailable';

/** Native share when available, else copy the link. Returns what actually happened. */
export async function shareLink(
  link: { title: string; text?: string; url: string },
  nav: Navigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): Promise<LinkShareOutcome> {
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share(link);
      return 'shared';
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
      /* fall through to copy */
    }
  }
  const text = link.text ? `${link.text} ${link.url}` : link.url;
  return (await copyText(text, nav, doc)) ? 'copied' : 'unavailable';
}
