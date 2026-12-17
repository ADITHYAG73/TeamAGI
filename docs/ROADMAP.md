# TeamAGI — Product Roadmap

> What ships in the buildathon submission vs. what is honestly future work.
> Rule of thumb: nothing appears in the app as playable unless it actually works.

## Built for the buildathon (Dec 15–20, 2026)

- **Four tracks, nine units, eleven lessons (44 steps)** on `lemonade-10` — every lesson is 4 steps (Hook → Explore → Check/Explain → Code):
  - **Classical ML** — Regression (*The Line*, *Downhill*) and Classification (*The Boundary*, *The Neuron*)
  - **Deep Learning** — Networks (*Backpropagation*)
  - **Generative AI · Language** — Tokens (*Next Token*), Meaning (*Embeddings*), Attention (*Attention*), Retrieval (*Retrieval & RAG* — vector databases)
  - **Generative AI · Vision** — Seeing (*Convolution*), Generating (*Diffusion*)
- **Interactive canvases & worked examples** — drag a line, drag a boundary, slide weights, stack neurons, step gradient descent, tap the next token, turn temperature; dot-product/softmax, cosine-similarity, filter-by-hand and noise-schedule explorations in the later tracks.
- **Six bespoke interactive visuals** (commit `6c99b79`, `web/src/advancedVisuals.tsx` + `advancedMath.ts`) — Backprop chain, Embeddings vector plane, Attention dial, Convolution window, Diffusion grid and the RAG map (drag a query across an embedding-space projection of help-centre chunks, cosine-ranked rows, top-k 1–4, context box and grounded cited answer). Pure unit-tested math matching the code labs; every drag has a button/keyboard twin.
- **Python code lab in every lesson** — pseudocode, starter function, real tests run in-browser with Pyodide (v314.0.8, lazy-loaded from CDN into a dedicated Web Worker with a per-test timeout), solution after two failed runs; `mean_squared_error`, `sigmoid` + `accuracy`, `neuron_predict`, `gradient_descent_step`, `softmax_temperature`, `linear_grad`, `cosine_similarity`, `attention_weights`, `convolve2d`, `forward_noise`, `retrieve` (top-k retrieval by cosine similarity).
- **Adaptive Coach** — on three Explain steps (The Boundary, Downhill, Next Token) a model reads the learner's words, names the misconception from a closed taxonomy and replies in ≤ 55 words; authored fallback per tag; offline card; honest `Live` / `Saved` / `Quick take` source chips. Live when `PROVIDER=auto` resolves to a configured provider (Nexus → Fireworks → FreeAlt) or `PROVIDER=ollama`; stub with no key.
- **Deterministic local grading** — instant verdicts on-device (< 100 ms); the model only adds diagnosis and prose.
- **Stretch challenges** — one optional "Try a harder one" question per lesson, graded locally, recorded for mastery only when attempted.
- **Mascot, sound & haptics** — Pip the SVG mascot (six moods), synthesized Web Audio chimes, `navigator.vibrate` haptics, both toggleable in Settings.
- **Track map, bottom nav & journey** — four track cards with progress rings and units, bottom nav (Learn · Leaderboard · Squad · Profile), resume card, Journey Complete with mastery, badges and share.
- **Learner model** — explainable mastery bands, misconception tags, resume anywhere, shareable journey summary.
- **Offline-first PWA** — installable, service-worker cached with content-hashed build ids, IndexedDB persistence, no account required. (The Python code lab needs the network once to fetch Pyodide from CDN.)
- **Optional multiplayer (opt-in)** — anonymous leaderboard profile (display handle only; no email, no password) with ten progress badges; squads of up to 20 with 6-character invite links (`#/join/<CODE>`); weekly leaderboard (Global + Squad, resets Monday 00:00 UTC, server-awarded points: lesson +10, stretch +5, explain +3, daily +1); LinkedIn/native share via public OpenGraph cards at `/share/<playerId>`. State is a JSON file on disk (ephemeral on Fly without a volume); lessons still work offline and without a profile.
- **Go backend** — one binary, five core endpoints + the social API, provider chain behind one interface (nexus / fireworks / freealt / ollama + cache + archetype + stub), cache, rate limits, circuit breaker, metrics. `KnownLessons` accepts all eleven lesson ids (including `rag`); the share card shows `<N>/11 lessons`.
- **Android WebView wrapper** (commit `f226b3f`, `android/`) — minimal Java 17 `Activity` + `WebView` shell (`ai.teamagi.app`, minSdk 26, no AndroidX/Kotlin) loading the local server at `http://127.0.0.1:8080/` over `adb reverse tcp:8080 tcp:8080` (USB or wireless debugging). Built as a debug APK by GitHub Actions workflow `android.yml` → artifact `teamagi-debug-apk`; native Retry overlay when the server is unreachable. See [`../android/README.md`](../android/README.md).

## Future platform ideas (not built, not shown in the app)

These are direction for the product after the buildathon. None of them appears as playable or clickable content in the app.

- **Optional accounts + cross-device sync** (managed Postgres behind an interface) — anonymous leaderboard profiles exist today, but there is no email/password auth and no cross-device sync.
- **Durable multiplayer storage** (Postgres or a Fly volume) — today's social state is a single JSON file on disk.
- **Spaced review queue** built from misconception tags.
- **Class/cohort mode for teachers** — assign tracks, see aggregate mastery.
- **Live provider cost dashboard for operators.**

## How ideas are recorded

- Every build task lives as a GitHub issue on **Project #4 — TeamAGI — Ultra-fast Buildathon** with an `Owner` field (agent or human) and `Status` (Todo / In Progress / Done).
- Decisions and deviations from the design are recorded in [`ARCHITECTURE.md`](./ARCHITECTURE.md) §11 "As built" and [`PRODUCT.md`](./PRODUCT.md).
- Demo and submission steps live in [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) and [`SUBMISSION.md`](./SUBMISSION.md).
