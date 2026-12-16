# TeamAGI — 3-Minute Demo Script (human-recorded)

> **Event:** Fireworks Ultra-fast Buildathon · **Track:** Indie
> **Deadline:** Mon Dec 21, 07:59 UTC = Sun Dec 20, 11:59 PM PST
> **Length:** 3:00. **Format:** real screen capture on a real phone + human voice only. Captions burned in.
> Every on-screen string below was verified against the implemented app (`web/src/content.ts`, `web/src/tracks.ts`, `web/src/LessonPlayer.tsx`, `web/src/PySandbox.tsx`, `web/src/App.tsx`, `web/src/screens/*`, `web/src/primitives.tsx`) on 2026-12-16, after the four-track redesign (commit `4172f22`).

The video must contain the four required parts, in order:

| Part | Official wording | Our time |
|---|---|---|
| **01 The problem** | "Who you're building for, and the task they struggle with today." | 0:00–0:18 |
| **02 Your walkthrough** | "What you built, how you designed it and how you used Fireworks Nexus with your coding agent and model option." | 0:18–0:52 |
| **03 A working demo** | "Run the project on screen with a real input. Show what it does and the result." | 0:52–2:42 |
| **04 Your favorite Nexus feature** | "Say 'My favorite feature about Fireworks Nexus is…' and finish with an example from your build." | 2:42–3:00 |

Judging weights (Indie, per the Dec 14 kickoff slides — re-check `/rules` before recording; see [`COMPLIANCE.md`](./COMPLIANCE.md) §2): **User value 40% · Technical execution 30% · Presentation & demo 25% · Documentation 5%** · Nexus use is a required gate.

---

## 1. Recording rules (non-negotiable)

1. **Human voice only. No AI-generated video or voices** — no TTS, no avatar, no AI B-roll. The official rules prohibit it (COMPLIANCE §1 row 3b).
2. **Real screen capture of the running app.** No mockups, no composited UI, no edited results. If something fails on camera, leave it in and narrate the fallback — that is the failure-handling criterion.
3. **Captions burned in** (auto-captions cleaned up by hand; check every number and product name). Check `/rules` §6 on Dec 18–20 for any published caption/length requirement.
4. **No secrets or personal data on screen.** No API keys, no `.env`, no billing fields, no emails. Redact the Nexus dashboards (crop account/billing fields) before they appear in the video or the private submission channel.
5. **Show the Nexus connection concretely** in Part 02 — a real Claude Code session started through Nexus and one real diff — plus, in the private channel, the redacted Analytics + Savings screenshots from **each builder** (Aditya and Tushar). See §4.
6. **One continuous take per beat where possible**; total length 3:00 ± 5 s. Rehearse with a timer.

---

## 2. Pre-flight (do this 30 minutes before recording)

- [ ] **App deployed and healthy**: `curl https://<live-url>/api/readyz` shows `provider`, `chain`, `degraded_mode: false` and `cache_entries`. Check `curl -s https://<live-url>/api/config` → `provider`, `provider_requested`, `model`, `features.coach_live`. (Or run `make dev` locally with `PROVIDER=auto` — the default — and `NEXUS_API_KEY` in `.env`.)
- [ ] **Decide the Coach story before you record.** With a key configured, `coach_live: true` and the Coach card shows **Live** (or **Saved** on a cache hit). With **no key**, the server resolves to `stub`, `coach_live: false`, and the Coach card honestly shows a **Quick take** chip and the authored feedback — say that on camera; do not pretend it is live.
- [ ] **Fresh browser profile** on the phone (or Settings → Reset) so the demo opens on **Welcome**, not the Map. (Progress lives in IndexedDB on the device — no account.)
- [ ] **Warm the Python code lab once while online**: open any lesson's Code step (e.g. The Line → step 4) before recording so the first CDN load of Pyodide (~v314.0.8) is out of the way. Pyodide is **not** cached by the service worker, so the device must be online when the code lab is shown.
- [ ] **Pre-warm the Coach cache** (optional, recommended): run the exact demo answers once, online, in the same order with **no hints and no retries** — the server cache key includes `step_id`, normalised answer, the recent-misconception tags, attempt number and `hint_used`. A hit shows **Saved**; a miss calls the live model (usually 1–3 s) and shows **Live**. Both are honest.
- [ ] **Airplane-mode rehearsal**: confirm the phone's network toggle (or the browser's offline mode) actually fires the `offline` event — the top pill must read **"Offline — lessons still work. Coach needs a connection."**
- [ ] **Second, pre-completed profile** (optional, for the Journey Complete beat): a second browser profile where all ten lessons are marked complete, so you can show **"Every track, complete."** — or simply end the demo on the Map after the last lesson. Do not fake completion on the main profile.
- [ ] **Claude Code via Nexus session ready** in a terminal tab: run `nexus login`, then `nexus claude` (Nexus **Auto** model option). Have one real commit/diff from this build visible in the session (`git show --stat 4172f22` or the agent's edit view) — something the agent actually wrote, e.g. the provider chain or the Pyodide code lab.
- [ ] **Redacted dashboard screenshots** ready in a viewer: **Analytics** and **Savings** from **both** builder accounts (Aditya + Tushar), cropped to show models used and usage/spend during the build window + estimated savings. Use the redacted copies in the video; put the originals in the private channel.
- [ ] **End card** with the live app URL, the public repo URL (`github.com/ADITHYAG73/TeamAGI`) and a QR code to the live URL.
- [ ] **Screen recording**: portrait, 1080p, Do Not Disturb on, notifications off, battery > 50%.

---

## 3. Timestamped script

Voice-over (VO) lines are written to be read at a natural pace (≈ 2.5 words/second). Read them in your own words if that sounds more natural — keep the numbers and the product names exact.

### 0:00–0:18 · Part 01 — The problem (18 s) · *User value (40%)*

**On screen:** phone in hand on the **Welcome** screen (Pip waving, **"Learn AI by doing it."**, the four track chips, **"Start learning"**), then 3 quick cuts of the real lessons — L1 line with red error bars, L2 boundary on the price × temperature plane, and a Python code lab showing **"All tests passed!"** — back to Welcome.

**VO:** "Most people told to 'learn AI' bounce off disconnected tutorials and notebooks. TeamAGI is for students and early-career developers who want to understand machine learning by actually doing it: ten short lessons across four tracks — Classical ML, Deep Learning, Language and Vision — on one tiny lemonade-stand dataset, each ending with real Python you run in the browser."

### 0:18–0:52 · Part 02 — Your walkthrough (34 s) · *Technical execution (30%), Presentation (25%)*

**On screen, in order:**
1. The architecture one-pager (`docs/architecture.html`, or the system diagram in `docs/ARCHITECTURE.md` §2): phone PWA (incl. Pyodide code lab) → one Go binary → provider chain with `PROVIDER=auto`.
2. Repo tree (`web/` React + Vite + TypeScript PWA, `server/` Go stdlib single binary, `docs/`).
3. Terminal: the Claude Code session launched with `nexus login` → `nexus claude`, with **Nexus Auto** visible, and **one real diff** the agent produced in this build (e.g. the four-track curriculum + Python code lab commit).
4. Redacted **Analytics** + **Savings** screenshots — Aditya's, then Tushar's — with the "models used" and "estimated savings" rows visible (billing fields cropped).

**VO:** "We built a React and TypeScript PWA that runs offline, embedded in a single Go binary that serves the app and one model endpoint: POST /api/feedback. Every answer is graded instantly on the device; the code labs run real Python in the browser with Pyodide in a Web Worker. On three Explain steps a Go server builds the prompt from embedded content and calls the model — with PROVIDER=auto it uses whichever key is configured: Nexus, Fireworks, a free-tier endpoint, or a local Ollama; with no key it serves an authored quick take. We wrote it in Claude Code connected to Fireworks Nexus — nexus login, then nexus claude, on the Nexus Auto model option. This is the session and one of the diffs it wrote. Each builder's Analytics and Savings dashboards are in the private submission channel."

### 0:52–1:00 · Part 03 — Demo opens (8 s)

**Do:** Fresh browser → open the live URL → **Welcome** → tap **"Start learning"** → **Track Map**: four track cards — **Classical ML**, **Deep Learning**, **Generative AI · Language**, **Generative AI · Vision** — the first lesson of every track open (The Line, Backpropagation, Next Token, Convolution), the rest locked behind it; stat strip **0 pts this week · 0 day streak · 0/10 lessons**; bottom nav **Learn · Leaderboard · Squad · Profile**; Pip idle in the header.

**VO:** "Here's the app on a phone, fresh, no account — four tracks, ten lessons, and the first lesson of every track is open."

### 1:00–1:20 · Part 03 — L1 The Line + the Python code lab (20 s) · *User value, technical execution*

1. **Hook — "Make a guess"** ("Ten days at a lemonade stand. Tomorrow will be 30 °C. How many cups will you sell?"): tap **"About 39 cups"** → **Check** → verdict **"Nice!"** + *"Yes — you just ran a model in your head: follow the trend of the dots up to 30 °C."* — Pip switches to a happy face, a soft chime plays and the phone gives a gentle haptic → **Continue**.
2. **Explore — "Draw the line"**: drag the two handles so the line climbs with temperature (slope ≈ 2.5, intercept ≈ −35) → **Error** falls live from **95.8** to about **12** (green) → **Check** → *"That is a best-fit line: about 2.5 extra cups for every extra degree."* → **Continue**.
3. **Check — "What did you build?"**: pick **"It is the best line because its total error is smallest — day 7 can still miss."** → **Check** → **"Nice!"** + the aha line → **Continue**.
4. **Code — "Code the error"** (the Python code lab): the step shows **Pseudocode** (3 numbered lines) and **Your Python** with the starter `mean_squared_error` and 3 tests listed. Press **Run tests** → **0 / 3 tests passed** (Pip "oops", low chime); press **Run tests** again → still failing; now **Show solution** appears (after two failed runs) → **Copy into editor** → **Run tests** → **"All tests passed! (3 / 3)"** → **Continue** unlocks → **Finish lesson** → sheet **"Lesson 1 complete"** with Pip celebrating, the completion fanfare + haptic, the aha line, mastery bars, **"Try a harder one"**, **"Next: The Boundary"**.

**VO:** "Lesson one: a model is a line with two knobs. Drag it and the red error bars shrink — best fit means smallest total error. Then the code lab: pseudocode, a starter function, and real Python tests running in the browser. The starter fails, the solution unlocks after two tries, and all three tests pass — that's the exact quantity the line was minimising."

### 1:20–1:40 · Part 03 — L2 The Boundary + the deliberately wrong answer (20 s) · *User value 40% — the differentiator*

1. **Hook — "Sold out?"**: the "?" dot sits at 26 °C / $2.50, right on day 6. Tap **"Sold out"** → **Check** → **Continue**.
2. **Explore — "Draw the boundary"**: drag the line down to about **23.5 °C** → **9/10 right** → **Check** → *"9 out of 10 — the best any straight line can do here. One day always lands on the wrong side."* → **Continue**.
3. **Explain — "Explain your call"**: type **on camera, character by character**:

   > `Yes, 26 is above the line, so it's a cold day and nobody will buy lemonade.`

   Tap **Check**. The local verdict appears instantly: headline **"Right call, wrong reason"** (Pip "oops"). The **Coach** card arrives — chip **Live** if a model key is configured (or **Saved** on a cache hit) — quoting your own words *"26 is above the line"*, tagging **Boundary side flipped**, and saying the reason is backwards: above the line means hotter, not colder. **If no key is configured, the card shows the Quick take chip and the same authored feedback — say so honestly on camera.** A **Next step** card offers **"Review this idea"**. Tap **Finish lesson** → **"Lesson 2 complete"** → **"Next: The Neuron"**.

**VO:** "Lesson two turns the line into a yes-or-no boundary. Watch this: I give a deliberately wrong reason — I say above the line means colder. The app grades my call right and my reason wrong, and the Coach quotes my own words back and fixes exactly that misconception. This is a live model answer, not a canned hint."

> **Honesty line (say it if the chip is Quick take):** "Right now the Coach is serving its authored quick take — the server has no live model key — and the lesson still completes."

### 1:40–1:52 · Part 03 — L3 The Neuron (12 s)

1. **Hook — "Compute z"**: z = 1·temp − 2·price − 20 at 30 °C, $3.00 → pick **"z = 4"** → **Check** → **Continue**.
2. **Explore — "Turn the knobs"**: sliders **w_temp**, **w_price**, **bias** → set w_temp = 1, w_price = 0, bias = −23.5 → **9/10 right** → **Check** → **Continue**.
3. **Check — "Stack them"**: scrub **Neurons 1 → 2 → many** (9/10 → 10/10 → 10/10) → pick **"Each neuron is a line; combining two through the activation makes a bent boundary."** → **Check** → **Finish lesson** → **"Next: Downhill"**.

**VO:** "Lesson three: the same boundary, computed — weights tilt it, bias slides it. One neuron is a straight line; stack two and the activation bends it."

### 1:52–2:04 · Part 03 — L4 Downhill (12 s)

1. **Hook — "Big steps?"**: pick **"Steps overshoot the bottom, and the error can blow up."** → **Check** → **Continue**.
2. **Explore — "Take steps"**: tap learning rate **2**, press **"Take a step"** three times → **Loss** climbs past **100,000** and reads **exploded** → **Reset** → learning rate **0.3** → press **×10** → **Loss 12.3** (green) → **Check** → **Continue**.

**VO:** "Lesson four: training steps downhill on squared error. Learning rate 2.0 overshoots and the loss explodes; 0.3 settles at the same line I dragged in lesson one."

### 2:04–2:22 · Part 03 — Offline failure handling + recovery (18 s) · *Technical execution 30%*

1. **Turn on Airplane Mode on camera.** The pill at the top reads **"Offline — lessons still work. Coach needs a connection."**
2. **Explain — "Why did it explode?"**: type `Each step was too big, so it overshot the bottom. I'd lower the learning rate.` → tap **Check**. The verdict is **instant and local** (**"Nice!"**). The **Coach** card shows the **Quick take** chip and **"Offline — here's the quick take:"** followed by the authored text *"Exactly: at 2.0 each step overshoots the bottom and lands higher on the other side. A smaller rate takes shorter steps and the loss settles."* The retry button is disabled and reads **"Coach needs a connection"**. The step still completes.
3. **Turn Airplane Mode off.** Pill **"Back online"** appears for 1.5 s; the button becomes **"Coach is back — get feedback"**. Tap it → skeleton *"Coach is reading your answer…"* (or *"Coach is in quick-take mode…"* if no key) → the Coach text with **Live** (or **Quick take**). Tap **Continue** → **"Lesson 4 complete"** → **"Next: Next Token"**.

**VO:** "Now airplane mode. The lesson keeps working — grading is local — and the Coach degrades to an authored quick take that still names my mistake. Back online: one tap gets the live Coach answer. The model is an enhancement, never a dependency."

> **Copy note (verified in code):** when the device is offline the card header is **"Offline — here's the quick take:"** and the button reads **"Coach needs a connection"** (disabled). The string **"Coach is taking a break. Here's the quick take:"** with **"Try Coach again"** appears on a timeout / server error / rate limit, not on airplane mode. Both paths land in the same authored fallback.

### 2:22–2:32 · Part 03 — L5 Next Token (10 s)

1. **Hook — "What comes next?"**: pick **"A probability for every word it knows; then one is picked."** → **Check** → **Continue**.
2. **Explore — "Generate"**: context `it was`. Tap a bar (or **Sample**) three times → set **Temperature** to **0.2**, tap **"Run 3 generations at 0.2"**; set it to **2.0**, tap **"Run 3 generations at 2.0"** → **Check** → **Continue**.
3. **Explain — "Why not the top word?"** (illustrative bars: **sold 45% · ran 20% · other words 35%**): type `It samples from the probabilities instead of always taking the tallest bar, so ran can still be picked. Lower the temperature so sold wins more often.` → **Check** → local verdict **"Nice!"** and the Coach card. *(The lesson's fourth step, **Code — "Temperature and softmax"**, is the same code-lab pattern as L1; skip it in the 3:00 take and mention "every lesson ends with a code lab" in the VO.)*

**VO:** "Lesson five: a language model is the same classifier fed its own output — tap to sample the next word and watch temperature flatten the bars. The tracks go on: backpropagation, embeddings, attention, convolution and diffusion — ten lessons, each with its own code lab."

### 2:32–2:42 · Part 03 — Journey Complete + persistence (10 s)

1. **Journey Complete** screen (from a second profile with all ten lessons done, or after the last lesson): Pip celebrating, **"Every track, complete."** — *"All 10 lessons across Classical ML, Deep Learning, Language and Vision — from a line of best fit to denoising an image."* — mastery bars for the 20 concepts, badges, **"Share your journey"**, and a **"Keep going"** list of all four tracks with **"Back to map"**.
2. Tap **"Back to map"** → the Map shows the **"Journey complete · See your journey"** card, four completed track cards with progress rings and mastery pills.
3. **Close the tab and reopen the URL** → the same completed Map is still there — progress and mastery persisted on the device in IndexedDB, no account.

**VO:** "Four tracks, ten lessons, every one with interactive work and real Python — and close the tab, reopen it, and everything is still here, on the device."

> If you want the **"Pick up where you left off"** resume card on camera instead, reload the tab **mid-lesson** (for example on L3) — that card appears whenever a session is in progress and is stored.

### 2:42–3:00 · Part 04 — "My favorite feature about Fireworks Nexus is…" (18 s) · *Presentation 25%*

**On screen:** talking head (or the completed Map) → end card with **live URL**, **repo URL** and QR code.

**VO:** "My favorite feature about Fireworks Nexus is the Auto model option: one key and one OpenAI-compatible endpoint, so our coding agent just worked — it wrote the Go provider chain, the four-track curriculum and the Python code lab through Nexus, and the same endpoint answers our learners' answers at runtime. And when the model is slow, unconfigured or we're offline, the lesson still finishes — that's the engineering we're proudest of."

---

## 3b. Optional multiplayer + social beat (~20 s) — only if you have slack

**Optional — skip it if time is tight.** The 3:00 core above stays intact; this beat is an add-on (it makes the video ~3:20, or fits inside Part 03 if you shorten another beat by 20 s). It needs a network connection and a deployed `PUBLIC_BASE_URL` for the share-card preview. No email or password appears on screen — only a display handle.

**On screen, in order (≈20 s):**
1. **Create profile** — on the Map, tap the card **"Join the weekly leaderboard"** (kicker: *"Optional · no email or password"*) → the **"Leaderboard profile"** sheet → type a handle (e.g. `Aditya`) → **"Create profile"**. The Map card now reads **"Playing as Aditya"** with **"pts this week"** and **"day streak"**, plus **Leaderboard / Squad / Profile** buttons — also reachable from the bottom nav.
2. **Leaderboard** — tap the bottom nav **Leaderboard** (or the card button): **"Weekly leaderboard"**, tabs **Global | Squad**, a row highlighted **"you"**, and the countdown **"Resets in …"**.
3. **Squad invite link** — tap the bottom nav **Squad** → type a squad name → **"Create squad"** → the sheet shows the 6-character code and **"Invite link"** `…/#/join/<CODE>` with **Copy link / Share / LinkedIn**. (Optionally open the link on a second device: **"Join squad <CODE>"** → **"Create profile & join <CODE>"**.)
4. **LinkedIn share card** — open **Journey Complete** (or a Lesson Complete sheet) → **"Share on LinkedIn"** opens the public card `/share/<playerId>` (OpenGraph title **"<handle> on TeamAGI"**, showing handle, badges and weekly points). Show the card page, then close the LinkedIn tab without posting.

**VO:** "Optional and opt-in: just a handle, no email or password. Points are awarded by the server, squads join through a link, and the weekly leaderboard resets Monday midnight UTC — and the lessons still work offline without any of it."

**Honesty notes for this beat:** say "opt-in" and "no email or password"; points are server-awarded (+10 lesson, +5 stretch, +3 explain, +1 daily); multiplayer state is a small JSON file on the server, so it is demo-scale. Do not show a real LinkedIn post or any personal account details.

---

## 4. The Nexus connection — what to show and where

| Where | What | Notes |
|---|---|---|
| Video, Part 02 | Claude Code started via `nexus login` → `nexus claude`, **Nexus Auto** visible, plus one real diff the agent produced | Must be a real session from this build; no edits to the output |
| Video, Part 02 | Redacted **Analytics** + **Savings** screenshot per builder (Aditya, then Tushar) | Crop account/billing fields; never show a key |
| Private submission channel | Full redacted **Analytics + Savings** screenshots from **each builder's registered account** (Aditya + Tushar), with models used, usage/spend in the build window, and estimated savings | Official requirement — one set per builder (COMPLIANCE §1 row 5) |
| Private submission channel | A short note per builder: how they connected their Nexus activity to this project | e.g. Claude Code via `nexus claude` on Auto for `web/` and `server/`; the runtime Coach's primary provider |

**Be precise on camera:** say the coding agent was Claude Code connected to Fireworks Nexus with the **Nexus Auto** model option, and that the app's server runs `PROVIDER=auto` (the default), which resolves to the Nexus-scoped key with model `auto` when `NEXUS_API_KEY` is set (Nexus → Fireworks → FreeAlt → stub; Ollama only when `PROVIDER=ollama`). Do **not** claim the Nexus Pass includes platform inference credits — that is still an open question (COMPLIANCE §5 #7–8).

---

## 5. Mapping to the Indie judging weights

| Criterion | Weight | Where the video earns it |
|---|---|---|
| **User value** | 40% | 0:00–0:18 (concrete learner + task); 1:00–1:40 (four-track map, full lesson with canvas + Python code lab, the deliberately wrong answer → Coach quotes your words and names **Boundary side flipped**, mascot/sounds); 2:32–2:42 (journey, resume, no account). State the time saved honestly as an estimate: ten lessons, about fifteen minutes. |
| **Technical execution** | 30% | 0:18–0:52 (PWA + Go single binary + provider chain with `PROVIDER=auto` + server-built prompts); 1:00–1:20 (Pyodide in a Web Worker running real tests); **2:04–2:22** (airplane mode → local verdict + authored fallback → reconnect → Coach retry). |
| **Presentation & demo** | 25% | The four parts in order, human-recorded, real screen capture, captions, concrete Nexus connection (Claude Code via Nexus + dashboards). |
| **Documentation** | 5% | Not in the video: README 3-command run (`make dev`, stub, no key), env names, model settings, AI-assistance disclosure, prior-work credits, Nexus-usage note. |
| **Nexus use** (gate) | required | Part 02 + per-builder Analytics/Savings screenshots in the private channel. |

---

## 6. Dry-run checklist (run twice before the real take)

- [ ] Timer: every beat lands within ±3 s of its slot; total 3:00.
- [ ] Fresh profile shows **Welcome** ("Learn AI by doing it." / **"Start learning"**), not Map.
- [ ] Map shows **four track cards** with the first lesson of each track open; bottom nav **Learn · Leaderboard · Squad · Profile** visible.
- [ ] L1 code lab: starter fails **0 / 3**, **Show solution** appears after 2 failed runs, **Copy into editor** → **All tests passed! (3 / 3)**, Continue unlocks.
- [ ] L2 wrong answer shows **"Right call, wrong reason"** and the Coach quotes **"26 is above the line"** with the **Boundary side flipped** chip — **Live/Saved** with a key, **Quick take** without.
- [ ] Mascot reacts (happy on correct, oops on wrong, celebrate on Lesson Complete); chime audible on the recording; haptic on a real phone.
- [ ] Airplane mode: pill **"Offline — lessons still work. Coach needs a connection."**; Coach card **"Offline — here's the quick take:"**; button disabled **"Coach needs a connection"**.
- [ ] Reconnect: **"Back online"** pill → button **"Coach is back — get feedback"** → live text with **Live** chip (or Quick take if no key).
- [ ] L4: lr **2** explodes on the third **Take a step**; **Reset** → **0.3** → **×10** → **Loss 12.3**.
- [ ] L5: three words added and two temperatures run → **Check** passes.
- [ ] Journey Complete (**"Every track, complete."**) → **"Back to map"** → reopen tab → state persists.
- [ ] No API key, email, billing field or notification visible in any frame.
- [ ] (Only if recording the optional §3b multiplayer beat) online: Map card → create a handle → Leaderboard rows + countdown → Squad invite link `#/join/<CODE>` → "Share on LinkedIn" card at `/share/<playerId>` loads with its OpenGraph title.
- [ ] Captions reviewed for exact strings (numbers, "Nexus Auto", "POST /api/feedback", "Pyodide").

**If the live model is unavailable during recording:** the **Saved** chip (cache hit) or **Quick take** chip (authored fallback / no key) shows honestly — do not hide it; say "the Coach is serving its authored quick take right now; the lesson still completes." That is the product's claim, demonstrated.
