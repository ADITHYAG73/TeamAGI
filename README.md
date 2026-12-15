# TeamAGI

**Learn machine learning by doing it.** Five interactive lessons on one tiny lemonade-stand dataset — from dragging a line of best fit, to a boundary, a neuron, gradient descent, and predicting the next token — with a Coach that responds to what you actually wrote.

Built for the **Fireworks Ultra-fast Buildathon** (Dec 14–20, 2026), **Indie track**.

<p><img src="docs/screenshots/l2-coach.jpg" alt="Lesson 2 Explain step: Right call, wrong reason — the Coach quotes the learner's own words" width="300"></p>

## Team

| Member | Role |
| --- | --- |
| Aditya G (ADITHYAG73) | Teammate |
| Tushar K (tkanhe) | Teammate |

## Run it in 3 commands

Prerequisites: **Go ≥ 1.24**, **Node ≥ 22**, `make` (macOS/Linux; Windows: WSL).

```bash
git clone https://github.com/ADITHYAG73/TeamAGI.git && cd TeamAGI
make dev
open http://127.0.0.1:8080
```

`make dev` builds the PWA, embeds it into the Go binary, and runs with the **stub provider** — no API key needed, fully offline-capable. The whole five-lesson spine, all interactive canvases, deterministic grading and progress persistence work this way. Only the Coach's personalised wording needs a model.

### Run with a live model

```bash
cp .env.example .env
# set PROVIDER and the matching key(s) in .env:
#   PROVIDER=nexus      NEXUS_API_KEY=...      (Nexus-scoped key; model auto only)
#   PROVIDER=fireworks  FIREWORKS_API_KEY=...  (Fireworks Platform key; explicit model)
#   PROVIDER=freealt    FREEALT_BASE_URL=... FREEALT_API_KEY=... FREEALT_MODEL=...
make dev
```

Keys live only in the server environment. The browser never sees them.

## What it does

- **One continuous spine** — the same 10 days, same colours, same shapes across five lessons:
  1. **The Line** (regression) — drag a line; watch the error fall.
  2. **The Boundary** (classification) — drag the boundary in the (temperature, price) plane; predict a borderline day.
  3. **The Neuron** — reproduce the boundary with three weights and a bias.
  4. **Downhill** (training) — take gradient steps; drag the learning rate until it overshoots.
  5. **Next Token** — tap the next word, see the probability bars, turn the temperature.
- **Adaptive Coach** — on three Explain steps a model reads the learner's own words, names the specific misconception and replies in ≤ 55 words. Every step has an authored fallback keyed to a misconception tag.
- **Instant local verdicts** — correctness is deterministic and on-device (< 100 ms); the model only adds diagnosis and prose.
- **Offline-first PWA** — installable, service-worker cached; progress and mastery live in IndexedDB on the device. No account, no email, no tracking.

## Architecture

```
Phone PWA (React + Vite + TS)  ──POST /api/feedback──►  Go single binary (stdlib net/http, go:embed)
                                                           │
                                                           ▼
                                              Provider chain (one Explainer interface)
                                              1 cache hit → 2 live primary (Nexus auto)
                                              → 3 live secondary → 4 archetype cache → 5 stub
```

- `GET /api/healthz` · `GET /api/readyz` · `GET /api/config` · `POST /api/feedback` · `GET /api/metrics`
- Server builds prompts from its embedded content manifest; the client sends only `lesson_id`, `step_id` and the answer. The endpoint cannot be used as a general LLM proxy.
- No database. In-memory TTL+LRU cache, per-IP token buckets, global daily live-call cap, circuit breaker.

Full detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`docs/PRODUCT.md`](docs/PRODUCT.md) · [`docs/ROADMAP.md`](docs/ROADMAP.md) · [`docs/COMPLIANCE.md`](docs/COMPLIANCE.md) · visual one-pager [`docs/architecture.html`](docs/architecture.html).

## Repo layout

```
web/       React + Vite + TypeScript PWA (content, primitives, runtime, screens)
server/    Go single binary (API, provider chain, cache, rate limit, observability)
content/   canonical content notes
docs/      architecture, product, compliance, visual one-pager
scripts/   smoke.sh · check-secrets.sh · seed-cache.sh
```

## Tests & CI

```bash
make test     # vitest (web) + go test -race (server)
make lint     # tsc --noEmit + go vet
make smoke    # curl the running server's endpoints
make check-secrets
```

CI runs the same targets on every push. All tests run with `PROVIDER=stub`; no secrets in CI.

## Deployment

Single binary on Fly.io (`fly.toml`, 256 MB shared-cpu-1x, always on, HTTPS). `make deploy` runs `fly deploy --remote-only`. Secrets: `fly secrets set NEXUS_API_KEY=...`. Fallback host: Render.

## Known limitations

- Progress is per-device (IndexedDB); there is no cross-device sync and no account system.
- Rate limits are in-memory and reset on deploy.
- The stub/fallback keyword rules are heuristics; the live model path is more nuanced.
- Live-provider behaviour (e.g. whether `auto` accepts `response_format: json_object`) is untested without a key; the adapter drops the field automatically if rejected.
- No gzip on static assets.

## AI assistance & prior work

- **AI coding agents** wrote the implementation under human supervision; the coding agent was connected to Fireworks Nexus (Nexus Auto) for the buildathon. Both teammates reviewed and can explain every module.
- **Prior work:** none — the project was started during the buildathon window (Dec 15, 2026). The `lemonade-10` dataset is synthetic and authored for this project.
- **Third-party libraries:** React, Vite, TypeScript, `idb`, Vitest (web); Go standard library and `github.com/joho/godotenv` (server). See `package.json` / `go.mod`.

## License

MIT
