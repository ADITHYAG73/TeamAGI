// Squad: current squad (name, code, members), invite link + copy/share/LinkedIn, create, join, leave.
import { useEffect, useState } from 'react';
import {
  copyText,
  inviteLink,
  linkedinInviteShareUrl,
  normalizeInviteCode,
  shareLink,
  socialErrorMessage,
  SQUAD_NAME_MAX,
  SQUAD_NAME_MIN,
  validateSquadName,
  type LinkShareOutcome,
  type SquadSummary,
} from '../social';
import type { SocialController, SocialProfile } from '../socialStore';

export interface SquadSheetProps {
  ctrl: SocialController;
  profile: SocialProfile | null;
  online: boolean;
  onClose: () => void;
  onLeaderboard: () => void;
  onNeedProfile: () => void;
}

const SHARE_TEXT: Record<LinkShareOutcome, string> = {
  shared: 'Invite shared.',
  copied: 'Invite link copied — send it to your squad.',
  cancelled: 'Sharing cancelled.',
  unavailable: 'Sharing isn’t available here. Copy the link below.',
};

export function SquadSheet({ ctrl, profile, online, onClose, onLeaderboard, onNeedProfile }: SquadSheetProps) {
  const [squad, setSquad] = useState<SquadSummary | null>(profile?.squad ?? null);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | 'leave' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareOutcome, setShareOutcome] = useState<LinkShareOutcome | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (!profile || !online) return;
    let alive = true;
    setLoading(true);
    void ctrl.refreshSquad().then((res) => {
      if (!alive) return;
      setLoading(false);
      if (res.ok) setSquad(res.value);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the view in sync when the profile's cached squad changes (e.g. joined elsewhere).
  useEffect(() => {
    if (profile?.squad) setSquad(profile.squad);
    else if (profile && !profile.squadCode) setSquad(null);
  }, [profile?.squad, profile?.squadCode, profile]);

  const nameCheck = validateSquadName(name);
  const codeCheck = normalizeInviteCode(code);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!nameCheck.ok || busy) return;
    setBusy('create');
    setError(null);
    const res = await ctrl.createSquad(nameCheck.value);
    setBusy(null);
    if (res.ok) {
      setSquad(res.value);
      setName('');
    } else setError(socialErrorMessage(res.reason));
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (!codeCheck || busy) return;
    setBusy('join');
    setError(null);
    const res = await ctrl.joinSquad(codeCheck);
    setBusy(null);
    if (res.ok) {
      setSquad(res.value);
      setCode('');
    } else setError(socialErrorMessage(res.reason));
  }

  async function leave() {
    if (busy) return;
    setBusy('leave');
    setError(null);
    const res = await ctrl.leaveSquad();
    setBusy(null);
    if (res.ok) {
      setSquad(null);
      setConfirmLeave(false);
    } else setError(socialErrorMessage(res.reason));
  }

  async function onCopy(link: string) {
    setShareOutcome(null);
    setCopied(await copyText(link));
  }

  async function onShare(link: string, squadName: string) {
    setCopied(false);
    setShareOutcome(await shareLink({ title: `Join ${squadName} on TeamAGI`, text: 'Join my squad on TeamAGI:', url: link }));
  }

  const link = squad ? inviteLink(squad.code) : '';

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="squad-title" onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h1 id="squad-title">Squad</h1>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>

        {!profile ? (
          <>
            <p className="small-print">Squads are groups of up to 20 friends on the weekly leaderboard. Create a free profile (display handle only) to join one.</p>
            <button type="button" className="btn primary wide" onClick={onNeedProfile}>
              Create a profile
            </button>
          </>
        ) : squad ? (
          <>
            <div className="squad-card">
              <p className="squad-name">{squad.name}</p>
              <p className="squad-meta">
                <span className="squad-code">{squad.code}</span> · {squad.member_count ?? squad.members.length} member
                {(squad.member_count ?? squad.members.length) === 1 ? '' : 's'}
              </p>
            </div>

            <h2 className="sheet-sub">Invite link</h2>
            <p className="invite-link" tabIndex={0} aria-label="Squad invite link">
              {link}
            </p>
            <div className="btn-row">
              <button type="button" className="btn secondary" onClick={() => void onCopy(link)}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button type="button" className="btn secondary" onClick={() => void onShare(link, squad.name)}>
                Share
              </button>
              <a className="btn secondary share-link-btn" href={linkedinInviteShareUrl(squad.code)} target="_blank" rel="noopener noreferrer">
                LinkedIn
              </a>
            </div>
            <p className="share-status" role="status" aria-live="polite">
              {shareOutcome ? SHARE_TEXT[shareOutcome] : ''}
              {copied ? 'Invite link copied.' : ''}
            </p>
            {(shareOutcome === 'unavailable' || copied) && (
              <p className="share-fallback-text" tabIndex={0} aria-label="Invite link to copy">
                {link}
              </p>
            )}

            <h2 className="sheet-sub">Members{loading ? ' · refreshing…' : ''}</h2>
            {squad.members.length === 0 ? (
              <p className="small-print">No members listed yet.</p>
            ) : (
              <ul className="squad-members">
                {squad.members.map((m, i) => (
                  <li key={`${m.handle}-${i}`} className={'squad-member' + (m.is_you ? ' you' : '')}>
                    <span className="squad-member-handle">
                      {m.handle}
                      {m.is_you && <span className="chip chip-you">you</span>}
                    </span>
                    <span className="squad-member-points">{m.points_week} pts</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="btn-col">
              <button type="button" className="btn secondary wide" onClick={onLeaderboard}>
                Squad leaderboard
              </button>
              {confirmLeave ? (
                <>
                  <button type="button" className="btn danger wide" onClick={() => void leave()} disabled={busy === 'leave'}>
                    {busy === 'leave' ? 'Leaving…' : `Yes, leave ${squad.name}`}
                  </button>
                  <button type="button" className="btn ghost wide" onClick={() => setConfirmLeave(false)} disabled={busy === 'leave'}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="btn ghost wide" onClick={() => setConfirmLeave(true)}>
                  Leave squad
                </button>
              )}
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </>
        ) : (
          <>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <form className="form-col" onSubmit={(e) => void create(e)} noValidate>
              <h2 className="sheet-sub">Create a squad</h2>
              <label className="field-label" htmlFor="squad-name">
                Squad name
              </label>
              <input
                id="squad-name"
                className="text-input"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Builders"
                autoComplete="off"
                maxLength={SQUAD_NAME_MAX + 4}
                disabled={busy !== null}
                aria-invalid={name.length > 0 && !nameCheck.ok}
                aria-describedby="squad-name-hint"
              />
              <p id="squad-name-hint" className="field-hint">
                {name.trim().length === 0
                  ? `${SQUAD_NAME_MIN}–${SQUAD_NAME_MAX} characters.`
                  : nameCheck.ok
                    ? 'Looks good.'
                    : `Use ${SQUAD_NAME_MIN}–${SQUAD_NAME_MAX} characters.`}
              </p>
              <button type="submit" className="btn primary wide" disabled={!nameCheck.ok || busy !== null}>
                {busy === 'create' ? 'Creating…' : 'Create squad'}
              </button>
            </form>

            <form className="form-col" onSubmit={(e) => void join(e)} noValidate>
              <h2 className="sheet-sub">Join with a code</h2>
              <label className="field-label" htmlFor="squad-code">
                Invite code
              </label>
              <input
                id="squad-code"
                className="text-input code-input"
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setError(null);
                }}
                placeholder="AB12CD"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={40}
                disabled={busy !== null}
                aria-invalid={code.length > 0 && !codeCheck}
                aria-describedby="squad-code-hint"
              />
              <p id="squad-code-hint" className="field-hint">
                {code.length === 0 ? '6 letters or digits. You can paste an invite link too.' : codeCheck ? `Code: ${codeCheck}` : 'That doesn’t look like a 6-character code.'}
              </p>
              <button type="submit" className="btn secondary wide" disabled={!codeCheck || busy !== null}>
                {busy === 'join' ? 'Joining…' : 'Join squad'}
              </button>
            </form>
            {!online && <p className="field-hint">You’re offline — creating or joining a squad needs a connection.</p>}
          </>
        )}
      </section>
    </div>
  );
}
