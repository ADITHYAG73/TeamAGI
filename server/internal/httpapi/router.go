// Package httpapi is the HTTP layer: router, handlers, middleware, error
// envelope and the embedded static PWA.
package httpapi

import (
	"io/fs"
	"log/slog"
	"net/http"
	"time"

	"github.com/ADITHYAG73/TeamAGI/server/internal/config"
	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/provider"
	"github.com/ADITHYAG73/TeamAGI/server/internal/ratelimit"
)

// Deps are the server's collaborators.
type Deps struct {
	Config       config.Config
	Manifest     *content.Manifest
	Chain        *provider.Chain
	CacheLen     func() int
	PrimaryModel string
	Metrics      *obs.Metrics
	Log          *slog.Logger
	Static       fs.FS
	Version      string
	Commit       string
}

// Server holds handler state.
type Server struct {
	cfg          config.Config
	manifest     *content.Manifest
	chain        *provider.Chain
	cacheLen     func() int
	primaryModel string
	metrics      *obs.Metrics
	log          *slog.Logger
	static       *Static
	limiter      *ratelimit.KeyedBucket
	hasher       *obs.Hasher
	version      string
	commit       string
	started      time.Time
}

// New builds a Server.
func New(d Deps) *Server {
	if d.Metrics == nil {
		d.Metrics = obs.NewMetrics()
	}
	if d.Log == nil {
		d.Log = slog.New(slog.DiscardHandler)
	}
	if d.CacheLen == nil {
		d.CacheLen = func() int { return 0 }
	}
	return &Server{
		cfg:          d.Config,
		manifest:     d.Manifest,
		chain:        d.Chain,
		cacheLen:     d.CacheLen,
		primaryModel: d.PrimaryModel,
		metrics:      d.Metrics,
		log:          d.Log,
		static:       NewStatic(d.Static),
		limiter:      ratelimit.NewKeyedBucket(d.Config.RateLimitPerMin, d.Config.RateLimitBurst, nil),
		hasher:       obs.NewHasher(),
		version:      d.Version,
		commit:       d.Commit,
		started:      time.Now(),
	}
}

// StaticBuilt reports whether the embedded frontend has an index.html.
func (s *Server) StaticBuilt() bool { return s.static.Built() }

// Handler returns the fully wired http.Handler.
//
// Global chain (outer → inner): RequestID → RealIP → Recover → Log →
// SecurityHeaders → Timeout → CORS. POST /api/feedback additionally gets
// OriginCheck → RateLimit → MaxBytes(64 KiB); health/static routes are not
// rate limited so platform health checks and asset loads never get 429s.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/healthz", s.healthz)
	mux.HandleFunc("GET /api/readyz", s.readyz)
	mux.HandleFunc("GET /api/config", s.publicConfig)
	mux.HandleFunc("GET /api/metrics", s.metricsHandler)
	mux.Handle("POST /api/feedback", Chain(http.HandlerFunc(s.feedback),
		OriginCheck(s.cfg.AllowedOrigins, s.cfg.EnforceOrigin, s.log),
		RateLimit(s.limiter, s.metrics),
		MaxBytes(MaxBodyBytes),
	))
	mux.HandleFunc("/api/", s.apiNotFound)
	mux.HandleFunc("/api", s.apiNotFound)
	mux.Handle("/", s.static)

	// Record the matched route pattern for the access log.
	routed := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, pattern := mux.Handler(r)
		if info := infoFrom(r.Context()); info != nil {
			info.Route = pattern
		}
		mux.ServeHTTP(w, r)
	})

	return Chain(routed,
		RequestID(),
		RealIP(s.cfg.TrustProxy),
		Recover(s.log),
		Log(s.log, s.metrics, s.hasher),
		SecurityHeaders(),
		Timeout(s.cfg.RequestTimeout),
		CORS(s.cfg.AllowedOrigins),
	)
}
