# TeamAGI — Technical Architecture

> **Event:** Fireworks Ultra-fast Buildathon (Dec 14–20, 2026) · **Track:** Indie
> **Deadline:** Mon Dec 21, 07:59 UTC = Sun Dec 20, 11:59 PM PST
> **Product:** a mobile-first PWA that teaches AI/ML through one continuous interactive spine — regression → classification → neuron → training → next-token generation — with per-learner adaptive feedback.
> **Status:** design agreed Dec 15, 2026. Working branch `ag-nexus-hakcathon`.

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
│    ├─ lesson player: 6 interaction primitives, SVG canvas            │
│    ├─ local deterministic evaluator (instant verdict, < 100 ms)      │
│    ├─ IndexedDB: attempts, mastery, session restore, feedback cache  │
│    └─ fetch POST /api/feedback (only on Explain steps, ≤ 3 per run)  │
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
│    1. Cache hit            (embedded seed + runtime write-through)   │
│    2. Live primary         → Fireworks API, model `auto` (Nexus key) │
│    3. Live secondary       → Fireworks platform key / free-tier      │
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
| Offline | whole spine playable offline; only Coach feedback needs the network |

Hard performance budgets (CI-enforced): initial JS ≤ 100 KB gzip, CSS ≤ 15 KB, first load ≤ 250 KB, TTI ≤ 2.5 s on a mid-range phone, CLS ≤ 0.02, tap → verdict ≤ 100 ms, canvas ≤ 8 ms JS per frame.

**Frontend module layout**

```
web/src/
  content/      schema/ (types + zod validators)  datasets/  lessons/  pack.ts
  runtime/      machine/stepMachine.ts        (pure reducer, unit-tested)
                evaluator/localEvaluator.ts   (deterministic checks)
                evaluator/llmEvaluator.ts     (POST /api/feedback, AbortController)
                evaluator/fallbackEvaluator.ts
                learner/mastery.ts            (pure mastery function)
                learner/nextStep.ts           (pure: repair step, unlock, hint choice)
                storage/db.ts  persist.ts
  primitives/   PlotParam · PickOne · TapToPredict · ScrubSteps · TokenReveal · Explain
  viz/          ScatterPlot · ProbabilityBars · TokenStrip · LossSurface · theme.ts
  screens/      Welcome · Map · LessonPlayer · SpineComplete · sheets
```

### 3.2 Lesson runtime

One pure reducer per step: `(StepCtx, StepEvent) → StepCtx`. I/O lives in a thin hook.

```
idle → interacting → submitted → evaluating → feedback → (retry | advance)
```

- `evaluating` runs the **local evaluator synchronously** for every step; only `Explain` steps also call `/api/feedback`.
- `LLM_TIMEOUT` (10 s client abort) or any error lands in `feedback` with fallback content — never an error screen.
- Every transition write-throughs to IndexedDB, so a reload restores step, draft, hints used, attempt number.
- Offline is an orthogonal flag, not a state: it only changes which evaluator answers.

### 3.3 Content — `content/` (data, not code)

Canonical content lives at repo root as typed data + JSON, validated by zod at dev import and in CI. No JSX or functions inside content packs.

- **Dataset `lemonade-10`** — the same 10 lemonade-stand days in every lesson: `day, tempC, price, cups, soldOut`. Day 7 (27 °C, $4.00, 22 cups, not sold out) is the deliberate outlier: the point the regression line misses and the point the boundary must account for with price.
- **Visual language** — one `ScatterPlot` (dots = days), one `ProbabilityBars`, one `TokenStrip`. Temperature = amber, sales/positive = blue, model = ink, error = red, success = green.
- **Five lessons × 3 steps** (Hook → Explore → Check/Explain): see [`PRODUCT.md`](./PRODUCT.md) for the full spine, misconception taxonomy and rubric schema.

### 3.4 Backend — `server/` (Go, single binary)

**Framework: stdlib `net/http` only.** Go ≥ 1.22 `ServeMux` handles method+path patterns. Dependencies kept to one (`godotenv`, dev-only); `log/slog` for logging. Everything else hand-rolled and small.

```
server/
  cmd/server/main.go
  internal/
    config/      typed env config, Validate(), redacted String()
    httpapi/     router · handlers · middleware · errors · static
    feedback/    service (validate → cache → chain → store)
    provider/    provider.go (interface + Chain) · openaicompat.go
                 fireworks.go · nexus.go · freealt.go · cache.go · stub.go
    cache/       in-memory TTL+LRU
    ratelimit/   token bucket per key + global cap + concurrency semaphore
    content/     go:embed of content manifest (step ids, prompts, rubrics)
    obs/         slog logger + atomic metrics counters
    web/         //go:embed all:dist
```

#### API surface (5 endpoints + static)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/healthz` | liveness, always 200 |
| GET | `/api/readyz` | config + provider wired; never calls upstream (no cost) |
| GET | `/api/config` | public client bootstrap: provider name, limits, feature flags, content version |
| POST | `/api/feedback` | the one expensive endpoint — adaptive feedback |
| GET | `/api/metrics` | JSON counters/histograms, no PII (Bearer token if `METRICS_TOKEN` set) |
| GET | `/*` | static PWA from embedded FS; SPA fallback to `index.html`; `/api/*` unknown → 404 JSON |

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
| `freealt` | any OpenAI-compatible free tier (Gemini/Groq/Cerebras/OpenRouter) | config | same `LLMExplainer` code, different config — **candidates, limits unverified** |
| `cache` | embedded `content/cache_seed.json` + runtime write-through | — | exact key hit, < 5 ms |
| `stub` | none | — | deterministic rubric template, always succeeds, `degraded: true` |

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

**Server-side persistence:** none. The feedback cache is in-memory (bounded TTL+LRU, seeded at startup from the embedded file). A managed Postgres is a later option behind an interface, only if cross-device sync is ever needed.

---

## 4. Configuration and secrets

All via env vars, validated at startup (fail fast, print variable *names* only). Committed `.env.example` lists every var with empty/demo values. `.gitignore`: `.env*` (except `.env.example`), `node_modules`, `dist`, `bin`, keys.

| Var | Default | Notes |
|---|---|---|
| `ENV` | `dev` | `dev` \| `prod` |
| `PORT` | `8080` | |
| `PROVIDER` | `stub` | `stub` \| `nexus` \| `fireworks` \| `freealt` |
| `NEXUS_API_KEY` | — | Nexus-scoped key; used with model `auto` only |
| `FIREWORKS_API_KEY` | — | Fireworks platform key (if credits exist) |
| `FIREWORKS_BASE_URL` | `https://api.fireworks.ai/inference/v1` | US accounts: `us.api.fireworks.ai` |
| `FIREWORKS_MODEL` | `auto` (nexus) / explicit (platform) | never hardcoded in source |
| `FREEALT_BASE_URL` / `FREEALT_API_KEY` / `FREEALT_MODEL` | — | free-tier OpenAI-compatible fallback |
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

---

## 6. Observability

- **Logs:** `log/slog` JSON to stdout (Fly streams it; `fly logs`). One line per request: method, route pattern, status, duration, hashed IP, provider, cached, degraded, upstream_ms, error_code. One line per upstream call: provider, model, latency, tokens, outcome, err_kind. **Never** the API key, headers, full prompt, or answer text at INFO (`answer_sha256[:12]` and `answer_len` only).
- **Request IDs:** accepted if well-formed, else generated; returned in `X-Request-Id` and every error body.
- **Metrics:** `/api/metrics` — `requests_total`, `feedback_total{outcome=cache_hit|upstream_ok|degraded_stub|error}`, `upstream_errors_total{provider,kind}`, latency histograms, `rate_limited_total`, `budget_exhausted_total`, `cache_entries`, `inflight_upstream`.
- **Health view:** `curl /api/readyz` → provider, degraded_mode, cache entries, version, uptime. That is the whole "is the demo healthy?" story.
- **Uptime:** GitHub Actions workflow pings `/api/healthz` every 10 min; Fly's own check restarts an unhealthy machine.

---

## 7. Repo layout

```
TeamAGI/
├── README.md                 judge-facing: pitch, 3-command run, links
├── LICENSE (MIT)
├── Makefile                  single entry point
├── .gitignore  .env.example  .nvmrc
├── Dockerfile  fly.toml
├── web/                      Vite + React + TS PWA (see §3.1)
├── server/                   Go module (see §3.4)
├── content/                  canonical lessons + datasets + cache_seed.json
├── docs/
│   ├── ARCHITECTURE.md       this file
│   ├── PRODUCT.md            features, user flow, lesson spine, demo script
│   ├── COMPLIANCE.md         rules checklist + judging matrix
│   └── architecture.html     visual one-pager
├── scripts/                  smoke.sh · seed-cache.sh · check-secrets.sh
└── .github/workflows/        ci.yml · uptime.yml
```

**Makefile targets:** `make setup` · `make dev` (stub provider on :8080) · `make dev-web` · `make build` · `make test` · `make lint` · `make smoke` · `make check-secrets` · `make seed-cache` · `make deploy`.

**CI (`ci.yml`):** web job (`npm ci`, `tsc --noEmit`, `npm run build`, vitest) · server job (`go build`, `go vet`, `go test -race`, `govulncheck`) · secrets job (`check-secrets.sh`). No secrets in CI.

---

## 8. Reproducibility for judges

```bash
git clone https://github.com/ADITHYAG73/TeamAGI.git && cd TeamAGI
make dev          # installs deps, builds web, runs the server with the stub provider on :8080
open http://localhost:8080
```

Prerequisites: Go ≥ 1.24, Node ≥ 22, `make`, macOS/Linux (Windows: WSL). Running with a live model: `cp .env.example .env`, set `PROVIDER` and the matching key, `make dev`. README covers: 3-command run, live-model setup, what it does, architecture link, API reference, layout, adding content, tests/CI, deployment, known limitations, AI-assistance disclosure, license.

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
| No usable runtime key / provider outage during judging | provider interface + free-tier adapters + pre-warmed cache + local Ollama adapter + stub; demo script pre-cached; "Saved" vs "Live" shown honestly |
| Public link + server-side key abused for cost | server-built prompts from manifest, 64 KiB body cap, per-IP + daily caps, concurrency semaphore, circuit breaker, account spend limit, secret scan before public |
| Content authoring is the real bottleneck | schema frozen end of day 1; author L1 + L2 (the demo path) first, then L4/L5; 3-lesson cut ladder in PRODUCT.md |
| Repo still private / secret in history at deadline | day-4 fresh-clone dry run by the second human; secret scan; flip public before submitting; tag the submitted commit |

---

*Verified vs assumed: Fireworks API facts and Fly.io pricing were checked against official docs on 2026-12-15. Free-tier provider limits, exact model ids for a platform key, and whether the Nexus-scoped key is acceptable for demo runtime inference are open and marked as such.*
