package provider

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/ratelimit"
)

// Breaker defaults (docs §3.5).
const (
	BreakerThreshold = 5
	BreakerCooldown  = 30 * time.Second
	// minRetryBudget: do not start a retry with less time than this left.
	minRetryBudget = 750 * time.Millisecond
)

// LiveRung is one live adapter with its per-adapter timeout and breaker.
type LiveRung struct {
	Explainer Explainer
	Model     string
	Timeout   time.Duration
	Breaker   *Breaker
}

// ChainConfig wires the fallback ladder.
type ChainConfig struct {
	Manifest   *content.Manifest
	Cache      *FeedbackCache        // L0
	Live       []*LiveRung           // L1, L2
	Archetype  Explainer             // L3 (cache_fallback)
	Stub       Explainer             // L4; nil disables the stub rung
	Quota      *ratelimit.DailyQuota // per-IP + global daily live-call caps
	Sem        *ratelimit.Semaphore  // concurrent upstream calls
	LiveBudget time.Duration         // total time all live rungs may spend
	Metrics    *obs.Metrics
	Log        *slog.Logger
}

// Chain runs the five-rung fallback ladder:
// cache → live primary → live secondary → archetype (cache_fallback) → stub.
type Chain struct{ cfg ChainConfig }

// NewChain validates and returns a chain.
func NewChain(cfg ChainConfig) *Chain {
	if cfg.Metrics == nil {
		cfg.Metrics = obs.NewMetrics()
	}
	if cfg.Log == nil {
		cfg.Log = slog.New(slog.DiscardHandler)
	}
	if cfg.Sem == nil {
		cfg.Sem = ratelimit.NewSemaphore(4)
	}
	if cfg.LiveBudget <= 0 {
		cfg.LiveBudget = 6 * time.Second
	}
	return &Chain{cfg: cfg}
}

// Name implements Explainer.
func (c *Chain) Name() string { return "chain" }

// Names lists the rungs in order (for /api/readyz).
func (c *Chain) Names() []string {
	out := []string{"cache"}
	for _, r := range c.cfg.Live {
		out = append(out, r.Explainer.Name())
	}
	if c.cfg.Archetype != nil {
		out = append(out, "cache_fallback")
	}
	if c.cfg.Stub != nil {
		out = append(out, "stub")
	}
	return out
}

// BreakerStates reports each live rung's breaker state.
func (c *Chain) BreakerStates() map[string]string {
	out := map[string]string{}
	for _, r := range c.cfg.Live {
		out[r.Explainer.Name()] = r.Breaker.State()
	}
	return out
}

// HasLive reports whether any live rung is configured.
func (c *Chain) HasLive() bool { return len(c.cfg.Live) > 0 }

// Trace records what the chain did, for the request log line.
type Trace struct {
	CacheHit     bool
	Attempts     []string // provider:outcome
	BudgetDenied string   // quota denial reason, if any
	UpstreamMs   int64
}

// Evaluate implements Explainer.
func (c *Chain) Evaluate(ctx context.Context, req EvaluateRequest) (EvaluateResult, error) {
	fb, _, err := c.EvaluateTrace(ctx, req)
	return fb, err
}

// EvaluateTrace runs the ladder and also returns a trace.
func (c *Chain) EvaluateTrace(ctx context.Context, req EvaluateRequest) (Feedback, Trace, error) {
	start := time.Now()
	var tr Trace
	finish := func(fb Feedback, outcome string) (Feedback, Trace, error) {
		fb.LatencyMs = time.Since(start).Milliseconds()
		fb.ContractVersion = ContractVersion
		if fb.truncated {
			c.cfg.Metrics.FeedbackTruncated.Add(1)
		}
		c.cfg.Metrics.IncFeedback(outcome)
		c.cfg.Metrics.IncSource(fb.Source)
		return fb, tr, nil
	}

	// L0: exact cache hit.
	if c.cfg.Cache != nil {
		if fb, err := c.cfg.Cache.Evaluate(ctx, req); err == nil {
			tr.CacheHit = true
			fb.Source = SourceCache
			fb.Degraded = false
			return finish(fb, obs.OutcomeCacheHit)
		}
	}

	// L1/L2: live adapters, under quota, semaphore, breakers and a total budget.
	if len(c.cfg.Live) > 0 {
		fb, ok, err := c.live(ctx, req, &tr)
		if ok {
			if c.cfg.Cache != nil {
				c.cfg.Cache.Store(req, fb)
			}
			return finish(fb, obs.OutcomeUpstreamOK)
		}
		if err != nil && ctx.Err() != nil {
			// The client went away or the request deadline passed: stop here.
			c.cfg.Metrics.IncFeedback(obs.OutcomeError)
			return Feedback{}, tr, ctx.Err()
		}
	}

	// L3: authored archetype feedback selected by local keyword rules.
	if c.cfg.Archetype != nil {
		if fb, err := c.cfg.Archetype.Evaluate(ctx, req); err == nil {
			return finish(fb, obs.OutcomeDegradedStub)
		}
	}

	// L4: deterministic stub.
	if c.cfg.Stub != nil {
		if fb, err := c.cfg.Stub.Evaluate(ctx, req); err == nil {
			return finish(fb, obs.OutcomeDegradedStub)
		}
	}

	c.cfg.Metrics.IncFeedback(obs.OutcomeError)
	if tr.BudgetDenied != "" {
		return Feedback{}, tr, ErrBudgetExhausted
	}
	return Feedback{}, tr, ErrAllFailed
}

// live tries each live rung in order. ok=false means fall through.
func (c *Chain) live(ctx context.Context, req EvaluateRequest, tr *Trace) (Feedback, bool, error) {
	// Skip quota accounting entirely if every breaker is open.
	anyAllowed := false
	for _, r := range c.cfg.Live {
		if r.Breaker.State() != BreakerOpen {
			anyAllowed = true
			break
		}
	}
	if !anyAllowed {
		tr.Attempts = append(tr.Attempts, "live:"+KindCircuitOpen)
		return Feedback{}, false, nil
	}
	if c.cfg.Quota != nil {
		if reason := c.cfg.Quota.Take(req.ClientKey); reason != "" {
			tr.BudgetDenied = reason
			c.cfg.Metrics.BudgetExhaustedTotal.Add(1)
			return Feedback{}, false, nil
		}
	}

	liveCtx, cancel := context.WithTimeout(ctx, c.cfg.LiveBudget)
	defer cancel()
	if err := c.cfg.Sem.Acquire(liveCtx); err != nil {
		if c.cfg.Quota != nil {
			c.cfg.Quota.Refund(req.ClientKey)
		}
		tr.Attempts = append(tr.Attempts, "live:semaphore_timeout")
		return Feedback{}, false, err
	}
	defer c.cfg.Sem.Release()

	upStart := time.Now()
	defer func() { tr.UpstreamMs = time.Since(upStart).Milliseconds() }()

	called := false
	var lastErr error
	for _, r := range c.cfg.Live {
		name := r.Explainer.Name()
		if !r.Breaker.Allow() {
			tr.Attempts = append(tr.Attempts, name+":"+KindCircuitOpen)
			continue
		}
		for attempt := 0; attempt < 2; attempt++ {
			if liveCtx.Err() != nil {
				r.Breaker.Neutral()
				break
			}
			called = true
			fb, err := c.callRung(liveCtx, r, req)
			if err == nil {
				r.Breaker.Success()
				tr.Attempts = append(tr.Attempts, name+":ok")
				return fb, true, nil
			}
			lastErr = err
			kind := KindOf(err)
			tr.Attempts = append(tr.Attempts, name+":"+kind)
			c.cfg.Metrics.IncUpstreamError(name, kind)
			if kind == KindCanceled || ctx.Err() != nil {
				r.Breaker.Neutral()
				return Feedback{}, false, err
			}
			r.Breaker.Failure()
			c.cfg.Log.Warn("live_rung_failed", "provider", name, "kind", kind, "attempt", attempt+1, "err", err.Error())
			dl, _ := liveCtx.Deadline()
			if !IsRetryable(err) || time.Until(dl) < minRetryBudget || !r.Breaker.Allow() {
				break
			}
		}
	}
	if !called && c.cfg.Quota != nil {
		c.cfg.Quota.Refund(req.ClientKey)
	}
	return Feedback{}, false, lastErr
}

func (c *Chain) callRung(ctx context.Context, r *LiveRung, req EvaluateRequest) (Feedback, error) {
	rctx := ctx
	if r.Timeout > 0 {
		var cancel context.CancelFunc
		rctx, cancel = context.WithTimeout(ctx, r.Timeout)
		defer cancel()
	}
	fb, err := r.Explainer.Evaluate(rctx, req)
	if err != nil {
		// A per-rung timeout surfaces as a context error from inside the adapter.
		if errors.Is(err, context.DeadlineExceeded) && ctx.Err() == nil {
			return Feedback{}, &Error{Provider: r.Explainer.Name(), Kind: KindTimeout, Retryable: true, Err: err}
		}
		return Feedback{}, err
	}
	fb.Source = SourceLive
	fb.Degraded = false
	if fb.Provider == "" {
		fb.Provider = r.Explainer.Name()
	}
	if fb.Model == "" {
		fb.Model = r.Model
	}
	return fb, nil
}
