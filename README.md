# TeamAGI

**Learn machine learning by doing it.** Eleven interactive lessons across four tracks — from dragging a line of best fit to backpropagation, embeddings, attention, retrieval-augmented generation (RAG), convolutions and diffusion — each with a real Python code lab and a Coach that responds to what you actually wrote.

Built for the **Fireworks Ultra-fast Buildathon** (Dec 14–20, 2026), **Indie track**.

<p><img src="docs/screenshots/l2-coach.jpg" alt="The Boundary Explain step: Right call, wrong reason — the Coach quotes the learner's own words" width="300"></p>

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

`make dev` builds the PWA, embeds it into the Go binary, and runs with the default **`PROVIDER=auto`**, which resolves to the **stub provider** when no key is configured — no API key needed, fully offline-capable. All eleven lessons, every interactive canvas, the in-browser Python code labs (after Python loads once from CDN — see Known limitations), deterministic grading and progress persistence work this way. Only the Coach's personalised wording needs a model.

### Run with a live model

```bash
cp .env.example .env
# PROVIDER defaults to auto — it picks the first live provider configured:
#   NEXUS_API_KEY=...                                      -> nexus     (Nexus-scoped key; model "auto" only)
#   FIREWORKS_API_KEY=...                                  -> fireworks (Fireworks Platform key; FIREWORKS_MODEL, default "auto")
#   FREEALT_BASE_URL=... FREEALT_API_KEY=... FREEALT_MODEL=... -> freealt (any OpenAI-compatible endpoint)
#   none of the above                                      -> stub      (authored quick-take feedback, no network)
# Or run a local model (Ollama is never auto-selected):
#   PROVIDER=ollama  OLLAMA_BASE_URL=http://127.0.0.1:11434/v1  OLLAMA_MODEL=llama3.2
make dev
```

`GET /api/config` reports what actually resolved: `provider`, `provider_requested`, `model`, and `features.coach_live` (`true` only when a live provider is configured and its circuit breaker is closed). Keys live only in the server environment. The browser never sees them.

Optional multiplayer env vars (defaults shown): `SOCIAL_ENABLED=true`, `DATA_DIR=var/data` (set `memory` — or an explicit empty value — for in-memory storage), `PUBLIC_BASE_URL=http://localhost:8080` (used for share-card `og:url`), and the optional social write rate limits `SOCIAL_RATE_LIMIT_PER_MIN=10` / `SOCIAL_RATE_LIMIT_BURST=10`. Set `PUBLIC_BASE_URL` to the public HTTPS origin when deployed so LinkedIn/X share previews resolve.

## What it does

- **Four tracks, eleven lessons, nine units** — the same ten-day lemonade-stand dataset (`lemonade-10`) runs through every lesson, so each idea builds on the last. The first lesson of every track is open from the start; the next unlocks when you finish the one before it.
  - **Classical ML** — *Regression* unit: **The Line** (drag a line of best fit), **Downhill** (take gradient steps, watch learning rate 2.0 explode); *Classification* unit: **The Boundary** (drag a boundary in the temperature × price plane), **The Neuron** (three weights and a bias, then stack neurons).
  - **Deep Learning** — *Networks* unit: **Backpropagation** (who gets the blame, the chain rule by hand, why non-linearity matters).
  - **Generative AI · Language** — *Tokens*: **Next Token** (tap the next word, see the bars, turn the temperature); *Meaning*: **Embeddings** (words as vectors, cosine similarity, analogies); *Attention*: **Attention** (queries, keys, values, softmax weights); *Retrieval*: **Retrieval & RAG** (vector databases — embed chunks and a query, rank them by cosine similarity, choose top-k, ground the answer with citations).
  - **Generative AI · Vision** — *Seeing*: **Convolution** (slide a filter over pixels, build a feature map); *Generating*: **Diffusion** (forward noising, reverse denoising, why generation is iterative).
- **Six bespoke interactive visuals** — the Explore step of each advanced lesson is a purpose-built SVG playground, backed by pure, unit-tested math in `web/src/advancedMath.ts` that matches the Python code labs exactly:
  - **Backprop chain** — drag the weight `w` and learning rate `η`, read the forward pass (z → σ(z) → loss) and every local derivative, then take one gradient step and watch the loss curve move.
  - **Embeddings vector plane** — drag vectors and scale their length on a 2-D plane; see the dot product, lengths and cosine similarity recompute live.
  - **Attention dial** — drag the query and keys, turn the temperature, watch dot-product scores pass through softmax into weights that mix the value vectors.
  - **Convolution window** — slide a 2×2 filter over a 3×3 pixel patch, watch the weighted sum build a feature map.
  - **Diffusion grid** — compare forward noising and reverse denoising with a deterministic noise schedule.
  - **RAG map** — drag a query (or press a preset such as “I forgot my login”) across an embedding-space projection of help-centre chunks, see cosine-ranked rows, change top-k (1–4), and watch the context box and grounded, cited answer update. “I forgot my login” ranks “Reset via Settings › Security” #1 (cosine ≈ 0.99) with no shared words.
- **Every lesson has a Python code lab** — each lesson is four steps: **Hook** (one prediction) → **Explore** (the interactive canvas) → **Check / Explain** → **Code**. The code step shows short pseudocode, loads a starter function, and runs the lesson's Python tests in the browser with **Pyodide** inside a dedicated Web Worker. The starter fails until you fill it in; "Show solution" appears after two failed runs; Continue unlocks when every test passes. Each lab's tests are deterministic and local — code steps never call the Coach.
- **Adaptive Coach** — on three Explain steps (The Boundary, Downhill, Next Token) a live model reads the learner's own words, names the specific misconception and replies in ≤ 55 words. With `PROVIDER=auto` and a key (or `PROVIDER=ollama`) this is model-generated; with no key configured the server uses the deterministic stub provider and the UI honestly shows a **Quick take** chip with authored feedback keyed to the misconception tag. Offline or on error the card falls back to the same authored quick take — the lesson still completes. The UI also labels **Live** (model answer) vs **Saved** (cache hit).
- **Instant local verdicts** — correctness is deterministic and on-device (< 100 ms); the model only adds diagnosis and prose.
- **Sensory & UI layer** — **Pip**, a small SVG mascot who reacts to your answers (idle, thinking, happy, oops, celebrate); synthesized **Web Audio** chimes for correct/wrong/tap/complete; **haptics** via `navigator.vibrate` (both toggleable in Settings); a **bottom nav** (Learn · Leaderboard · Squad · Profile); a **track map** with per-track progress rings, units and per-lesson mastery; a **Journey Complete** screen with mastery bars, badges and share; and the opt-in social layer below.
- **Offline-first PWA** — installable, service-worker cached; progress and mastery live in IndexedDB on the device. No account, no email, no tracking. (The Python code lab is the one part that needs a network connection the first time it opens — see Known limitations.)
- **Optional multiplayer (opt-in, no email or password)** — a display handle plus a server-issued secret token kept on the device; the lessons keep working offline and without a profile:
  - **Anonymous leaderboard profile** — pick a handle (3–20 characters) to appear on the weekly leaderboard; edit or delete it any time.
  - **Squads + invite links** — create a squad (up to 20 members) or join with a 6-character code; share a link `…/#/join/<CODE>` that creates a profile and joins in one step.
  - **Weekly leaderboard** — Global and Squad tabs, resets Monday 00:00 UTC. Points are awarded by the server, never trusted from the client: lesson complete +10, stretch solved +5, explain correct +3, daily visit +1 (deduplicated per lesson / per UTC day).
  - **LinkedIn / native share** — a public server-rendered OpenGraph card at `/share/<playerId>` (handle, badges, weekly points), opened from Lesson Complete, Journey Complete and the profile sheet, with native share and copy fallbacks.
  - **Badges** — ten achievements computed from real progress (five lesson badges, journey complete, stretch solver/master, 3-day streak, squad starter).

## Architecture

```
Phone PWA (React + Vite + TS)  ──POST /api/feedback──►  Go single binary (stdlib net/http, go:embed)
  ├─ Android shell (optional) → 127.0.0.1:8080 (adb reverse) │
  ├─ Pyodide Web Worker (code lab, lazy CDN)                 │
  └─ IndexedDB (progress, attempts, feedback cache)          ▼
                                              Provider chain (one Explainer interface)
                                              PROVIDER=auto → nexus → fireworks → freealt → stub
                                              1 cache hit → 2 live primary (nexus auto)
                                              → 3 live secondary → 4 archetype cache → 5 stub
```

- `GET /api/healthz` · `GET /api/readyz` · `GET /api/config` · `POST /api/feedback` · `GET /api/metrics`. `/api/config` returns the resolved `provider`, `provider_requested`, `model` and `features` (`coach`, `live_model`, `coach_live`, `fallback_stub`, `social`) — the client uses `features.coach_live` to say honestly whether the Coach is live or in quick-take mode.
- Social API: `POST /api/players` · `GET|PATCH|DELETE /api/players/me` · `POST /api/players/me/events` · `POST /api/squads` · `POST /api/squads/join` · `POST /api/squads/leave` · `GET /api/squads/me` · `GET /api/leaderboard` · `GET /share/{playerId}` (public HTML share card). "Me" routes take `Authorization: Bearer <token>`; the full contract is in [`docs/MULTIPLAYER.md`](docs/MULTIPLAYER.md).
- Server builds prompts from its embedded content manifest; the client sends only `lesson_id`, `step_id` and the answer. The endpoint cannot be used as a general LLM proxy.
- No database. In-memory TTL+LRU cache, per-IP token buckets, global daily live-call cap, circuit breaker. Optional multiplayer state is one JSON file (`DATA_DIR/social.json`, atomic writes); only the sha256 hash of each player token is stored.

Full detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`docs/PRODUCT.md`](docs/PRODUCT.md) · [`docs/ROADMAP.md`](docs/ROADMAP.md) · [`docs/COMPLIANCE.md`](docs/COMPLIANCE.md) · visual one-pager [`docs/architecture.html`](docs/architecture.html).

## Repo layout

```
web/       React + Vite + TypeScript PWA (content, tracks, primitives, advancedVisuals + advancedMath, PySandbox + Pyodide worker, screens)
server/    Go single binary (API, provider chain, cache, rate limit, observability, social)
android/   minimal Java WebView shell around the PWA (see android/README.md)
content/   empty placeholder — lesson content lives in web/src/content.ts
docs/      architecture, product, compliance, visual one-pager
scripts/   smoke.sh · check-secrets.sh · seed-cache.sh
.github/workflows/  ci.yml (web + server + secrets) · android.yml (debug APK)
```

## Tests & CI

```bash
make test     # vitest (web) + go test -race (server)
make lint     # tsc --noEmit + go vet
make smoke    # curl the running server's endpoints
make check-secrets
```

CI (`ci.yml`) runs the same targets on every push. All tests run with `PROVIDER=stub` (the live Coach path is also tested in `server/internal/httpapi/live_test.go` against a fake OpenAI-compatible server); no secrets in CI. A second workflow, **`android.yml`**, builds the Android debug APK (see below).

## Deployment

Single binary on Fly.io (`fly.toml`, 256 MB shared-cpu-1x, always on, HTTPS). `make deploy` runs `fly deploy --remote-only`. Secrets: `fly secrets set NEXUS_API_KEY=...`. Fallback host: Render.

## Android app

`android/` is a minimal native Android shell (package `ai.teamagi.app`, minSdk 26, Java 17, plain `Activity` + `WebView`, no AndroidX/Kotlin) that loads the real app from `http://127.0.0.1:8080/`. There is no copy of the web app inside the APK — whatever the Go server serves on port 8080 is what the phone shows.

1. **Build the APK in GitHub Actions** — workflow **`android.yml`** runs on `workflow_dispatch` and on pushes that touch `android/**`; it uploads the artifact **`teamagi-debug-apk`** (contains `app-debug.apk`, kept 14 days):
   ```bash
   gh workflow run android.yml --ref ag-nexus-hakcathon
   gh run download <run-id> -n teamagi-debug-apk -D android-dist
   ```
2. **Start the server on the computer** — `make dev` (leave it running; serves `http://127.0.0.1:8080`).
3. **Connect the phone** — pair over **wireless debugging** (same Wi-Fi: `adb pair <ip:port> <code>`, then `adb connect <ip:port>`), or simply use USB debugging.
4. **Tunnel port 8080** — `adb reverse tcp:8080 tcp:8080` (re-run after any adb reconnect; the reverse mapping is lost when adb disconnects).
5. **Install and open** — `adb install -r android-dist/app-debug.apk`, then open **TeamAGI**. If the phone can't reach the server the shell shows a native "Can't reach TeamAGI" overlay with a Retry button.

Full instructions and troubleshooting: [`android/README.md`](android/README.md).

## Known limitations

- **Python code lab loads Pyodide from a CDN** (`cdn.jsdelivr.net/pyodide/v314.0.8/full/`) on first open of a code step — it needs a network connection once. The service worker does not cache the CDN, so an offline device that has never loaded Pyodide sees "Python unavailable" with a Retry button (the pseudocode, starter and solution remain readable; a code step cannot be completed offline until Python has loaded once).
- **Android APK is a debug build** — unsigned for release, built in CI as artifact `teamagi-debug-apk` (14-day retention), no Play Store distribution. The wrapper is a thin WebView around the local server: the phone must reach `http://127.0.0.1:8080` through `adb reverse tcp:8080 tcp:8080` (or USB), the reverse mapping is lost whenever adb disconnects, and the APK contains no offline copy of the app. `android.yml` has not been exercised on a physical device in this repo's CI; see [`android/README.md`](android/README.md) for troubleshooting. Installing over a build signed with a different key fails (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) — uninstall first.
- **Sound and haptics** are best on a real phone. Sounds are synthesized with Web Audio and only start after the first tap/keypress (browser autoplay rules); haptics use `navigator.vibrate`, which iOS Safari does not support.
- Progress is per-device (IndexedDB); there is no cross-device sync and no account system.
- Rate limits are in-memory and reset on deploy.
- The stub/fallback keyword rules are heuristics; the live model path is more nuanced.
- **Live Coach is untested without a key.** The `PROVIDER=auto`/Nexus and `PROVIDER=ollama` paths are covered by Go tests against a local fake OpenAI-compatible server (`server/internal/httpapi/live_test.go`), but this build was not exercised against a real provider key; `auto` acceptance of `response_format: json_object` is still unverified (the adapter drops the field automatically if rejected). With no key the app runs the deterministic stub, which is what `make dev` does.
- No gzip on static assets.
- Multiplayer state is a JSON file on disk (`DATA_DIR/social.json`): on Fly.io it is **ephemeral without a persistent volume** (resets on redeploy) and single-instance only.
- Leaderboard profiles are handle-only with **no auth recovery** — the secret token lives only in this browser; clearing site data loses access to that profile (delete it first to free the handle).
- Leaderboard points are server-awarded and fixed (lesson +10, stretch +5, explain +3, daily +1), deduplicated per lesson / per UTC day; there are no client-supplied scores.
- LinkedIn/X share previews need a public `PUBLIC_BASE_URL` pointing at the deployed server; localhost links will not render a preview card.

## Nexus usage

The buildathon requires proof of Fireworks Nexus use by the coding agents, not just a claim in the README:

- **Coding-agent build activity** — the implementation was written with a coding agent connected to Fireworks Nexus (Nexus Auto, model `auto` via `nexus login` → `nexus claude`), and the session/one real diff is shown in the demo video (Part 02).
- **Per-builder dashboards** — redacted **Analytics + Savings** screenshots from **each builder's** registered Nexus account (Aditya and Tushar) are still required and must be uploaded to the designated private submission channel; see [`docs/SUBMISSION.md`](docs/SUBMISSION.md) and [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) §4.

## AI assistance & prior work

- **AI coding agents** wrote the implementation under human supervision; the coding agent was connected to Fireworks Nexus (Nexus Auto) for the buildathon. Both teammates reviewed and can explain every module.
- **Prior work:** none — the project was started during the buildathon window (Dec 15, 2026). The `lemonade-10` dataset is synthetic and authored for this project.
- **Third-party libraries:** React, Vite, TypeScript, `idb`, Vitest (web); Pyodide v314.0.8 (loaded at runtime from CDN for the code lab, not bundled); Go standard library and `github.com/joho/godotenv` (server). See `package.json` / `go.mod`.

## License

MIT
