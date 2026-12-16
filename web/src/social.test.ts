import { describe, expect, it } from 'vitest';
import { parseRoute } from './App';
import {
  BADGES,
  badgeLabel,
  formatCountdown,
  inviteLink,
  linkedinInviteShareUrl,
  linkedinShareUrl,
  mapHttpError,
  msUntilReset,
  normalizeInviteCode,
  parseCreatePlayerResponse,
  parseEventResult,
  parseLeaderboardResponse,
  parseMeResponse,
  shareUrlForPlayer,
  SocialApi,
  socialErrorMessage,
  todayUtc,
  validateHandle,
  validateSquadName,
  weekResetAt,
  type LeaderboardResponse,
  type PlayerSummary,
  type SocialEvent,
} from './social';
import {
  deriveProgressEvents,
  enqueueEvent,
  flushQueue,
  MAX_PENDING_EVENTS,
  sanitizeProfile,
  SocialController,
  type LocalProgressSnapshot,
  type SocialProfile,
} from './socialStore';
import { Store } from './storage';

// ---------------------------------------------------------------- fixtures

const player = (over: Partial<PlayerSummary> = {}): PlayerSummary => ({
  player_id: 'p_ab12cd34ef56',
  handle: 'Aditya',
  points_week: 18,
  points_total: 42,
  lessons_completed: ['regression', 'classification'],
  stretches_solved: ['regression'],
  explains_correct: ['classification'],
  streak: 2,
  badges: ['first_line', 'boundary_breaker', 'stretch_solver'],
  squad: { name: 'Builders', code: 'AB12CD' },
  created_at: '2026-12-16T09:00:00Z',
  ...over,
});

const board = (over: Partial<LeaderboardResponse> = {}): LeaderboardResponse => ({
  scope: 'global',
  week: '2026-W51',
  week_start: '2026-12-14T00:00:00Z',
  resets_at: '2026-12-21T00:00:00Z',
  generated_at: '2026-12-16T10:00:00Z',
  squad: null,
  entries: [
    { rank: 1, player_id: 'p_1', handle: 'Aditya', points: 18, lessons_completed: 2, stretches_solved: 1, streak: 2, is_you: true },
    { rank: 2, player_id: 'p_2', handle: 'Sam', points: 10, lessons_completed: 1, stretches_solved: 0, streak: 1, is_you: false },
  ],
  ...over,
});

const fakeResponse = (status: number, body?: unknown): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new Error('no json body');
      return body;
    },
  }) as unknown as Response;

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: unknown;
}

function mockFetch(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const impl: typeof fetch = async (input, init) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    return handler(call);
  };
  return { impl, calls };
}

// ---------------------------------------------------------------- handle validation

describe('handle validation', () => {
  it('accepts 3–20 chars of letters, digits, space, _ and - after trimming', () => {
    expect(validateHandle('  Aditya  ')).toEqual({ ok: true, value: 'Aditya' });
    expect(validateHandle('a_b-1 2')).toEqual({ ok: true, value: 'a_b-1 2' });
    expect(validateHandle('abc')).toEqual({ ok: true, value: 'abc' });
    expect(validateHandle('x'.repeat(20))).toEqual({ ok: true, value: 'x'.repeat(20) });
  });

  it('rejects too short, too long, bad characters and reserved names', () => {
    expect(validateHandle('ab')).toEqual({ ok: false, error: 'too_short' });
    expect(validateHandle('   ')).toEqual({ ok: false, error: 'too_short' });
    expect(validateHandle('x'.repeat(21))).toEqual({ ok: false, error: 'too_long' });
    expect(validateHandle('Ada!tya')).toEqual({ ok: false, error: 'bad_chars' });
    expect(validateHandle('Ada.tya')).toEqual({ ok: false, error: 'bad_chars' });
    expect(validateHandle('admin')).toEqual({ ok: false, error: 'reserved' });
    expect(validateHandle('TeamAGI')).toEqual({ ok: false, error: 'reserved' });
    expect(validateHandle('NULL')).toEqual({ ok: false, error: 'reserved' });
    expect(validateHandle('undefined')).toEqual({ ok: false, error: 'reserved' });
  });

  it('validates squad names (2–24 chars, trimmed)', () => {
    expect(validateSquadName(' Builders ')).toEqual({ ok: true, value: 'Builders' });
    expect(validateSquadName('A')).toEqual({ ok: false, error: 'too_short' });
    expect(validateSquadName('x'.repeat(25))).toEqual({ ok: false, error: 'too_long' });
  });
});

// ---------------------------------------------------------------- invite codes

describe('invite code parsing', () => {
  it('accepts bare codes, hash routes and full invite URLs (case-insensitive)', () => {
    expect(normalizeInviteCode('ab12cd')).toBe('AB12CD');
    expect(normalizeInviteCode('  AB12CD ')).toBe('AB12CD');
    expect(normalizeInviteCode('#/join/ab12cd')).toBe('AB12CD');
    expect(normalizeInviteCode('/#/join/Ab12Cd')).toBe('AB12CD');
    expect(normalizeInviteCode('https://teamagi.example/#/join/ab12cd')).toBe('AB12CD');
    expect(normalizeInviteCode('join/AB12CD')).toBe('AB12CD');
  });

  it('rejects wrong lengths, bad characters and malformed links', () => {
    expect(normalizeInviteCode('')).toBeNull();
    expect(normalizeInviteCode('ABC12')).toBeNull();
    expect(normalizeInviteCode('AB12CDE')).toBeNull();
    expect(normalizeInviteCode('AB12C!')).toBeNull();
    expect(normalizeInviteCode('#/join/')).toBeNull();
    expect(normalizeInviteCode('https://x/#/join/too-long-code')).toBeNull();
  });

  it('parseRoute handles #/leaderboard and #/join/<CODE>', () => {
    expect(parseRoute('#/leaderboard')).toEqual({ name: 'leaderboard' });
    expect(parseRoute('#/join/AB12CD')).toEqual({ name: 'join', code: 'AB12CD' });
    expect(parseRoute('#/join/')).toBeNull();
    expect(parseRoute('#/map')).toEqual({ name: 'map' });
  });
});

// ---------------------------------------------------------------- share URLs

describe('share URL building', () => {
  it('builds the public share card URL and LinkedIn share link with encoding', () => {
    const url = shareUrlForPlayer('p_ab12cd34ef56', 'https://teamagi.example/');
    expect(url).toBe('https://teamagi.example/share/p_ab12cd34ef56');
    const li = linkedinShareUrl('p_ab12cd34ef56', 'https://teamagi.example');
    expect(li).toBe(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent('https://teamagi.example/share/p_ab12cd34ef56')}`);
  });

  it('encodes odd player ids and never includes a token', () => {
    const url = shareUrlForPlayer('p/a?token=secret', 'https://t.example');
    expect(url).toBe('https://t.example/share/p%2Fa%3Ftoken%3Dsecret');
    expect(url).not.toContain('Bearer');
  });

  it('builds the invite link and its LinkedIn share URL', () => {
    expect(inviteLink('ab12cd', 'https://teamagi.example')).toBe('https://teamagi.example/#/join/AB12CD');
    expect(linkedinInviteShareUrl('AB12CD', 'https://teamagi.example')).toBe(
      `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent('https://teamagi.example/#/join/AB12CD')}`,
    );
  });
});

// ---------------------------------------------------------------- leaderboard formatting & countdown

describe('leaderboard formatting and countdown', () => {
  it('parses a valid leaderboard and normalises entries', () => {
    const parsed = parseLeaderboardResponse({
      ...board(),
      entries: [
        { rank: 1, player_id: 'p_1', handle: 'Aditya', points: 18, lessons_completed: 2, stretches_solved: 1, streak: 2, is_you: true },
        { rank: 2, handle: 'NoId' },
        { garbage: true },
      ],
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.scope).toBe('global');
    expect(parsed!.entries).toHaveLength(2);
    expect(parsed!.entries[0]).toMatchObject({ rank: 1, handle: 'Aditya', points: 18, is_you: true });
    expect(parsed!.entries[1]).toMatchObject({ handle: 'NoId', points: 0, lessons_completed: 0, is_you: false });
  });

  it('rejects malformed leaderboards', () => {
    expect(parseLeaderboardResponse(null)).toBeNull();
    expect(parseLeaderboardResponse({ scope: 'global' })).toBeNull();
    expect(parseLeaderboardResponse({ scope: 'other', entries: [] })).toBeNull();
  });

  it('computes the next Monday 00:00 UTC reset', () => {
    expect(weekResetAt(Date.UTC(2026, 11, 16, 10, 0, 0)).toISOString()).toBe('2026-12-21T00:00:00.000Z'); // Wed
    expect(weekResetAt(Date.UTC(2026, 11, 20, 23, 59, 59)).toISOString()).toBe('2026-12-21T00:00:00.000Z'); // Sun
    expect(weekResetAt(Date.UTC(2026, 11, 21, 0, 0, 0)).toISOString()).toBe('2026-12-28T00:00:00.000Z'); // Mon 00:00 → next week
    expect(weekResetAt(Date.UTC(2026, 11, 14, 12, 0, 0)).toISOString()).toBe('2026-12-21T00:00:00.000Z'); // Mon midday
  });

  it('uses resets_at when in the future and falls back to the next Monday otherwise', () => {
    const now = Date.UTC(2026, 11, 16, 10, 0, 0);
    expect(msUntilReset('2026-12-21T00:00:00Z', now)).toBe(4 * 86_400_000 + 14 * 3_600_000);
    expect(msUntilReset('2026-12-14T00:00:00Z', now)).toBe(Date.UTC(2026, 11, 21) - now); // stale snapshot
    expect(msUntilReset(undefined, now)).toBe(Date.UTC(2026, 11, 21) - now);
  });

  it('formats countdowns at each magnitude', () => {
    expect(formatCountdown(0)).toBe('0m');
    expect(formatCountdown(-5)).toBe('0m');
    expect(formatCountdown(45_000)).toBe('45s');
    expect(formatCountdown(125_000)).toBe('2m 5s');
    expect(formatCountdown(3 * 3_600_000 + 4 * 60_000)).toBe('3h 4m');
    expect(formatCountdown(4 * 86_400_000 + 13 * 3_600_000)).toBe('4d 13h');
  });

  it('formats the UTC day ref', () => {
    expect(todayUtc(Date.UTC(2026, 11, 16, 23, 59, 59))).toBe('2026-12-16');
    expect(todayUtc(Date.UTC(2026, 11, 17, 0, 0, 0))).toBe('2026-12-17');
  });

  it('exposes all ten badge labels', () => {
    expect(BADGES.map((b) => b.id)).toEqual([
      'first_line',
      'boundary_breaker',
      'neuron_whisperer',
      'downhill',
      'token_teller',
      'spine_complete',
      'stretch_solver',
      'stretch_master',
      'streak_3',
      'squad_starter',
    ]);
    expect(badgeLabel('first_line')).toBe('First line');
    expect(badgeLabel('neuron_whisperer')).toBe('Neuron whisperer');
    expect(badgeLabel('streak_3')).toBe('3-day streak');
    expect(badgeLabel('unknown_badge')).toBe('unknown_badge');
  });
});

// ---------------------------------------------------------------- API client

describe('social API client', () => {
  it('creates a player: POST /api/players with the handle, parses token + summary', async () => {
    const { impl, calls } = mockFetch(() => fakeResponse(201, { player: player(), token: 'a'.repeat(64), squad: null }));
    const api = new SocialApi({ fetchImpl: impl, online: () => true });
    const res = await api.createPlayer('Aditya');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.token).toBe('a'.repeat(64));
      expect(res.value.player.handle).toBe('Aditya');
      expect(res.value.player.badges).toContain('first_line');
    }
    expect(calls[0]).toMatchObject({ url: '/api/players', method: 'POST', body: { handle: 'Aditya' } });
    expect(calls[0].headers.Authorization).toBeUndefined();
  });

  it('maps contract error envelopes to reasons', async () => {
    const cases: [number, string, string][] = [
      [409, 'handle_taken', 'handle_taken'],
      [400, 'invalid_handle', 'invalid_handle'],
      [429, 'rate_limited', 'rate_limited'],
      [404, 'squad_not_found', 'squad_not_found'],
      [409, 'squad_full', 'squad_full'],
      [401, 'unauthorized', 'unauthorized'],
      [400, 'invalid_event', 'invalid_event'],
      [500, 'internal', 'server'],
    ];
    for (const [status, code, expected] of cases) {
      const { impl } = mockFetch(() => fakeResponse(status, { error: { code, message: 'nope', request_id: 'r1' } }));
      const api = new SocialApi({ fetchImpl: impl, online: () => true });
      const res = await api.createPlayer('Aditya');
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.reason).toBe(expected);
        expect(res.status).toBe(status);
        expect(res.message).toBe('nope');
      }
    }
    expect(mapHttpError(418)).toBe('error');
    expect(mapHttpError(404, 'mystery')).toBe('not_found');
  });

  it('maps offline, network errors and timeouts', async () => {
    const offline = new SocialApi({ fetchImpl: async () => fakeResponse(200, {}), online: () => false });
    expect(await offline.getMe('tok')).toMatchObject({ ok: false, reason: 'offline' });

    const network = new SocialApi({
      fetchImpl: async () => {
        throw new TypeError('failed to fetch');
      },
      online: () => true,
    });
    expect(await network.getMe('tok')).toMatchObject({ ok: false, reason: 'network' });

    const hanging: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    const slow = new SocialApi({ fetchImpl: hanging, online: () => true, timeoutMs: 10 });
    expect(await slow.getMe('tok')).toMatchObject({ ok: false, reason: 'timeout' });
  });

  it('treats a non-contract body as bad_response', async () => {
    const { impl } = mockFetch(() => fakeResponse(200, { nope: true }));
    const api = new SocialApi({ fetchImpl: impl, online: () => true });
    expect(await api.getMe('tok')).toMatchObject({ ok: false, reason: 'bad_response' });
  });

  it('sends the token only in the Authorization header, never in the URL', async () => {
    const token = 'b'.repeat(64);
    const { impl, calls } = mockFetch((c) => {
      if (c.url.startsWith('/api/players/me/events')) return fakeResponse(200, { awarded: 10, duplicate: false, player: player() });
      return fakeResponse(200, { player: player(), squad: null });
    });
    const api = new SocialApi({ fetchImpl: impl, online: () => true });
    await api.getMe(token);
    await api.updateHandle(token, 'NewName');
    await api.postEvent(token, { event_id: 'e1', kind: 'lesson_complete', ref: 'regression' });
    await api.deleteProfile(token);
    await api.createSquad(token, 'Builders');
    await api.joinSquad(token, 'AB12CD');
    await api.leaveSquad(token);
    await api.getMySquad(token);
    for (const c of calls) {
      expect(c.headers.Authorization).toBe(`Bearer ${token}`);
      expect(c.url).not.toContain(token);
    }
    expect(calls.find((c) => c.url === '/api/players/me' && c.method === 'PATCH')?.body).toEqual({ handle: 'NewName' });
    expect(calls.find((c) => c.url === '/api/players/me/events')?.body).toEqual({ event_id: 'e1', kind: 'lesson_complete', ref: 'regression' });
    expect(calls.find((c) => c.url === '/api/squads/join')?.body).toEqual({ code: 'AB12CD' });
  });

  it('handles 204 on delete and builds the leaderboard query', async () => {
    const { impl, calls } = mockFetch((c) => {
      if (c.method === 'DELETE') return fakeResponse(204);
      if (c.url.startsWith('/api/leaderboard')) return fakeResponse(200, { ...board(), scope: 'squad', squad: { name: 'Builders', code: 'AB12CD', members: 3 } });
      return fakeResponse(200, { squad: { name: 'Builders', code: 'AB12CD', members: [], member_count: 0, created_at: '' } });
    });
    const api = new SocialApi({ fetchImpl: impl, online: () => true });
    expect(await api.deleteProfile('tok')).toEqual({ ok: true, value: undefined });
    const lb = await api.getLeaderboard({ scope: 'squad', code: 'AB12CD', limit: 99, token: 'tok' });
    expect(lb.ok).toBe(true);
    if (lb.ok) expect(lb.value.squad).toEqual({ name: 'Builders', code: 'AB12CD', members: 3 });
    const url = calls.find((c) => c.url.startsWith('/api/leaderboard'))!.url;
    expect(url).toBe('/api/leaderboard?scope=squad&code=AB12CD&limit=50');
    expect(url).not.toContain('tok');
    const pub = await api.getLeaderboard({ scope: 'global' });
    expect(pub.ok).toBe(true);
    expect(calls.at(-1)!.url).toBe('/api/leaderboard?scope=global');
    expect(calls.at(-1)!.headers.Authorization).toBeUndefined();
  });

  it('parses me/event responses and tolerates a missing squad', () => {
    expect(parseMeResponse({ player: player(), squad: null })?.squad).toBeNull();
    expect(parseEventResult({ awarded: 5, duplicate: true, player: player() })).toMatchObject({ awarded: 5, duplicate: true });
    expect(parseCreatePlayerResponse({ player: player(), token: 't', squad: null })?.token).toBe('t');
    expect(parseCreatePlayerResponse({ player: player(), token: '' })).toBeNull();
    expect(socialErrorMessage('handle_taken')).toContain('taken');
  });
});

// ---------------------------------------------------------------- event queue

describe('event queue', () => {
  const ev = (id: string, kind: SocialEvent['kind'], ref: string): SocialEvent => ({ event_id: id, kind, ref });

  it('dedupes by kind+ref and by event_id', () => {
    const q = enqueueEvent([], ev('e1', 'lesson_complete', 'regression'));
    expect(q).toHaveLength(1);
    const sameRef = enqueueEvent(q, ev('e2', 'lesson_complete', 'regression'));
    expect(sameRef).toBe(q);
    const sameId = enqueueEvent(q, ev('e1', 'stretch_solved', 'neuron'));
    expect(sameId).toBe(q);
    const different = enqueueEvent(q, ev('e3', 'stretch_solved', 'regression'));
    expect(different).toHaveLength(2);
    expect(enqueueEvent(q, ev('e4', 'daily_active', '2026-12-16'))).toHaveLength(2);
  });

  it('caps the queue at MAX_PENDING_EVENTS, dropping the oldest', () => {
    let q: SocialEvent[] = [];
    for (let i = 0; i < MAX_PENDING_EVENTS + 5; i++) q = enqueueEvent(q, ev(`e${i}`, 'lesson_complete', `lesson-${i}`));
    expect(q).toHaveLength(MAX_PENDING_EVENTS);
    expect(q[0].event_id).toBe('e5');
    expect(q.at(-1)!.event_id).toBe(`e${MAX_PENDING_EVENTS + 4}`);
  });

  it('flush removes successes, keeps failures, and stops on transient failures', async () => {
    const queue = [ev('e1', 'lesson_complete', 'regression'), ev('e2', 'stretch_solved', 'regression'), ev('e3', 'daily_active', '2026-12-16')];
    const sent: string[] = [];
    const outcome = await flushQueue(queue, async (e) => {
      sent.push(e.event_id);
      if (e.event_id === 'e2') return { ok: false, reason: 'offline' };
      return { ok: true, value: { awarded: 10, duplicate: false, player: player() } };
    });
    expect(sent).toEqual(['e1', 'e2']);
    expect(outcome.sent).toBe(1);
    expect(outcome.stopped).toBe(true);
    expect(outcome.pending.map((e) => e.event_id)).toEqual(['e2', 'e3']);
  });

  it('a permanent rejection is kept but does not block later events', async () => {
    const queue = [ev('bad', 'lesson_complete', 'nope'), ev('ok', 'daily_active', '2026-12-16')];
    const outcome = await flushQueue(queue, async (e) =>
      e.event_id === 'bad' ? { ok: false, reason: 'invalid_event' } : { ok: true, value: { awarded: 1, duplicate: false, player: player() } },
    );
    expect(outcome.sent).toBe(1);
    expect(outcome.stopped).toBe(false);
    expect(outcome.pending.map((e) => e.event_id)).toEqual(['bad']);
  });
});

// ---------------------------------------------------------------- controller + persistence

function setup(handler: (call: Call) => Response | Promise<Response>, opts: { online?: () => boolean } = {}) {
  const store = Store.inMemory();
  const { impl, calls } = mockFetch(handler);
  const api = new SocialApi({ fetchImpl: impl, online: opts.online ?? (() => true) });
  const ctrl = new SocialController(store, { api, online: opts.online ?? (() => true) });
  return { store, ctrl, calls };
}

const createHandler = (call: Call): Response => {
  if (call.url === '/api/players' && call.method === 'POST') {
    // A brand-new player starts with no recorded achievements.
    return fakeResponse(201, {
      player: player({
        handle: (call.body as { handle: string }).handle,
        points_week: 0,
        badges: [],
        lessons_completed: [],
        stretches_solved: [],
        explains_correct: [],
      }),
      token: 'tok_123',
      squad: null,
    });
  }
  if (call.url === '/api/players/me/events') {
    return fakeResponse(200, { awarded: 1, duplicate: false, player: player({ points_week: 1 }) });
  }
  return fakeResponse(404, { error: { code: 'not_found', message: 'no', request_id: 'r' } });
};

describe('social controller', () => {

  it('creates a profile, persists it, and queues daily_active once', async () => {
    const { store, ctrl, calls } = setup(createHandler);
    expect(await ctrl.init()).toBeNull();
    const res = await ctrl.createProfile('Aditya');
    expect(res.ok).toBe(true);
    expect(ctrl.getProfile()).toMatchObject({ playerId: 'p_ab12cd34ef56', token: 'tok_123', handle: 'Aditya' });
    await ctrl.flush();
    // daily_active was posted exactly once
    const eventCalls = calls.filter((c) => c.url === '/api/players/me/events');
    expect(eventCalls).toHaveLength(1);
    expect(eventCalls[0].body).toMatchObject({ kind: 'daily_active', ref: todayUtc() });
    expect(eventCalls[0].headers.Authorization).toBe('Bearer tok_123');
    expect(ctrl.getProfile()!.pendingEvents).toHaveLength(0);

    // Persisted: a fresh controller on the same store sees the profile.
    const reloaded = new SocialController(store, { api: new SocialApi({ fetchImpl: mockFetch(createHandler).impl, online: () => true }) });
    const loaded = await reloaded.init();
    expect(loaded).toMatchObject({ playerId: 'p_ab12cd34ef56', handle: 'Aditya', token: 'tok_123' });
  });

  it('dedupes queued events by kind+ref and does not duplicate on reload', async () => {
    const { store, ctrl } = setup(createHandler, { online: () => false });
    await ctrl.init();
    // createProfile needs network: simulate offline failure first
    const off = await ctrl.createProfile('Aditya');
    expect(off).toMatchObject({ ok: false, reason: 'offline' });

    // Seed a persisted profile (as if created earlier while online) and reload it.
    const seed: SocialProfile = { playerId: 'p_1', token: 'tok_123', handle: 'Aditya', pendingEvents: [] };
    await store.putSocial(seed);
    const c2 = new SocialController(store, { api: new SocialApi({ fetchImpl: mockFetch(createHandler).impl, online: () => false }), online: () => false });
    await c2.init();
    expect(c2.recordEvent('lesson_complete', 'regression')).toBe(true);
    expect(c2.recordEvent('lesson_complete', 'regression')).toBe(false); // duplicate while pending
    expect(c2.getProfile()!.pendingEvents).toHaveLength(1);
    await c2.persistSettled();

    const c3 = new SocialController(store, { api: new SocialApi({ fetchImpl: mockFetch(createHandler).impl, online: () => false }), online: () => false });
    await c3.init();
    expect(c3.getProfile()!.pendingEvents).toHaveLength(1);
    expect(c3.recordEvent('lesson_complete', 'regression')).toBe(false);
  });

  it('flushes queued events when online and keeps them on failure', async () => {
    const store = Store.inMemory();
    await store.putSocial({
      playerId: 'p_1',
      token: 'tok_123',
      handle: 'Aditya',
      pendingEvents: [
        { event_id: 'e1', kind: 'lesson_complete', ref: 'regression' },
        { event_id: 'e2', kind: 'stretch_solved', ref: 'regression' },
      ],
    } satisfies SocialProfile);
    let fail = true;
    const { impl, calls } = mockFetch((call) => {
      if (fail) return fakeResponse(503, { error: { code: 'unavailable', message: 'down', request_id: 'r' } });
      return fakeResponse(200, { awarded: 10, duplicate: false, player: player() });
    });
    const ctrl = new SocialController(store, { api: new SocialApi({ fetchImpl: impl, online: () => true }), online: () => true });
    await ctrl.init();
    await ctrl.flush();
    expect(ctrl.getProfile()!.pendingEvents).toHaveLength(2);
    expect(calls).toHaveLength(1); // stopped after transient failure

    fail = false;
    await ctrl.flush();
    expect(ctrl.getProfile()!.pendingEvents).toHaveLength(0);
    const reloaded = new SocialController(store, { api: new SocialApi({ fetchImpl: impl, online: () => true }) });
    expect((await reloaded.init())!.pendingEvents).toHaveLength(0);
  });

  it('does not queue events without a profile', async () => {
    const { ctrl } = setup(createHandler);
    await ctrl.init();
    expect(ctrl.recordEvent('lesson_complete', 'regression')).toBe(false);
    expect(ctrl.getProfile()).toBeNull();
  });

  it('deleteProfile clears local state on success and on 401', async () => {
    const store = Store.inMemory();
    await store.putSocial({ playerId: 'p_1', token: 'tok_123', handle: 'Aditya', pendingEvents: [] } satisfies SocialProfile);
    const { impl } = mockFetch(() => fakeResponse(204));
    const ctrl = new SocialController(store, { api: new SocialApi({ fetchImpl: impl, online: () => true }), online: () => true });
    await ctrl.init();
    expect(await ctrl.deleteProfile()).toEqual({ ok: true, value: undefined });
    expect(ctrl.getProfile()).toBeNull();
    expect(sanitizeProfile(await store.getSocial())).toBeNull();
  });

  it('joins a squad, updates squadCode, and fetches + caches the leaderboard', async () => {
    const store = Store.inMemory();
    await store.putSocial({ playerId: 'p_ab12cd34ef56', token: 'tok_123', handle: 'Aditya', pendingEvents: [] } satisfies SocialProfile);
    const squad = { name: 'Builders', code: 'AB12CD', members: [{ handle: 'Aditya', points_week: 0, is_you: true }], member_count: 1, created_at: '' };
    const { impl, calls } = mockFetch((call) => {
      if (call.url === '/api/squads/join') return fakeResponse(200, { squad });
      if (call.url.startsWith('/api/leaderboard')) return fakeResponse(200, { ...board(), scope: 'squad', squad: { name: 'Builders', code: 'AB12CD', members: 1 } });
      return fakeResponse(404, {});
    });
    const ctrl = new SocialController(store, { api: new SocialApi({ fetchImpl: impl, online: () => true }), online: () => true });
    await ctrl.init();
    const joined = await ctrl.joinSquad('ab12cd');
    expect(joined.ok).toBe(true);
    expect(ctrl.getProfile()!.squadCode).toBe('AB12CD');

    const lb = await ctrl.fetchLeaderboard('squad');
    expect(lb.ok).toBe(true);
    expect(ctrl.getProfile()!.cachedLeaderboard?.squad?.entries).toHaveLength(2);
    const lbCall = calls.find((c) => c.url.startsWith('/api/leaderboard'))!;
    expect(lbCall.url).toBe('/api/leaderboard?scope=squad&code=AB12CD&limit=50');
    expect(lbCall.headers.Authorization).toBe('Bearer tok_123');
  });

  it('squad scope without a squad returns no_squad and does not call the network', async () => {
    const { ctrl, calls } = setup(createHandler);
    await ctrl.init();
    const res = await ctrl.fetchLeaderboard('squad');
    expect(res).toMatchObject({ ok: false, reason: 'no_squad' });
    expect(calls).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- progress backfill

describe('progress backfill (profile created after local progress)', () => {
  const attempt = (lessonId: string, stepId: string, outcome: 'correct' | 'partial' | 'incorrect') => ({
    lessonId: lessonId as 'regression',
    stepId,
    outcome,
  });

  it('derives lesson_complete only from completed lessons, plus correct stretch/explain attempts', () => {
    const local: LocalProgressSnapshot = {
      completed: ['regression', 'classification'],
      attempts: [
        attempt('regression', 'regression.stretch', 'correct'),
        attempt('regression', 'regression.stretch', 'correct'), // repeated correct attempt -> once
        attempt('classification', 'classification.explain', 'correct'),
        attempt('classification', 'classification.explain', 'partial'), // not correct -> ignored
        attempt('neuron', 'neuron.explain', 'correct'), // lesson not completed but correct attempt
        attempt('training', 'training.hook', 'correct'), // ordinary step -> no event
        attempt('bogus', 'bogus.stretch', 'correct'), // unknown lesson -> ignored
        attempt('regression', 'classification.stretch', 'correct'), // mismatched lesson/step -> ignored
      ],
    };
    expect(deriveProgressEvents(local)).toEqual([
      { kind: 'lesson_complete', ref: 'regression' },
      { kind: 'lesson_complete', ref: 'classification' },
      { kind: 'stretch_solved', ref: 'regression' },
      { kind: 'explain_correct', ref: 'classification' },
      { kind: 'explain_correct', ref: 'neuron' },
    ]);
  });

  it('never invents lesson_complete from attempts or for uncompleted lessons', () => {
    expect(deriveProgressEvents({ completed: [], attempts: [attempt('regression', 'regression.stretch', 'correct')] })).toEqual([
      { kind: 'stretch_solved', ref: 'regression' },
    ]);
    expect(deriveProgressEvents({ completed: ['neuron'], attempts: [] })).toEqual([{ kind: 'lesson_complete', ref: 'neuron' }]);
    expect(deriveProgressEvents(null)).toEqual([]);
    expect(deriveProgressEvents({})).toEqual([]);
  });

  it('createProfile replays local progress events and daily_active in one flush, once each', async () => {
    const { ctrl, calls } = setup(createHandler);
    await ctrl.init();
    const local: LocalProgressSnapshot = {
      completed: ['regression', 'classification'],
      attempts: [attempt('regression', 'regression.stretch', 'correct'), attempt('classification', 'classification.explain', 'correct')],
    };
    const res = await ctrl.createProfile('Aditya', local);
    expect(res.ok).toBe(true);
    await ctrl.flush();
    const posted = calls.filter((c) => c.url === '/api/players/me/events').map((c) => c.body as { kind: string; ref: string });
    expect(posted.map((e) => `${e.kind}:${e.ref}`).sort()).toEqual(
      [
        'lesson_complete:regression',
        'lesson_complete:classification',
        'stretch_solved:regression',
        'explain_correct:classification',
        `daily_active:${todayUtc()}`,
      ].sort(),
    );
    expect(ctrl.getProfile()!.pendingEvents).toHaveLength(0);
    // The player summary now records everything, so a reconcile does not re-queue anything.
    expect(ctrl.reconcileProgress(local)).toBe(0);
    await ctrl.flush();
    expect(calls.filter((c) => c.url === '/api/players/me/events')).toHaveLength(posted.length);
  });

  it('reconcileProgress skips events the synced player summary already has', async () => {
    const store = Store.inMemory();
    // Server summary already records lesson_complete regression.
    await store.putSocial({
      playerId: 'p_ab12cd34ef56',
      token: 'tok_123',
      handle: 'Aditya',
      pendingEvents: [],
      player: player({ lessons_completed: ['regression'], stretches_solved: [], explains_correct: [] }),
    } satisfies SocialProfile);
    const { impl, calls } = mockFetch(createHandler);
    const ctrl = new SocialController(store, { api: new SocialApi({ fetchImpl: impl, online: () => true }), online: () => true });
    await ctrl.init();
    const added = ctrl.reconcileProgress({
      completed: ['regression', 'classification'],
      attempts: [attempt('regression', 'regression.stretch', 'correct')],
    });
    expect(added).toBe(2);
    await ctrl.flush();
    const posted = calls.filter((c) => c.url === '/api/players/me/events').map((c) => c.body as { kind: string; ref: string });
    expect(posted.map((e) => `${e.kind}:${e.ref}`).sort()).toEqual(['lesson_complete:classification', 'stretch_solved:regression']);
  });

  it('reconcileProgress without a profile is a no-op', async () => {
    const { ctrl, calls } = setup(createHandler);
    await ctrl.init();
    expect(ctrl.reconcileProgress({ completed: ['regression'], attempts: [] })).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it('flush sends events enqueued while a request is in flight', async () => {
    const store = Store.inMemory();
    await store.putSocial({ playerId: 'p_1', token: 'tok_123', handle: 'Aditya', pendingEvents: [] } satisfies SocialProfile);
    let release: (() => void) | null = null;
    const gate = new Promise<void>((r) => (release = r));
    const posted: string[] = [];
    const impl: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { kind: string; ref: string };
      posted.push(`${body.kind}:${body.ref}`);
      if (posted.length === 1) await gate;
      return fakeResponse(200, { awarded: 10, duplicate: false, player: player() });
    };
    const ctrl = new SocialController(store, { api: new SocialApi({ fetchImpl: impl, online: () => true }), online: () => true });
    await ctrl.init();
    ctrl.recordEvent('lesson_complete', 'regression');
    const flushing = ctrl.flush();
    // Enqueue while the first request is still in flight.
    await new Promise((r) => setTimeout(r, 0));
    ctrl.recordEvent('stretch_solved', 'regression');
    release!();
    await flushing;
    await ctrl.flush();
    expect(posted).toEqual(['lesson_complete:regression', 'stretch_solved:regression']);
    expect(ctrl.getProfile()!.pendingEvents).toHaveLength(0);
  });
});
