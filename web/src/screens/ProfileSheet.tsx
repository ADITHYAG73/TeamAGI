// Opt-in leaderboard profile: create (handle only), view points/badges, edit handle, delete.
import { useEffect, useState } from 'react';
import { LESSONS } from '../content';
import { HANDLE_ERROR_TEXT, HANDLE_MAX, socialErrorMessage, validateHandle } from '../social';
import type { LocalProgressSnapshot, SocialController, SocialProfile } from '../socialStore';
import { Badges } from './Badges';
import { SocialShare } from './SocialShare';

export interface ProfileSheetProps {
  ctrl: SocialController;
  profile: SocialProfile | null;
  online: boolean;
  /** Local progress/attempts, replayed as events when a profile is created. */
  local?: LocalProgressSnapshot | null;
  onClose: () => void;
  onOpenSquad: () => void;
  onLeaderboard: () => void;
}

export function ProfileSheet({ ctrl, profile, online, local, onClose, onOpenSquad, onLeaderboard }: ProfileSheetProps) {
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editHandle, setEditHandle] = useState(profile?.handle ?? '');
  const [editError, setEditError] = useState<string | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Best-effort refresh of points/badges when the sheet opens.
  useEffect(() => {
    if (profile && online) void ctrl.refreshMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const check = validateHandle(handle);
  const editCheck = validateHandle(editHandle);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!check.ok || busy) return;
    setBusy(true);
    setError(null);
    const res = await ctrl.createProfile(check.value, local);
    setBusy(false);
    if (!res.ok) setError(socialErrorMessage(res.reason));
  }

  async function saveHandle(e: React.FormEvent) {
    e.preventDefault();
    if (!editCheck.ok || editBusy) return;
    setEditBusy(true);
    setEditError(null);
    const res = await ctrl.updateHandle(editCheck.value);
    setEditBusy(false);
    if (!res.ok) setEditError(socialErrorMessage(res.reason));
    else setEditOpen(false);
  }

  async function remove() {
    if (deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    const res = await ctrl.deleteProfile();
    setDeleteBusy(false);
    if (!res.ok) setDeleteError(socialErrorMessage(res.reason));
    else onClose();
  }

  const p = profile?.player;
  const pending = profile?.pendingEvents.length ?? 0;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="profile-title" onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h1 id="profile-title">Leaderboard profile</h1>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>

        {!profile ? (
          <>
            <p className="small-print">
              Optional. Pick a display handle to join the weekly leaderboard and squads. No email, no password — the secret key stays on this device. Your lessons keep
              working offline with or without a profile.
            </p>
            <form className="form-col" onSubmit={(e) => void create(e)} noValidate>
              <label className="field-label" htmlFor="profile-handle">
                Display handle
              </label>
              <input
                id="profile-handle"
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
                aria-describedby="profile-handle-hint"
                aria-invalid={handle.length > 0 && !check.ok}
                disabled={busy}
              />
              <p id="profile-handle-hint" className="field-hint">
                {handle.trim().length === 0
                  ? '3–20 characters: letters, digits, spaces, _ or -.'
                  : check.ok
                    ? 'Looks good.'
                    : HANDLE_ERROR_TEXT[check.error]}
              </p>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button type="submit" className="btn primary wide" disabled={!check.ok || busy}>
                {busy ? 'Creating…' : 'Create profile'}
              </button>
              {!online && <p className="field-hint">You’re offline — creating a profile needs a connection.</p>}
            </form>
          </>
        ) : (
          <>
            <div className="profile-summary">
              <div>
                <p className="profile-handle">{profile.handle}</p>
                <p className="profile-meta">
                  {p?.streak ?? 0}-day streak · {p?.lessons_completed.length ?? 0}/{LESSONS.length} lessons
                </p>
              </div>
              <div className="profile-points" aria-label={`${p?.points_week ?? 0} points this week`}>
                <strong>{p?.points_week ?? 0}</strong>
                <span>pts this week</span>
              </div>
            </div>
            <p className="field-hint">
              {p ? `${p.points_total} points all-time.` : 'Points update when you’re online.'}
              {pending > 0 ? ` ${pending} event${pending === 1 ? '' : 's'} waiting to sync.` : ''}
              {!online ? ' Offline — showing your last synced stats.' : ''}
            </p>

            <h2 className="sheet-sub">Badges</h2>
            <Badges unlocked={p?.badges ?? []} />

            <div className="btn-col">
              <button type="button" className="btn secondary wide" onClick={onLeaderboard}>
                View weekly leaderboard
              </button>
              <button type="button" className="btn secondary wide" onClick={onOpenSquad}>
                {profile.squadCode ? `Squad · ${profile.squadCode}` : 'Create or join a squad'}
              </button>
            </div>

            <h2 className="sheet-sub">Share your profile</h2>
            <SocialShare profile={profile} onNeedProfile={() => undefined} blurb="Learning AI by doing on TeamAGI." />

            <h2 className="sheet-sub">Handle</h2>
            {!editOpen ? (
              <button type="button" className="btn ghost wide" onClick={() => { setEditHandle(profile.handle); setEditError(null); setEditOpen(true); }}>
                Edit handle
              </button>
            ) : (
              <form className="form-col" onSubmit={(e) => void saveHandle(e)} noValidate>
                <label className="sr-only" htmlFor="edit-handle">
                  New handle
                </label>
                <input
                  id="edit-handle"
                  className="text-input"
                  type="text"
                  value={editHandle}
                  onChange={(e) => {
                    setEditHandle(e.target.value);
                    setEditError(null);
                  }}
                  autoComplete="off"
                  maxLength={HANDLE_MAX + 4}
                  aria-describedby="edit-handle-hint"
                  aria-invalid={editHandle.length > 0 && !editCheck.ok}
                  disabled={editBusy}
                />
                <p id="edit-handle-hint" className="field-hint">
                  {editCheck.ok ? 'Looks good.' : HANDLE_ERROR_TEXT[editCheck.error]}
                </p>
                {editError && (
                  <p className="form-error" role="alert">
                    {editError}
                  </p>
                )}
                <div className="btn-row">
                  <button type="button" className="btn ghost" onClick={() => setEditOpen(false)} disabled={editBusy}>
                    Cancel
                  </button>
                  <button type="submit" className="btn primary" disabled={!editCheck.ok || editBusy || editCheck.value === profile.handle}>
                    {editBusy ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </form>
            )}

            <h2 className="sheet-sub">Delete profile</h2>
            <p className="small-print">Removes your handle, points and squad membership from the server. Your lesson progress on this device is kept.</p>
            {deleteError && (
              <p className="form-error" role="alert">
                {deleteError}
              </p>
            )}
            {confirmDelete ? (
              <div className="btn-col">
                <button type="button" className="btn danger wide" onClick={() => void remove()} disabled={deleteBusy}>
                  {deleteBusy ? 'Deleting…' : 'Yes, delete my leaderboard profile'}
                </button>
                <button type="button" className="btn ghost wide" onClick={() => setConfirmDelete(false)} disabled={deleteBusy}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className="btn ghost wide danger-text" onClick={() => setConfirmDelete(true)}>
                Delete profile
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
