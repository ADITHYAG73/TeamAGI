# TeamAGI — Product Roadmap

> What ships in the buildathon submission vs. what is honestly planned for later.
> Rule of thumb: nothing appears in the app as playable unless it actually works. Planned tracks are labelled **Planned** and are not clickable.

## Built for the buildathon (Dec 15–20, 2026)

- **The spine** — five interactive lessons on `lemonade-10`: The Line (regression) → The Boundary (classification) → The Neuron → Downhill (training) → Next Token (generation).
- **Interactive canvases** — drag a line, drag a boundary, slide weights, step gradient descent, tap the next token, turn temperature.
- **Adaptive Coach** — on three Explain steps a model reads the learner's words, names the misconception from a closed taxonomy and replies in ≤ 55 words; authored fallback per tag; offline card; honest `Live` / `Saved` / `Quick take` source chips.
- **Deterministic local grading** — instant verdicts on-device (< 100 ms); the model only adds diagnosis and prose.
- **Stretch challenges** — one optional "Try a harder one" question per lesson, graded locally, recorded for mastery only when attempted.
- **Learner model** — explainable mastery bands, misconception tags, resume anywhere, shareable journey summary.
- **Offline-first PWA** — installable, service-worker cached with content-hashed build ids, IndexedDB persistence, no account.
- **Go backend** — one binary, five endpoints, provider chain behind one interface, cache, rate limits, circuit breaker, metrics.

## Planned — not built (see GitHub issue #11)

These are the direction of the product after the buildathon. They are shown in the app's Spine Complete screen under **"What's next on the spine"** as non-interactive "Planned" cards, and they are listed here so the claim is explicit.

### Deep Learning track
- Layers, backpropagation, and training a small network by hand.
- Visual gradient flow, vanishing/exploding gradients, regularisation.
- Same visual language: a neuron is a line; a layer is neurons sharing inputs.

### NLP track
- Embeddings: words as directions; nearest neighbours you can drag.
- Attention: query/key/value as a matching game on a sentence.
- Transformers: stacking attention + feed-forward, next-token prediction at scale.

### Computer Vision track
- Images as numbers; convolution as a sliding lens.
- Filters, pooling, and what a CNN learns layer by layer.
- Diffusion: denoising a picture step by step.

### Platform ideas (unprioritised)
- Optional accounts + cross-device sync (managed Postgres behind an interface) — deliberately absent today.
- Spaced review queue built from misconception tags.
- Class/cohort mode for teachers.
- Live provider cost dashboard for operators.

## How ideas are recorded

- Every build task lives as a GitHub issue on **Project #4 — TeamAGI — Ultra-fast Buildathon** with an `Owner` field (agent or human) and `Status` (Todo / In Progress / Done).
- Decisions and deviations from the design are recorded in [`ARCHITECTURE.md`](./ARCHITECTURE.md) §11 "As built" and [`PRODUCT.md`](./PRODUCT.md).
- Demo and submission steps live in [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) and [`SUBMISSION.md`](./SUBMISSION.md).
