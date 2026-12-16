package provider

import (
	"log/slog"
	"time"

	"github.com/ADITHYAG73/TeamAGI/server/internal/config"
	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/ratelimit"
)

// Built is the wired feedback engine.
type Built struct {
	Chain *Chain
	Cache *FeedbackCache
	// Primary is the configured primary provider name and model (for /api/config).
	Primary      string
	PrimaryModel string
	SeedLoaded   int
}

// FromConfig wires the ladder from configuration: the resolved PROVIDER adapter
// (cfg.Provider; PROVIDER=auto is resolved by config.Load) is the primary live
// rung; freealt (if fully configured and not primary) is the
// secondary. PROVIDER=stub has no live rungs.
func FromConfig(cfg config.Config, m *content.Manifest, log *slog.Logger, metrics *obs.Metrics) (*Built, error) {
	fc := NewFeedbackCache(m.PromptVersion, cfg.CacheMaxEntries, cfg.CacheTTL)
	loaded, skipped, err := fc.LoadSeed(content.CacheSeedJSON(), m)
	if err != nil {
		return nil, err
	}
	log.Info("cache_seed_loaded", "entries", loaded, "skipped_other_prompt_version", skipped)
	log.Info("provider_resolved", "requested", cfg.ProviderRequested, "provider", cfg.Provider)

	minDur := func(a, b time.Duration) time.Duration {
		if a < b {
			return a
		}
		return b
	}
	var live []*LiveRung
	primaryModel := ""
	add := func(e *LLM, timeout time.Duration) {
		live = append(live, &LiveRung{
			Explainer: e, Model: e.Model(), Timeout: minDur(timeout, cfg.UpstreamTimeout),
			Breaker: NewBreaker(BreakerThreshold, BreakerCooldown, nil),
		})
	}
	switch cfg.Provider {
	case config.ProviderNexus:
		add(NewNexus(cfg.FireworksBaseURL, cfg.NexusAPIKey, m, log, metrics), cfg.PrimaryTimeout)
	case config.ProviderFireworks:
		add(NewFireworks(cfg.FireworksBaseURL, cfg.FireworksAPIKey, cfg.FireworksModel, m, log, metrics), cfg.PrimaryTimeout)
	case config.ProviderFreeAlt:
		add(NewFreeAlt(cfg.FreeAltBaseURL, cfg.FreeAltAPIKey, cfg.FreeAltModel, m, log, metrics), cfg.PrimaryTimeout)
	case config.ProviderOllama:
		add(NewOllama(cfg.OllamaBaseURL, cfg.OllamaModel, m, log, metrics), cfg.PrimaryTimeout)
	}
	if len(live) > 0 {
		primaryModel = live[0].Model
	}
	if cfg.Provider != config.ProviderFreeAlt && cfg.Provider != config.ProviderStub &&
		cfg.FreeAltBaseURL != "" && cfg.FreeAltAPIKey != "" && cfg.FreeAltModel != "" {
		add(NewFreeAlt(cfg.FreeAltBaseURL, cfg.FreeAltAPIKey, cfg.FreeAltModel, m, log, metrics), cfg.SecondaryTimeout)
	}

	var stub Explainer
	if cfg.FallbackToStub || cfg.Provider == config.ProviderStub {
		stub = NewStub(m)
	}
	chain := NewChain(ChainConfig{
		Manifest:   m,
		Cache:      fc,
		Live:       live,
		Archetype:  NewArchetype(m),
		Stub:       stub,
		Quota:      ratelimit.NewDailyQuota(cfg.UpstreamPerIPPerDay, cfg.GlobalDailyUpstreamCap, nil),
		Sem:        ratelimit.NewSemaphore(cfg.MaxConcurrentUpstream),
		LiveBudget: minDur(cfg.LiveBudget, cfg.UpstreamTimeout),
		Metrics:    metrics,
		Log:        log,
	})
	metrics.RegisterGauge("cache_entries", func() int64 { return int64(fc.Len()) })
	return &Built{Chain: chain, Cache: fc, Primary: cfg.Provider, PrimaryModel: primaryModel, SeedLoaded: loaded}, nil
}
