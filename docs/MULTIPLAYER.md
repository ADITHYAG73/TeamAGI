# TeamAGI — Multiplayer, Invites, Leaderboard & Sharing (Design Contract)

> Status: design agreed Dec 16, 2026 (day-hack extension). This file is the source of truth shared by the backend and frontend agents. Keep both sides in sync with it.
>
> Principles: **no email, no password, no PII** — a display handle + a server-issued secret token stored on the device. Everything is opt-in; the lessons keep working offline and without a profile. The server never trusts client-computed points.

---

## 1. Product concepts

- **Player** — an anonymous learner profile: unique `handle`, server-issued `token` (shown once, stored on device), weekly/total points, streak, lessons/stretches/explains completed, badges.
- **Squad** — a small group (max 20) joined by a 6-character invite code. Users invite each other by sharing a link `…/#/join/<CODE>` or the code itself. Each player is in at most one squad.
- **Weekly leaderboard** — resets every Monday 00:00 UTC. Two scopes: **Global** (top 50) and **Squad** (members of a squad, ranked). Ties broken by lessons completed, then stretches solved, then earliest update.
- **Points (server-awarded, fixed rules)** — `lesson_complete` +10 (once per lesson), `stretch_solved` +5 (once per lesson), `explain_correct` +3 (once per lesson), `daily_active` +1 (once per UTC day). Client sends an event; server decides the points and dedupes.
- **Achievements (badges, computed from real data)** — `first_line` (The Line done), `boundary_breaker` (The Boundary), `neuron_whisperer` (The Neuron), `downhill` (Downhill), `token_teller` (Next Token), `spine_complete` (the original five lessons done), `stretch_solver` (≥1 stretch), `stretch_master` (all five original stretches), `streak_3` (3-day streak), `squad_starter` (created or joined a squad). Badge ids are unchanged by the four-track redesign.
- **LinkedIn / share** — a public server-rendered share card `GET /share/<playerId>` with OpenGraph meta tags (no secrets) so LinkedIn/X previews render. The app's Share button uses `https://www.linkedin.com/sharing/share-offsite/?url=<encoded PUBLIC_BASE_URL>/share/<playerId>`, plus native share / copy fallback.

---

## 2. HTTP API (all JSON unless noted)

Base: same origin. Auth header for "me" routes: `Authorization: Bearer <token>`. Errors use the existing envelope `{"error":{"code","message","request_id"}}`.

### 2.1 Players

`POST /api/players` — create profile (public, rate-limited)
- Body: `{"handle":"Aditya"}`
- Handle rules: trim; 3–20 chars; letters, digits, space, `_`, `-`; unique case-insensitive; reject reserved names (`admin`, `teamagi`, `null`, `undefined`).
- 201: `{"player": PlayerSummary, "token":"<64 hex chars>", "squad": null}`
- 409 `handle_taken`; 400 `invalid_handle`; 429 `rate_limited`.

`GET /api/players/me` — auth. 200 `{"player": PlayerSummary, "squad": SquadSummary|null}`

`PATCH /api/players/me` — auth. Body `{"handle":"NewName"}` → 200 same shape as GET.

`DELETE /api/players/me` — auth. Deletes profile, leaves squad. 204.

### 2.2 Events (points)

`POST /api/players/me/events` — auth. Body:
```json
{"event_id":"uuid-v4","kind":"lesson_complete|stretch_solved|explain_correct|daily_active","ref":"regression|classification|neuron|training|next-token|2026-12-16"}
```
- `ref`: lesson id for the three lesson kinds; UTC date `YYYY-MM-DD` for `daily_active` (server validates it is today or yesterday, to tolerate timezone skew — award at most once per UTC day).
- **Accepted lesson ids (redesign, commit `4172f22`; RAG added in `6c99b79`):** all eleven lessons — `regression`, `classification`, `neuron`, `training`, `next-token`, `backprop`, `embeddings`, `attention`, `convolution`, `diffusion`, `rag` (`KnownLessons` = `SpineLessons` (5) + `DeepLessons` (6) in `server/internal/social/social.go`; `TotalLessons` = 11). The six newer ids count toward points and the leaderboard like the original five; the `spine_complete` and `stretch_master` badges are still computed over the original five (`SpineLessons`).
- Server awards fixed points (above) only if this `(player, kind, ref)` has not been awarded in the current week (lesson/stretch/explain are once-ever per player; daily is once per day).
- 200: `{"awarded": 10, "duplicate": false, "player": PlayerSummary}`
- 400 `invalid_event`; 429 `rate_limited`.

### 2.3 Squads

`POST /api/squads` — auth. Body `{"name":"Builders"}` (2–24 chars, trimmed). Creates squad, joins the caller (leaves any old squad). 201 `{"squad": SquadSummary}`.

`POST /api/squads/join` — auth. Body `{"code":"AB12CD"}` (case-insensitive). 200 `{"squad": SquadSummary}`. 404 `squad_not_found`; 409 `squad_full`.

`POST /api/squads/leave` — auth. 200 `{"squad": null}`.

`GET /api/squads/me` — auth. 200 `{"squad": SquadSummary|null}` (members with weekly points, invite link).

### 2.4 Leaderboard

`GET /api/leaderboard?scope=global|squad&code=<optional squad code>&limit=<1..50>` — public; optional `Authorization` marks `is_you` and lets `scope=squad` without `code` use the caller's squad.
- 200:
```json
{
  "scope": "global",
  "week": "2026-W51",
  "week_start": "2026-12-14T00:00:00Z",
  "resets_at": "2026-12-21T00:00:00Z",
  "generated_at": "2026-12-16T10:00:00Z",
  "squad": null,
  "entries": [
    {"rank":1,"player_id":"p_ab12cd34ef56","handle":"Aditya","points":18,
     "lessons_completed":2,"stretches_solved":1,"streak":2,"is_you":false}
  ]
}
```
- `squad` is `{"name":"Builders","code":"AB12CD","members":3}` when scope=squad.
- 404 `squad_not_found` if `scope=squad` and no valid code/squad.

### 2.5 Share card (HTML, public)

`GET /share/{playerId}` — server-rendered HTML (no JS needed), `Content-Type: text/html; charset=utf-8`. Contains OpenGraph + Twitter meta: `og:title` = "<handle> on TeamAGI", `og:description` = "<N>/11 lessons · <P> points this week. Learn AI by doing, from a line of best fit to generated text and images." (as implemented in `server/internal/httpapi/social.go`, `TotalLessons` = 11), `og:url`, `og:type=profile`. Body: a clean dark card with handle, badges, weekly points, and a link to `/`. All user text HTML-escaped. 404 for unknown id. Never includes the token or any secret.

### 2.6 PlayerSummary (returned everywhere)

```json
{
  "player_id": "p_ab12cd34ef56",
  "handle": "Aditya",
  "points_week": 18,
  "points_total": 42,
  "lessons_completed": ["regression","classification"],
  "stretches_solved": ["regression"],
  "explains_correct": ["classification"],
  "streak": 2,
  "badges": ["first_line","boundary_breaker","stretch_solver"],
  "squad": {"name":"Builders","code":"AB12CD"} | null,
  "created_at": "2026-12-16T09:00:00Z"
}
```

`SquadSummary` = `{"name":"Builders","code":"AB12CD","members":[{"handle":"Aditya","points_week":18,"is_you":true}],"member_count":3,"created_at":"..."}` (members limited to 20).

---

## 3. Server implementation notes

- New package `server/internal/social`: `Store` (interface) + `FileStore` (single JSON file at `DATA_DIR/social.json`, atomic write via temp file + rename, mutex, load on start, create dirs) + in-memory store when `DATA_DIR` is empty. Also expose `MemoryStore` for tests.
- Config additions: `DATA_DIR` (default `var/data`; empty string = in-memory), `PUBLIC_BASE_URL` (default `http://localhost:8080`), `SOCIAL_ENABLED` (default true). Keep existing config tests passing; update config test expectations.
- Token: 32 random bytes hex; store only `sha256(token)`. Constant-time compare.
- Handle uniqueness case-insensitive; preserve display casing.
- Week math: ISO week in UTC (Monday 00:00 UTC). On every read/mutation, roll the player's week if the stored week ≠ current (reset `points_week`, weekly event keys; keep totals and lifetime sets). Daily streak: compare UTC date of last activity to today/yesterday.
- Concurrency: one mutex around store mutations; all writes persist atomically.
- Rate limits: a separate per-IP bucket for social write endpoints (default burst 10, 10/min) so feedback limits are untouched. Body cap 16 KiB for social endpoints.
- Routes wired in `httpapi/router.go`; new `social.go` handlers; reuse `writeJSON`/`writeError`/middleware helpers. CORS applies; `/share/` is public HTML, not SPA fallback.
- Metrics: add `social_requests_total{route,status}` optional; at minimum log with request id.
- Tests in `internal/social` and `internal/httpapi`: create player, duplicate handle, auth required, event idempotency + weekly reset (inject clock via `Now func() time.Time`), squad create/join/leave/full, leaderboard ordering/tie-break/is_you, share HTML escaping + OG tags, file persistence round-trip.

---

## 4. Frontend implementation notes

- Storage: add `social` record in IndexedDB `meta` (or localStorage fallback): `{playerId, token, handle, squadCode?, cachedLeaderboard?, pendingEvents: SocialEvent[]}`. Tokens never leave the device except in the `Authorization` header to our own API.
- **Opt-in profile**: Map shows a compact "Join the weekly leaderboard" card when no profile exists; tapping opens a sheet with handle input → `POST /api/players`. If a profile exists, show handle + points + streak + a "Leaderboard" entry point.
- **Invite link**: squad sheet shows code, `…/#/join/<CODE>` link, Copy button, Share button (native share / LinkedIn). Opening `#/join/<CODE>` shows a join card: create a handle if needed, then `POST /api/squads/join`. Works without an existing profile (create → join).
- **Leaderboard screen** (`#/leaderboard`): tabs Global | Squad; rows with rank, handle, points, lessons, streak, badges, "you" highlight; countdown to Monday 00:00 UTC reset; refresh; offline shows cached snapshot with a note; empty states.
- **Event sync**: after a local `AttemptRecord` is recorded / lesson completed / stretch solved, enqueue an event (`event_id` uuid) in IndexedDB and flush when online & profile exists. Never block the lesson; failures stay queued. `daily_active` on app boot (once per day).
- **Share**: on Journey Complete and Lesson Complete, "Share on LinkedIn" uses `https://www.linkedin.com/sharing/share-offsite/?url=<encoded ${PUBLIC_BASE_URL}/share/${playerId}>` when a profile exists (prompt to create one if not), plus native share / copy text fallback. Never put tokens in URLs.
- **Badges**: render the badge list from PlayerSummary; show unlocked/locked states.
- API base: same origin `/api`. Use existing `api.ts` style fetch wrapper; timeout 8 s; graceful offline fallbacks everywhere.
- Add tests for: social client parsing, event queue dedupe/flush, leaderboard formatting/rank display, invite code parsing, share URL building, handle validation.

---

## 5. Docs & demo

- Update `docs/PRODUCT.md` features (F12 multiplayer/squads, F13 weekly leaderboard, F14 LinkedIn share/badges), `docs/ARCHITECTURE.md` (social package, endpoints, persistence caveat: JSON file needs a volume on Fly), `docs/ROADMAP.md` (mark multiplayer built), `docs/DEMO_SCRIPT.md` (optional 20-second multiplayer beat), `docs/architecture.html` (add social API box), `README.md` (feature bullets, API list, env vars).
- Compliance: no PII collected (handle only), no external auth; disclose in README privacy note.

---

## 6. As built (2026-12-16)

Verified against the implemented code (`server/internal/social/{social,store}.go`, `server/internal/httpapi/social.go`, `server/internal/httpapi/router.go`, `server/internal/config/config.go`, `server/cmd/server/main.go`, `web/src/social.ts`, `web/src/socialStore.ts`). Implementation matches the contract above with these differences:

- **`DATA_DIR` sentinel**: the default is `var/data` (`FileStore` at `<DATA_DIR>/social.json`, atomic temp file + fsync + rename, mode `0600`). Because `config.Load` cannot tell unset from empty through `os.Getenv`, the literal values `memory`, `none`, `-` and `:memory:` select the in-memory store; `main.go` additionally treats an explicitly empty `DATA_DIR` env var (via `os.LookupEnv`) as in-memory.
- **Optional social rate-limit env vars**: `SOCIAL_RATE_LIMIT_PER_MIN` (default `10`) and `SOCIAL_RATE_LIMIT_BURST` (default `10`) were added for the social write bucket. They are validated at startup but not listed in `.env.example`.
- **Leaderboard `limit`**: a non-integer value returns 400; integers are clamped to `1..50`; absent = 50. The service defaults `limit < 1` to 50 when called directly. The web client always requests 50.
- **Event dedupe**: idempotency is keyed by `(kind, ref)` in `Player.Awarded` and kept permanently — lesson/stretch/explain are once-ever per player, `daily_active` once per UTC day (its `YYYY-MM-DD` ref). `event_id` is validated (non-empty, ≤ 100 chars, no control chars) but is not the dedupe key.
- **Handle validation**: in addition to the contract rules, a handle must contain at least one letter or digit (Unicode letters/digits are accepted).
- **Leaderboard entries**: `LeaderboardEntry` has no `badges` field on the server. The client parser tolerates an optional `badges` array and, for the `is_you` row only, renders badges from the local cached profile.
- **Squads**: creating or joining a squad sets `squad_starter`; a squad is deleted when its last member leaves; member lists are sorted by weekly points, then handle. Joining the squad you are already in is a no-op that returns the summary.
- **Social disabled**: with `SOCIAL_ENABLED=false`, `/api/*` social routes return 503 `social_disabled` and `/share/` serves the HTML 404 card.
- **Config & metrics**: `GET /api/config` exposes `features.social`; `social_requests_total{route,status}` is counted on every social route and included in `/api/metrics`.
- **Persistence caveat**: `fly.toml` declares no volume, so on Fly.io the JSON file is ephemeral across deploys/restarts unless a volume is attached and `DATA_DIR` points at it.
- **Frontend**: profile + pending event queue live in IndexedDB `meta` key `social` (queue capped at 200; dedupes pending events by `event_id` or `(kind, ref)`; a transient failure stops the flush pass). `daily_active` is queued on boot and on profile creation. Share buttons appear on Lesson Complete, Journey Complete (formerly Spine Complete) and the profile sheet; the map shows the opt-in `SocialCard`, and the bottom nav (Learn · Leaderboard · Squad · Profile) links to the leaderboard, squad and profile sheets.
- **Lesson ids (redesign, commit `4172f22`; RAG added in `6c99b79`)**: `server/internal/social/social.go` accepts the six newer lesson ids (`backprop`, `embeddings`, `attention`, `convolution`, `diffusion`, `rag`) as event refs via `KnownLessons` — 11 in total (`SpineLessons` 5 + `DeepLessons` 6), `TotalLessons` = 11, and the share card renders `<N>/11 lessons`; no API shape changed. The client's `SocialController.reconcileProgress` replays completion/attempt events for all eleven lessons.
