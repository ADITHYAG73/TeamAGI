// Package config loads and validates the server's environment configuration.
//
// Every value comes from an environment variable (see docs/ARCHITECTURE.md §4).
// Validation fails fast and error messages name variables only, never values.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Provider names.
const (
	ProviderStub      = "stub"
	ProviderNexus     = "nexus"
	ProviderFireworks = "fireworks"
	ProviderFreeAlt   = "freealt"
	ProviderOllama    = "ollama"
	// ProviderAuto is resolved at load time to the first configured live
	// provider: nexus → fireworks → freealt → stub. It is the default.
	ProviderAuto = "auto"
)

// Ollama defaults: the OpenAI-compatible endpoint of a local Ollama server.
const (
	DefaultOllamaBaseURL = "http://127.0.0.1:11434/v1"
	DefaultOllamaModel   = "llama3.2"
)

// DefaultAutoFireworksModel is the model used when PROVIDER=auto resolves to
// fireworks and FIREWORKS_MODEL is unset. "auto" is the Fireworks router model
// id (docs/ARCHITECTURE.md §2); set FIREWORKS_MODEL to pin an explicit model.
const DefaultAutoFireworksModel = "auto"

// DefaultFireworksBaseURL is the OpenAI-compatible Fireworks inference endpoint.
const DefaultFireworksBaseURL = "https://api.fireworks.ai/inference/v1"

// Config is the typed server configuration.
type Config struct {
	Env  string // dev | prod
	Port int

	// Provider is the resolved provider (never "auto"); ProviderRequested is
	// the PROVIDER value as configured (may be "auto").
	Provider          string
	ProviderRequested string
	NexusAPIKey       string
	FireworksAPIKey   string
	FireworksBaseURL  string
	FireworksModel    string
	FreeAltBaseURL    string
	FreeAltAPIKey     string
	FreeAltModel      string
	OllamaBaseURL     string
	OllamaModel       string

	AllowedOrigins []string
	EnforceOrigin  bool
	TrustProxy     bool

	RequestTimeout  time.Duration
	UpstreamTimeout time.Duration
	// Ladder budgets (docs §3.5): primary live rung, secondary live rung, and
	// the total time all live rungs together may spend.
	PrimaryTimeout   time.Duration
	SecondaryTimeout time.Duration
	LiveBudget       time.Duration

	RateLimitPerMin        int
	RateLimitBurst         int
	UpstreamPerIPPerDay    int
	GlobalDailyUpstreamCap int
	MaxConcurrentUpstream  int

	CacheMaxEntries int
	CacheTTL        time.Duration
	FallbackToStub  bool

	LogLevel  string
	LogFormat string

	MetricsToken string

	// Social / multiplayer (docs/MULTIPLAYER.md).
	DataDir               string // "" = in-memory store
	PublicBaseURL         string
	SocialEnabled         bool
	SocialRateLimitPerMin int
	SocialRateLimitBurst  int
}

// IsProd reports whether ENV=prod.
func (c Config) IsProd() bool { return c.Env == "prod" }

// Getenv is the lookup function used by Load (os.Getenv in production).
type Getenv func(string) string

// Load reads the configuration from getenv, applies defaults and validates it.
func Load(getenv Getenv) (Config, error) {
	var errs []error
	p := parser{get: getenv, errs: &errs}

	c := Config{}
	c.Env = strings.ToLower(p.str("ENV", "dev"))
	prod := c.Env == "prod"
	c.Port = p.int("PORT", 8080)

	c.ProviderRequested = strings.ToLower(p.str("PROVIDER", ProviderAuto))
	c.NexusAPIKey = p.str("NEXUS_API_KEY", "")
	c.FireworksAPIKey = p.str("FIREWORKS_API_KEY", "")
	c.FireworksBaseURL = strings.TrimRight(p.str("FIREWORKS_BASE_URL", DefaultFireworksBaseURL), "/")
	c.FreeAltBaseURL = strings.TrimRight(p.str("FREEALT_BASE_URL", ""), "/")
	c.FreeAltAPIKey = p.str("FREEALT_API_KEY", "")
	c.FreeAltModel = p.str("FREEALT_MODEL", "")
	c.OllamaBaseURL = strings.TrimRight(p.str("OLLAMA_BASE_URL", DefaultOllamaBaseURL), "/")
	c.OllamaModel = p.str("OLLAMA_MODEL", DefaultOllamaModel)
	c.Provider = c.ProviderRequested
	if c.ProviderRequested == ProviderAuto {
		c.Provider = c.resolveAuto()
	}
	defModel := ""
	switch {
	case c.Provider == ProviderNexus:
		defModel = "auto"
	case c.Provider == ProviderFireworks && c.ProviderRequested == ProviderAuto:
		defModel = DefaultAutoFireworksModel
	}
	c.FireworksModel = p.str("FIREWORKS_MODEL", defModel)
	if c.ProviderRequested == ProviderAuto && c.Provider == ProviderNexus {
		// The Nexus adapter always sends model "auto"; under PROVIDER=auto a
		// FIREWORKS_MODEL meant for a platform key must not block startup.
		c.FireworksModel = "auto"
	}

	defOrigins := "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080"
	if prod {
		defOrigins = "" // same-origin only
	}
	c.AllowedOrigins = splitList(p.str("ALLOWED_ORIGINS", defOrigins))
	c.EnforceOrigin = p.bool("ENFORCE_ORIGIN", prod)
	c.TrustProxy = p.bool("TRUST_PROXY", prod)

	c.RequestTimeout = p.dur("REQUEST_TIMEOUT", 25*time.Second)
	c.UpstreamTimeout = p.dur("UPSTREAM_TIMEOUT", 20*time.Second)
	c.PrimaryTimeout = p.dur("PRIMARY_TIMEOUT", 4500*time.Millisecond)
	c.SecondaryTimeout = p.dur("SECONDARY_TIMEOUT", 3500*time.Millisecond)
	c.LiveBudget = p.dur("LIVE_BUDGET", 6*time.Second)

	c.RateLimitPerMin = p.int("RATE_LIMIT_PER_MIN", 10)
	c.RateLimitBurst = p.int("RATE_LIMIT_BURST", 5)
	c.UpstreamPerIPPerDay = p.int("UPSTREAM_PER_IP_PER_DAY", 60)
	c.GlobalDailyUpstreamCap = p.int("GLOBAL_DAILY_UPSTREAM_CAP", 500)
	c.MaxConcurrentUpstream = p.int("MAX_CONCURRENT_UPSTREAM", 4)

	c.CacheMaxEntries = p.int("CACHE_MAX_ENTRIES", 5000)
	c.CacheTTL = p.dur("CACHE_TTL", 24*time.Hour)
	c.FallbackToStub = p.bool("FALLBACK_TO_STUB", true)

	c.LogLevel = strings.ToLower(p.str("LOG_LEVEL", "info"))
	defFormat := "text"
	if prod {
		defFormat = "json"
	}
	c.LogFormat = strings.ToLower(p.str("LOG_FORMAT", defFormat))
	c.MetricsToken = p.str("METRICS_TOKEN", "")

	// DATA_DIR defaults to var/data. Because Getenv cannot distinguish "unset"
	// from "set to empty", the literal values "memory", "none", "-" and
	// ":memory:" select the in-memory store; main also honors an explicitly
	// empty DATA_DIR env var via os.LookupEnv.
	switch raw := strings.TrimSpace(p.get("DATA_DIR")); raw {
	case "":
		c.DataDir = "var/data"
	case "memory", "none", "-", ":memory:":
		c.DataDir = ""
	default:
		c.DataDir = raw
	}
	c.PublicBaseURL = strings.TrimRight(p.str("PUBLIC_BASE_URL", "http://localhost:8080"), "/")
	c.SocialEnabled = p.bool("SOCIAL_ENABLED", true)
	c.SocialRateLimitPerMin = p.int("SOCIAL_RATE_LIMIT_PER_MIN", 10)
	c.SocialRateLimitBurst = p.int("SOCIAL_RATE_LIMIT_BURST", 10)

	if len(errs) > 0 {
		return c, errors.Join(errs...)
	}
	return c, c.Validate()
}

// resolveAuto picks the first live provider whose credentials are present:
// NEXUS_API_KEY → nexus; FIREWORKS_API_KEY → fireworks; FREEALT_BASE_URL +
// FREEALT_API_KEY + FREEALT_MODEL → freealt; otherwise stub. Ollama is never
// auto-selected (it needs no key, so presence cannot be inferred from env).
func (c Config) resolveAuto() string {
	switch {
	case c.NexusAPIKey != "":
		return ProviderNexus
	case c.FireworksAPIKey != "":
		return ProviderFireworks
	case c.FreeAltBaseURL != "" && c.FreeAltAPIKey != "" && c.FreeAltModel != "":
		return ProviderFreeAlt
	default:
		return ProviderStub
	}
}

// Validate checks cross-field invariants. Messages name variables, never values.
func (c Config) Validate() error {
	var errs []error
	bad := func(format string, a ...any) { errs = append(errs, fmt.Errorf(format, a...)) }

	if c.Env != "dev" && c.Env != "prod" {
		bad("ENV must be dev or prod")
	}
	if c.Port < 1 || c.Port > 65535 {
		bad("PORT must be 1..65535")
	}
	switch c.Provider {
	case ProviderStub:
	case ProviderNexus:
		if c.NexusAPIKey == "" {
			bad("PROVIDER=nexus requires NEXUS_API_KEY")
		}
		if c.FireworksModel != "auto" {
			bad("PROVIDER=nexus requires FIREWORKS_MODEL=auto (a Nexus-scoped key only supports model auto)")
		}
	case ProviderFireworks:
		if c.FireworksAPIKey == "" {
			bad("PROVIDER=fireworks requires FIREWORKS_API_KEY")
		}
		if c.FireworksModel == "" {
			bad("PROVIDER=fireworks requires FIREWORKS_MODEL")
		}
	case ProviderFreeAlt:
		if c.FreeAltBaseURL == "" || c.FreeAltAPIKey == "" || c.FreeAltModel == "" {
			bad("PROVIDER=freealt requires FREEALT_BASE_URL, FREEALT_API_KEY and FREEALT_MODEL")
		}
	case ProviderOllama:
		if c.OllamaModel == "" {
			bad("PROVIDER=ollama requires OLLAMA_MODEL")
		}
		if err := checkURL(c.OllamaBaseURL); err != nil {
			bad("OLLAMA_BASE_URL %v", err)
		}
	default:
		bad("PROVIDER must be one of auto|stub|nexus|fireworks|freealt|ollama")
	}
	if err := checkURL(c.FireworksBaseURL); err != nil {
		bad("FIREWORKS_BASE_URL %v", err)
	}
	if c.FreeAltBaseURL != "" {
		if err := checkURL(c.FreeAltBaseURL); err != nil {
			bad("FREEALT_BASE_URL %v", err)
		}
	}
	for _, o := range c.AllowedOrigins {
		u, err := url.Parse(o)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || (u.Path != "" && u.Path != "/") {
			bad("ALLOWED_ORIGINS entries must be scheme://host[:port]")
			break
		}
	}
	pos := func(name string, d time.Duration) {
		if d <= 0 {
			bad("%s must be > 0", name)
		}
	}
	pos("REQUEST_TIMEOUT", c.RequestTimeout)
	pos("UPSTREAM_TIMEOUT", c.UpstreamTimeout)
	pos("PRIMARY_TIMEOUT", c.PrimaryTimeout)
	pos("SECONDARY_TIMEOUT", c.SecondaryTimeout)
	pos("LIVE_BUDGET", c.LiveBudget)
	pos("CACHE_TTL", c.CacheTTL)
	if c.UpstreamTimeout > c.RequestTimeout {
		bad("UPSTREAM_TIMEOUT must be <= REQUEST_TIMEOUT")
	}
	atLeast := func(name string, v, min int) {
		if v < min {
			bad("%s must be >= %d", name, min)
		}
	}
	atLeast("RATE_LIMIT_PER_MIN", c.RateLimitPerMin, 1)
	atLeast("RATE_LIMIT_BURST", c.RateLimitBurst, 1)
	atLeast("UPSTREAM_PER_IP_PER_DAY", c.UpstreamPerIPPerDay, 0)
	atLeast("GLOBAL_DAILY_UPSTREAM_CAP", c.GlobalDailyUpstreamCap, 0)
	atLeast("MAX_CONCURRENT_UPSTREAM", c.MaxConcurrentUpstream, 1)
	atLeast("CACHE_MAX_ENTRIES", c.CacheMaxEntries, 1)
	switch c.LogLevel {
	case "debug", "info", "warn", "error":
	default:
		bad("LOG_LEVEL must be debug|info|warn|error")
	}
	if c.LogFormat != "json" && c.LogFormat != "text" {
		bad("LOG_FORMAT must be json|text")
	}
	if err := checkURL(c.PublicBaseURL); err != nil {
		bad("PUBLIC_BASE_URL %v", err)
	}
	atLeast("SOCIAL_RATE_LIMIT_PER_MIN", c.SocialRateLimitPerMin, 1)
	atLeast("SOCIAL_RATE_LIMIT_BURST", c.SocialRateLimitBurst, 1)
	if strings.ContainsRune(c.DataDir, 0) {
		bad("DATA_DIR must be a valid path")
	}
	return errors.Join(errs...)
}

// String renders the config with every secret redacted. Safe to log.
func (c Config) String() string {
	var b strings.Builder
	fmt.Fprintf(&b, "env=%s port=%d provider=%s provider_requested=%s model=%q base_url=%s", c.Env, c.Port, c.Provider, c.ProviderRequested, c.FireworksModel, c.FireworksBaseURL)
	fmt.Fprintf(&b, " nexus_api_key=%s fireworks_api_key=%s", redact(c.NexusAPIKey), redact(c.FireworksAPIKey))
	fmt.Fprintf(&b, " freealt_base_url=%s freealt_model=%q freealt_api_key=%s", c.FreeAltBaseURL, c.FreeAltModel, redact(c.FreeAltAPIKey))
	fmt.Fprintf(&b, " ollama_base_url=%s ollama_model=%q", c.OllamaBaseURL, c.OllamaModel)
	fmt.Fprintf(&b, " allowed_origins=%v enforce_origin=%t trust_proxy=%t", c.AllowedOrigins, c.EnforceOrigin, c.TrustProxy)
	fmt.Fprintf(&b, " request_timeout=%s upstream_timeout=%s primary_timeout=%s secondary_timeout=%s live_budget=%s",
		c.RequestTimeout, c.UpstreamTimeout, c.PrimaryTimeout, c.SecondaryTimeout, c.LiveBudget)
	fmt.Fprintf(&b, " rate_limit_per_min=%d rate_limit_burst=%d upstream_per_ip_per_day=%d global_daily_upstream_cap=%d max_concurrent_upstream=%d",
		c.RateLimitPerMin, c.RateLimitBurst, c.UpstreamPerIPPerDay, c.GlobalDailyUpstreamCap, c.MaxConcurrentUpstream)
	fmt.Fprintf(&b, " cache_max_entries=%d cache_ttl=%s fallback_to_stub=%t log_level=%s log_format=%s metrics_token=%s",
		c.CacheMaxEntries, c.CacheTTL, c.FallbackToStub, c.LogLevel, c.LogFormat, redact(c.MetricsToken))
	dataDir := c.DataDir
	if dataDir == "" {
		dataDir = "<memory>"
	}
	fmt.Fprintf(&b, " data_dir=%s public_base_url=%s social_enabled=%t social_rate_limit_per_min=%d social_rate_limit_burst=%d",
		dataDir, c.PublicBaseURL, c.SocialEnabled, c.SocialRateLimitPerMin, c.SocialRateLimitBurst)
	return b.String()
}

func redact(s string) string {
	if s == "" {
		return "<unset>"
	}
	return "<redacted>"
}

func checkURL(s string) error {
	u, err := url.Parse(s)
	if err != nil || u.Host == "" {
		return errors.New("must be an absolute URL")
	}
	if u.Scheme != "https" && !(u.Scheme == "http" && isLocalHost(u.Hostname())) {
		return errors.New("must use https (http allowed only for localhost)")
	}
	return nil
}

func isLocalHost(h string) bool {
	return h == "localhost" || h == "127.0.0.1" || h == "::1"
}

func splitList(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if p := strings.TrimRight(strings.TrimSpace(part), "/"); p != "" {
			out = append(out, p)
		}
	}
	return out
}

type parser struct {
	get  Getenv
	errs *[]error
}

func (p parser) str(name, def string) string {
	if v := strings.TrimSpace(p.get(name)); v != "" {
		return v
	}
	return def
}

func (p parser) int(name string, def int) int {
	v := strings.TrimSpace(p.get(name))
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		*p.errs = append(*p.errs, fmt.Errorf("%s must be an integer", name))
		return def
	}
	return n
}

func (p parser) bool(name string, def bool) bool {
	v := strings.TrimSpace(p.get(name))
	if v == "" {
		return def
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		*p.errs = append(*p.errs, fmt.Errorf("%s must be a boolean", name))
		return def
	}
	return b
}

func (p parser) dur(name string, def time.Duration) time.Duration {
	v := strings.TrimSpace(p.get(name))
	if v == "" {
		return def
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		*p.errs = append(*p.errs, fmt.Errorf("%s must be a Go duration like 20s", name))
		return def
	}
	return d
}
