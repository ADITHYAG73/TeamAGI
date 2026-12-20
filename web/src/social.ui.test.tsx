// UI smoke tests for the multiplayer surfaces: map card -> profile sheet, leaderboard route,
// and the #/join/<CODE> invite flow. Network is mocked; storage runs on the localStorage fallback.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import type { LeaderboardResponse, PlayerSummary, SquadSummary } from './social';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const player = (over: Partial<PlayerSummary> = {}): PlayerSummary => ({
  player_id: 'p_ab12cd34ef56',
  handle: 'Aditya',
  points_week: 18,
  points_total: 42,
  lessons_completed: ['regression'],
  stretches_solved: [],
  explains_correct: [],
  streak: 2,
  badges: ['first_line'],
  squad: null,
  created_at: '2026-12-16T09:00:00Z',
  ...over,
});

const squad: SquadSummary = {
  name: 'Builders',
  code: 'AB12CD',
  members: [{ handle: 'Aditya', points_week: 18, is_you: true }],
  member_count: 1,
  created_at: '2026-12-16T09:00:00Z',
};

const board: LeaderboardResponse = {
  scope: 'global',
  week: '2026-W51',
  week_start: '2026-12-14T00:00:00Z',
  resets_at: '2099-12-21T00:00:00Z',
  generated_at: '2026-12-16T10:00:00Z',
  squad: null,
  entries: [
    { rank: 1, player_id: 'p_ab12cd34ef56', handle: 'Aditya', points: 18, lessons_completed: 2, stretches_solved: 1, streak: 2, is_you: true, badges: ['first_line'] },
    { rank: 2, player_id: 'p_2', handle: 'Sam', points: 10, lessons_completed: 1, stretches_solved: 0, streak: 1, is_you: false },
  ],
};

const jsonRes = (status: number, body?: unknown): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new Error('no body');
      return body;
    },
  }) as unknown as Response;

let requests: { url: string; method: string; body?: unknown; auth?: string }[] = [];
const realFetch = globalThis.fetch;

function installFetch() {
  requests = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    requests.push({ url, method, body, auth: headers.Authorization });
    if (url === '/api/players' && method === 'POST') {
      return jsonRes(201, { player: player({ handle: body.handle, points_week: 0, badges: [], lessons_completed: [] }), token: 'tok_123', squad: null });
    }
    if (url === '/api/players/me/events') return jsonRes(200, { awarded: 10, duplicate: false, player: player() });
    if (url === '/api/players/me' && method === 'GET') return jsonRes(200, { player: player(), squad: null });
    if (url === '/api/squads/join') return jsonRes(200, { squad });
    if (url === '/api/squads/me') return jsonRes(200, { squad: null });
    if (url.startsWith('/api/leaderboard')) return jsonRes(200, board);
    return jsonRes(404, { error: { code: 'not_found', message: 'nope', request_id: 'r' } });
  }) as typeof fetch;
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function seedProfile() {
  localStorage.setItem(
    'teamagi:meta:social',
    JSON.stringify({ playerId: 'p_ab12cd34ef56', token: 'tok_123', handle: 'Aditya', pendingEvents: [], player: player() }),
  );
}

async function mount(hash = '') {
  window.location.hash = hash;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<App />);
  });
}

async function waitFor<T>(fn: () => T | null | undefined, timeout = 2000): Promise<T> {
  const start = Date.now();
  for (;;) {
    let value: T | null | undefined;
    await act(async () => {
      value = fn();
    });
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error('waitFor timed out');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
}

function setInput(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function buttonByText(text: string): HTMLButtonElement {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  if (!btn) throw new Error(`no button with text "${text}"`);
  return btn as HTMLButtonElement;
}

beforeEach(() => {
  localStorage.clear();
  // Skip the welcome screen so the default route is the map.
  localStorage.setItem('teamagi:sessions:progress', JSON.stringify({ learnerId: 'x', welcomeSeen: true, completed: [], session: null }));
  document.body.innerHTML = '';
  window.location.hash = '';
  installFetch();
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  globalThis.fetch = realFetch;
});

describe('multiplayer UI', () => {
  it('map home shows 4 track cards and no spine/planned/coming-soon wording', async () => {
    await mount();
    await waitFor(() => document.querySelector('.track-card'));
    expect(document.querySelectorAll('.track-card')).toHaveLength(4);
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/spine/i);
    expect(text).not.toMatch(/\bplanned\b/i);
    expect(text).not.toMatch(/coming soon/i);
    expect(text).toContain('Classical ML');
    expect(text).toContain('Deep Learning');
    expect(text).toContain('Generative AI · Language');
    expect(text).toContain('Generative AI · Vision');
    // Bottom nav with Learn / Leaderboard / Squad / Profile is present on the map.
    expect(document.querySelectorAll('.bottom-nav .nav-item')).toHaveLength(4);
  });

  it('a finished lesson left without tapping Next/Back still counts as completed on the map', async () => {
    // Regression: completion used to be saved only from the completion sheet's buttons.
    localStorage.setItem(
      'teamagi:sessions:progress',
      JSON.stringify({
        learnerId: 'x',
        welcomeSeen: true,
        completed: [],
        session: { lessonId: 'regression', stepIndex: 3, phase: 'complete', answer: null, result: null, attempt: 1, hintsUsed: 0, carried: {} },
      }),
    );
    await mount('#/map');
    // Map is accordion-based: open Classical ML, then Regression, to reveal its lessons.
    const track = await waitFor(() => [...document.querySelectorAll('.track-toggle')].find((b) => b.textContent?.includes('Classical ML')) as HTMLElement);
    await act(async () => track.click());
    const unit = await waitFor(() => [...document.querySelectorAll('.unit-toggle')].find((b) => b.textContent?.includes('Regression')) as HTMLElement);
    await act(async () => unit.click());
    const line = await waitFor(() => document.querySelector('[aria-label^="Lesson 1: The Line"][aria-label$="Completed"]'));
    expect(line).toBeTruthy();
    const training = document.querySelector('[aria-label^="Lesson 2: Downhill"]') as HTMLButtonElement;
    expect(training.getAttribute('aria-label')).not.toMatch(/Locked/);
    expect(training.disabled).toBe(false);
    // A finished session is not offered as "pick up where you left off".
    expect(document.body.textContent).not.toMatch(/Pick up where you left off/i);
    expect(requests.some((r) => r.url === '/api/players/me/events')).toBe(false); // no profile -> no network
  });

  it('map -> join the weekly leaderboard -> creates a profile and shows the standing card', async () => {
    await mount();
    const joinBtn = await waitFor(() => document.querySelector('.social-card.join') as HTMLElement | null);
    expect(joinBtn.textContent).toContain('Join the weekly leaderboard');

    await act(async () => joinBtn.click());
    const input = await waitFor(() => document.getElementById('profile-handle') as HTMLInputElement | null);
    await act(async () => setInput(input, 'Aditya'));
    const createBtn = buttonByText('Create profile');
    expect(createBtn.disabled).toBe(false);
    await act(async () => createBtn.click());

    await waitFor(() => document.querySelector('.social-card:not(.join)'));
    expect(document.querySelector('.social-card')!.textContent).toContain('Aditya');
    expect(document.querySelector('.social-card')!.textContent).toContain('pts this week');

    const createCall = requests.find((r) => r.url === '/api/players');
    expect(createCall?.body).toEqual({ handle: 'Aditya' });
    // daily_active is queued and sent with the token in the Authorization header only.
    const evCall = requests.find((r) => r.url === '/api/players/me/events');
    expect(evCall?.auth).toBe('Bearer tok_123');
    expect(evCall?.body).toMatchObject({ kind: 'daily_active' });
    expect(evCall?.url).not.toContain('tok_123');
  });

  it('creating a profile after local progress replays past lessons, stretches and explain steps', async () => {
    localStorage.setItem(
      'teamagi:sessions:progress',
      JSON.stringify({ learnerId: 'x', welcomeSeen: true, completed: ['regression', 'classification'], session: null }),
    );
    const attempt = (id: string, lessonId: string, stepId: string, outcome: string) => ({
      id,
      learnerId: 'x',
      lessonId,
      stepId,
      conceptIds: [],
      attemptNumber: 1,
      answer: { kind: 'choice', optionId: 'a' },
      outcome,
      score: 1,
      misconceptionTags: [],
      hintsUsed: 0,
      latencyMs: 10,
      evaluator: 'local',
      contentHash: 'h',
      at: 1,
    });
    localStorage.setItem('teamagi:attempts:a1', JSON.stringify(attempt('a1', 'regression', 'regression.stretch', 'correct')));
    localStorage.setItem('teamagi:attempts:a2', JSON.stringify(attempt('a2', 'classification', 'classification.explain', 'correct')));
    localStorage.setItem('teamagi:attempts:a3', JSON.stringify(attempt('a3', 'classification', 'classification.hook', 'correct')));

    await mount();
    const joinBtn = await waitFor(() => document.querySelector('.social-card.join') as HTMLElement | null);
    await act(async () => joinBtn.click());
    const input = await waitFor(() => document.getElementById('profile-handle') as HTMLInputElement | null);
    await act(async () => setInput(input, 'Aditya'));
    await act(async () => buttonByText('Create profile').click());

    await waitFor(() => requests.filter((r) => r.url === '/api/players/me/events').length >= 5);
    const events = requests.filter((r) => r.url === '/api/players/me/events').map((r) => r.body as { kind: string; ref: string });
    expect(events.map((e) => `${e.kind}:${e.ref}`).sort()).toEqual(
      [
        'lesson_complete:regression',
        'lesson_complete:classification',
        'stretch_solved:regression',
        'explain_correct:classification',
        `daily_active:${new Date().toISOString().slice(0, 10)}`,
      ].sort(),
    );
    // Nothing was sent for the non-explain hook step or twice for the same achievement.
    expect(new Set(events.map((e) => `${e.kind}:${e.ref}`)).size).toBe(events.length);
  });

  it('rejects an invalid handle inline before calling the server', async () => {
    await mount();
    const joinBtn = await waitFor(() => document.querySelector('.social-card.join') as HTMLElement | null);
    await act(async () => joinBtn.click());
    const input = await waitFor(() => document.getElementById('profile-handle') as HTMLInputElement | null);
    await act(async () => setInput(input, 'ab'));
    expect(buttonByText('Create profile').disabled).toBe(true);
    expect(document.getElementById('profile-handle-hint')!.textContent).toContain('at least 3');
  });

  it('#/leaderboard renders global rows, highlights you, and has Global | Squad tabs', async () => {
    seedProfile();
    await mount('#/leaderboard');
    await waitFor(() => document.querySelector('.lb-list'));
    const rows = [...document.querySelectorAll('.lb-row')];
    expect(rows).toHaveLength(2);
    expect(rows[0].classList.contains('you')).toBe(true);
    expect(rows[0].textContent).toContain('Aditya');
    expect(rows[0].textContent).toContain('First line');
    expect(rows[1].textContent).toContain('Sam');
    expect(document.querySelector('.lb-sub')!.textContent).toContain('Resets in');
    expect(document.querySelectorAll('.lb-tab')).toHaveLength(2);
    expect(document.getElementById('lb-tab-global')!.getAttribute('aria-selected')).toBe('true');

    await act(async () => (document.getElementById('lb-tab-squad') as HTMLButtonElement).click());
    await waitFor(() => document.querySelector('.lb-empty'));
    expect(document.querySelector('.lb-empty')!.textContent).toContain('No squad yet');
  });

  it('#/join/<CODE> with no profile creates a profile then joins the squad', async () => {
    await mount('#/join/ab12cd');
    await waitFor(() => document.getElementById('join-handle'));
    expect(document.querySelector('h1')!.textContent).toContain('AB12CD');
    const input = document.getElementById('join-handle') as HTMLInputElement;
    await act(async () => setInput(input, 'Aditya'));
    await act(async () => buttonByText('Create profile & join AB12CD').click());
    await waitFor(() => document.querySelector('h1')?.textContent?.includes('You’re in Builders.'));
    expect(requests.some((r) => r.url === '/api/players')).toBe(true);
    const joinCall = requests.find((r) => r.url === '/api/squads/join');
    expect(joinCall?.body).toEqual({ code: 'AB12CD' });
    expect(joinCall?.auth).toBe('Bearer tok_123');
  });

  it('#/join/<CODE> with an existing profile joins directly', async () => {
    seedProfile();
    await mount('#/join/AB12CD');
    await waitFor(() => buttonByText('Join squad AB12CD'));
    await act(async () => buttonByText('Join squad AB12CD').click());
    await waitFor(() => document.querySelector('h1')?.textContent?.includes('You’re in Builders.'));
    expect(requests.some((r) => r.url === '/api/players')).toBe(false);
  });
});
