# TeamAGI — Product: Features, User Flow, Lessons

> Companion to [`ARCHITECTURE.md`](./ARCHITECTURE.md). This file defines *what* we build and *how it behaves*.
>
> **Status (as built, 2026-12-17, commits `4172f22` → `6c99b79`):** the app is implemented and playable end to end — four tracks, nine units, eleven lessons (including the Retrieval unit with **Retrieval & RAG**), six bespoke interactive visuals, in-browser Python code labs, mascot/sound/haptics, optional multiplayer and an Android WebView wrapper (`f226b3f`). Where this document and the code differ, the code wins — the differences are marked inline as **[As built]** and summarised in [`ARCHITECTURE.md`](./ARCHITECTURE.md) §11.

## 1. One-liner

**TeamAGI is a mobile web app that teaches machine learning by making you do it — eleven lessons across four tracks (Classical ML, Deep Learning, Generative AI · Language, Generative AI · Vision) on one tiny lemonade-stand dataset, each with interactive canvases, a real Python code lab and a Coach that responds to the learner's own answer, not a canned hint.**

Why it is different (the things that must be visible on screen early in the demo):

1. **One dataset, four tracks.** The same 10 days, colours and shapes run through every lesson — the line you drag in The Line *is* the boundary in The Boundary, *is* the neuron in The Neuron, *is* what Downhill trains, and the same predictor idea carries into Next Token, Embeddings, Attention, Retrieval & RAG, Convolution and Diffusion.
2. **Code, not just drag.** Every lesson ends in a **Python code lab**: pseudocode, a starter function, real tests that run in the browser (Pyodide in a Web Worker), and a solution that unlocks after two failed runs. The learner writes `mean_squared_error`, `sigmoid`, `neuron_predict`, `gradient_descent_step`, `softmax_temperature`, `linear_grad`, `cosine_similarity`, `attention_weights`, `convolve2d`, `forward_noise` and `retrieve` (top-k retrieval by cosine similarity).
3. **Adaptive feedback.** On three Explain steps (The Boundary, Downhill, Next Token) a model reads what the learner actually wrote, names the specific misconception (from a closed taxonomy) and replies in ≤ 55 words, quoting the learner's own words. Offline, on error, or with no key configured it degrades to an authored quick take — the lesson still completes.
4. **A learning companion, not a form.** Pip the mascot reacts to answers, soft Web Audio chimes and haptics confirm outcomes, and a track map with a bottom nav keeps progress legible.

Target user: a student or early-career developer who has been told to "learn AI" and has bounced off disconnected tutorials and notebooks.

---

## 2. Features

| # | Feature | What it does | Judging criterion |
|---|---|---|---|
| F1 | **Four-track curriculum** | 4 tracks / 9 units / 11 lessons × 4 steps (44 steps) on one dataset — roughly 15 minutes end to end. The first lesson of every track is open from the start; within a track, lesson N+1 unlocks when lesson N is completed | User value, originality |
| F2 | **Interactive canvases** | Drag a line, drag a boundary, slide weights, scrub neurons, step gradient descent, tap a next token, set temperature, plus pick-one/multi-choice explorations in the later lessons. Six advanced lessons have **bespoke SVG visuals** (see F19) | User value |
| F3 | **Instant local verdict** | Every step graded deterministically on-device in < 100 ms | Technical execution |
| F4 | **Adaptive Coach** | LLM feedback on 3 Explain steps (The Boundary, Downhill, Next Token): quotes the learner's words, names the misconception, suggests a next step. Live when a provider is configured; authored quick take otherwise or offline | User value (40%), differentiator |
| F5 | **Next-step card + stretch** | **[As built]** "Review this idea", shown on a non-correct answer to a lesson's Check/Explain step (or when the Coach recommends `remediate`), returns to that lesson's Explore step. Continue / Try again sit in the bottom action bar and Continue is never blocked. **[As built]** Each of the eleven lessons also has one optional **"Try a harder one"** stretch question, opened from the Lesson Complete sheet, graded locally (never sent to the Coach) and recorded as an AttemptRecord (`<lessonId>.stretch`); it never gates completion | User value |
| F6 | **Offline-first PWA** | Lessons, canvases, grading, progress and resume work offline; installable; progress persists on-device. **[As built]** The Python code lab is the exception: Pyodide is fetched from CDN the first time a code step opens, so that one step needs a connection once | Technical execution (failure handling) |
| F7 | **Honest degradation** | Live → cache → archetype cache → stub ladder; "Live" / "Saved" / "Quick take" chips; `/api/config` reports `features.coach_live` so the UI can say when the Coach is in quick-take mode | Technical execution |
| F8 | **No account** | No sign-up, no email, no login; progress lives in this browser only | User value |
| F9 | **Explainable mastery** | Per-concept mastery bars (23 concepts), mastery bands (Shaky / Getting it / Solid) and open misconception chips | User value |
| F10 | **Resume anywhere** | Every step transition saved; reopen → one-tap resume card on the map | User value |
| F11 | **Journey summary + share** | **[As built]** Journey Complete builds a plain-text journey summary from real progress/attempts and shares it via `navigator.share`, falling back to clipboard copy with a visible "Copied" confirmation. A "Keep going" list shows all four tracks with per-track progress and lets the learner replay any finished lesson or continue the next unlocked one — no placeholder/planned cards | User value |
| F12 | **Anonymous leaderboard profile + badges** | **[As built]** Opt-in profile from a display handle only (3–20 chars; no email, no password). The server returns a one-time secret token stored on the device; lessons work offline and without a profile. Ten badges are computed server-side from real progress (five lesson badges, journey complete, stretch solver/master, 3-day streak, squad starter) and shown in the profile sheet, Lesson Complete and Journey Complete. Edit handle / delete profile from the profile sheet | User value |
| F13 | **Squads + invite links** | **[As built]** Create a squad (2–24 char name, up to 20 members) or join with a 6-character code; one squad per player. The squad sheet shows the code, an invite link `…/#/join/<CODE>`, Copy, native Share and LinkedIn buttons. Opening the invite link (`#/join/<CODE>`) creates a profile if needed and joins in one step. Needs a connection | User value |
| F14 | **Weekly leaderboard** | **[As built]** Global and Squad tabs (`#/leaderboard`) with rank, handle, weekly points, lessons, streak, "you" highlight, and a countdown to Monday 00:00 UTC. Points are server-awarded and fixed: lesson +10, stretch +5, explain correct +3, daily visit +1 (deduplicated per lesson / per UTC day; all eleven lesson ids are accepted). Offline shows the last cached snapshot with a note | User value |
| F15 | **LinkedIn / native share card** | **[As built]** When a profile exists, Lesson Complete, Journey Complete and the profile sheet offer "Share on LinkedIn" (via the public server-rendered OpenGraph card `/share/<playerId>`), native share (`navigator.share`) and copy-link fallback. Without a profile, the button prompts to create one. Tokens never appear in URLs. Previews need a public `PUBLIC_BASE_URL` | User value |
| F16 | **Python code lab** | **[As built]** The fourth step of every lesson. Shows pseudocode, an editable starter, and runs the step's Python tests in-browser via Pyodide (v314.0.8, loaded lazily from CDN into a dedicated module Web Worker, 10 s timeout per test, worker respawned after a timeout). Ctrl/⌘+Enter runs, Tab indents (Esc then Tab leaves). "Show solution" appears after 2 failed runs (or if Python fails to load) with "Copy into editor". Continue unlocks when every test passes; the passed code is recorded as an attempt. Code steps never call the Coach | User value, technical execution |
| F17 | **Mascot, sound & haptics** | **[As built]** Pip, an inline SVG mascot with six moods (`idle`, `happy`, `oops`, `thinking`, `celebrate`, `sleepy`) appears on Welcome, the map, verdicts, the Coach loading skeleton, the Lesson Complete sheet and Journey Complete. Synthesized Web Audio chimes (`playCorrect`, `playWrong`, `playTap`, `playComplete`) and `navigator.vibrate` haptics (`tap`, `correct`, `wrong`, `complete`), both on by default and toggleable under Settings → "Sound & feel"; audio unlocks on the first pointer/key gesture | User value |
| F18 | **Track map & bottom nav** | **[As built]** The home screen is a track map: a greeting header with Pip, a stat strip (points this week, day streak, lessons done), a resume/start card, and four track cards — each with icon, progress ring, mastery band, and its units listing the lessons with locked/up-next/done states and per-lesson mastery pills. A fixed bottom nav (Learn · Leaderboard · Squad · Profile) shows on the map and leaderboard screens | User value |
| F19 | **Six bespoke interactive visuals** | **[As built]** Purpose-built SVG playgrounds in `web/src/advancedVisuals.tsx` over pure, unit-tested math in `web/src/advancedMath.ts` (same numbers as the Python code labs): **Backprop chain** (drag `w` and `η`, read the forward pass and local derivatives, take a gradient step on the loss curve); **Embeddings vector plane** (drag vectors, scale length, watch dot product and cosine); **Attention dial** (drag query/keys, temperature, softmax weights mix values); **Convolution window** (slide a 2×2 filter over a 3×3 patch into a feature map); **Diffusion grid** (forward noising vs reverse denoising); **RAG map** (drag a query or pick a preset, cosine-ranked chunk rows, top-k 1–4, context box and grounded cited answer). Every drag also has buttons/keyboard paths and a live text summary | User value, originality |
| F20 | **Android app wrapper** | **[As built]** Minimal native Android shell in `android/` (package `ai.teamagi.app`, minSdk 26, Java 17, plain `Activity` + `WebView`, no AndroidX/Kotlin) loading the real app from `http://127.0.0.1:8080/`. Built as a debug APK by GitHub Actions workflow `android.yml` → artifact `teamagi-debug-apk`; the phone reaches the computer's server through `adb reverse tcp:8080 tcp:8080` (USB or wireless debugging). Native Retry overlay when unreachable, back-button history, `VIBRATE` permission, edge-to-edge insets. See [`../android/README.md`](../android/README.md) | Technical execution, demo |

Deliberately absent: onboarding carousel, sign-in, email/password auth, chat screen, lesson editor, CMS. (F12–F15 are optional and opt-in — a learner can use all eleven lessons with no profile.)

**Multiplayer as built notes:** the profile lives in IndexedDB `meta` key `social` alongside a queue of pending point events (max 200, flushed in order when online; a transient failure stops the pass and keeps events queued). `daily_active` is queued on boot and on profile creation. The Lesson Map shows either a "Join the weekly leaderboard" opt-in card or the player's weekly standing with Leaderboard / Squad / Profile buttons (also reachable from the bottom nav). Server state is one JSON file on disk (`DATA_DIR/social.json`) — ephemeral on Fly without a volume; handles only, no auth recovery. See [`MULTIPLAYER.md`](./MULTIPLAYER.md) for the contract and [`ARCHITECTURE.md`](./ARCHITECTURE.md) §3.7 for implementation details.

---

## 3. The shared dataset — `lemonade-10`

Ten days at a lemonade stand. Same rows in every lesson.

| Day | Temp °C | Price $ | Cups sold | Sold out? |
|---|---|---|---|---|
| 1 | 18 | 2.00 | 12 | no |
| 2 | 20 | 2.00 | 15 | no |
| 3 | 22 | 2.50 | 18 | no |
| 4 | 23 | 2.00 | 20 | no |
| 5 | 24 | 3.00 | 26 | yes |
| 6 | 26 | 2.50 | 30 | yes |
| 7 | 27 | 4.00 | 22 | **no** ← deliberate outlier |
| 8 | 29 | 3.00 | 38 | yes |
| 9 | 31 | 3.50 | 44 | yes |
| 10 | 33 | 3.00 | 49 | yes |

Day 7 is the point the regression line misses (high price, hot day) and the point the boundary must account for with a second feature. Visual language: temperature = amber, sales/positive = blue, model = ink, error = red, success = green. Dot = a day; line = a model; shaded side = "sold out". The later tracks reuse the same dots/colour grammar and introduce their own tiny worked examples (words, vectors, attention scores, a 3×3 pixel patch, a noise schedule).

---

## 4. The curriculum — 4 tracks, 9 units, 11 lessons (44 steps)

Every lesson has **4 steps**: **Hook** (one prediction, multiple choice) → **Explore** (the interactive canvas or worked-example choice) → **Check or Explain** → **Code** (the Python code lab). Only the Explain steps with `coach: true` — in **L2 The Boundary, L4 Downhill and L5 Next Token** — call the Coach (≤ 3 model calls per learner run). The explain-kind steps in L6 Backpropagation and L7 Embeddings are graded locally and never call the Coach.

### Track 1 — Classical ML (`classical-ml`, amber)
*Tagline: Lines, boundaries and neurons that learn from data.*

| Unit | Lesson | Concept | Explore / Check interaction | Code lab | Misconception tags | Aha |
|---|---|---|---|---|---|---|
| **Regression** | **L1 The Line** (`regression`) | A model is a line with two knobs; "best" means smallest total error, not zero error | Drag the line (slope/intercept); residual bars and live MSE; Check on what "best fit" means | `mean_squared_error(pred, actual)` | `REG_SLOPE_INTERCEPT_SWAP`, `REG_BEST_FIT_MUST_TOUCH_ALL`, `REG_CONFIDENT_EXTRAPOLATION` | "Nobody told the computer the rule. 'Best fit' is just the line that leaves the smallest total error." |
| **Regression** | **L4 Downhill** (`training`) | Loss is a surface over the weights; the gradient points uphill, so step against it; learning rate is step size — too big overshoots | **[As built]** "Take a step" gradient descent on **mean squared error** (`cups ≈ w·x + b`, `x = (temp − 25)/5`); learning rates 0.05 / 0.3 / 0.9 / 2 (2.0 explodes on the 3rd step; 0.3 reaches loss 12.3 in 10 steps); **Explain** (Coach) | `gradient_descent_step(w, grad, lr)` | `TRAIN_LR_ALWAYS_FASTER`, `TRAIN_LOSS_IS_ACCURACY`, `TRAIN_GRADIENT_IS_THE_ANSWER` | "Training isn't being told the answer. It's taking small steps downhill on a surface you never see directly." |
| **Classification** | **L2 The Boundary** (`classification`) | A classifier is a line in a plane that makes a yes/no call; its output is a probability, not a fact | Drag the boundary on (temp, price); tap-to-predict a borderline day; **Explain** (Coach) | `sigmoid(z)` + `accuracy(pred_labels, true_labels)` | `CLS_PERFECT_SEPARATION`, `CLS_LABEL_AS_FEATURE`, `CLS_BOUNDARY_SIDE_FLIPPED`, `CLS_CONFIDENT_ON_BORDERLINE` | "A classifier doesn't say 'sold out'. It says '65% sold out' — and the boundary is the same kind of line you drew in Lesson 1." |
| **Classification** | **L3 The Neuron** (`neuron`) | The boundary is computed: z = w₁·temp + w₂·price + b; weights rotate, bias slides; an activation turns z into a probability | Three sliders reproduce the L2 boundary; scrub 1 → 2 → many stacked neurons; Check on why two neurons bend the boundary | `neuron_predict(temp, price, w_temp, w_price, bias)` | `NEURON_BIAS_AS_WEIGHT`, `NEURON_ACTIVATION_COSMETIC`, `NEURON_SIGN_IGNORED` | "A neuron is a line with three knobs and a squashing function. Stack them and straight lines bend into any shape." |

*(Lesson numbers follow the original order of authoring: 1 The Line, 2 The Boundary, 3 The Neuron, 4 Downhill. The map renders them inside their track/unit; the first lesson of each track is unlocked from the start, and within a track the next lesson unlocks on completion.)*

### Track 2 — Deep Learning (`deep-learning`, violet)
*Tagline: Stack neurons and learn every weight with the chain rule.*

| Unit | Lesson | Concept | Explore / Check interaction | Code lab | Misconception tags | Aha |
|---|---|---|---|---|---|---|
| **Networks** | **L6 Backpropagation** (`backprop`) | Backpropagation is the chain rule applied layer by layer: each weight gets the share of the error it caused, so every layer can learn at once | Pick who gets the blame; follow the chain rule by hand on a tiny network (z = w·x, a = sigmoid(z), loss = (a − y)²); explain-kind Check on why non-linearity matters (graded locally) | `linear_grad(xs, ys, w, b)` → `(dL/dw, dL/db)` | `BACKPROP_UNIFORM_BLAME`, `BACKPROP_LAST_LAYER_ONLY`, `BACKPROP_BRUTE_FORCE`, `BACKPROP_GRADIENT_SIGN`, `BACKPROP_SKIP_CHAIN`, `BACKPROP_NO_NONLINEARITY` | "Backpropagation is the chain rule applied layer by layer: each weight gets the share of the error it caused, so every layer can learn at once." |

### Track 3 — Generative AI · Language (`nlp`, blue)
*Tagline: How machines turn words into tokens, vectors and context.*

| Unit | Lesson | Concept | Explore / Check interaction | Code lab | Misconception tags | Aha |
|---|---|---|---|---|---|---|
| **Tokens** | **L5 Next Token** (`next-token`) | A language model is the same predictor: context in → probability distribution over the next token → sample → append → repeat; temperature reshapes the distribution | The 10 days written as sentences; tap the next token and watch the bars; temperature ×3 generations; **Explain** (Coach) | `softmax_temperature(logits, temperature)` | `TOK_HAS_A_PLAN`, `TOK_ALWAYS_ARGMAX`, `TOK_UNDERSTANDS_MEANING` | "A language model is Lesson 2's classifier fed its own output. Every word is a next-token prediction, one at a time." |
| **Meaning** | **L7 Embeddings** (`embeddings`) | An embedding turns each word into a list of numbers, and meaning becomes direction: similar words point the same way, and analogies are vector arithmetic | Pick which words point the same way; compute cosine similarity on 2-D embeddings (king/queen/banana); explain-kind Check on king − man + woman (graded locally) | `cosine_similarity(a, b)` | `EMB_LENGTH_MEANS_SIMILAR`, `EMB_SINGLE_NUMBER`, `EMB_IGNORE_DIRECTION`, `EMB_AXES_MEANING`, `EMB_ANALOGY_IS_UNDERSTANDING` | "An embedding turns each word into a list of numbers, and meaning becomes direction: similar words point the same way, and analogies are vector arithmetic." |
| **Attention** | **L8 Attention** (`attention`) | Attention is a weighted lookup: each token asks a question (query), compares it to every earlier token's label (key), and mixes their contents (values) by how well they match | Pick what "it" attends to; weigh dot-product scores through softmax; Check on query/key/value roles | `attention_weights(query, keys)` | `ATT_ONLY_PREVIOUS`, `ATT_POSITION_ONLY`, `ATT_EQUAL_WEIGHT`, `ATT_WEIGHTS_NOT_PROBABILITIES`, `ATT_QKV_SAME`, `ATT_QKV_CONFUSED` | "Attention is a weighted lookup: each token asks a question (query), compares it to every earlier token's label (key), and mixes their contents (values) by how well they match." |
| **Retrieval** | **L11 Retrieval & RAG** (`rag`) | Vector databases and RAG: embed every chunk and the query as vectors, retrieve the top-k most similar chunks by cosine similarity, and hand those to the model as context so the answer is grounded in real text you can cite | Hook on what RAG does; **RAG map** visual — press the preset "I forgot my login", drag the query across the embedding-space projection, change top-k (1–4), watch cosine-ranked rows, the context box and the cited answer update; Check on the top-k trade-off; Code top-k retrieval | `retrieve(query_vec, chunk_vecs, k)` | `RAG_KEYWORD_SEARCH`, `RAG_MODEL_READS_ALL`, `RAG_TOP1_ALWAYS_ENOUGH` | "RAG = embed every chunk, retrieve the top-k most similar ones to the question, and hand them to the model as context so the answer is grounded in real text you can cite." |

### Track 4 — Generative AI · Vision (`computer-vision`, teal)
*Tagline: From pixels and filters to denoising noise into images.*

| Unit | Lesson | Concept | Explore / Check interaction | Code lab | Misconception tags | Aha |
|---|---|---|---|---|---|---|
| **Seeing** | **L9 Convolution** (`convolution`) | A convolution slides a small filter over the image, multiplying and adding: each filter turns raw pixel numbers into a map of where its pattern appears | Pick how a network finds an edge; convolve a 2×2 filter by hand on a 3×3 patch; Check on why weights are shared | `convolve2d(image, kernel)` | `CV_PIXELS_HAVE_LABELS`, `CV_SINGLE_PIXEL`, `CV_FILTER_SUM_ONLY`, `CV_FILTER_AVERAGE`, `CV_IGNORE_NEGATIVE_WEIGHTS`, `CV_NO_WEIGHT_SHARING`, `CV_FILTER_WHOLE_IMAGE` | "A convolution slides a small filter over the image, multiplying and adding: each filter turns raw pixel numbers into a map of where its pattern appears." |
| **Generating** | **L10 Diffusion** (`diffusion`) | A diffusion model does not draw an image in one go — it learns to remove a little noise at a time, so generating is just denoising from pure static | Pick the core skill from static to image; compare forward noising and reverse denoising; Check on why small steps help | `forward_noise(image, noise, alpha)` | `DIFF_ONE_SHOT`, `DIFF_MEMORIZE_COPY`, `DIFF_SHARPEN_NOISE`, `DIFF_NEEDS_ORIGINAL`, `DIFF_REVERSE_ADDS_NOISE`, `DIFF_SMALLER_MODEL`, `DIFF_NO_NOISY_TRAINING` | "A diffusion model does not draw an image in one go — it learns to remove a little noise at a time, so generating is just denoising from pure static." |

**Bespoke interactive visuals — [As built]:** the Explore step of each of the six advanced lessons renders a purpose-built SVG playground from `web/src/advancedVisuals.tsx`, with all numbers computed by pure helpers in `web/src/advancedMath.ts` (unit-tested, and matching the Python code labs): `backprop_chain` (Backprop chain: drag `w` and `η`, read z → σ(z) → loss and each local derivative, take one gradient step on the L(w) curve), `embed_plane` (Embeddings vector plane: drag vectors, ×2 length, live dot product / lengths / cosine), `attention_dial` (Attention dial: drag query/keys, temperature → softmax weights → weighted value blend), `conv_window` (Convolution window: slide a 2×2 filter over a 3×3 patch into a feature map), `diffusion_grid` (Diffusion grid: forward noising vs reverse denoising with deterministic noise), and `rag_map` (RAG map: drag a query or press a preset, cosine-ranked chunk rows, top-k 1–4, context box and grounded cited answer). These are the `Visual` union variants added to `web/src/types.ts`; every drag has a button/keyboard twin and the SVG carries a live text summary.

**Repair steps — [As built]:** there is **no separate repair step in the player**. On a non-correct Check/Explain, **"Review this idea"** returns to that lesson's Explore step; the Lesson Complete sheet offers **"Review: <concept>"** (also → Explore) when a concept's mastery is < 0.6. The server manifest keeps `*.repair` step ids as the `remediation_step` the Coach may name, but the client never renders them. **L5's "model"** is a deterministic `tinyLm(context) → Distribution` built from the ten sentences in `web/src/math.ts` — no LLM is used inside lessons. (L5's Explain visual uses the illustrative bars: sold 45% · ran 20% · other words 35%.)

**Code lab — [As built]:** each `CodeInteraction` carries `language: 'python'`, `pseudocode: string[]`, `starter`, `tests: {name, code}[]` and `solution`. The learner's code and each test's `assert` snippet run in the same fresh Python namespace inside a Pyodide module Web Worker; each test reports pass/fail with a readable message (traceback summarised to the failing line) and printed output. Failures count toward the "Show solution" unlock (2 failed runs). All tests passing submits the step (recorded as an attempt with the code as a `free_text` answer, rubric `tests`). If Pyodide cannot load (offline or CDN blocked), the lab shows "Python unavailable" with Retry and still lets the learner read pseudocode and solution.

**Stretch challenges — [As built]:** each lesson carries one optional `stretch` question in `web/src/content.ts` (same `Step` shape plus a short `explanation`, `id = <lessonId>.stretch`). It is opened from the Lesson Complete sheet ("Try a harder one"), graded locally by the existing evaluator, and never calls `/api/feedback`. Attempts are recorded with `stepId = <lessonId>.stretch`; they count toward concept mastery only when attempted, so skipping a stretch never lowers mastery. Lesson completion does not depend on it.

**Journey Complete — [As built]:** reached when all eleven lessons are complete (or from the map's "See your journey" card). It shows the mastery bars for all 23 concepts, the learner's badges (if a profile exists), "Share your journey" (plain-text summary derived only from completed lessons and attempts, `navigator.share` → clipboard copy → manual copy fallback), the LinkedIn/native share card, and a "Keep going" list of all four tracks with per-track progress and replay buttons. It plays the completion fanfare and haptic.

**Content schema — [As built]:** content is TypeScript data in `web/src/content.ts` with types and closed enums (`MisconceptionTag`, `ConceptId`, `CodeInteraction`, `Track`, `Unit`, `Verdict`, `NextAction`, …) in `web/src/types.ts`; tracks/units live in `web/src/tracks.ts`; validated by the vitest suite. The Go server keeps its own embedded `server/internal/content/manifest.json` (the original five lessons' steps, including the three Coach Explain steps and their rubrics), validated by Go tests. **No zod**; the root `content/` folder is empty. No JSX or functions in content data.

---

## 5. User flow

```
Launch (service worker cache first)
   │
   ├─ no progress record ──► Welcome ("Start learning") ──► Map
   │
   └─ progress exists ─────► Map (four track cards · first lesson of each track open ·
                                resume card on top if a session is in progress)
                                │  bottom nav: Learn · Leaderboard · Squad · Profile
                                ▼  tap a lesson / resume card
                          Lesson Player (one step per screen; sticky action bar)
                                │
        ┌──────────────┬────────┴─────────┬────────────────────┐
        ▼              ▼                  ▼                    ▼
   Hook (pick one)  Explore (canvas   Check / Explain      Code (PySandbox:
                    or worked         (pick one; Explain   pseudocode + starter
                    example)          with coach:true      + tests → all pass)
        │              │              calls Coach)              │
        └──────────────┴─────────► Submit ◄─────────────────────┘
                        │
                        ├─ local evaluator: instant verdict (< 100 ms)
                        │   (+ mascot mood, chime, haptic)
                        │
                        └─ if coach:true Explain step AND online ──► POST /api/feedback
                                  │
                                  │◄── live / cached / quick-take text ──┤
                                  │
                                  └── timeout 10 s / error / offline ──► quick-take card + Retry
                                  │
                                  ▼
                          Feedback card (+ "Review this idea" on a missed answer)
                          Action bar: Try again · Continue
                                  │
                                  ▼
                          next step ──► … ──► Lesson Complete sheet
                                  │                 │
                                  │                 └─► Next lesson / Back to map
                                  ▼
                          after all 11 lessons ──► Journey Complete
                          (mastery for 23 concepts · badges · share · keep going)
```

**Screens (core + optional multiplayer routes + sheets):** Welcome · Track Map (LessonMap, with the opt-in SocialCard and bottom nav) · Lesson Player (inline verdict card, Coach card, next-step card, Lesson Complete sheet) · Journey Complete · Settings & About sheet (mastery, open misconceptions, Sound & feel toggles, export JSON, reset); optional Leaderboard (`#/leaderboard`) and Squad Join (`#/join/<CODE>`) screens, plus Profile and Squad sheets. Persistent non-screens: offline pill, save-failed banner, update toast, bottom nav.

**Key states the learner sees (never stack-trace language):**

| Situation | What the learner reads |
|---|---|
| Offline | Pill: "Offline — lessons still work. Coach needs a connection." |
| Reconnected | Pill: "Back online" for 1.5 s; Retry becomes "Coach is back — get feedback" |
| Coach loading | Skeleton "Coach is reading your answer…" (or "Coach is in quick-take mode…" when `coach_live` is false) |
| Slow (> 4 s, no token) | "Still working on it…" |
| Timeout / 5xx / 429 | "Coach is taking a break. Here's the quick take:" + authored hint + Retry |
| No key configured | Quick take chip + authored feedback; `/api/config` reports `coach_live: false` |
| Offline Coach | "Offline — here's the quick take:" + disabled "Coach needs a connection" |
| Python unavailable | "Code lab couldn't load Python (offline or CDN blocked). You can still read the pseudocode and try the solution." + Retry |
| IndexedDB write fails | Banner: "Progress won't be saved in this browsing mode." |
| New version | Toast on Map: "Update ready — Refresh" |

**Mobile specifics:** three fixed bands (top chrome, scrollable content, thumb-zone action bar) with a bottom nav on map/leaderboard; primary button 56 px; 44×44 minimum targets; pointer-events dragging with `touch-action` per canvas; every drag has a −/+ button twin and a keyboard path; magnetic snap values; the player is `min-height: 100dvh` with a sticky action bar, so most steps fit one screen but some Explore steps, code labs and feedback cards scroll on short screens; `visualViewport` keyboard tracking; safe-area insets; back gesture = browser back; reduced-motion support; each canvas is `role="img"` with a live text summary + native range/radio controls; sound/haptics can be switched off in Settings.

---

## 6. The learner model

- One append-only `AttemptRecord` per submission in IndexedDB (see ARCHITECTURE §3.6).
- **Mastery** = explainable average: best score per step (correct 1.0 minus small hint/retry penalties; partial 0.5; incorrect 0), averaged over steps tagged with the concept (23 concepts across the eleven lessons). Bands: Shaky / Getting it / Solid.
- Drives: the "Review: <concept>" button on Lesson Complete (< 0.6), track-aware lesson unlocking (by completion, never mastery), the hint shown after a retry (the fired tag's remediation, not the generic next hint), and the learner context sent to the Coach.
- The Coach request carries only: step ids, the current answer, up to 3 recent misconception tags, bucketed mastery, attempt number, hint flag. **Never** name, email, IP, device info.

---

## 7. The 3-minute demo script (mapped to the required video parts)

**See [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md)** — the timestamped script written against the implemented app (exact on-screen copy, the four-track map, a Python code lab, mascot/sounds, the live-vs-quick-take Coach honesty, the offline behaviour, the Nexus beat, recording rules and the Indie judging-weight mapping). Non-negotiables:

- Format: real screen capture on a real phone, **human voice only** (AI-generated video/voices are prohibited per the official slides), captions burned in.
- The four required parts, in order: **01 The problem → 02 Your walkthrough (incl. Claude Code via `nexus login` / `nexus claude`, Nexus Auto, and the per-builder dashboards) → 03 A working demo → 04 "My favorite feature about Fireworks Nexus is…"**.
- The demo must include the L2 deliberately-wrong-answer Coach moment, a Python code lab (pseudocode → starter fails → solution passes), the mascot/sounds, an airplane-mode failure-handling → recovery moment, and a social/leaderboard beat (see `DEMO_SCRIPT.md` for where each falls in the 3:00). Optional beats: the ~15-second **Retrieval & RAG** visual beat (drag the query → top-k → code lab) and an **Android phone** demo path — the debug APK from the `android.yml` artifact `teamagi-debug-apk` installed over wireless debugging with `adb reverse tcp:8080 tcp:8080` (see [`../android/README.md`](../android/README.md)).

---

## 8. Build history (Dec 15–20, 2026)

| Day | What happened |
|---|---|
| **Tue Dec 15** | Architecture + content schema frozen; repo scaffolded (`web/`, `server/`, `content/`, Makefile, CI); branch `ag-nexus-hakcathon` |
| **Wed Dec 16** | First five lessons, lesson runtime, local evaluator, Go `/api/feedback` with stub provider; provider chain (nexus + fireworks + freealt + cache + stub); IndexedDB persistence; PWA shell; optional multiplayer (profiles, squads, leaderboard, share cards); then **redesign (commit `4172f22`)**: four tracks / ten lessons, in-browser Python code labs (Pyodide), Pip mascot, Web Audio + haptics, track map and bottom nav, `PROVIDER=auto` + Ollama adapter + `coach_live` |
| **Thu Dec 17** | Provider chain and cache hardening; prompt freeze + demo pre-warm; deploy to Fly; README and docs; **commit `f226b3f`** Android WebView wrapper (`android/`) + GitHub Actions APK workflow (`android.yml`, artifact `teamagi-debug-apk`); **commit `6c99b79`** six bespoke interactive visuals (`advancedVisuals.tsx` / `advancedMath.ts`) and the 11th lesson **Retrieval & RAG** (`rag`, Vector databases) under a new Retrieval unit — 4 tracks / 9 units / 11 lessons / 44 steps, server `KnownLessons` now 11 |
| **Fri Dec 18** | Submissions open 16:00 UTC; repo goes public after secret scan; dry runs on a phone |
| **Sat Dec 19** | Record the 3-minute demo (human voice); upload to HackerSquad |
| **Sun Dec 20** | Final fixes; verify live URL + health; capture Nexus Analytics/Savings screenshots from both builders; submit before **11:59 PM PST** (= Dec 21 07:59 UTC) |

---

*All rules quotes and judging weights referenced here are verified in [`COMPLIANCE.md`](./COMPLIANCE.md) against the official buildathon pages, fetched 2026-12-15.*
