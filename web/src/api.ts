// Coach client: POST /api/feedback (contract v1, docs/ARCHITECTURE.md §3.4).
// 10 s client abort; every failure maps to a reason the UI turns into the authored fallback card.
import { isMisconceptionTag } from './types';
import type { MisconceptionTag, FeedbackRequest, FeedbackResponse, FeedbackSource, NextAction, Verdict } from './types';

const API_BASE: string = (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? '';
export const COACH_TIMEOUT_MS = 10_000;

export type CoachFailure = 'offline' | 'timeout' | 'error' | 'rate_limited';
export type CoachResult = { ok: true; response: FeedbackResponse } | { ok: false; reason: CoachFailure; detail?: string };

const VERDICTS: Verdict[] = ['correct', 'partially_correct', 'incorrect', 'unclear'];
const ACTIONS: NextAction[] = ['continue', 'retry', 'remediate', 'challenge'];
/** Tolerate older/alternative names for the same actions. */
const ACTION_ALIASES: Record<string, NextAction> = { advance: 'continue', review: 'remediate', harder: 'challenge' };
const normAction = (a: unknown): NextAction | null =>
  typeof a !== 'string' ? null : ACTIONS.includes(a as NextAction) ? (a as NextAction) : (ACTION_ALIASES[a] ?? null);
/** Tolerate an older verdict name. */
const VERDICT_ALIASES: Record<string, Verdict> = { partial: 'partially_correct', off_topic: 'unclear' };
const SOURCES: FeedbackSource[] = ['live', 'cache', 'cache_fallback', 'stub', 'local_fallback'];

/** Validate and normalise an untrusted response body. Returns null when it does not meet the contract. */
export function parseFeedbackResponse(body: unknown): FeedbackResponse | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.feedback_text !== 'string' || !b.feedback_text.trim()) return null;
  const verdict = VERDICTS.includes(b.verdict as Verdict) ? (b.verdict as Verdict) : VERDICT_ALIASES[String(b.verdict)];
  if (!verdict) return null;
  const dm = b.detected_misconception as Record<string, unknown> | null | undefined;
  const tag = dm && (isMisconceptionTag(dm.tag) || dm.tag === 'other') ? (dm.tag as MisconceptionTag | 'other') : null;
  const ns = b.next_step as Record<string, unknown> | null | undefined;
  const source = SOURCES.includes(b.source as FeedbackSource) ? (b.source as FeedbackSource) : 'stub';
  return {
    contract_version: String(b.contract_version ?? '1'),
    verdict,
    feedback_text: b.feedback_text.trim(),
    detected_misconception:
      dm && tag
        ? {
            tag,
            confidence: typeof dm.confidence === 'number' ? dm.confidence : 0,
            evidence_quote: typeof dm.evidence_quote === 'string' ? dm.evidence_quote : '',
          }
        : null,
    next_step:
      ns && normAction(ns.action)
        ? { action: normAction(ns.action) as NextAction, step_id: typeof ns.step_id === 'string' ? ns.step_id : null, reason: String(ns.reason ?? '') }
        : null,
    confidence: typeof b.confidence === 'number' ? b.confidence : undefined,
    source,
    provider: typeof b.provider === 'string' ? b.provider : undefined,
    model: typeof b.model === 'string' ? b.model : undefined,
    latency_ms: typeof b.latency_ms === 'number' ? b.latency_ms : undefined,
    degraded: b.degraded === true || (source !== 'live' && source !== 'cache'),
  };
}

export async function requestFeedback(
  req: FeedbackRequest,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch; online?: boolean } = {},
): Promise<CoachResult> {
  const online = opts.online ?? (typeof navigator === 'undefined' ? true : navigator.onLine);
  if (!online) return { ok: false, reason: 'offline' };
  const f = opts.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? COACH_TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = await f(`${API_BASE}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(req),
      signal: ctrl.signal,
    });
    if (res.status === 429) return { ok: false, reason: 'rate_limited' };
    if (res.status === 504) return { ok: false, reason: 'timeout' };
    if (!res.ok) {
      let code = String(res.status);
      try {
        const e = (await res.json()) as { error?: { code?: string } };
        code = e.error?.code ?? code;
      } catch {
        /* non-JSON error body */
      }
      console.warn('[coach] http error', res.status, code);
      return { ok: false, reason: 'error', detail: code };
    }
    const parsed = parseFeedbackResponse(await res.json());
    if (!parsed) {
      console.warn('[coach] response failed contract validation');
      return { ok: false, reason: 'error', detail: 'bad_contract' };
    }
    console.debug('[coach] ok', parsed.source, `${Date.now() - started}ms`);
    return { ok: true, response: parsed };
  } catch (err) {
    const aborted = err instanceof DOMException ? err.name === 'AbortError' : (err as Error)?.name === 'AbortError';
    console.warn('[coach] request failed', aborted ? 'timeout' : err);
    return { ok: false, reason: aborted ? 'timeout' : 'error' };
  } finally {
    clearTimeout(timer);
  }
}

export interface PublicConfig {
  /** True when the server has a live model configured and a breaker admitting calls. */
  coachLive: boolean;
}

/**
 * Read GET /api/config (tolerant): any failure, offline state or malformed body resolves to
 * null so the UI simply falls back to the neutral "Quick take" messaging. Never throws.
 */
export async function fetchPublicConfig(
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch; online?: boolean } = {},
): Promise<PublicConfig | null> {
  const online = opts.online ?? (typeof navigator === 'undefined' ? true : navigator.onLine);
  if (!online) return null;
  const f = opts.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 4000);
  try {
    const res = await f(`${API_BASE}/api/config`, { headers: { Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as { features?: { coach_live?: unknown } } | null;
    const live = body?.features?.coach_live;
    return typeof live === 'boolean' ? { coachLive: live } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Normalise answer text like the server (NFKC, lowercase, trim, collapse whitespace). */
export const normalizeAnswer = (s: string) => s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');

/** Client-side cache key for feedback (step + normalised answer + context digest). */
export function feedbackCacheKey(req: FeedbackRequest): string {
  const ctx = req.learner_context;
  return [
    req.step_id,
    normalizeAnswer(req.answer.text),
    [...ctx.recent_misconceptions].sort().join(','),
    ctx.attempt_number,
    ctx.hint_used ? 1 : 0,
  ].join('|');
}
