# TeamAGI — Submission Checklist (Dec 18–20)

**Everything is due Mon Dec 21, 07:59 UTC = Sun Dec 20, 11:59 PM PST.** Submissions open **Fri Dec 18, 16:00 UTC**. Upload on Dec 18–19 — do not leave the upload to the deadline.

Full rule quotes, judging weights and the per-teammate eligibility gates live in [`COMPLIANCE.md`](./COMPLIANCE.md). This page is the do-list. Demo timing lives in [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md).

---

## Fri Dec 18 — ship the public surface

- [ ] **Secret scan before the repo goes public**: `make check-secrets` and `git log -p --all | grep -E 'fw_|FIREWORKS_API_KEY=.+'` (rotate the key first if anything is found). Confirm `.env` is untracked and `.env.example` has empty/demo values only.
- [ ] **Flip `github.com/ADITHYAG73/TeamAGI` public**. Fresh-clone dry run in a clean folder by the second human: `git clone … && cd TeamAGI && make dev` → opens on `http://127.0.0.1:8080` with the stub provider and **no API key**.
- [ ] **Live URL deployed** (Fly.io app `teamagi-nexus`): `curl -s https://<live-url>/api/healthz` → `{"status":"ok"}`; `curl -s https://<live-url>/api/readyz` → check `provider`, `chain`, `degraded_mode`, `content_version`. Open the URL on a phone and complete one Explain step live.
- [ ] **README is judge-ready** (5% Documentation): 3-command run, dependencies, model settings / env var names (`PROVIDER=auto` default, Nexus/Fireworks/FreeAlt/Ollama), four-track / nine-unit / eleven-lesson overview (incl. **Retrieval & RAG**), the six bespoke interactive visuals, Python code lab, Android app section, architecture link, tests/CI, known limitations, **Nexus-usage proof note**, license, **AI-assistance disclosure**, **prior-work** statement. Confirm it matches the deployed commit.
- [ ] **Prompt/content freeze** for the build window; pre-warm the Coach cache (`make seed-cache`) with the demo answers if the cache seed is being used.
- [ ] **Re-check the pending rules pages** (COMPLIANCE §5): `/rules`, `/what-to-submit`, `/registration` — video length/caption rules, final weights, exact HackerSquad intake link, Nexus verification fields.

## Sat Dec 19 — record and upload

- [ ] **Dry run on the phone** with [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) §6 checklist (fresh profile, four-track map with 0/11 lessons, L1 Python code lab starter fails → solution passes, L2 wrong answer → "Right call, wrong reason", airplane mode → "Offline — here's the quick take:" → reconnect → "Coach is back — get feedback", Journey Complete + reopen). Optional **Android app demo path**: install the `teamagi-debug-apk` artifact from the `android.yml` workflow on the phone over wireless debugging with `adb reverse tcp:8080 tcp:8080` ([`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) §7, [`../android/README.md`](../android/README.md)) — note it is a debug WebView wrapper around the local server.
- [ ] **Record the 3-minute video**: human voice only, real screen capture, no AI-generated video or voice, captions burned in. Four parts in order:
  - **01 The problem** — 0:00–0:18
  - **02 Your walkthrough** — 0:18–0:52, incl. Claude Code via `nexus login` → `nexus claude` (Nexus Auto) and one real diff
  - **03 A working demo** — 0:52–2:42, incl. the four-track map, a lesson's Python code lab (pseudocode → starter fails → solution passes), mascot/sounds, the L2 deliberately-wrong-answer Coach moment (Live with a key, or honestly Quick take without one), and the airplane-mode failure → recovery moment
  - **04 "My favorite feature about Fireworks Nexus is…"** — 2:42–3:00, with end card (live URL, repo URL, QR)
  - **Optional:** the video may also show the ~20-second social/leaderboard beat (create profile → weekly leaderboard → squad invite link → LinkedIn share card; [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) §3b) and/or the ~15-second Retrieval & RAG + visuals beat (open **Retrieval & RAG** → drag the query → top-k → code lab; [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) §3c) if there is time — skip them if time is tight; the 3:00 core stands on its own. The demo can also be recorded in the **Android app** (`teamagi-debug-apk`, wireless debugging + `adb reverse tcp:8080 tcp:8080`; [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) §7).
- [ ] **Check every frame for secrets/PII** (no API key, no `.env`, no email, no billing fields, notifications off).
- [ ] **Upload the video to HackerSquad** and confirm it plays back (check processing finished, captions visible). Keep the original file.

## Screenshots — both builders, every day

- [ ] **Aditya (ADITHYAG73)**: redacted **Analytics** + **Savings** screenshots from his registered account — models used, usage/spend during the build window, estimated savings. Crop billing/account fields.
- [ ] **Tushar (tkanhe)**: same, from his own registered account.
- [ ] **Short note per builder**: how that builder connected their Nexus activity to the project (e.g. Claude Code via `nexus claude` on Nexus Auto for `web/` and `server/`; the server runs `PROVIDER=auto`, which resolves to the Nexus-scoped key with model `auto` when `NEXUS_API_KEY` is set).
- [ ] Keep unedited originals; post the redacted set in the **designated private channel** — never send an API key as proof.

## HackerSquad entry — fields to fill

- [ ] **Project name**: TeamAGI
- [ ] **Track**: Indie (one track, one model option, one entry)
- [ ] **Designated submitter**: one teammate (the other is listed as a builder)
- [ ] **Builders**: Aditya G (`ADITHYAG73`) and Tushar K (`tkanhe`) — every builder who contributed
- [ ] **Coding agent**: Claude Code
- [ ] **Nexus model option**: Nexus Auto (`auto`)
- [ ] **Public repo URL**: `https://github.com/ADITHYAG73/TeamAGI`
- [ ] **Live URL**: `https://<live-url>` (confirmed healthy on Dec 20)
- [ ] **Project overview**: intended user, the problem, the approach — four tracks / nine units / eleven lessons (incl. Retrieval & RAG) on one dataset, six bespoke interactive visuals, a Python code lab in every lesson, adaptive Coach, optional Android app (README + `docs/PRODUCT.md` §1)
- [ ] **Demo video**: the uploaded 3-minute video (four parts)
- [ ] **Nexus usage explanation**: coding agent via `nexus login` → `nexus claude` on Nexus Auto for the real feature work (including the four-track redesign and Python code lab in commit `4172f22`, the Android wrapper in `f226b3f`, and the six visuals + Retrieval & RAG lesson in `6c99b79`); per-builder Analytics/Savings screenshots attached in the private channel — still required, see README "Nexus usage"
- [ ] **AI-assistance disclosure** and **prior work**: as in README — AI coding agents wrote the implementation under human supervision; prior work: none, started Dec 15, 2026; `lemonade-10` is synthetic and authored for this project
- [ ] **Limitations / honesty**: state measured vs estimated honestly; no invented numbers (README "Known limitations")

## Sun Dec 20 — freeze, verify, submit

- [ ] **Freeze**: `git tag submission-v1` on the exact submitted commit; push the tag; keep a timestamped archive (e.g. `git archive submission-v1 -o TeamAGI-submission-v1.tar.gz`) — judges assess the version submitted by the cutoff.
- [ ] **Verify the public repo at the tag**: it is public, the fresh clone runs, the live URL still answers, the video link still plays.
- [ ] **Re-verify both teammates' gates** (COMPLIANCE §3): application **approved**, same email across registration / Nexus / HackerSquad / GitHub primary, Nexus Pass claimed and used.
- [ ] **Submit on HackerSquad** and screenshot the confirmation page (keep the confirmation email / entry ID).
- [ ] **Final check before 11:59 PM PST (Dec 21, 07:59 UTC)**: entry status shows submitted, video attached, repo + live links correct.

---

*If a form field, upload, or link fails: screenshot the error immediately, fix and retry, and do not wait until the final hour. Rule details and open questions: [`COMPLIANCE.md`](./COMPLIANCE.md) §5.*
