// Compact card on the map: opt-in leaderboard prompt, or the player's weekly standing.
import type { SocialProfile } from '../socialStore';

export function SocialCard({
  profile,
  onOpenProfile,
  onLeaderboard,
  onOpenSquad,
}: {
  profile: SocialProfile | null;
  onOpenProfile: () => void;
  onLeaderboard: () => void;
  onOpenSquad: () => void;
}) {
  if (!profile) {
    return (
      <button type="button" className="social-card join" onClick={onOpenProfile}>
        <span className="social-card-text">
          <span className="social-card-kicker">Optional · no email or password</span>
          <span className="social-card-title">Join the weekly leaderboard</span>
        </span>
        <span className="social-card-cta" aria-hidden="true">
          →
        </span>
      </button>
    );
  }
  const p = profile.player;
  return (
    <section className="social-card" aria-label="Your weekly standing">
      <div className="social-card-row">
        <div className="social-card-text">
          <span className="social-card-kicker">Playing as</span>
          <span className="social-card-title">{profile.handle}</span>
        </div>
        <div className="social-card-stats">
          <span className="social-stat">
            <strong>{p?.points_week ?? 0}</strong>
            <span>pts this week</span>
          </span>
          <span className="social-stat">
            <strong>{p?.streak ?? 0}</strong>
            <span>day streak</span>
          </span>
        </div>
      </div>
      <div className="social-card-actions">
        <button type="button" className="btn secondary small" onClick={onLeaderboard}>
          Leaderboard
        </button>
        <button type="button" className="btn secondary small" onClick={onOpenSquad}>
          {profile.squadCode ? `Squad ${profile.squadCode}` : 'Squad'}
        </button>
        <button type="button" className="btn ghost small" onClick={onOpenProfile}>
          Profile
        </button>
      </div>
    </section>
  );
}
