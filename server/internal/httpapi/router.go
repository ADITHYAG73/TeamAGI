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
	"github.com/ADITHYAG73/TeamAGI/server/internal/social"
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
	// Social is the multiplayer service. When nil, an in-memory service is
	// created (tests and dev convenience); main injects the file-backed one.
	Social *social.Service
}

// Server holds handler state.
type Server struct {
	cfg           config.Config
	manifest      *content.Manifest
	chain         *provider.Chain
	cacheLen      func() int
	primaryModel  string
	metrics       *obs.Metrics
	log           *slog.Logger
	static        *Static
	limiter       *ratelimit.KeyedBucket
	socialLimiter *ratelimit.KeyedBucket
	social        *social.Service
	hasher        *obs.Hasher
	version       string
	commit        string
	started       time.Time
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
	socialSvc := d.Social
	if socialSvc == nil {
		// Memory-backed fallback so handlers always have a service; main wires
		// the FileStore when DATA_DIR is set.
		svc, err := social.New(social.Options{})
		if err != nil {
			panic("httpapi: init in-memory social service: " + err.Error())
		}
		socialSvc = svc
	}
	return &Server{
		cfg:           d.Config,
		manifest:      d.Manifest,
		chain:         d.Chain,
		cacheLen:      d.CacheLen,
		primaryModel:  d.PrimaryModel,
		metrics:       d.Metrics,
		log:           d.Log,
		static:        NewStatic(d.Static),
		limiter:       ratelimit.NewKeyedBucket(d.Config.RateLimitPerMin, d.Config.RateLimitBurst, nil),
		socialLimiter: ratelimit.NewKeyedBucket(d.Config.SocialRateLimitPerMin, d.Config.SocialRateLimitBurst, nil),
		social:        socialSvc,
		hasher:        obs.NewHasher(),
		version:       d.Version,
		commit:        d.Commit,
		started:       time.Now(),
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

	// Social / multiplayer routes (docs/MULTIPLAYER.md §2). Write endpoints
	// get their own per-IP bucket (never the feedback limiter), origin check
	// and a 16 KiB body cap. Social metrics wrap every social route.
	socialWrite := func(h http.HandlerFunc) http.Handler {
		return Chain(h,
			OriginCheck(s.cfg.AllowedOrigins, s.cfg.EnforceOrigin, s.log),
			RateLimit(s.socialLimiter, s.metrics),
			MaxBytes(MaxSocialBodyBytes),
			SocialMetrics(s.metrics),
		)
	}
	socialRead := func(h http.HandlerFunc) http.Handler {
		return Chain(h, SocialMetrics(s.metrics))
	}
	mux.Handle("POST /api/players", socialWrite(s.createPlayer))
	mux.Handle("GET /api/players/me", socialRead(s.getMe))
	mux.Handle("PATCH /api/players/me", socialWrite(s.patchMe))
	mux.Handle("DELETE /api/players/me", socialWrite(s.deleteMe))
	mux.Handle("POST /api/players/me/events", socialWrite(s.postEvent))
	mux.Handle("POST /api/squads", socialWrite(s.createSquad))
	mux.Handle("POST /api/squads/join", socialWrite(s.joinSquad))
	mux.Handle("POST /api/squads/leave", socialWrite(s.leaveSquad))
	mux.Handle("GET /api/squads/me", socialRead(s.getMySquad))
	mux.Handle("GET /api/leaderboard", socialRead(s.leaderboard))
	mux.Handle("GET /share/{playerId}", socialRead(s.shareCard))
	mux.Handle("GET /share/", socialRead(s.shareNotFound))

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
