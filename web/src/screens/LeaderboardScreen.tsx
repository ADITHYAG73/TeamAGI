// Weekly leaderboard (#/leaderboard): Global | Squad tabs, rank rows, countdown, offline cache.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  badgeLabel,
  formatCountdown,
  msUntilReset,
  socialErrorMessage,
  type LeaderboardResponse,
  type LeaderboardScope,
  type SocialErrorReason,
} from '../social';
import type { SocialController, SocialProfile } from '../socialStore';

export interface LeaderboardScreenProps {
  ctrl: SocialController;
  profile: SocialProfile | null;
  online: boolean;
  onBack: () => void;
  onOpenSquad: () => void;
  onOpenProfile: () => void;
}

function rowBadges(entry: { is_you: boolean; badges?: string[] }, profile: SocialProfile | null): string[] {
  if (entry.badges && entry.badges.length) return entry.badges;
  if (entry.is_you) return profile?.player?.badges ?? [];
  return [];
}

export function LeaderboardScreen({ ctrl, profile, online, onBack, onOpenSquad, onOpenProfile }: LeaderboardScreenProps) {
  const [tab, setTab] = useState<LeaderboardScope>('global');
  const [boards, setBoards] = useState<Partial<Record<LeaderboardScope, LeaderboardResponse>>>(profile?.cachedLeaderboard ?? {});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<SocialErrorReason | null>(null);
  const [stale, setStale] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const reqId = useRef(0);

  const hasSquad = !!profile?.squadCode;
  const canLoad = tab === 'global' || (tab === 'squad' && hasSquad);

  const load = useCallback(
    async (scope: LeaderboardScope) => {
      const id = ++reqId.current;
      setLoading(true);
      setError(null);
      const res = await ctrl.fetchLeaderboard(scope, { limit: 50 });
      if (id !== reqId.current) return;
      setLoading(false);
      if (res.ok) {
        setBoards((prev) => ({ ...prev, [scope]: res.value }));
        setStale(false);
      } else {
        setError(res.reason);
        const cached = ctrl.getProfile()?.cachedLeaderboard?.[scope];
        if (cached) {
          setBoards((prev) => ({ ...prev, [scope]: cached }));
          setStale(true);
        }
      }
    },
    [ctrl],
  );

  // Load on tab change, when coming back online, or when the squad changes.
  useEffect(() => {
    if (!canLoad) return;
    void load(tab);
  }, [tab, canLoad, online, profile?.squadCode, load]);

  // Tick the reset countdown.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const board = boards[tab];
  const msLeft = msUntilReset(board?.resets_at, now);
  const countdown = formatCountdown(msLeft);

  return (
    <div className="screen lb-screen">
      <header className="lb-top">
        <button type="button" className="icon-btn back" aria-label="Back to map" onClick={onBack}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="lb-heading">
          <h1>Weekly leaderboard</h1>
          <p className="lb-sub">
            {board?.week ? `${board.week} · ` : ''}Resets in {countdown}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Refresh leaderboard"
          onClick={() => void load(tab)}
          disabled={loading || !canLoad}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2.3 5.7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M20 4v7h-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </header>

      <div className="lb-tabs" role="tablist" aria-label="Leaderboard scope">
        <button
          type="button"
          role="tab"
          id="lb-tab-global"
          aria-selected={tab === 'global'}
          aria-controls="lb-panel"
          className={'lb-tab' + (tab === 'global' ? ' on' : '')}
          onClick={() => setTab('global')}
        >
          Global
        </button>
        <button
          type="button"
          role="tab"
          id="lb-tab-squad"
          aria-selected={tab === 'squad'}
          aria-controls="lb-panel"
          className={'lb-tab' + (tab === 'squad' ? ' on' : '')}
          onClick={() => setTab('squad')}
        >
          {tab === 'squad' && board?.squad ? `Squad · ${board.squad.name}` : 'Squad'}
        </button>
      </div>

      <main className="lb-body" id="lb-panel" role="tabpanel" aria-labelledby={`lb-tab-${tab}`}>
        {tab === 'squad' && !profile && (
          <section className="lb-empty">
            <h2>Squad leaderboard</h2>
            <p>Create a free profile (display handle only) and join a squad to see how you compare with friends.</p>
            <button type="button" className="btn primary wide" onClick={onOpenProfile}>
              Create profile
            </button>
          </section>
        )}

        {tab === 'squad' && profile && !hasSquad && (
          <section className="lb-empty">
            <h2>No squad yet</h2>
            <p>Create a squad or join one with a 6-character invite code to compete with friends.</p>
            <button type="button" className="btn primary wide" onClick={onOpenSquad}>
              Create or join a squad
            </button>
          </section>
        )}

        {canLoad && (
          <>
            {board?.squad && tab === 'squad' && (
              <p className="lb-squad-line">
                <span className="squad-name">{board.squad.name}</span> · {board.squad.members} member{board.squad.members === 1 ? '' : 's'} · code{' '}
                <span className="squad-code">{board.squad.code}</span>
              </p>
            )}

            {!online && <p className="lb-note" role="status">Offline — showing your last saved snapshot.</p>}
            {online && stale && error && (
              <p className="lb-note" role="status">
                Couldn’t refresh ({socialErrorMessage(error).replace(/\.$/, '')}) — showing your last saved snapshot.
              </p>
            )}

            {loading && !board && (
              <div className="lb-skeleton" aria-busy="true">
                <div className="skeleton" />
                <div className="skeleton short" />
                <div className="skeleton" />
              </div>
            )}

            {!loading && !board && error && (
              <section className="lb-empty" role="alert">
                <h2>Couldn’t load the leaderboard</h2>
                <p>{socialErrorMessage(error)}</p>
                <button type="button" className="btn secondary wide" onClick={() => void load(tab)}>
                  Try again
                </button>
              </section>
            )}

            {board && board.entries.length === 0 && (
              <section className="lb-empty">
                <h2>Nobody on the board yet this week</h2>
                <p>{tab === 'squad' ? 'Be the first in your squad to score — finish a lesson to claim the top spot.' : 'Finish a lesson to claim the top spot.'}</p>
              </section>
            )}

            {board && board.entries.length > 0 && (
              <ol className="lb-list" aria-label={tab === 'squad' ? 'Squad leaderboard' : 'Global leaderboard'}>
                {board.entries.map((e) => {
                  const badges = rowBadges(e, profile);
                  return (
                    <li key={`${e.player_id || e.handle}-${e.rank}`} className={'lb-row' + (e.is_you ? ' you' : '')}>
                      <span className={'lb-rank' + (e.rank <= 3 ? ` top-${e.rank}` : '')} aria-label={`Rank ${e.rank}`}>
                        {e.rank}
                      </span>
                      <div className="lb-main">
                        <div className="lb-name-line">
                          <span className="lb-handle">{e.handle}</span>
                          {e.is_you && <span className="chip chip-you">you</span>}
                        </div>
                        <p className="lb-meta">
                          {e.lessons_completed} lesson{e.lessons_completed === 1 ? '' : 's'} · {e.streak}-day streak
                        </p>
                        {badges.length > 0 && (
                          <div className="chips lb-badges">
                            {badges.slice(0, 3).map((b) => (
                              <span key={b} className="chip chip-badge">
                                {badgeLabel(b)}
                              </span>
                            ))}
                            {badges.length > 3 && <span className="chip chip-muted">+{badges.length - 3}</span>}
                          </div>
                        )}
                      </div>
                      <span className="lb-points" aria-label={`${e.points} points`}>
                        <strong>{e.points}</strong>
                        <span>pts</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}

            <p className="lb-foot">Points: lesson +10 · stretch +5 · explain +3 · daily visit +1. Resets Monday 00:00 UTC.</p>
          </>
        )}
      </main>
    </div>
  );
}
