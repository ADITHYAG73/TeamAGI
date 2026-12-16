// #/join/<CODE> — accepts a squad invite. Creates a profile first when needed, then joins.
import { useState } from 'react';
import { HANDLE_ERROR_TEXT, HANDLE_MAX, normalizeInviteCode, socialErrorMessage, validateHandle, type SquadSummary } from '../social';
import type { LocalProgressSnapshot, SocialController, SocialProfile } from '../socialStore';

export interface JoinScreenProps {
  rawCode: string;
  ctrl: SocialController;
  profile: SocialProfile | null;
  online: boolean;
  /** Local progress/attempts, replayed as events when a profile is created. */
  local?: LocalProgressSnapshot | null;
  onMap: () => void;
  onLeaderboard: () => void;
}

export function JoinScreen({ rawCode, ctrl, profile, online, local, onMap, onLeaderboard }: JoinScreenProps) {
  const code = normalizeInviteCode(rawCode);
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<SquadSummary | null>(null);

  const alreadyIn = !!profile && !!code && profile.squadCode === code && !joined;
  const check = validateHandle(handle);

  if (!code) {
    return (
      <div className="screen join-screen">
        <main className="welcome-body">
          <p className="brand">Squad invite</p>
          <h1>That invite link doesn’t look right.</h1>
          <p className="lead">A TeamAGI squad invite ends in a 6-character code, like #/join/AB12CD. Ask your friend to share it again.</p>
          <button type="button" className="btn primary wide" onClick={onMap}>
            Back to map
          </button>
        </main>
      </div>
    );
  }

  async function joinWithProfile() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await ctrl.joinSquad(code!);
    setBusy(false);
    if (res.ok) setJoined(res.value);
    else setError(socialErrorMessage(res.reason));
  }

  async function createAndJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!check.ok || busy) return;
    setBusy(true);
    setError(null);
    const created = await ctrl.createProfile(check.value, local);
    if (!created.ok) {
      setBusy(false);
      setError(socialErrorMessage(created.reason));
      return;
    }
    const res = await ctrl.joinSquad(code!);
    setBusy(false);
    if (res.ok) setJoined(res.value);
    else setError(socialErrorMessage(res.reason));
  }

  if (joined) {
    return (
      <div className="screen join-screen">
        <main className="welcome-body">
          <p className="brand">Squad invite</p>
          <h1>You’re in {joined.name}.</h1>
          <p className="lead">
            {joined.member_count ?? joined.members.length} member{(joined.member_count ?? joined.members.length) === 1 ? '' : 's'} · code <span className="squad-code">{joined.code}</span>.
            Earn points for your squad by finishing lessons, stretches and explain steps.
          </p>
          <div className="btn-col">
            <button type="button" className="btn primary wide" onClick={onLeaderboard}>
              See the squad leaderboard
            </button>
            <button type="button" className="btn ghost wide" onClick={onMap}>
              Back to map
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="screen join-screen">
      <main className="welcome-body">
        <p className="brand">Squad invite</p>
        <h1>Join squad {code}</h1>
        <p className="lead">You’ve been invited to a TeamAGI squad. Squads are groups of up to 20 friends on the weekly leaderboard.</p>

        {alreadyIn ? (
          <>
            <p className="tip" role="note">
              You’re already in this squad.
            </p>
            <div className="btn-col">
              <button type="button" className="btn primary wide" onClick={onLeaderboard}>
                See the squad leaderboard
              </button>
              <button type="button" className="btn ghost wide" onClick={onMap}>
                Back to map
              </button>
            </div>
          </>
        ) : profile ? (
          <>
            <p className="small-print">
              Joining as <strong>{profile.handle}</strong>.{profile.squadCode ? ` You’ll leave your current squad (${profile.squadCode}).` : ''}
            </p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="btn-col">
              <button type="button" className="btn primary wide" onClick={() => void joinWithProfile()} disabled={busy}>
                {busy ? 'Joining…' : `Join squad ${code}`}
              </button>
              <button type="button" className="btn ghost wide" onClick={onMap} disabled={busy}>
                Not now
              </button>
            </div>
          </>
        ) : (
          <form className="form-col" onSubmit={(e) => void createAndJoin(e)} noValidate>
            <p className="small-print">Pick a display handle to join. No email or password — the secret key stays on this device.</p>
            <label className="field-label" htmlFor="join-handle">
              Display handle
            </label>
            <input
              id="join-handle"
              className="text-input"
              type="text"
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value);
                setError(null);
              }}
              placeholder="e.g. Aditya"
              autoComplete="off"
              autoCapitalize="words"
              maxLength={HANDLE_MAX + 4}
              aria-describedby="join-handle-hint"
              aria-invalid={handle.length > 0 && !check.ok}
              disabled={busy}
            />
            <p id="join-handle-hint" className="field-hint">
              {handle.trim().length === 0 ? '3–20 characters: letters, digits, spaces, _ or -.' : check.ok ? 'Looks good.' : HANDLE_ERROR_TEXT[check.error]}
            </p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn primary wide" disabled={!check.ok || busy}>
              {busy ? 'Joining…' : `Create profile & join ${code}`}
            </button>
            {!online && <p className="field-hint">You’re offline — joining a squad needs a connection.</p>}
            <button type="button" className="btn ghost wide" onClick={onMap} disabled={busy}>
              Back to map
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
