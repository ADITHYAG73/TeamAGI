# TeamAGI — Technical Architecture

> **Event:** Fireworks Ultra-fast Buildathon (Dec 14–20, 2026) · **Track:** Indie
> **Deadline:** Mon Dec 21, 07:59 UTC = Sun Dec 20, 11:59 PM PST
> **Product:** a mobile-first PWA that teaches AI/ML through four interactive tracks and eleven lessons — Classical ML, Deep Learning, Generative AI · Language, Generative AI · Vision — each ending in an in-browser Python code lab, with six bespoke interactive visuals and per-learner adaptive feedback. A minimal Android WebView wrapper (`android/`) packages the same PWA for a phone.
> **Status:** design agreed Dec 15, 2026; **implemented Dec 16, 2026**; **curriculum and UI redesigned in commit `4172f22`** — four tracks / nine units / eleven lessons / 44 steps playable end to end, Python code lab (Pyodide), mascot/sound/haptics, track map and bottom nav, `PROVIDER=auto` + Ollama adapter, Go server + provider chain + PWA built. **Commit `f226b3f`** adds the Android WebView wrapper + `android.yml` APK build; **commit `6c99b79`** adds the six bespoke interactive visuals (`advancedVisuals.tsx` / `advancedMath.ts`) and the 11th lesson **Retrieval & RAG** (`rag`, Vector databases) in a new Retrieval unit. Working branch `ag-nexus-hakcathon`. See §11 "As built" for where the implementation differs from this design.

This document is the single source of truth for *how the system is built*. Product behaviour, user flow and lessons live in [`PRODUCT.md`](./PRODUCT.md). Rules compliance lives in [`COMPLIANCE.md`](./COMPLIANCE.md).

---

## 1. Architectural principles

1. **The model is an enhancement, never a dependency.** Every correctness decision is deterministic and local. The LLM adds misconception detection and personalised prose; if it is slow, down, or unconfigured, the lesson still completes.
2. **One binary, one deploy, zero servers to babysit.** A Go binary embeds and serves the PWA and exposes a five-endpoint JSON API. No database to run, no auth to build.
3. **The key never leaves the server.** The model provider API key exists only as a server-side environment variable. The browser talks only to our same-origin API.
4. **Server builds prompts from known content only.** The client sends `step_id` + the learner's answer; the server looks the step up in its embedded content manifest and builds the prompt itself. The public endpoint cannot be used as a general-purpose LLM proxy.
5. **Honest degradation.** Every response says whether it was live, cached, or fallback (`source`, `degraded`). The UI shows "Live" only when it was live.
6. **Reproducible by a judge in three commands, with no API key** (`make dev` runs with the deterministic stub provider).

---

## 2. System context

```
BUILD PLANE — the hackathon requirement (Nexus use proof)
┌─────────────────────────────────────────────────────────────────────┐
│  Claude Code / Codex                                                │
│      │  nexus login  →  nexus claude   (Nexus Auto, model: auto)    │
│      ▼                                                              │
│  Fireworks Nexus  ──► Analytics + Savings dashboards                │
│      │                     │                                        │
│      │ routes coding turns └─► redacted screenshots per builder     │
│      ▼                         → HackerSquad private channel        │
│  github.com/ADITHYAG73/TeamAGI (public repo) ──► judges             │
└─────────────────────────────────────────────────────────────────────┘

RUNTIME PLANE — the product
┌─────────────────────────────────────────────────────────────────────┐
│  Phone · PWA (React + Vite + TypeScript, service worker, IndexedDB) │
│  (optional Android WebView shell: android/ → http://127.0.0.1:8080  │
│   over `adb reverse tcp:8080 tcp:8080`; APK built by android.yml)    │
│    ├─ 4 tracks / 9 units / 11 lessons: Hook · Explore · Check · Code │
│    ├─ 6 bespoke SVG visuals: backprop · embeddings · attention ·     │
│    │  convolution · diffusion · RAG map                              │
│    ├─ PySandbox + Pyodide Web Worker (lazy CDN v314.0.8) for code    │
│    ├─ mascot (Pip) · Web Audio sounds · haptics · track map · nav    │
│    ├─ local deterministic evaluator (instant verdict, < 100 ms)      │
│    ├─ IndexedDB: attempts, mastery, session restore, feedback cache  │
│    └─ fetch POST /api/feedback (only on 3 Explain steps, ≤ 3 / run)  │
│                            │                                         │
│                            ▼                                         │
│  Go backend — one static binary (stdlib net/http, go:embed)          │
│    ├─ serves the built PWA + /content/* (embedded)                   │
│    ├─ POST /api/feedback  → validate → cache → provider chain        │
│    ├─ GET  /api/healthz · /api/readyz · /api/config · /api/metrics   │
│    ├─ middleware: request-id, recover, log, timeout, origin,         │
│    │              rate-limit, body cap                               │
│    └─ in-memory TTL+LRU cache, token-bucket limits, daily cap        │
│                            │                                         │
│                            ▼                                         │
│  Provider chain (behind one Go interface: Explainer)                 │
│    PROVIDER=auto (default): nexus → fireworks → freealt → stub       │
│    1. Cache hit            (seed + runtime write-through)            │
│    2. Live primary         → Nexus auto / Fireworks / FreeAlt / Ollama│
│    3. Live secondary       → FreeAlt (when primary isn't freealt)    │
│    4. Archetype cache      → per-misconception precomputed feedback  │
│    5. Stub                 → deterministic template, always works    │
└─────────────────────────────────────────────────────────────────────┘
```

### Provider-key reality (verified this session)

From official docs (`docs.fireworks.ai/nexus/apis-and-sdks.md`, `plans.md`, `auto`) and from a Fireworks CM reply in the event Discord `#nexus` (Dec 15, 11:39–11:40 PM):

| Fact | Source |
|---|---|
| Nexus exposes an OpenAI-compatible API at `https://api.fireworks.ai/inference/v1` (Chat Completions) with model id `auto` | official docs |
| Nexus and the Fireworks platform use **separate accounts and billing**; a platform API key does not carry a Nexus plan | official docs |
| The **Nexus Pass gives a Nexus-scoped API key** that works with the default Fireworks API endpoint, **but only supports the `auto` model** | Fireworks CM, Discord |
| "If you are building an application that uses inference on the user end, please use a **Fireworks Platform API key** instead of your Nexus subscription key" | Fireworks CM, Discord |
| Whether the Pass includes any *platform* inference credits is **unanswered** | open question |

**Design consequence:** the provider is a single interface with adapters. The default chain uses whatever key exists — the Nexus-scoped key with `auto` (what we have for free with the Pass), a Fireworks platform key with an explicit open model (if credits are ever added), or a free-tier OpenAI-compatible provider. **One env var switches it.** No code changes.

---

## 3. Components

### 3.1 Frontend — `web/` (React + Vite + TypeScript PWA)

| Concern | Choice |
|---|---|
| Build | Vite, static SPA output written to `server/internal/web/dist/` for embedding |
| Routing | client-side; history entries per screen so Android back / iOS swipe behave |
| State | lesson runtime is a pure reducer per step; no global state library |
| Storage | IndexedDB (`idb`) — `attempts`, `sessions`, `feedbackCache`, `meta` |
| Styling | plain CSS + design tokens; system font stack (0 KB web fonts) |
| Rendering | SVG for all lesson canvases; `requestAnimationFrame` loop paused offscreen |
| PWA | manifest (`display: standalone`, maskable icons), service worker precaching shell + content; never caches `/api/feedback` |
| Offline | all eleven lessons' canvases, grading, mastery and resume work offline; only Coach feedback needs the network (and the Python code lab needs the network once to fetch Pyodide from CDN) |

Hard performance budgets (CI-enforced): initial JS ≤ 100 KB gzip, CSS ≤ 15 KB, first load ≤ 250 KB, TTI ≤ 2.5 s on a mid-range phone, CLS ≤ 0.02, tap → verdict ≤ 100 ms, canvas ≤ 8 ms JS per frame.

**Frontend module layout** *(as built — flat files, no `content/` or `runtime/` subfolders, no zod)*

```
web/src/
  content.ts        typed content data: DAYS (lemonade-10), LESSONS (11 × 4 steps incl. CodeInteraction),
                    FALLBACK_FEEDBACK, MISCONCEPTION_LABELS, CONCEPT_LABELS (23 concepts)
  tracks.ts         TRACKS (4 tracks / 9 units → lessonIds), TRACK_BY_ID, trackLessonIds/trackForLesson/unitForLesson
  types.ts          shared types + closed enums (MisconceptionTag, ConceptId, Track, Unit, CodeInteraction,
                    Verdict, NextAction, FeedbackSource) + the Visual union (incl. backprop_chain,
                    embed_plane, attention_dial, conv_window, diffusion_grid, rag_map)
  advancedVisuals.tsx  six bespoke interactive SVG visuals: BackpropChain · EmbedPlane · AttentionDial ·
                    ConvWindow · DiffusionGrid · RagMap (local state, pointer drag + button/keyboard twins)
  advancedMath.ts   pure helpers behind those visuals (backpropChain/backpropStep/backpropLoss, dot/norm/cosine,
                    scaleVector/snapDirection, softmax/attentionScores/attentionWeights/blendValues,
                    convolve2d, blendNoise/diffusionNoise, rankChunks/topK) — unit-tested, matches the code labs
  machine.ts        pure session reducer + track-aware isUnlocked / nextLessonId (unit-tested)
  evaluator.ts      deterministic local checks (incl. rubric type 'tests') + authored fallback builder
  math.ts           MSE, OLS fit, boundary/neuron accuracy, gradient descent (squared error), tinyLm
  api.ts            POST /api/feedback client, AbortController 10 s, response contract parser,
                    fetchPublicConfig (features.coach_live)
  storage.ts        IndexedDB via `idb`, with localStorage then memory fallbacks
  primitives.tsx    PlotParamLine · PlotParamBoundary · PlotParamWeights · PickOne · TapToPredict ·
                    TrainExplorer · TokenReveal · ScrubSteps · Explain
  plots.tsx         CupsPlot · PlanePlot
  visuals.tsx       ScatterPlot · ProbabilityBars · TokenStrip · LossCurve · LossSurface · JourneyPicture
  Mascot.tsx        Pip the SVG mascot (idle | happy | oops | thinking | celebrate | sleepy) + mascot.css
  feedbackFx.ts     Web Audio chimes (playCorrect/playWrong/playTap/playComplete), navigator.vibrate haptics,
                    persisted sound/haptics preferences
  PySandbox.tsx     Python code lab UI: pseudocode, editor (Tab indent, Ctrl/⌘+Enter), test rows, hints,
                    solution after 2 failed runs; runs tests through pyodide.ts
  pyodide.ts        lazy cached Pyodide runtime (v314.0.8, jsDelivr CDN), Blob-URL module Web Worker,
                    serialised runs, per-run timeout + worker terminate/respawn, error summariser
  sandbox/          workerSource.ts (worker source string: imports pyodide.mjs, loadPackagesFromImports,
                    stdout/stderr capture) · describeFailure.ts · styles.ts
  App.tsx           hash routing, persistence, offline pill, update toast, bottom nav, coachLive fetch
  LessonPlayer.tsx  step view (incl. PySandbox for code steps), Coach card, next-step card,
                    lesson-complete sheet; plays sounds/haptics on verdicts
  screens/          Welcome · LessonMap · JourneyComplete · BottomNav · TrackIcon · StepViews ·
                    SettingsSheet · MasteryRow · SocialCard · ProfileSheet · SquadSheet · JoinScreen ·
                    LeaderboardScreen · SocialShare · Badges
```

### 3.2 Lesson runtime

One pure reducer per step: `(StepCtx, StepEvent) → StepCtx`. I/O lives in a thin hook.

```
idle → interacting → submitted → evaluating → feedback → (retry | advance)
```

- `evaluating` runs the **local evaluator synchronously** for every step; only the three `Explain` steps with `coach: true` (`classification.explain`, `training.explain`, `next-token.explain`) also call `/api/feedback`. Code steps run their tests through `PySandbox` and submit when all pass (no Coach call).
- `LLM_TIMEOUT` (10 s client abort) or any error lands in `feedback` with fallback content — never an error screen.
- Every transition write-throughs to IndexedDB, so a reload restores step, draft, hints used, attempt number.
- Offline is an orthogonal flag, not a state: it only changes which evaluator answers.

### 3.3 Content — typed data (as built: `web/src/content.ts`, not a root `content/` folder)

Canonical lesson content is TypeScript data in `web/src/content.ts` (types and closed enums in `web/src/types.ts`), validated by the vitest suite (`evaluator.test.ts`, `math.test.ts`, `machine.test.ts`). The Go server keeps its own embedded copy for prompt construction in `server/internal/content/manifest.json` (plus `cache_seed.json`), validated by `content_test.go` and at load. **No zod**; the root `content/` directory is empty. No JSX or functions inside content data.

- **Dataset `lemonade-10`** — the same 10 lemonade-stand days in every lesson: `day, tempC, price, cups, soldOut`. Day 7 (27 °C, $4.00, 22 cups, not sold out) is the deliberate outlier: the point the regression line misses and the point the boundary must account for with price.
- **Visual language** — one `ScatterPlot` (dots = days), one `ProbabilityBars`, one `TokenStrip`. Temperature = amber, sales/positive = blue, model = ink, error = red, success = green.
- **Eleven lessons × 4 steps = 44 steps** (Hook → Explore → Check/Explain → Code), grouped into **4 tracks / 9 units** by `web/src/tracks.ts` (Classical ML: regression, training / classification, neuron; Deep Learning: backprop; Language: next-token, embeddings, attention, **retrieval → rag**; Vision: convolution, diffusion): see [`PRODUCT.md`](./PRODUCT.md) §4 for the full curriculum, misconception taxonomy and rubric schema. The `Visual` union in `web/src/types.ts` has twelve variants; the six advanced ones (`backprop_chain`, `embed_plane`, `attention_dial`, `conv_window`, `diffusion_grid`, `rag_map`) render the bespoke components in `web/src/advancedVisuals.tsx`.
- **`CodeInteraction`** — `{ type: 'code', language: 'python', pseudocode: string[], starter: string, tests: { name, code }[], solution: string }`, with rubric `{ type: 'tests' }`. The client's `evaluate()` grades the submitted code as passed/failed based on the PySandbox result; code steps have `coach: false` and never call `/api/feedback`.
- **Coach steps** — only `classification.explain`, `training.explain` and `next-token.explain` have `coach: true` (the three steps mirrored in the server manifest). `backprop.check` and `embeddings.check` are `kind: 'explain'` but graded locally; the RAG lesson's Check is `kind: 'check'` (pick-one, graded locally, `coach: false`).
- **Unlocking** — track-aware: the first lesson of every track is unlocked from the start; within a track, lesson N+1 unlocks on completion of lesson N (`web/src/machine.ts`).

### 3.4 Backend — `server/` (Go, single binary)

**Framework: stdlib `net/http` only.** Go ≥ 1.22 `ServeMux` handles method+path patterns. Dependencies kept to one (`godotenv`, dev-only); `log/slog` for logging. Everything else hand-rolled and small.

```
server/
  cmd/server/main.go
  internal/
    config/      typed env config, Validate(), redacted String()
    httpapi/     router · handlers · middleware · errors · static   (no separate feedback/ package —
                 handlers call chain.EvaluateTrace directly)
    provider/    provider.go (interface + types) · chain.go (fallback ladder) · openaicompat.go
                 build.go · prompt.go · parse.go · rules.go · cache.go · stub.go · breaker.go
    cache/       in-memory TTL+LRU
    ratelimit/   token bucket per key + global cap + concurrency semaphore
    social/      anonymous players, squads, weekly leaderboard, share-card data
                 (social.go service + store.go FileStore/MemoryStore)
    content/     go:embed of manifest.json + cache_seed.json (step ids, prompts, rubrics)
    obs/         slog logger + atomic metrics counters
    web/         //go:embed all:dist
```

#### API surface (5 core endpoints + static + social API)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/healthz` | liveness, always 200 |
| GET | `/api/readyz` | config + provider wired; never calls upstream (no cost) |
| GET | `/api/config` | public client bootstrap: resolved `provider`, `provider_requested`, `model`, limits, `features` (`coach`, `live_model`, `coach_live`, `fallback_stub`, `social`), content version |
| POST | `/api/feedback` | the one expensive endpoint — adaptive feedback |
| GET | `/api/metrics` | JSON counters/histograms, no PII (Bearer token if `METRICS_TOKEN` set); includes `social_requests_total{route,status}` |
| GET | `/*` | static PWA from embedded FS; SPA fallback to `index.html`; `/api/*` unknown → 404 JSON |

**Social / multiplayer API** (contract: [`MULTIPLAYER.md`](./MULTIPLAYER.md); all JSON except `/share/`). "Me" routes require `Authorization: Bearer <token>`; the token is stored only as a sha256 hash on the server. When `SOCIAL_ENABLED=false`, `/api/*` social routes return 503 `social_disabled` and `/share/` returns the HTML 404 card.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/players` | — | create a profile from a display handle; returns the one-time token |
| GET | `/api/players/me` | Bearer | caller's summary + squad |
| PATCH | `/api/players/me` | Bearer | rename the handle |
| DELETE | `/api/players/me` | Bearer | delete profile and leave the squad (204) |
| POST | `/api/players/me/events` | Bearer | report a learning event; server awards fixed points and dedupes |
| POST | `/api/squads` | Bearer | create a squad (name 2–24 chars) and join it |
| POST | `/api/squads/join` | Bearer | join by 6-char code (case-insensitive; max 20 members) |
| POST | `/api/squads/leave` | Bearer | leave the current squad |
| GET | `/api/squads/me` | Bearer | caller's squad with members and weekly points |
| GET | `/api/leaderboard` | optional | `?scope=global\|squad&code=&limit=1..50`; weekly ranking with `is_you` when a token is sent |
| GET | `/share/{playerId}` | — | public server-rendered HTML card with OpenGraph/Twitter meta for LinkedIn/X previews; shows `<N>/11 lessons` (`social.TotalLessons = len(KnownLessons) = 11`) |

**`POST /api/feedback` — request**

```json
{
  "contract_version": "1",
  "lesson_id": "classification",
  "step_id": "classification.explain",
  "answer": { "kind": "free_text", "text": "Yes, 26 is above the line, so it's a cold day..." },
  "learner_context": {
    "recent_misconceptions": ["CLS_BOUNDARY_SIDE_FLIPPED"],
    "mastery": { "cls.boundary": 0.5 },
    "attempt_number": 1,
    "hint_used": false
  }
}
```

**`POST /api/feedback` — response 200**

```json
{
  "contract_version": "1",
  "verdict": "partially_correct",
  "feedback_text": "You got the call right, but your reason is backwards: you said 26 is above the line — above the line means hotter, not colder. Hot day, big batch.",
  "detected_misconception": {
    "tag": "CLS_BOUNDARY_SIDE_FLIPPED",
    "confidence": 0.9,
    "evidence_quote": "26 is above the line"
  },
  "next_step": { "action": "remediate", "step_id": "classification.repair", "reason": "Boundary side flipped" },
  "confidence": 0.9,
  "source": "live",
  "provider": "nexus",
  "model": "auto",
  "latency_ms": 812,
  "degraded": false
}
```

Invariants: `verdict` ∈ `{correct, partially_correct, incorrect, unclear}`; `next_step.action` ∈ `{continue, retry, remediate, challenge}`; `detected_misconception.tag` ∈ the step's taxonomy ∪ `other`; `next_step.step_id` is validated against the lesson graph server-side (an invented id is nulled and the action downgraded to `retry`); `feedback_text` ≤ 55 words; `source` truthfully names which rung answered. Only `answer.kind: "free_text"` is accepted; `Content-Type` must be `application/json` (else 415).

Error envelope: `{ "error": { "code": "...", "message": "...", "request_id": "..." } }` with codes `invalid_request` (400), `exercise_not_found` (404), `payload_too_large` (413), `rate_limited` (429 + `Retry-After`), `provider_error` (502), `timeout` (504), `internal` (500).

#### Middleware chain (outer → inner)

`RequestID → RealIP → Recover → Log → Timeout → CORS → OriginCheck → RateLimit → MaxBytes(64 KiB)`

Server hardening: `ReadHeaderTimeout 5s`, `ReadTimeout 10s`, `WriteTimeout 30s`, `IdleTimeout 60s`, graceful shutdown on SIGINT/SIGTERM.

#### Static embedding

`//go:embed all:dist` in `server/internal/web`. Vite writes its build to `server/internal/web/dist/`. Hashed `/assets/*` are `immutable`; `index.html`, `sw.js`, `manifest.webmanifest`, `content/*` are `no-cache`. MIME type for `.webmanifest` registered explicitly.

### 3.5 Provider chain (the adaptive-feedback engine)

```go
type Explainer interface {
    Name() string
    Evaluate(ctx context.Context, req EvaluateRequest) (EvaluateResult, error)
}
```

Adapters all implement `Explainer`:

| Adapter | Endpoint / key | Model | Notes |
|---|---|---|---|
| `nexus` | `https://api.fireworks.ai/inference/v1` · `NEXUS_API_KEY` (Nexus-scoped) | `auto` (only) | primary when only the Nexus Pass key exists |
| `fireworks` | same endpoint · `FIREWORKS_API_KEY` (platform) | explicit open model, e.g. `glm-latest` | primary if a platform key + credits exist |
| `freealt` | any OpenAI-compatible free tier (Gemini/Groq/Cerebras/OpenRouter) | config | same `LLMExplainer` code, different config — **candidates, limits unverified**; also wired as the secondary live rung when fully configured and not primary |
| `ollama` | `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434/v1`) · no API key | `OLLAMA_MODEL` (default `llama3.2`) | local OpenAI-compatible Ollama; **only used when `PROVIDER=ollama`** (never auto-selected) |
| `cache` | embedded `content/cache_seed.json` + runtime write-through | — | exact key hit, < 5 ms |
| `stub` | none | — | deterministic rubric template, always succeeds, `degraded: true` |

**Provider auto-selection (`PROVIDER=auto`, the default):** resolved once at config load (`server/internal/config/config.go` `resolveAuto`), in order: `NEXUS_API_KEY` → `nexus` (model forced to `auto`); `FIREWORKS_API_KEY` → `fireworks` (`FIREWORKS_MODEL`, default `auto`); `FREEALT_BASE_URL` + `FREEALT_API_KEY` + `FREEALT_MODEL` → `freealt`; otherwise `stub`. Ollama is never auto-selected because it needs no key. `PROVIDER=stub` forces offline mode even when keys are present. `/api/config` reports `provider_requested` (e.g. `auto`) separately from the resolved `provider`, and `features.coach_live` is `true` only when a live rung is configured **and** no circuit breaker is open — the client uses it to show "quick-take mode" honestly before the first Coach call.

**Fallback ladder**

| Rung | Source | What happens | Budget | `degraded` |
|---|---|---|---|---|
| L0 | `cache` | exact cache-key hit (seed + runtime) | < 5 ms | false |
| L1 | `live` primary | Nexus `auto` or platform model; 1 retry on retryable; 1 repair turn on bad JSON | 4.5 s | false |
| L2 | `live` secondary | free-tier adapter, same code path | 3.5 s | false |
| L3 | `cache_fallback` | local keyword rules → archetype cache entry per misconception tag | < 5 ms | true |
| L4 | `stub` | template quoting the learner's words | < 1 ms | true |

Reliability details: per-adapter timeout, total request budget 6 s (client aborts at 10 s); retry only on timeout/429/5xx/network (never on auth/4xx); circuit breaker (open after 5 consecutive failures, 30 s half-open probe); global daily live-call cap (default 1500) + per-IP buckets + 4-slot concurrency semaphore; **server-side prompt construction** from the content manifest so the endpoint is not a general LLM proxy; `next_step.step_id` validated against the lesson graph.

**Cache key**

```
fb_ + sha256(canonicalJSON({
  prompt_version, lesson_id, step_id,
  answer_kind, answer_norm,             // NFKC, lowercase, trim, collapse ws
  context_digest                         // top-3 misconception tags + bucketed mastery + attempt + hint
}))[:24]
```

Provider/model are excluded from the key (feedback quality is what matters; provenance is stored in the value). Any prompt edit bumps `prompt_version` and invalidates the cache automatically. The demo script's inputs are pre-warmed into `content/cache_seed.json` (`make seed-cache`), and a test asserts every demo-script input is a cache hit with `PROVIDER=stub`.

**Prompt structure** (fixed order): ROLE → STEP (question, concept) → EXPECTED ANSWER + required components → RUBRIC with boundary rulings → MISCONCEPTION TAXONOMY (closed list for that step + `other`) → LEARNER CONTEXT (recent tags, mastery bucket, attempt, hint) → LEARNER ANSWER in delimiters marked untrusted data → OUTPUT CONTRACT (JSON object, enums) → STYLE (≤ 55 words, second person, quote the learner's own words ≤ 8 words, name the specific error, one nudge, no markdown/emojis). Temperature 0.2, `max_tokens` 1024 (generous ceiling — never truncate a generation; every `finish_reason=length` is logged and counted), `response_format: json_object` (dropped automatically if a provider rejects it).

### 3.6 Data model (client-side, no server DB)

```ts
interface AttemptRecord {
  id: string; learnerId: string;           // random uuid in IndexedDB — no auth
  lessonId: LessonId; stepId: string; conceptIds: ConceptId[];
  attemptNumber: number;
  answer: AnswerPayload;                    // normalized
  outcome: 'correct' | 'partial' | 'incorrect';
  score: number;                            // 0..1
  misconceptionTags: MisconceptionTag[];    // union of local rules + LLM tags (enum-filtered)
  hintsUsed: number; latencyMs: number;
  evaluator: 'local' | 'llm' | 'fallback';
  contentHash: string; at: number;
}
```

**Mastery** is a pure, explainable function: `stepScore = max(attemptScore)` over a step's attempts (correct 1.0 minus small hint/retry penalties, partial 0.5, incorrect 0); `conceptMastery = mean(stepScore)` over all steps tagged with the concept (unattempted = 0). Bands: `< 0.5` Shaky · `0.5–0.8` Getting it · `≥ 0.8` Solid. It drives (1) one repair step after a lesson if a concept is < 0.6, (2) unlocking the next lesson (based on attempts, never mastery), (3) the hint chosen after a retry, (4) the learner context sent to the LLM.

**Server-side persistence:** none for lessons. The feedback cache is in-memory (bounded TTL+LRU, seeded at startup from the embedded file). A managed Postgres is a later option behind an interface, only if cross-device sync is ever needed. Optional multiplayer state uses a single JSON file — see §3.7.

### 3.7 Social / multiplayer (optional, opt-in)

`server/internal/social` is a self-contained service behind one `sync.Mutex`; `httpapi/social.go` exposes it over HTTP. No PII is collected — a player is a display handle plus `sha256(token)`; there is no email, password or external auth.

- **Service** (`social.go`): `Player`, `Squad`, weekly points, badges computed from real progress, ISO-week rollover at Monday 00:00 UTC (`WeekStart`/`WeekLabel`), streak from UTC activity days. Points are fixed server-side rules: `lesson_complete` +10, `stretch_solved` +5, `explain_correct` +3, `daily_active` +1, deduplicated by `kind|ref` (once-ever per lesson / once per UTC day). `Now func() time.Time` is injectable for tests.
- **Store** (`store.go`): `Store` interface with two implementations. `FileStore` persists the whole snapshot to `DATA_DIR/social.json`; every save writes a temp file in the same directory, `fsync`s, closes and atomically renames over the target (mode `0600`). `MemoryStore` is used when `DATA_DIR` is empty. `DATA_DIR` defaults to `var/data`; the literal values `memory`, `none`, `-`, `:memory:` — or an explicitly empty `DATA_DIR` env var (checked in `main.go` via `os.LookupEnv`) — select the in-memory store.
- **Security**: tokens are 32 random bytes (64 hex chars) returned once on profile creation; the server stores only `sha256(token)` and compares in constant time. Bearer auth on all "me" routes. Social write routes have their own per-IP token bucket (`SOCIAL_RATE_LIMIT_PER_MIN`/`SOCIAL_RATE_LIMIT_BURST`, default 10/min, burst 10 — separate from the feedback limiter), `OriginCheck`, a 16 KiB body cap, and `social_requests_total{route,status}` metrics. `/share/{playerId}` is rendered with `html/template` auto-escaping and never includes a token or secret.
- **Share cards**: `GET /share/{playerId}` is public HTML (not SPA fallback) with `og:title`, `og:description` (`<N>/11 lessons · <P> points this week. <tagline>` — `TotalLessons` = `len(KnownLessons)` = 11, including `rag`), `og:url` (`PUBLIC_BASE_URL/share/<playerId>`), `og:type=profile` and Twitter tags; the card body shows `<lessons>/11 lessons`. `KnownLessons` is `SpineLessons` (5) + `DeepLessons` (6: backprop, embeddings, attention, convolution, diffusion, **rag**); `spine_complete` / `stretch_master` badges are still computed over the original five. `PUBLIC_BASE_URL` must be the public HTTPS origin for LinkedIn/X previews to resolve; the client builds `https://www.linkedin.com/sharing/share-offsite/?url=<encoded share URL>` and also offers `navigator.share` / copy fallback. Unknown ids get an HTML 404 card.
- **Persistence caveat**: the JSON file is single-instance and lives on local disk. `fly.toml` declares no Fly volume, so on Fly.io multiplayer state is **ephemeral across deploys/restarts** unless a volume is attached and `DATA_DIR` points at its mount path.
- **Client** (`web/src/social.ts`, `socialStore.ts`): typed `/api` client (8 s timeout), pure helpers (handle/invite-code validation, share URLs, countdown, badges) and a `SocialController` that keeps the profile + a pending-event queue in IndexedDB `meta` key `social` and flushes events sequentially when online. Screens: `ProfileSheet`, `SquadSheet`, `JoinScreen` (`#/join/<CODE>`), `LeaderboardScreen` (`#/leaderboard`), `SocialShare`, `Badges`, `SocialCard` on the Lesson Map. Sharing is offered on Lesson Complete, Journey Complete and the profile sheet.

---

## 4. Configuration and secrets

All via env vars, validated at startup (fail fast, print variable *names* only). Committed `.env.example` lists every var with empty/demo values. `.gitignore`: `.env*` (except `.env.example`), `node_modules`, `dist`, `bin`, keys.

| Var | Default | Notes |
|---|---|---|
| `ENV` | `dev` | `dev` \| `prod` |
| `PORT` | `8080` | |
| `PROVIDER` | `auto` | `auto` \| `stub` \| `nexus` \| `fireworks` \| `freealt` \| `ollama`; `auto` resolves to nexus → fireworks → freealt → stub |
| `NEXUS_API_KEY` | — | Nexus-scoped key; used with model `auto` only |
| `FIREWORKS_API_KEY` | — | Fireworks platform key (if credits exist) |
| `FIREWORKS_BASE_URL` | `https://api.fireworks.ai/inference/v1` | US accounts: `us.api.fireworks.ai` |
| `FIREWORKS_MODEL` | `auto` under `auto`/`nexus`; required for `PROVIDER=fireworks` | never hardcoded in source |
| `FREEALT_BASE_URL` / `FREEALT_API_KEY` / `FREEALT_MODEL` | — | free-tier OpenAI-compatible fallback (primary under `auto` if all three set; secondary otherwise) |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | `http://127.0.0.1:11434/v1` / `llama3.2` | local Ollama, only when `PROVIDER=ollama` (no API key; raise `PRIMARY_TIMEOUT`/`LIVE_BUDGET` for slow local models) |
| `ALLOWED_ORIGINS`, `ENFORCE_ORIGIN` | dev localhost; prod same-origin | |
| `TRUST_PROXY` | `false` (prod `true`) | client IP from `X-Forwarded-For` |
| `REQUEST_TIMEOUT` / `UPSTREAM_TIMEOUT` | `25s` / `20s` | |
| `RATE_LIMIT_PER_MIN` / `RATE_LIMIT_BURST` | `10` / `5` | per IP token bucket |
| `UPSTREAM_PER_IP_PER_DAY` | `60` | cache misses only |
| `GLOBAL_DAILY_UPSTREAM_CAP` | `500` | hard cost ceiling |
| `MAX_CONCURRENT_UPSTREAM` | `4` | |
| `CACHE_MAX_ENTRIES` / `CACHE_TTL` | `5000` / `24h` | |
| `FALLBACK_TO_STUB` | `true` | |
| `LOG_LEVEL` / `LOG_FORMAT` | `info` / `json` prod, `text` dev | |
| `METRICS_TOKEN` | — | protects `/api/metrics` if set |
| `SOCIAL_ENABLED` | `true` | enables players/squads/leaderboard/share routes; `false` → 503 `social_disabled` |
| `DATA_DIR` | `var/data` | social snapshot dir (`social.json`); `memory`/`none`/`-`/`:memory:` or empty = in-memory |
| `PUBLIC_BASE_URL` | `http://localhost:8080` | public origin used in share-card `og:url`; set to the deployed HTTPS URL |
| `SOCIAL_RATE_LIMIT_PER_MIN` / `SOCIAL_RATE_LIMIT_BURST` | `10` / `10` | per-IP bucket for social write endpoints (optional; separate from feedback limits) |

**Never committed:** provider keys, `METRICS_TOKEN`, `.env`. The Vite bundle contains only `VITE_API_BASE_URL` (empty = same-origin). CI never receives a key — all tests run `PROVIDER=stub`. Before the repo is flipped public: `git log -p --all | grep -E 'fw_|FIREWORKS_API_KEY=.+'` and rotate the key first if anything is found.

---

## 5. Deployment

**Decision: Fly.io — one 256 MB `shared-cpu-1x` machine, always on.**

| Option | Always-on | Cost | Why / why not |
|---|---|---|---|
| **Fly.io** | Yes (`min_machines_running = 1`, `auto_stop_machines = "off"`) | ~$2–3/mo inside the Free plan's $5/mo usage allowance (card required) — *per Fly pricing docs, verified this session* | **Chosen**: no cold start, `fly secrets set` for the key, automatic HTTPS on `*.fly.dev`, single Docker image |
| Render free | No — spins down after 15 min, ~1 min cold start | $0 | Judge opening the link waits a minute; documented fallback only |
| Railway | Free sleeps; Hobby $5/mo always-on | $5/mo | Same money as Fly, no advantage |
| VPS | Yes | ~€4–5/mo + ops | We'd own Caddy/systemd/firewall — wrong trade for 5 days |

Multi-stage `Dockerfile`: `node:22-alpine` builds `web/` → `golang:1.24-alpine` builds `server/` with `CGO_ENABLED=0` → distroless nonroot runs the binary on port 8080. `fly.toml` sets `force_https`, a 15 s health check on `/api/healthz`, and the prod env. Deploy is `make deploy` (`fly deploy --remote-only`) from a laptop; CI does not deploy.

**Android wrapper (optional, `android/`)**: a minimal Java 17 `Activity` + `WebView` shell (`ai.teamagi.app`, minSdk 26, target/compileSdk 35, no AndroidX/Kotlin) that loads `http://127.0.0.1:8080/` — the Go server's real output; no web assets are bundled in the APK. The phone reaches the computer's server via `adb reverse tcp:8080 tcp:8080` (USB or wireless debugging). `.github/workflows/android.yml` (manual `workflow_dispatch` or pushes touching `android/**`) builds `assembleDebug` on `ubuntu-latest` with JDK 17 + Android SDK 35 and uploads artifact **`teamagi-debug-apk`** (`app-debug.apk`, 14-day retention). Not part of the Fly deploy; the PWA remains the primary target. See [`../android/README.md`](../android/README.md).

---

## 6. Observability

- **Logs:** `log/slog` JSON to stdout (Fly streams it; `fly logs`). One line per request: method, route pattern, status, duration, hashed IP, provider, cached, degraded, upstream_ms, error_code. One line per upstream call: provider, model, latency, tokens, outcome, err_kind. **Never** the API key, headers, full prompt, or answer text at INFO (`answer_sha256[:12]` and `answer_len` only).
- **Request IDs:** accepted if well-formed, else generated; returned in `X-Request-Id` and every error body.
- **Metrics:** `/api/metrics` — `requests_total`, `feedback_total{outcome=cache_hit|upstream_ok|degraded_stub|error}`, `upstream_errors_total{provider,kind}`, latency histograms, `rate_limited_total`, `budget_exhausted_total`, `cache_entries`, `inflight_upstream`.
- **Health view:** `curl /api/readyz` → provider, degraded_mode, cache entries, version, uptime. That is the whole "is the demo healthy?" story.
- **Uptime:** Fly's own check (every 15 s on `/api/healthz`, `fly.toml`) restarts an unhealthy machine. *(As built: no separate GitHub Actions uptime workflow — `.github/workflows/` has `ci.yml` and `android.yml`.)*

---

## 7. Repo layout

```
TeamAGI/
├── README.md                 judge-facing: pitch, 3-command run, links
├── LICENSE (MIT)
├── Makefile                  single entry point
├── .gitignore  .env.example  .nvmrc
├── Dockerfile  fly.toml
├── web/                      Vite + React + TS PWA (see §3.1); lesson content in web/src/content.ts
├── server/                   Go module (see §3.4); embedded manifest + cache_seed.json in server/internal/content/
├── android/                  minimal Java WebView wrapper (ai.teamagi.app) → android/README.md
├── content/                  empty placeholder — content lives in web/src/content.ts (see §3.3)
├── docs/
│   ├── ARCHITECTURE.md       this file
│   ├── PRODUCT.md            features, user flow, 4-track curriculum
│   ├── ROADMAP.md            built vs future platform ideas
│   ├── MULTIPLAYER.md        players, squads, leaderboard, share cards contract
│   ├── DEMO_SCRIPT.md        3-minute human-recorded demo script
│   ├── SUBMISSION.md         one-page submission checklist
│   ├── COMPLIANCE.md         rules checklist + judging matrix
│   └── architecture.html     visual one-pager
├── android/README.md         Android wrapper: CI APK, wireless debugging, adb reverse, troubleshooting
├── scripts/                  smoke.sh · seed-cache.sh · check-secrets.sh
└── .github/workflows/        ci.yml · android.yml (debug APK → artifact teamagi-debug-apk)
```

**Makefile targets:** `make setup` · `make dev` (stub provider on :8080) · `make dev-web` · `make build` · `make test` · `make lint` · `make smoke` · `make check-secrets` · `make seed-cache` · `make deploy`.

**CI (`ci.yml`):** web job (`npm ci`, `tsc --noEmit`, `npm run build`, vitest) · server job (`go build`, `go vet`, `go test -race`, `govulncheck`) · secrets job (`check-secrets.sh`). No secrets in CI.

**Android CI (`android.yml`):** `workflow_dispatch` + path-filtered pushes (`android/**`, the workflow itself); JDK 17 (temurin) + Android SDK (`platform-tools`, `platforms;android-35`, `build-tools;35.0.0`); `./gradlew --no-daemon assembleDebug`; uploads `android/app/build/outputs/apk/debug/app-debug.apk` as artifact `teamagi-debug-apk` (14 days).

---

## 8. Reproducibility for judges

```bash
git clone https://github.com/ADITHYAG73/TeamAGI.git && cd TeamAGI
make dev          # installs deps, builds web, runs the server with the stub provider on :8080
open http://localhost:8080
```

Prerequisites: Go ≥ 1.24, Node ≥ 22, `make`, macOS/Linux (Windows: WSL). Running with a live model: `cp .env.example .env`, leave `PROVIDER=auto` (the default) and set `NEXUS_API_KEY` (or `FIREWORKS_API_KEY` / `FREEALT_*`, or `PROVIDER=ollama`), `make dev`. README covers: 3-command run, live-model setup, what it does, architecture link, API reference, layout, tests/CI, deployment, known limitations, Nexus-usage proof, AI-assistance disclosure, license.

---

## 9. Decisions (ADR summary)

| # | Decision | Rationale |
|---|---|---|
| 1 | Mobile-first PWA, not native | one codebase, instant iteration, phone screen-record demo; no native reward in rubric |
| 2 | React + Vite + TypeScript | static SPA that embeds in Go; system fonts; tiny budget |
| 3 | Go single binary, stdlib `net/http` | senior reviewer is fluent in Go; zero routing dependency; `go:embed` serves PWA + API |
| 4 | No database | progress is per-device in IndexedDB; server cache in memory; Postgres only if cross-device sync is needed later |
| 5 | Provider behind `Explainer` with 5-rung fallback ladder | key availability uncertain; model must never block the demo |
| 6 | Deterministic correctness, LLM adds misconception + prose | reliable grading, honest adaptive value, robust demo |
| 7 | Server-side prompt construction from embedded content | public endpoint cannot become an LLM proxy; cost control |
| 8 | Non-streaming JSON feedback | structured output must validate as a whole; ~55 words means TTFT ≈ total; skeleton masks the wait |
| 9 | Fly.io single machine | always-on, HTTPS, cheap, one command deploy |
| 10 | `make dev` runs stub by default | judge reproduces with no key; CI never needs secrets |

---

## 10. Top risks

| Risk | Mitigation |
|---|---|
| No usable runtime key / provider outage during judging | provider interface + free-tier adapters + local Ollama adapter (`PROVIDER=ollama`) + pre-warmed cache + stub; "Saved" vs "Live" shown honestly; with no key, `/api/config` reports `coach_live: false` and the UI shows Quick take |
| Public link + server-side key abused for cost | server-built prompts from manifest, 64 KiB body cap, per-IP + daily caps, concurrency semaphore, circuit breaker, account spend limit, secret scan before public |
| Content authoring is the real bottleneck | schema frozen end of day 1; author L1 + L2 (the demo path) first, then L4/L5; 3-lesson cut ladder in PRODUCT.md |
| Repo still private / secret in history at deadline | day-4 fresh-clone dry run by the second human; secret scan; flip public before submitting; tag the submitted commit |

---

*Verified vs assumed: Fireworks API facts and Fly.io pricing were checked against official docs on 2026-12-15. Free-tier provider limits, exact model ids for a platform key, and whether the Nexus-scoped key is acceptable for demo runtime inference are open and marked as such.*

---

## 11. As built (2026-12-16)

Verified against the implemented code. Where this section and the design above disagree, the implementation is what exists.

| Area | Design said | As built | Where |
|---|---|---|---|
| **Content storage** | Typed data + JSON at repo root, zod-validated at dev import/CI | TypeScript data in `web/src/content.ts` + `web/src/types.ts`, validated by vitest tests; server keeps `server/internal/content/manifest.json`, validated by Go tests. **No zod**; root `content/` is empty | `web/src/content.ts`, `web/src/types.ts`, `web/src/*.test.ts`, `server/internal/content/content_test.go` |
| **L4 training loss** | Gradient descent on log loss | Gradient descent on **mean squared error** of `cups ≈ w·x + b` with `x = (temp − 25)/5` (temperature centred and scaled so the bowl is round). Learning rate 2.0 exceeds the divergence threshold (loss > 100,000) on the 3rd step; 0.3 converges to loss 12.3 in 10 steps | `web/src/math.ts` `trainLoss` / `trainGrad` / `gdStep` |
| **Repair steps** | A separate single-step repair shown after a lesson when mastery < 0.6 | **No separate repair step in the player.** The server manifest keeps `*.repair` ids as the `remediation_step` the Coach may name, but the client renders 4 steps per lesson (Hook, Explore, Check/Explain, Code). On a non-correct Check/Explain the **"Review this idea"** button returns to that lesson's **Explore** step (`GOTO stepIndex 1`); the Lesson complete sheet offers **"Review: <concept>"** (also → Explore) when a concept's mastery < 0.6 | `web/src/LessonPlayer.tsx`, `server/internal/content/manifest.json` |
| **Next-step card** | Continue · Review this idea · Try a harder one | Only **"Review this idea"** exists, and only on a non-correct answer to the 3rd step (or when the Coach returns `action: "remediate"`). **"Try a harder one" is not built.** Continue/Try again live in the bottom action bar and Continue is never blocked | `web/src/LessonPlayer.tsx` |
| **Scrolling** | One step per screen, never scrolls | `.player` is `min-height: 100dvh` with a sticky action bar, so most steps fit one screen but **some Explore steps and feedback cards scroll on short screens** | `web/src/styles.css` `.player`, `.action-bar` |
| **L2 new-day dot** | "the '?' dot, just above your line" | The new day is 26 °C at $2.50 (`DAY_11`), which **coincides with day 6** (26 °C, $2.50, sold out). In the Explore canvas the "?" dot sits on day 6; in Explain it is labelled `day 11 · N%` | `web/src/content.ts` `DAY_11`, `web/src/plots.tsx` |
| **L5 Explain bars** | Generated from the tiny LM | The Explain visual uses the server's illustrative bars: **sold 45% · ran 20% · other words 35%** for "It was hot, so we". The Explore step uses the deterministic `tinyLm` built from the ten sentences | `web/src/content.ts` `question_bars`, `server/internal/content/manifest.json` |
| **Server generation settings** | `max_tokens` generous ceiling | `max_tokens: 1024`, `temperature: 0.2`; `finish_reason=length` is logged and counted; `feedback_text` hard-capped at 55 words | `server/internal/provider/openaicompat.go` |
| **Contract enums** | verdict / action enums | `verdict` ∈ `{correct, partially_correct, incorrect, unclear}`; `next_step.action` ∈ `{continue, retry, remediate, challenge}`; the client parser also tolerates older aliases (`partial`, `advance`, `review`, `harder`); server `source` ∈ `{live, cache, cache_fallback, stub}`, client adds `local_fallback` for the offline/error path | `server/internal/content/content.go`, `web/src/api.ts`, `web/src/types.ts` |
| **Offline Coach copy** | "Coach is taking a break. Here's the quick take:" on error/offline | Offline (airplane mode / `navigator.onLine === false`) shows **"Offline — here's the quick take:"** with a disabled **"Coach needs a connection"** button; on reconnect it becomes **"Coach is back — get feedback"**. **"Coach is taking a break. Here's the quick take:"** + **"Try Coach again"** appears on timeout / server error / rate limit | `web/src/LessonPlayer.tsx` `CoachCard`, `web/src/App.tsx` |
| **Backend layout** | Separate `feedback/` service package | No `feedback/` package — `httpapi/handlers.go` validates and calls `chain.EvaluateTrace` directly; provider package is `provider.go · chain.go · openaicompat.go · build.go · prompt.go · parse.go · rules.go · cache.go · stub.go · breaker.go` | `server/internal/httpapi/handlers.go` |
| **Repo layout** | `web/src/{content,runtime,primitives,viz,screens}` | Flat `web/src/` files + `web/src/screens/` (see §3.1); `.github/workflows/ci.yml` + `android.yml`; `android/` WebView wrapper | `web/src/`, `.github/workflows/`, `android/` |
| **Service worker** | static cache-first shell | `vite.config.ts` stamps a content-hashed `BUILD_ID` and the exact hashed asset list into `dist/sw.js` at build time; page loads are served from the worker's own cache (no background overwrite), `/sw.js` is always network, `addAll` is all-or-nothing. Verified in Chrome: offline reload renders, and a new build shows "Update ready" → Refresh | `web/vite.config.ts`, `web/public/sw.js`, `web/src/swManifest.ts` |
| **`make dev` and `.env`** | `make dev` forces `PROVIDER=stub` | `make dev` builds then runs the binary and lets config decide: default is stub, and a `PROVIDER=nexus` set in `.env` now takes effect. `make build`/`test`/`lint` install web deps automatically on a fresh clone | `Makefile` |
| **Multiplayer** | Contract in `MULTIPLAYER.md`: players, events, squads, leaderboard, share card; `DATA_DIR` empty = in-memory | **Built** in `server/internal/social` + `httpapi/social.go` + `web/src/social*.ts` and screens. `DATA_DIR` defaults to `var/data` (FileStore, atomic temp+fsync+rename, `social.json`); `memory`/`none`/`-`/`:memory:` or an explicitly empty env var select `MemoryStore`. Optional `SOCIAL_RATE_LIMIT_PER_MIN`/`_BURST` (10/10) added. Leaderboard `limit`: non-integer → 400, values clamped to 1..50, absent = 50. Events dedupe by `(kind, ref)` (event_id is validated but not the dedupe key). `LeaderboardEntry` carries no badges field; the UI shows badges for the `is_you` row from the local profile. No Fly volume in `fly.toml`, so state is ephemeral on deploy. `KnownLessons` accepts all eleven lesson ids (`SpineLessons` 5 + `DeepLessons` 6, `rag` included) and `TotalLessons` is 11 — the share card renders `<N>/11 lessons`; `spine_complete` / `stretch_master` badges are still computed over the original five (`SpineLessons`) | `server/internal/social/{social,store}.go`, `server/internal/httpapi/social.go`, `web/src/social.ts`, `web/src/socialStore.ts`, `web/src/screens/{ProfileSheet,SquadSheet,JoinScreen,LeaderboardScreen,SocialShare,Badges,SocialCard}.tsx` |
| **Curriculum (redesign)** | 5 lessons × 3 steps | **4 tracks / 9 units / 11 lessons × 4 steps = 44 steps** (Hook → Explore → Check/Explain → Code) in `web/src/content.ts` (`CONTENT_VERSION = 'tracks-v2'`) + `web/src/tracks.ts`. Lessons: regression, training, classification, neuron (Classical ML); backprop (Deep Learning); next-token, embeddings, attention, **rag** (Language — Retrieval unit, commit `6c99b79`); convolution, diffusion (Vision). Track-aware unlocking: first lesson of each track open, next unlocks on completion. Each lesson has a stretch question; 23 concepts in `CONCEPT_LABELS`. The Go manifest (`server/internal/content/manifest.json`) still holds the original five lessons' steps — including the three Coach Explain steps and their rubrics (`classification.explain`, `training.explain`, `next-token.explain`); the newer lessons' steps are graded locally | `web/src/content.ts`, `web/src/tracks.ts`, `web/src/machine.ts`, `server/internal/content/manifest.json` |
| **Interactive visuals (advanced lessons)** | Worked-example pick-one choices | **Six bespoke SVG visuals** (commit `6c99b79`) rendered for the `Visual` union variants `backprop_chain`, `embed_plane`, `attention_dial`, `conv_window`, `diffusion_grid`, `rag_map`: `BackpropChain` (drag `w`/`η`, forward chain + local derivatives, gradient step, loss curve), `EmbedPlane` (drag vectors, ×2 length, dot/norm/cosine), `AttentionDial` (query/keys/temperature → softmax → value blend), `ConvWindow` (2×2 filter over 3×3 patch → feature map), `DiffusionGrid` (forward noising vs reverse denoising), `RagMap` (preset queries, draggable query, cosine-ranked 5 help-centre chunks, top-k 1–4, context box, cited answer). All math in `advancedMath.ts` is pure and unit-tested, matching the Python code labs; every drag has button/keyboard twins and an accessible `role="img"` summary | `web/src/advancedVisuals.tsx`, `web/src/advancedMath.ts`, `web/src/types.ts`, `web/src/content.ts` |
| **Android wrapper** | Not in the original design (mobile-first PWA only) | **Built** (commit `f226b3f`): `android/` — package `ai.teamagi.app`, minSdk 26, target/compileSdk 35, Java 17, plain `Activity` + `WebView` (no AndroidX/Kotlin), loads `http://127.0.0.1:8080/` (no bundled web assets); JS/DOM storage/media, `window.open` → system browser, back-button history, native "Can't reach TeamAGI" Retry overlay, `VIBRATE` permission, cleartext traffic, edge-to-edge insets, splash `#0b0f14`, adaptive icon. Built by `.github/workflows/android.yml` → artifact `teamagi-debug-apk` (`app-debug.apk`, 14 days). Phone reaches the server via `adb reverse tcp:8080 tcp:8080` (wireless debugging or USB). Debug build only | `android/**`, `.github/workflows/android.yml`, `android/README.md` |
| **Python code lab** | Not in the original design | Every lesson's 4th step is a `CodeInteraction` rendered by `PySandbox`. **Pyodide v314.0.8** loaded lazily on first code-lab mount from `https://cdn.jsdelivr.net/pyodide/v314.0.8/full/` (never in the app bundle), inside a **module Web Worker** started from a Blob URL (`sandbox/workerSource.ts` imports `pyodide.mjs`; `loadPackagesFromImports` pulls pure-Python/wasm packages from the same CDN). Runs are serialised; each test gets a 10 s timeout after which the worker is terminated and respawned on the next run; load timeout 60 s. Tests = learner code + assert snippet in a fresh namespace; failures summarised to one line + source line; "Show solution" after 2 failed runs; Continue unlocks when all tests pass. **The service worker does not cache the CDN**, so first use needs network; failure shows "Python unavailable" + Retry. Code steps never call `/api/feedback` | `web/src/PySandbox.tsx`, `web/src/pyodide.ts`, `web/src/sandbox/*`, `web/src/LessonPlayer.tsx` |
| **Coach provider selection** | One env var switches provider | **`PROVIDER=auto` is the default** (`config.Load` → `resolveAuto`): nexus (`NEXUS_API_KEY`, model `auto`) → fireworks (`FIREWORKS_API_KEY`) → freealt (all three vars) → stub. **Ollama adapter added** (`PROVIDER=ollama`, `OLLAMA_BASE_URL`/`OLLAMA_MODEL`, no Authorization header, never auto-selected). `GET /api/config` exposes `features.live_model` and `features.coach_live` (live rung configured and no breaker open); with no keys, `provider=stub`, `coach_live=false`, and the UI shows the Quick take chip. Covered by `server/internal/httpapi/live_test.go` against a fake OpenAI-compatible server (auto+nexus, explicit nexus, upstream 500 fallback, no-keys stub, ollama) — not exercised against a real provider key | `server/internal/config/config.go`, `server/internal/provider/build.go`, `server/internal/httpapi/handlers.go`, `server/internal/httpapi/live_test.go`, `web/src/api.ts`, `web/src/LessonPlayer.tsx` |
| **Mascot, sound, haptics** | Cut-ladder items | **Built**: `Mascot.tsx` renders Pip (inline SVG, six moods) on Welcome, map header, verdicts, Coach loading, Lesson Complete and Journey Complete. `feedbackFx.ts` synthesises Web Audio tones (correct/wrong/tap/complete) and `navigator.vibrate` haptics (tap/correct/wrong/complete); audio context unlocked on first pointer/key gesture; both preferences persisted in `localStorage` and toggleable in Settings → "Sound & feel" | `web/src/Mascot.tsx`, `web/src/mascot.css`, `web/src/feedbackFx.ts`, `web/src/screens/SettingsSheet.tsx` |
| **Track map & navigation** | Lesson map + Spine Complete | `LessonMap` renders four track cards (icon, progress ring, mastery band, units, lessons with locked/up-next/done states and mastery pills), stat strip (weekly points, streak, lessons done), resume/start card, and the opt-in `SocialCard`; `JourneyComplete` replaces Spine Complete (mastery for all 23 concepts, badges, share, "Keep going" list of all four tracks — no planned cards); `BottomNav` (Learn · Leaderboard · Squad · Profile) is shown on map and leaderboard screens. Welcome copy: "Learn AI by doing it." / "Start learning" | `web/src/screens/LessonMap.tsx`, `web/src/screens/JourneyComplete.tsx`, `web/src/screens/BottomNav.tsx`, `web/src/App.tsx` |
