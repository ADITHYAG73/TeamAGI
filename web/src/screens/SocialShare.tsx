// Share buttons for Journey Complete and Lesson Complete: LinkedIn share card, native share, copy.
import { useState } from 'react';
import { copyText, linkedinShareUrl, shareLink, shareUrlForPlayer, socialErrorMessage, type LinkShareOutcome } from '../social';
import type { SocialProfile } from '../socialStore';

const OUTCOME_TEXT: Record<LinkShareOutcome, string> = {
  shared: 'Shared.',
  copied: 'Link copied — paste it anywhere.',
  cancelled: 'Sharing cancelled.',
  unavailable: 'Sharing isn’t available here. Copy the link below.',
};

export function SocialShare({
  profile,
  onNeedProfile,
  blurb,
}: {
  profile: SocialProfile | null;
  onNeedProfile: () => void;
  blurb: string;
}) {
  const [needPrompt, setNeedPrompt] = useState(false);
  const [outcome, setOutcome] = useState<LinkShareOutcome | null>(null);
  const [copied, setCopied] = useState(false);

  if (!profile) {
    return (
      <div className="social-share">
        <button type="button" className="btn secondary wide" onClick={() => setNeedPrompt(true)}>
          Share on LinkedIn
        </button>
        {needPrompt && (
          <div className="social-prompt" role="note">
            <p className="small-print">Create a free leaderboard profile to get a public share card for LinkedIn. No email or password — just a display handle.</p>
            <button type="button" className="btn primary wide" onClick={onNeedProfile}>
              Create profile
            </button>
          </div>
        )}
      </div>
    );
  }

  const url = shareUrlForPlayer(profile.playerId);
  const li = linkedinShareUrl(profile.playerId);

  async function onNative() {
    setCopied(false);
    setOutcome(await shareLink({ title: `${profile!.handle} on TeamAGI`, text: blurb, url }));
  }

  async function onCopy() {
    setOutcome(null);
    setCopied(await copyText(url));
  }

  return (
    <div className="social-share">
      <div className="btn-row">
        <a className="btn secondary share-link-btn" href={li} target="_blank" rel="noopener noreferrer">
          Share on LinkedIn
        </a>
        <button type="button" className="btn secondary" onClick={() => void onNative()}>
          Share
        </button>
      </div>
      <button type="button" className="btn ghost wide" onClick={() => void onCopy()}>
        {copied ? 'Link copied' : 'Copy profile link'}
      </button>
      <p className="share-status" role="status" aria-live="polite">
        {outcome ? OUTCOME_TEXT[outcome] : ''}
        {copied ? 'Profile link copied.' : ''}
      </p>
      {(outcome === 'unavailable' || copied) && (
        <p className="share-fallback-text" tabIndex={0} aria-label="Profile link to copy">
          {url}
        </p>
      )}
    </div>
  );
}

/** Small helper for inline status text used by squad/share sheets. */
export function errorText(reason: Parameters<typeof socialErrorMessage>[0]): string {
  return socialErrorMessage(reason);
}
