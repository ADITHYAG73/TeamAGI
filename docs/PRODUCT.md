# TeamAGI — Product: Features, User Flow, Lessons

> Companion to [`ARCHITECTURE.md`](./ARCHITECTURE.md). This file defines *what* we build and *how it behaves*.
>
> **Status (as built, 2026-12-16):** the app is implemented and playable end to end. Where this document and the code differ, the code wins — the differences are marked inline as **[As built]** and summarised in [`ARCHITECTURE.md`](./ARCHITECTURE.md) §11.

## 1. One-liner

**TeamAGI is a mobile web app that teaches machine learning by making you do it — five lessons on one tiny lemonade-stand dataset, from drawing a line of best fit to predicting the next word — with a Coach that responds to the learner's own answer, not a canned hint.**

Why it is different (the two things that must be visible on screen in the first 60 seconds of the demo):

1. **One continuous spine.** The same 10 days, the same colours, the same shapes in every lesson. The line you drag in Lesson 1 *is* the boundary in Lesson 2, *is* the neuron in Lesson 3, *is* the thing training moves in Lesson 4, and *is* the scorer of the next token in Lesson 5.
2. **Adaptive feedback.** On the three Explain steps, a model reads what the learner actually wrote, names the specific misconception (from a closed taxonomy) and replies in ≤ 55 words. It quotes the learner's own words. Offline or on error it degrades gracefully — the lesson still completes.

Target user: a student or early-career developer who has been told to "learn AI" and has bounced off disconnected tutorials and notebooks.

---

## 2. Features

| # | Feature | What it does | Judging criterion |
|---|---|---|---|
| F1 | **The spine** | 5 lessons × 3 steps on one dataset, ~8 minutes end to end | User value, originality |
| F2 | **Interactive canvases** | Drag a line, drag a boundary, slide weights, scrub training steps, tap a next token, set temperature | User value |
| F3 | **Instant local verdict** | Every step graded deterministically on-device in < 100 ms | Technical execution |
| F4 | **Adaptive Coach** | LLM feedback on 3 Explain steps: quotes the learner's words, names the misconception, suggests a next step | User value (40%), differentiator |
| F5 | **Next-step card + stretch** | **[As built]** "Review this idea", shown on a non-correct answer to a lesson's 3rd step (or when the Coach recommends `remediate`) and returning to that lesson's Explore step. Continue / Try again sit in the bottom action bar and Continue is never blocked. **[As built]** Each lesson also has one optional **"Try a harder one"** stretch question, opened from the Lesson Complete sheet, graded locally (never sent to the Coach) and recorded as an AttemptRecord (`<lessonId>.stretch`); it never gates completion | User value |
| F6 | **Offline-first PWA** | Whole spine works offline; installable; progress persists on-device | Technical execution (failure handling) |
| F7 | **Honest degradation** | Live → cache → archetype cache → stub ladder; "Live" chip only when live | Technical execution |
| F8 | **No account** | No sign-up, no email, no login; progress lives in this browser only | User value |
| F9 | **Explainable mastery** | Per-concept mastery bars and open misconception chips | User value |
| F10 | **Resume anywhere** | Every step transition saved; reopen → one-tap resume | User value |
| F11 | **Share + what's next** | **[As built]** Spine Complete builds a plain-text journey summary from real progress/attempts and shares it via `navigator.share`, falling back to clipboard copy with a visible "Copied" confirmation. A clearly labelled "What's next on the spine" section lists three **planned-only** tracks (Deep Learning, NLP, Computer Vision) — not built, not playable | User value |
| F12 | **Anonymous leaderboard profile + badges** | **[As built]** Opt-in profile from a display handle only (3–20 chars; no email, no password). The server returns a one-time secret token stored on the device; lessons work offline and without a profile. Ten badges are computed server-side from real progress (each lesson, spine complete, stretch solver/master, 3-day streak, squad starter) and shown in the profile sheet, Lesson Complete and Spine Complete. Edit handle / delete profile from the profile sheet | User value |
| F13 | **Squads + invite links** | **[As built]** Create a squad (2–24 char name, up to 20 members) or join with a 6-character code; one squad per player. The squad sheet shows the code, an invite link `…/#/join/<CODE>`, Copy, native Share and LinkedIn buttons. Opening the invite link (`#/join/<CODE>`) creates a profile if needed and joins in one step. Needs a connection | User value |
| F14 | **Weekly leaderboard** | **[As built]** Global and Squad tabs (`#/leaderboard`) with rank, handle, weekly points, lessons, streak, "you" highlight, and a countdown to Monday 00:00 UTC. Points are server-awarded and fixed: lesson +10, stretch +5, explain correct +3, daily visit +1 (deduplicated per lesson / per UTC day). Offline shows the last cached snapshot with a note | User value |
| F15 | **LinkedIn / native share card** | **[As built]** When a profile exists, Lesson Complete, Spine Complete and the profile sheet offer "Share on LinkedIn" (via the public server-rendered OpenGraph card `/share/<playerId>`), native share (`navigator.share`) and copy-link fallback. Without a profile, the button prompts to create one. Tokens never appear in URLs. Previews need a public `PUBLIC_BASE_URL` | User value |

Deliberately absent: onboarding carousel, sign-in, email/password auth, chat screen, lesson editor, CMS. (F12–F15 are optional and opt-in — a learner can use the whole spine with no profile.)

**Multiplayer as built notes:** the profile lives in IndexedDB `meta` key `social` alongside a queue of pending point events (max 200, flushed in order when online; a transient failure stops the pass and keeps events queued). `daily_active` is queued on boot and on profile creation. The Lesson Map shows either a "Join the weekly leaderboard" opt-in card or the player's weekly standing with Leaderboard / Squad / Profile buttons. Server state is one JSON file on disk (`DATA_DIR/social.json`) — ephemeral on Fly without a volume; handles only, no auth recovery. See [`MULTIPLAYER.md`](./MULTIPLAYER.md) for the contract and [`ARCHITECTURE.md`](./ARCHITECTURE.md) §3.7 for implementation details.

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

Day 7 is the point the regression line misses (high price, hot day) and the point the boundary must account for with a second feature. Visual language: temperature = amber, sales/positive = blue, model = ink, error = red, success = green. Dot = a day; line = a model; shaded side = "sold out".

---

## 4. The lesson spine

Every lesson is 3 steps: **Hook** (one prediction, multiple choice) → **Explore** (the interactive canvas) → **Check or Explain**. Only the Explain steps in **L2, L4, L5** call the Coach (≤ 3 model calls per learner run).

| # | Lesson | Concept | Interaction | Misconception tags | Aha |
|---|---|---|---|---|---|---|
| **L1** | **The Line** (regression) | A model is a line with two knobs; "best" means smallest total error, not zero error | Drag the line (slope/intercept); residual bars and live MSE; scrub a temperature and watch the prediction dot | `REG_SLOPE_INTERCEPT_SWAP`, `REG_BEST_FIT_MUST_TOUCH_ALL`, `REG_CONFIDENT_EXTRAPOLATION` | "Nobody told the computer the rule. 'Best fit' is just the line that leaves the smallest total error." |
| **L2** | **The Boundary** (classification) | A classifier is a line in a plane that makes a yes/no call; its output is a probability, not a fact | Drag the boundary on (temp, price) → colour the days sold-out/not; tap-to-predict a borderline day; **Explain** | `CLS_PERFECT_SEPARATION`, `CLS_LABEL_AS_FEATURE`, `CLS_BOUNDARY_SIDE_FLIPPED`, `CLS_CONFIDENT_ON_BORDERLINE` | "A classifier doesn't say 'sold out'. It says '54% sold out' — and the boundary is the same line you drew in Lesson 1." |
| **L3** | **The Neuron** (perceptron) | The boundary is computed: z = w₁·temp + w₂·price + b; weights rotate, bias slides; an activation turns z into a probability | Three sliders reproduce the L2 boundary; pick-one on stacked neurons; scrub 1 → 2 → many neurons | `NEURON_BIAS_AS_WEIGHT`, `NEURON_ACTIVATION_COSMETIC`, `NEURON_SIGN_IGNORED` | "A neuron is a line with three knobs and a squashing function. Stack them and straight lines bend into any shape." |
| **L4** | **Downhill** (training) | Loss is a surface over the weights; the gradient points uphill, so step against it; learning rate is step size — too big overshoots | **[As built]** "Take a step" gradient descent on **mean squared error** (`cups ≈ w·x + b`, `x = (temp − 25)/5`); learning-rate buttons 0.05 / 0.3 / 0.9 / 2 (2.0 explodes on the 3rd step; 0.3 reaches loss 12.3 in 10 steps); **Explain** | `TRAIN_LR_ALWAYS_FASTER`, `TRAIN_LOSS_IS_ACCURACY`, `TRAIN_GRADIENT_IS_THE_ANSWER` | "Training isn't being told the answer. It's taking small steps downhill on a surface you never see directly." |
| **L5** | **Next Token** (generation) | A language model is the same predictor: context in → probability distribution over the next token → sample → append → repeat; temperature reshapes the distribution | The 10 days written as sentences; tap the next token and watch the bars; temperature slider ×3 generations; **Explain** | `TOK_HAS_A_PLAN`, `TOK_ALWAYS_ARGMAX`, `TOK_UNDERSTANDS_MEANING` | "A language model is Lesson 2's classifier fed its own output. Every word is a next-token prediction, one at a time." |

**Repair steps — [As built]:** there is **no separate repair step in the player**. Each lesson is 3 steps. On a non-correct Check/Explain, **"Review this idea"** returns to that lesson's Explore step; the Lesson complete sheet offers **"Review: <concept>"** (also → Explore) when a concept's mastery is < 0.6. The server manifest keeps `*.repair` step ids as the `remediation_step` the Coach may name, but the client never renders them. **L5's "model"** is a deterministic `tinyLm(context) → Distribution` built from the ten sentences in `web/src/math.ts` — no LLM is used inside lessons. (L5's Explain visual uses the server's illustrative bars: sold 45% · ran 20% · other words 35%.)

**Stretch challenges — [As built]:** each lesson carries one optional `stretch` question in `web/src/content.ts` (same `Step` shape plus a short `explanation`, `id = <lessonId>.stretch`). It is opened from the Lesson Complete sheet ("Try a harder one"), graded locally by the existing evaluator, and never calls `/api/feedback`. Attempts are recorded with `stepId = <lessonId>.stretch`; they count toward concept mastery only when attempted, so skipping a stretch never lowers mastery. Lesson completion does not depend on it.

**Spine Complete — [As built]:** "Share your journey" derives a short text summary only from completed lessons and attempts (never claims undemonstrated skills), uses `navigator.share` when available, else copies to the clipboard with a visible "Copied" confirmation, and falls back to showing the text for manual copy. The "What's next on the spine" section shows Deep Learning, NLP and Computer Vision as **Planned** cards with no navigation — they are not built.

**Content schema — [As built]:** content is TypeScript data in `web/src/content.ts` with types and closed enums (`MisconceptionTag`, `Verdict`, `NextAction`, …) in `web/src/types.ts`, validated by the vitest suite; the Go server keeps its own embedded `server/internal/content/manifest.json` validated by Go tests. **No zod**; the root `content/` folder is empty. No JSX or functions in content data.

---

## 5. User flow

```
Launch (service worker cache first)
   │
   ├─ no progress record ──► Welcome ──"Start the spine"──► Map (L1 active, L2–L5 locked)
   │
   └─ progress exists ─────► Map (resume card on top: "Pick up: Training · step 2")
                                │
                                ▼  tap node / resume card
                          Lesson Player (one step per screen; some Explore steps scroll on short screens)
                                │
        ┌───────────────────────┼──────────────────────────┐
        ▼                       ▼                          ▼
   Hook (MC)            Explore (drag/scrub)        Check (MC/numeric)
        │                       │                          │
        └───────────► Submit ◄──┴──────────────────────────┘
                        │
                        ├─ local evaluator: instant verdict (< 100 ms)
                        │
                        └─ if Explain step AND online ──► POST /api/feedback
                                  │                           │
                                  │◄── live streamed/cached text ──┤
                                  │                           │
                                  └── timeout 10 s / error ──► fallback card + "Try Coach again"
                                  │
                                  ▼
                          Feedback card (+ "Review this idea" on a missed answer)
                          Action bar: Try again · Continue
                                  │
                                  ▼
                          next step ──► … ──► Lesson Complete sheet
                                  │                 │
                                  │                 └─► Map (next lesson unlocked)
                                  ▼
                          after L5 ──► Spine Complete
                          (one picture: dot → line → boundary → neuron → weights → next word)
```

**Screens (6 core + 2 optional multiplayer routes + sheets):** Welcome · Lesson Map (with the opt-in multiplayer card) · Lesson Player (with inline Feedback card and Next-step card) · Spine Complete · Lesson Complete sheet · Settings & About sheet; optional Leaderboard (`#/leaderboard`) and Squad Join (`#/join/<CODE>`) screens, plus Profile and Squad sheets. Persistent non-screens: offline pill, save-failed banner, update toast.

**Key states the learner sees (never stack-trace language):**

| Situation | What the learner reads |
|---|---|
| Offline | Pill: "Offline — lessons still work. Coach needs a connection." |
| Reconnected | Pill: "Back online" for 1.5 s; Retry becomes "Coach is back — get feedback" |
| Slow (> 4 s, no token) | "Still working on it…" |
| Timeout / 5xx / 429 | "Coach is taking a break. Here's the quick take:" + authored hint + Retry |
| Model unavailable from the start | Same fallback; "Live" chip never shown |
| IndexedDB write fails | Banner: "Progress won't be saved in this browsing mode." |
| New version | Toast on Map: "Update ready — Refresh" |

**Mobile specifics:** three fixed bands (top chrome 15%, content 60%, thumb-zone action bar 25%); primary button 56 px; 44×44 minimum targets; pointer-events dragging with `touch-action` per canvas; every drag has a −/+ button twin and a keyboard path; magnetic snap values; **[As built]** the player is `min-height: 100dvh` with a sticky action bar, so most steps fit one screen but some Explore steps and feedback cards scroll on short screens; `visualViewport` keyboard tracking; safe-area insets; back gesture = browser back; reduced-motion support; each canvas is `role="img"` with a live text summary + native range/radio controls.

---

## 6. The learner model

- One append-only `AttemptRecord` per submission in IndexedDB (see ARCHITECTURE §3.6).
- **Mastery** = explainable average: best score per step (correct 1.0 minus small hint/retry penalties; partial 0.5; incorrect 0), averaged over steps tagged with the concept. Bands: Shaky / Getting it / Solid.
- Drives: repair step after a lesson (< 0.6), next-lesson unlock (by attempts, never mastery), the hint shown after a retry (the fired tag's remediation, not the generic next hint), and the learner context sent to the Coach.
- The Coach request carries only: step ids, the current answer, up to 3 recent misconception tags, bucketed mastery, attempt number, hint flag. **Never** name, email, IP, device info.

---

## 7. The 3-minute demo script (mapped to the required video parts)

**Superseded by [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md)** — the timestamped script written against the implemented app (exact on-screen copy, the actual offline behaviour, the Nexus beat, recording rules and the Indie judging-weight mapping). Keep only the non-negotiables here:

- Format: real screen capture on a real phone, **human voice only** (AI-generated video/voices are prohibited per the official slides), captions burned in.
- The four required parts, in order: **01 The problem → 02 Your walkthrough (incl. Claude Code via `nexus login` / `nexus claude`, Nexus Auto, and the per-builder dashboards) → 03 A working demo → 04 "My favorite feature about Fireworks Nexus is…"**.
- The demo must include the L2 deliberately-wrong-answer Coach moment and an airplane-mode failure-handling → recovery moment (see `DEMO_SCRIPT.md` §3 for where each falls in the 3:00).

*(The original Dec 15 timing table is kept in git history; it predates the build and put the offline moment on the L3 neuron step, which is not a Coach step — the implemented offline moment is on the L4 Explain step.)*

---

## 8. Cut ladder if behind schedule (historical plan — the spine shipped complete)

1. Install sheet → footer line "Add to Home Screen to play offline"
2. Share / result card on Spine Complete
3. Haptics and sound
4. Settings sheet (reset = long-press on spine title)
5. Review / Harder branching in next-step card → single Continue
6. Token-by-token streaming → "Coach is thinking…" then full reply (keep 10 s abort + fallback)
7. Next-token lesson to 1 step (tap-to-sample only)
8. Training lesson to 1 step (static before/after + learning-rate slider)
9. Fold Neuron into Classification → 3-lesson spine (L1, L2, L5) with a non-graded recap for the missing middle

**Never cut:** Welcome, Map with one-tap resume, the three Explain steps with real adaptive feedback, the deliberately wrong-answer path, offline fallback + Retry, the shared dataset and colours, the 3-minute video, the README and docs.

---

## 9. Day-by-day plan (Dec 15 → Dec 20)

| Day | Goal |
|---|---|
| **Tue Dec 15 (today)** | Freeze architecture + content schema; scaffold repo (web/, server/, content/, Makefile, CI); create branch `ag-nexus-hakcathon` |
| **Wed Dec 16** | Content L1 + L2; lesson runtime + local evaluator; first 2 primitives (`PlotParam`, `PickOne`, `Explain`); Go `/api/feedback` skeleton with stub provider |
| **Thu Dec 17** | L3, L4, L5 content; remaining primitives; provider chain (nexus + freealt + cache + stub); IndexedDB persistence; PWA shell |
| **Fri Dec 18** | Submissions open 16:00 UTC. Prompt freeze + golden eval set (20 answers); pre-warm cache; deploy to Fly; make repo public after secret scan; README |
| **Sat Dec 19** | Full dry run on a phone; record the 3-minute demo (human voice); upload to HackerSquad |
| **Sun Dec 20** | Final fixes; verify live URL + health; capture Nexus Analytics/Savings screenshots from both builders; submit before **11:59 PM PST** (= Dec 21 07:59 UTC) |

---

*All rules quotes and judging weights referenced here are verified in [`COMPLIANCE.md`](./COMPLIANCE.md) against the official buildathon pages, fetched 2026-12-15.*
