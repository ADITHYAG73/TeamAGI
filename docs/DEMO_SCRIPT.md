# TeamAGI — 3-Minute Demo Script (human-recorded)

> **Event:** Fireworks Ultra-fast Buildathon · **Track:** Indie
> **Deadline:** Mon Dec 21, 07:59 UTC = Sun Dec 20, 11:59 PM PST
> **Length:** 3:00. **Format:** real screen capture on a real phone + human voice only. Captions burned in.
> Every on-screen string below was verified against the implemented app (`web/src/content.ts`, `web/src/LessonPlayer.tsx`, `web/src/App.tsx`, `web/src/screens/*`, `web/src/primitives.tsx`) on 2026-12-16.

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

- [ ] **App deployed and healthy**: `curl https://<live-url>/api/readyz` shows `provider`, `chain`, `degraded_mode: false` and `cache_entries` (or run `make dev` locally with `PROVIDER=nexus` + `NEXUS_API_KEY`). Open the URL on the phone **once while online** so the service worker caches the shell.
- [ ] **Fresh browser profile** on the phone (or Settings → Reset) so the demo opens on **Welcome**, not the Map. (Progress lives in IndexedDB on the device — no account.)
- [ ] **Pre-warm the Coach cache** (optional, recommended): run the exact demo answers once, online, in the same order with **no hints and no retries** — the server cache key includes `step_id`, normalised answer, the recent-misconception tags, attempt number and `hint_used`. A hit shows a **Saved** chip instead of **Live**; a miss calls the live model (usually 1–3 s) and shows **Live**. Both are honest and both are fine on camera.
- [ ] **Airplane-mode rehearsal**: confirm the phone's network toggle (or the browser's offline mode) actually fires the `offline` event — the top pill must read **"Offline — lessons still work. Coach needs a connection."**
- [ ] **Claude Code via Nexus session ready** in a terminal tab: run `nexus login`, then `nexus claude` (Nexus **Auto** model option). Have one real commit/diff from this build visible in the session (`git show --stat <commit>` or the agent's edit view) — something the agent actually wrote, e.g. the provider chain or the lesson player.
- [ ] **Redacted dashboard screenshots** ready in a viewer: **Analytics** and **Savings** from **both** builder accounts (Aditya + Tushar), cropped to show models used and usage/spend during the build window + estimated savings. Use the redacted copies in the video; put the originals in the private channel.
- [ ] **End card** with the live app URL, the public repo URL (`github.com/ADITHYAG73/TeamAGI`) and a QR code to the live URL.
- [ ] **Screen recording**: portrait, 1080p, Do Not Disturb on, notifications off, battery > 50%.

---

## 3. Timestamped script

Voice-over (VO) lines are written to be read at a natural pace (≈ 2.5 words/second). Read them in your own words if that sounds more natural — keep the numbers and the product names exact.

### 0:00–0:18 · Part 01 — The problem (18 s) · *User value (40%)*

**On screen:** phone in hand on the **Welcome** screen ("Learn AI by doing it."), then 3 quick cuts of the real canvases — L1 line with red error bars, L2 boundary on the price × temperature plane, L3 neuron sliders — back to Welcome.

**VO:** "Most people told to 'learn AI' bounce off disconnected tutorials and notebooks. TeamAGI is for students and early-career developers who want to understand machine learning by actually doing it: five short lessons on one tiny lemonade-stand dataset, from drawing a line of best fit to predicting the next word."

### 0:18–0:52 · Part 02 — Your walkthrough (34 s) · *Technical execution (30%), Presentation (25%)*

**On screen, in order:**
1. The architecture one-pager (`docs/architecture.html`, or the system diagram in `docs/ARCHITECTURE.md` §2): phone PWA → one Go binary → provider chain.
2. Repo tree (`web/` React + Vite + TypeScript PWA, `server/` Go stdlib single binary, `docs/`).
3. Terminal: the Claude Code session launched with `nexus login` → `nexus claude`, with **Nexus Auto** visible, and **one real diff** the agent produced in this build.
4. Redacted **Analytics** + **Savings** screenshots — Aditya's, then Tushar's — with the "models used" and "estimated savings" rows visible (billing fields cropped).

**VO:** "We built a React and TypeScript PWA that runs offline, embedded in a single Go binary that serves the app and one model endpoint: POST /api/feedback. Every answer is graded instantly on the device; on the three Explain steps a Go server builds the prompt from embedded content and calls the model. We wrote it in Claude Code connected to Fireworks Nexus — nexus login, then nexus claude, on the Nexus Auto model option. This is the session and one of the diffs it wrote. Each builder's Analytics and Savings dashboards are in the private submission channel. The server's primary live provider is the Nexus-scoped key with model auto."

### 0:52–1:00 · Part 03 — Demo opens (8 s)

**Do:** Fresh browser → open the live URL → **Welcome** → tap **"Start the spine"** → **Lesson Map** (L1 The Line active; L2–L5 locked).

**VO:** "Here's the app on a phone, fresh, no account."

### 1:00–1:14 · Part 03 — L1 The Line (14 s) · *User value*

1. **Hook — "Make a guess"** ("Ten days at a lemonade stand. Tomorrow will be 30 °C. How many cups will you sell?"): tap **"About 39 cups"** → **Check** → verdict **"Nice!"** + *"Yes — you just ran a model in your head: follow the trend of the dots up to 30 °C."* → **Continue**.
2. **Explore — "Draw the line"**: drag the two handles so the line climbs with temperature (slope ≈ 2.5, intercept ≈ −35) → **Error** falls live from **95.8** to about **12** (green) → **Check** → *"That is a best-fit line: about 2.5 extra cups for every extra degree."* → **Continue**.
3. **Check — "What did you build?"** ("Your best line still misses day 7 by about 10 cups. Which statement is true?"): pick **"It is the best line because its total error is smallest — day 7 can still miss."** → **Check** → **"Nice!"** + *"Best fit = smallest total error. That is the whole trick."* + the aha line *"Nobody told the computer the rule. 'Best fit' is just the line that leaves the smallest total error."* → **Finish lesson** → sheet **"Lesson 1 complete"** → **"Next: The Boundary"**.

**VO:** "Lesson one: a model is a line with two knobs. Drag it and the red error bars shrink — best fit means smallest total error, not zero error."

### 1:14–1:36 · Part 03 — L2 The Boundary + the deliberately wrong answer (22 s) · *User value 40% — the differentiator*

1. **Hook — "Sold out?"**: the "?" dot sits at 26 °C / $2.50, right on day 6. Tap **"Sold out"** → **Check** → *"Good call. It matches day 6 exactly (26 °C, $2.50), and day 6 sold out."* → **Continue**.
2. **Explore — "Draw the boundary"**: drag the line down to about **23.5 °C** → **9/10 right** → **Check** → *"9 out of 10 — the best any straight line can do here. One day always lands on the wrong side."* → **Continue**.
3. **Explain — "Explain your call"**: type **on camera, character by character**:

   > `Yes, 26 is above the line, so it's a cold day and nobody will buy lemonade.`

   Tap **Check**. The local verdict appears instantly: headline **"Right call, wrong reason"**. The **Coach** card arrives (chip **Live** or **Saved**) quoting your own words — *"26 is above the line"* — tagging **Boundary side flipped**, and saying the reason is backwards: above the line means hotter, not colder. (If the live model is unavailable, the same authored fallback appears with a **Quick take** chip — read it as-is.) A **Next step** card offers **"Review this idea"**. Tap **Finish lesson** → **"Lesson 2 complete"** → **"Next: The Neuron"**.

**VO:** "Lesson two turns the line into a yes-or-no boundary. Watch this: I give a deliberately wrong reason — I say above the line means colder. The app grades my call right and my reason wrong, and the Coach quotes my own words back and fixes exactly that misconception. This is a live model answer, not a canned hint."

### 1:36–1:50 · Part 03 — L3 The Neuron (14 s)

1. **Hook — "Compute z"**: z = 1·temp − 2·price − 20 at 30 °C, $3.00 → pick **"z = 4"** → **Check** → *"30 − 6 − 20 = 4. Positive, so the neuron leans 'sold out'."* → **Continue**.
2. **Explore — "Turn the knobs"**: sliders **w_temp**, **w_price**, **bias** → set w_temp = 1, w_price = 0, bias = −23.5 → **9/10 right** → **Check** → *"Same boundary as Lesson 2 — now written as weights. The sigmoid turns z into a probability."* → **Continue**.
3. **Check — "Stack them"**: scrub **Neurons 1 → 2 → many** (9/10 → 10/10 → 10/10) → pick **"Each neuron is a line; combining two through the activation makes a bent boundary."** → **Check** → **Finish lesson** → **"Next: Downhill"**.

**VO:** "Lesson three: the same boundary, computed — weights tilt it, bias slides it. One neuron is a straight line; stack two and the activation bends it."

### 1:50–2:02 · Part 03 — L4 Downhill (12 s)

1. **Hook — "Big steps?"**: pick **"Steps overshoot the bottom, and the error can blow up."** → **Check** → **Continue**.
2. **Explore — "Take steps"**: tap learning rate **2**, press **"Take a step"** three times → **Loss** climbs past **100,000** and reads **exploded**, caption *"Loss exploded past 100,000 — each step overshot the bottom. Reset and try a smaller rate."* → **Reset** → learning rate **0.3** → press **×10** → **Loss 12.3** (green) → **Check** → *"Training found the same line you dragged in Lesson 1 — nobody told it the answer."* → **Continue**.

**VO:** "Lesson four: training steps downhill on squared error. Learning rate 2.0 overshoots and the loss explodes; 0.3 settles at the same line I dragged in lesson one."

### 2:02–2:20 · Part 03 — Offline failure handling + recovery (18 s) · *Technical execution 30%*

1. **Turn on Airplane Mode on camera.** The pill at the top reads **"Offline — lessons still work. Coach needs a connection."**
2. **Explain — "Why did it explode?"**: type `Each step was too big, so it overshot the bottom. I'd lower the learning rate.` → tap **Check**. The verdict is **instant and local** (**"Nice!"**). The **Coach** card shows the **Quick take** chip and **"Offline — here's the quick take:"** followed by the authored text *"Exactly: at 2.0 each step overshoots the bottom and lands higher on the other side. A smaller rate takes shorter steps and the loss settles."* The retry button is disabled and reads **"Coach needs a connection"**. The step still completes.
3. **Turn Airplane Mode off.** Pill **"Back online"** appears for 1.5 s; the button becomes **"Coach is back — get feedback"**. Tap it → skeleton *"Coach is reading your answer…"* → the live Coach text with a **Live** chip. Tap **Continue** → **"Lesson 4 complete"** → **"Next: Next Token"**.

**VO:** "Now airplane mode. The lesson keeps working — grading is local — and the Coach degrades to an authored quick take that still names my mistake. Back online: one tap gets the live Coach answer. The model is an enhancement, never a dependency."

> **Copy note (verified in code):** when the device is offline the card header is **"Offline — here's the quick take:"** and the button reads **"Coach needs a connection"** (disabled). The string **"Coach is taking a break. Here's the quick take:"** with **"Try Coach again"** appears on a timeout / server error / rate limit, not on airplane mode. Both paths land in the same authored fallback.

### 2:20–2:32 · Part 03 — L5 Next Token (12 s)

1. **Hook — "What comes next?"**: pick **"A probability for every word it knows; then one is picked."** → **Check** → **Continue**.
2. **Explore — "Generate"**: context `it was`. Tap a bar (or **Sample**) three times → set **Temperature** to **0.2**, tap **"Run 3 generations at 0.2"**; set it to **2.0**, tap **"Run 3 generations at 2.0"** → **Check** → *"Context in, probabilities out, sample, append, repeat. That is generation."* → **Continue**.
3. **Explain — "Why not the top word?"** (illustrative bars: **sold 45% · ran 20% · other words 35%**): type `It samples from the probabilities instead of always taking the tallest bar, so ran can still be picked. Lower the temperature so sold wins more often.` → **Check** → local verdict **"Nice!"** and the Coach card → **Finish lesson** → **"Lesson 5 complete"** → **"See the whole spine"**.

**VO:** "Lesson five: a language model is the same classifier fed its own output — tap to sample the next word and watch temperature flatten the bars."

### 2:32–2:42 · Part 03 — Spine Complete + resume (10 s)

1. **Spine Complete** screen: **"Spine complete" · "One idea, five times."** with the spine picture and the mastery bars for all ten concepts.
2. Tap **"Back to map"** → the Map shows the **"Spine complete — Replay any lesson below."** card and five checked nodes with mastery bands.
3. **Close the tab and reopen the URL** → the same completed Map is still there — progress and mastery persisted on the device in IndexedDB, no account.

**VO:** "One idea, five times — and close the tab, reopen it, and everything is still here, on the device."

> If you want the **"Pick up: <Lesson> · step N"** resume card on camera instead, reload the tab **mid-lesson** (for example on L3) — that card appears whenever a session is in progress and is stored.

### 2:42–3:00 · Part 04 — "My favorite feature about Fireworks Nexus is…" (18 s) · *Presentation 25%*

**On screen:** talking head (or the completed Map) → end card with **live URL**, **repo URL** and QR code.

**VO:** "My favorite feature about Fireworks Nexus is the Auto model option: one key and one OpenAI-compatible endpoint, so our coding agent just worked — it wrote the Go provider chain and the lesson runtime through Nexus, and the same endpoint answers our learners' answers at runtime. And when the model is slow or we're offline, the lesson still finishes — that's the engineering we're proudest of."

---

## 3b. Optional multiplayer beat (~20 s) — only if you have slack

**Optional — skip it if time is tight.** The 3:00 core above stays intact; this beat is an add-on (it makes the video ~3:20, or fits inside Part 03 if you shorten another beat by 20 s). It needs a network connection and a deployed `PUBLIC_BASE_URL` for the share-card preview. No email or password appears on screen — only a display handle.

**On screen, in order (≈20 s):**
1. **Create profile** — on the Map, tap the card **"Join the weekly leaderboard"** (kicker: *"Optional · no email or password"*) → the **"Leaderboard profile"** sheet → type a handle (e.g. `Aditya`) → **"Create profile"**. The Map card now reads **"Playing as Aditya"** with **"pts this week"** and **"day streak"**, plus **Leaderboard / Squad / Profile** buttons.
2. **Leaderboard** — tap **Leaderboard**: **"Weekly leaderboard"**, tabs **Global | Squad**, a row highlighted **"you"**, and the countdown **"Resets in …"**. Footer: *"Points: lesson +10 · stretch +5 · explain +3 · daily visit +1. Resets Monday 00:00 UTC."*
3. **Squad invite link** — tap **Squad** → type a squad name → **"Create squad"** → the sheet shows the 6-character code and **"Invite link"** `…/#/join/<CODE>` with **Copy link / Share / LinkedIn**. (Optionally open the link on a second device: **"Join squad <CODE>"** → **"Create profile & join <CODE>"** → **"You're in <Name>."**)
4. **LinkedIn share card** — open **Spine Complete** (or a Lesson Complete sheet) → **"Share on LinkedIn"** opens the public card `/share/<playerId>` (OpenGraph title **"<handle> on TeamAGI"**, description **"<N> lessons · <N>/5 mastery · <P> points this week — learn AI by doing, from a line of best fit to a generated token."**). Show the card page, then close the LinkedIn tab without posting.

**VO:** "Optional and opt-in: just a handle, no email or password. Points are awarded by the server, squads join through a link, and the weekly leaderboard resets Monday midnight UTC — and the spine still works offline without any of it."

**Honesty notes for this beat:** say "opt-in" and "no email or password"; points are server-awarded (+10 lesson, +5 stretch, +3 explain, +1 daily); multiplayer state is a small JSON file on the server, so it is demo-scale. Do not show a real LinkedIn post or any personal account details.

---

## 4. The Nexus connection — what to show and where

| Where | What | Notes |
|---|---|---|
| Video, Part 02 | Claude Code started via `nexus login` → `nexus claude`, **Nexus Auto** visible, plus one real diff the agent produced | Must be a real session from this build; no edits to the output |
| Video, Part 02 | Redacted **Analytics** + **Savings** screenshot per builder (Aditya, then Tushar) | Crop account/billing fields; never show a key |
| Private submission channel | Full redacted **Analytics + Savings** screenshots from **each builder's registered account** (Aditya + Tushar), with models used, usage/spend in the build window, and estimated savings | Official requirement — one set per builder (COMPLIANCE §1 row 5) |
| Private submission channel | A short note per builder: how they connected their Nexus activity to this project | e.g. Claude Code via `nexus claude` on Auto for `web/` and `server/`; the runtime Coach's primary provider |

**Be precise on camera:** say the coding agent was Claude Code connected to Fireworks Nexus with the **Nexus Auto** model option, and that the app's server is configured with `PROVIDER=nexus` (Nexus-scoped key, model `auto`) as its primary live rung. Do **not** claim the Nexus Pass includes platform inference credits — that is still an open question (COMPLIANCE §5 #7–8).

---

## 5. Mapping to the Indie judging weights

| Criterion | Weight | Where the video earns it |
|---|---|---|
| **User value** | 40% | 0:00–0:18 (concrete learner + task); 1:00–1:36 (full spine on screen; the deliberately wrong answer → Coach quotes your words and names **Boundary side flipped**); 2:32–2:42 (resume, no account). State the time saved honestly as an estimate: five lessons, about eight minutes. |
| **Technical execution** | 30% | 0:18–0:52 (PWA + Go single binary + provider chain + server-built prompts); **2:02–2:20** (airplane mode → local verdict + authored fallback → reconnect → live Coach, one tap). |
| **Presentation & demo** | 25% | The four parts in order, human-recorded, real screen capture, captions, concrete Nexus connection (Claude Code via Nexus + dashboards). |
| **Documentation** | 5% | Not in the video: README 3-command run (`make dev`, stub, no key), env names, model settings, AI-assistance disclosure, prior-work credits. |
| **Nexus use** (gate) | required | Part 02 + per-builder Analytics/Savings screenshots in the private channel. |

---

## 6. Dry-run checklist (run twice before the real take)

- [ ] Timer: every beat lands within ±3 s of its slot; total 3:00.
- [ ] Fresh profile shows **Welcome**, not Map.
- [ ] L2 wrong answer shows **"Right call, wrong reason"** and the Coach quotes **"26 is above the line"** with the **Boundary side flipped** chip.
- [ ] Airplane mode: pill **"Offline — lessons still work. Coach needs a connection."**; Coach card **"Offline — here's the quick take:"**; button disabled **"Coach needs a connection"**.
- [ ] Reconnect: **"Back online"** pill → button **"Coach is back — get feedback"** → live text with **Live** chip.
- [ ] L4: lr **2** explodes on the third **Take a step**; **Reset** → **0.3** → **×10** → **Loss 12.3**.
- [ ] L5: three words added and two temperatures run → **Check** passes.
- [ ] Spine Complete → Back to map → **"Spine complete — Replay any lesson below."** → reopen tab → state persists.
- [ ] No API key, email, billing field or notification visible in any frame.
- [ ] (Only if recording the optional §3b multiplayer beat) online: Map card → create a handle → Leaderboard rows + countdown → Squad invite link `#/join/<CODE>` → "Share on LinkedIn" card at `/share/<playerId>` loads with its OpenGraph title.
- [ ] Captions reviewed for exact strings (numbers, "Nexus Auto", "POST /api/feedback").

**If the live model is unavailable during recording:** the **Saved** chip (cache hit) or **Quick take** chip (authored fallback) shows honestly — do not hide it; say "the Coach is serving its authored fallback right now; the lesson still completes." That is the product's claim, demonstrated.
