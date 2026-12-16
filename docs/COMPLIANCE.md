# TeamAGI — Rules Compliance & Judging Alignment

Verified against the official buildathon pages on **2026-12-15**:
[rules](https://ultra-fast-buildathon.fireworks.ai/rules) · [what-to-submit](https://ultra-fast-buildathon.fireworks.ai/what-to-submit) · [prize](https://ultra-fast-buildathon.fireworks.ai/prize) · [kickoff slides](https://ultra-fast-buildathon.fireworks.ai/slides/12-14-26-kickoff) · [landing](https://ultra-fast-buildathon.fireworks.ai/) · [registration](https://ultra-fast-buildathon.fireworks.ai/registration) · [waiver](https://ultra-fast-buildathon.fireworks.ai/waiver)

> **Source conflict:** `/rules` §9 still says "Final criteria and weights are pending", but the Dec 14 kickoff slides publish the Indie weights (40/30/25/5). Plan on the slides; re-check `/rules` before submitting.

---

## 1. Submission checklist

**Deadline for everything: Mon Dec 21, 07:59 UTC = Sun Dec 20, 11:59 PM PST.**

| # | Artifact | Requirement (official wording) | Status |
|---|---|---|---|
| 1 | **Public GitHub repo** | "Create a public GitHub repository for judges to review your projects." "Include setup steps, dependencies and model settings in your public repo so judges can reproduce your results." | ⚠️ repo is **private** today → flip public before submitting (after secret scan) |
| 2 | **Project overview** | "Describe the intended user, the problem, and your approach." | README + `docs/PRODUCT.md` |
| 3 | **Demo video on HackerSquad** | Four parts: **01 The problem** ("Who you're building for, and the task they struggle with today.") · **02 Your walkthrough** ("What you built, how you designed it and how you used Fireworks Nexus with your coding agent and model option.") · **03 A working demo** ("Run the project on screen with a real input. Show what it does and the result.") · **04 Your favorite Nexus feature** ("Say 'My favorite feature about Fireworks Nexus is…' and finish with an example from your build.") | script in `docs/PRODUCT.md` §7 |
| 3b | **Prohibition** | "Record the demo yourself. **AI-generated video and voices are prohibited.**" | human voice, real screen capture only |
| 4 | **Builder and track information** | "List every builder who contributed, your track, coding agent, and Nexus model option." "For a team entry, designate one member to submit." | Aditya G (ADITHYAG73) + Tushar K (tkanhe) · Indie · Claude Code · model option chosen at registration |
| 5 | **Private Nexus usage proof — per builder** | "Include a redacted Nexus dashboard screenshot from each builder's registered account. Show the models used and usage or spend during the build window when visible. Include estimated savings from the dashboard. Add a short note on how each builder connected their Nexus activity to the project." | **both** teammates: own Analytics + Savings screenshots, start capturing now |
| 6 | **Nexus use explanation** | "Every project must demonstrate use of Nexus for meaningful work on the submitted project. Explain how that work contributed to the result." | coding agent via `nexus login` → `nexus claude`; app runtime calls `auto` via the Nexus-scoped key (pending confirmation — see §5) |
| 7 | **Honesty / evidence** | "Show a real run, save the evidence, and distinguish measured results from estimates. Explain material limitations." | README "Known limitations"; no invented numbers |
| 8 | **Prior work + AI disclosure** | "Identify substantial prior work and credit third-party contributions. Explain which parts your team built during the buildathon." "Disclose material AI assistance and be ready to explain your implementation and results." | README "AI assistance" + "Built during the buildathon" sections |
| 9 | **Submit via HackerSquad** | "The organizers will publish the exact intake link and instructions." Submissions open **Dec 18 16:00 UTC**. | watch participant dashboard + Discord |
| 10 | **Timestamped copy** | "Keep a timestamped copy of your entry. Judges assess the version you submit by the cutoff." | git tag `submission-v1` + archive |

**Nexus proof details:** dashboards named are **Analytics** and **Savings**. "Token count, spend, and estimated savings earn no judging points" — they are an eligibility gate only. Redact billing/account fields; never send an API key as proof; use the designated private channel.

---

## 2. Judging matrix — Indie track

Indie track: "For independent builders working solo or with friends, classmates or open-source collaborators." — "an original, ambitious idea that works from start to finish."

| Criterion | Weight | Official "What to show" | What TeamAGI must demonstrate |
|---|---|---|---|
| **User value** | **40%** | "Who it helps and how much time or effort they save." | Name a concrete learner; run the four-track map and a lesson with its Python code lab on screen; show the adaptive Coach changing based on the learner's actual words; state time/effort saved honestly as an estimate |
| **Technical execution** | **30%** | "Run the project end to end. Explain your engineering choices and how you handle failures." | Live phone demo; explain TS PWA + Go single binary + provider chain; **show failure handling on screen** (airplane mode → fallback → recovery) |
| **Presentation and demo** | **25%** | "Explain the problem and your approach, then demonstrate the solution yourself within the time limit." | Follow the 4-part script in order; human-recorded; show a concrete Nexus connection |
| **Documentation** | **5%** | "Include setup steps, dependencies and model settings in your public repo so judges can reproduce your results." | README with 3-command run (`make dev`, stub provider, no key); env var names; model option + settings; AI-assistance disclosure; prior-work credits |
| **Nexus use** | required gate | "Both tracks require proof of Nexus use." | meaningful use in building (coding agent) + per-builder dashboard screenshots |

**Prizes (Indie, per model category — "Open-weight only" and "Open + closed weights"):** 1st $11,000 · 2nd $4,000 · 3rd $3,000. Plus "$10K in additional prizes" (details unpublished).

---

## 3. Per-teammate eligibility gates

Both **Aditya (ADITHYAG73)** and **Tushar (tkanhe)** must individually:

1. **Register individually** — "report their country or region of residence, and receive approval before competing." Check the participant dashboard shows **approved**, not pending.
2. **Use the same email** for registration, Nexus, and HackerSquad. ("Each teammate signs up individually. Use the same email for registration, Nexus and your HackerSquad submission.")
3. **Sign-in provider must verify that email** (Google verified Gmail/Workspace; GitHub primary email verified — a noreply address won't work; LinkedIn verified primary).
4. **Be at least 18** on the date of application.
5. **Build from a permitted location** (sanctions list in the waiver).
6. **One application per person**; team linked via **team code**; max 5 people.
7. **Claim the Nexus Pass** from the redemption email (7 days Nexus Pro free, or $40 credits for existing Nexus users) and use Claude Code via Nexus.

---

## 4. Disqualification risks and safeguards

| Risk | Rule | Safeguard |
|---|---|---|
| Fabricated / edited usage evidence | "Fabricated usage, results, or contributions may disqualify an entry." | Real screenshots from both accounts, captured daily; unedited originals kept; crop only billing/account fields |
| AI-generated video or voice | "AI-generated video and voices are prohibited." | Human voice, real screen capture; no TTS/avatar/B-roll |
| Undisclosed AI assistance | "Disclose material AI assistance and be ready to explain your implementation and results." | README disclosure; both teammates can explain every module |
| Credentials / secrets in public links | "Keep credentials, personal information, and confidential material out of public links and demos." "Never send an API key as proof." | `.gitignore` + `scripts/check-secrets.sh` + `git log -p --all` grep before flipping public; demo uses no real keys on screen |
| Repo still private at judging | "Judges can only score entries they can review." | Flip public before submitting; tag the submitted commit |
| Project started before Dec 14 | "Start a new project during the build period, beginning Monday, December 14." | Git history starts Dec 15; disclose any pre-existing scaffolding |
| Duplicate entries | "Submit each project once under your chosen track and model." | One HackerSquad entry, Indie track, one model option |
| Signup without real Nexus use | "Signup or subscription activation alone is insufficient." | Coding agent via Nexus for real feature work; both dashboards show activity |
| Email mismatch | "The organizers must be able to match each builder's account and usage to the entry." | One email per person across Nexus / registration / HackerSquad / GitHub primary |
| Unlicensed third-party material | "Use only code, models, libraries, frameworks, and datasets that you have permission to use and share." | Own dataset; MIT license; dependency list in README |
| Missed deadline / upload failure | "Start early enough to resolve upload or access problems." | Upload Dec 18–19, not at the deadline; keep timestamped copy + error screenshots |

---

## 5. Open questions to re-check before submitting

1. **Video length limit, presenter rules, languages, captions** — rules §6: "pending".
2. **Exact HackerSquad intake link and instructions** — "will publish".
3. **Final judging criteria and weights** — rules §9 says pending; slides say 40/30/25/5.
4. **Nexus verification steps and which dashboard fields** per model option — "will post before submissions open".
5. **Eligible locations / award allocation / per-teammate vs recipient check** — rules §1, §11.
6. **$10K additional prize categories** — unpublished.
7. **Whether the Nexus-scoped API key (model `auto` only) may be used for in-app inference during the buildathon** — Fireworks CM in Discord (Dec 15, 11:39–11:40 PM) said the Pass gives a Nexus-scoped key usable with the default Fireworks endpoint but only for `auto`, and that for user-end inference in an application they recommend a Fireworks Platform API key instead. Whether demo usage of the Nexus-scoped key is acceptable is **not confirmed**; a follow-up question is drafted but **not sent**.
8. **Whether the Nexus Pass includes any platform inference credits** — unanswered.

---

## 6. Immediate actions (priority order)

1. Confirm both applications show **approved**; same email across Nexus / registration / HackerSquad / GitHub primary.
2. Both claim the Nexus Pass; connect Claude Code via `nexus login` → `nexus claude` with **Nexus Auto**.
3. Save **Analytics + Savings** dashboard screenshots per builder starting today.
4. Keep git history from Dec 15 onward; disclose pre-build components.
5. Prepare README (setup, deps, model settings, credits, AI-assistance disclosure) and the 4-part demo script; record with human voice.
6. Make `github.com/ADITHYAG73/TeamAGI` public + live deploy before **Dec 18 16:00 UTC**; upload Dec 18–19; keep timestamped copy.
7. Re-check `/rules`, `/what-to-submit`, `/registration` on Dec 18–20 for pending items.
