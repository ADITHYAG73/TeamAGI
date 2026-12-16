package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"runtime/debug"
	"strconv"
	"strings"
	"time"

	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/ratelimit"
)

// MaxBodyBytes caps request bodies (64 KiB).
const MaxBodyBytes = 64 << 10

type ctxKey int

const (
	keyRequestID ctxKey = iota
	keyClientIP
	keyInfo
)

// reqInfo is filled in by inner handlers and logged by the Log middleware.
type reqInfo struct {
	Route      string
	ErrorCode  string
	StepID     string
	Provider   string
	Source     string
	Cached     bool
	Degraded   bool
	UpstreamMs int64
	Attempts   []string
	AnswerSHA  string
	AnswerLen  int
}

// RequestIDFrom returns the request id stored in ctx.
func RequestIDFrom(ctx context.Context) string {
	s, _ := ctx.Value(keyRequestID).(string)
	return s
}

// ClientIPFrom returns the client IP stored by RealIP.
func ClientIPFrom(ctx context.Context) string {
	s, _ := ctx.Value(keyClientIP).(string)
	return s
}

func infoFrom(ctx context.Context) *reqInfo {
	i, _ := ctx.Value(keyInfo).(*reqInfo)
	return i
}

// Middleware is a standard http middleware.
type Middleware func(http.Handler) http.Handler

// Chain applies middlewares so that the first is outermost.
func Chain(h http.Handler, mws ...Middleware) http.Handler {
	for i := len(mws) - 1; i >= 0; i-- {
		h = mws[i](h)
	}
	return h
}

var requestIDRe = regexp.MustCompile(`^[A-Za-z0-9._-]{8,64}$`)

// RequestID accepts a well-formed X-Request-Id or generates one, and echoes it.
func RequestID() Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id := r.Header.Get("X-Request-Id")
			if !requestIDRe.MatchString(id) {
				var b [12]byte
				_, _ = rand.Read(b[:])
				id = hex.EncodeToString(b[:])
			}
			w.Header().Set("X-Request-Id", id)
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), keyRequestID, id)))
		})
	}
}

// RealIP stores the client IP. With trustProxy it uses Fly-Client-IP, then the
// right-most X-Forwarded-For entry (the one appended by our proxy); otherwise
// the socket peer address.
func RealIP(trustProxy bool) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ip := peerIP(r.RemoteAddr)
			if trustProxy {
				if v := strings.TrimSpace(r.Header.Get("Fly-Client-IP")); net.ParseIP(v) != nil {
					ip = v
				} else if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
					parts := strings.Split(xff, ",")
					if v := strings.TrimSpace(parts[len(parts)-1]); net.ParseIP(v) != nil {
						ip = v
					}
				}
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), keyClientIP, ip)))
		})
	}
}

func peerIP(remote string) string {
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		return remote
	}
	return host
}

// Recover turns panics into a 500 JSON error and logs the stack.
func Recover(log *slog.Logger) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				if v := recover(); v != nil {
					if v == http.ErrAbortHandler {
						panic(v)
					}
					log.Error("panic", "request_id", RequestIDFrom(r.Context()), "panic", fmt.Sprint(v), "stack", string(debug.Stack()))
					if sw, ok := w.(*statusWriter); !ok || !sw.wrote {
						writeError(w, r, http.StatusInternalServerError, CodeInternal, "internal error")
					}
				}
			}()
			next.ServeHTTP(w, r)
		})
	}
}

type statusWriter struct {
	http.ResponseWriter
	status int
	bytes  int
	wrote  bool
}

func (s *statusWriter) WriteHeader(code int) {
	if !s.wrote {
		s.status, s.wrote = code, true
	}
	s.ResponseWriter.WriteHeader(code)
}

func (s *statusWriter) Write(b []byte) (int, error) {
	if !s.wrote {
		s.status, s.wrote = http.StatusOK, true
	}
	n, err := s.ResponseWriter.Write(b)
	s.bytes += n
	return n, err
}

func (s *statusWriter) Unwrap() http.ResponseWriter { return s.ResponseWriter }

// Log writes one structured line per request and records request metrics.
// It never logs answer text, headers or keys: only a hashed IP and an answer
// fingerprint.
func Log(log *slog.Logger, metrics *obs.Metrics, hasher *obs.Hasher) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			info := &reqInfo{}
			sw := &statusWriter{ResponseWriter: w, status: http.StatusOK}
			// Recover is outside Log: a panic below unwinds this frame and is
			// logged (with stack) by Recover instead.
			next.ServeHTTP(sw, r.WithContext(context.WithValue(r.Context(), keyInfo, info)))
			d := time.Since(start)
			metrics.RequestsTotal.Add(1)
			metrics.IncStatus(sw.status)
			if strings.HasPrefix(r.URL.Path, "/api/") {
				metrics.RequestLatency.Observe(d)
			}
			attrs := []any{
				"request_id", RequestIDFrom(r.Context()),
				"method", r.Method,
				"route", info.Route,
				"status", sw.status,
				"duration_ms", d.Milliseconds(),
				"bytes", sw.bytes,
				"ip_hash", hasher.Short(ClientIPFrom(r.Context())),
			}
			if info.ErrorCode != "" {
				attrs = append(attrs, "error_code", info.ErrorCode)
			}
			if info.StepID != "" {
				attrs = append(attrs, "step_id", info.StepID, "provider", info.Provider, "source", info.Source,
					"cached", info.Cached, "degraded", info.Degraded, "upstream_ms", info.UpstreamMs,
					"attempts", strings.Join(info.Attempts, ","), "answer_sha256", info.AnswerSHA, "answer_len", info.AnswerLen)
			}
			level := slog.LevelInfo
			switch {
			case sw.status >= 500:
				level = slog.LevelError
			case sw.status >= 400:
				level = slog.LevelWarn
			case !strings.HasPrefix(r.URL.Path, "/api/"):
				level = slog.LevelDebug // static asset noise
			}
			log.Log(r.Context(), level, "http_request", attrs...)
		})
	}
}

// Timeout bounds the request context; handlers map an expired context to 504.
func Timeout(d time.Duration) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx, cancel := context.WithTimeout(r.Context(), d)
			defer cancel()
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// SecurityHeaders sets conservative defaults on every response.
func SecurityHeaders() Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := w.Header()
			h.Set("X-Content-Type-Options", "nosniff")
			h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
			h.Set("X-Frame-Options", "DENY")
			if strings.HasPrefix(r.URL.Path, "/api/") {
				h.Set("Cache-Control", "no-store")
			}
			next.ServeHTTP(w, r)
		})
	}
}

// originAllowed reports whether origin is same-origin with r or listed.
func originAllowed(r *http.Request, origin string, allowed []string) bool {
	if u, err := url.Parse(origin); err == nil && u.Host != "" && strings.EqualFold(u.Host, r.Host) {
		return true
	}
	for _, a := range allowed {
		if strings.EqualFold(a, origin) {
			return true
		}
	}
	return false
}

// CORS answers preflights and adds CORS headers for listed origins only.
func CORS(allowed []string) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := r.Header.Get("Origin")
			listed := false
			if origin != "" {
				for _, a := range allowed {
					if strings.EqualFold(a, origin) {
						listed = true
						break
					}
				}
			}
			if listed {
				h := w.Header()
				h.Set("Access-Control-Allow-Origin", origin)
				h.Add("Vary", "Origin")
				h.Set("Access-Control-Expose-Headers", "X-Request-Id, Retry-After")
			}
			if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
				if listed {
					h := w.Header()
					h.Set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
					h.Set("Access-Control-Allow-Headers", "Content-Type, X-Request-Id, Authorization")
					h.Set("Access-Control-Max-Age", "600")
				}
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// OriginCheck rejects cross-site browser requests from unlisted origins when
// enforce is true. Requests without an Origin header (curl, health checks) are
// allowed; browsers always send Origin on POST.
func OriginCheck(allowed []string, enforce bool, log *slog.Logger) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := r.Header.Get("Origin")
			if origin != "" && !originAllowed(r, origin, allowed) {
				if enforce {
					writeError(w, r, http.StatusForbidden, CodeForbiddenOrigin, "origin not allowed")
					return
				}
				log.Debug("origin_not_listed", "request_id", RequestIDFrom(r.Context()))
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RateLimit applies the per-IP request token bucket.
func RateLimit(lim *ratelimit.KeyedBucket, metrics *obs.Metrics) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ok, wait := lim.Allow(ClientIPFrom(r.Context()))
			if !ok {
				metrics.RateLimitedTotal.Add(1)
				secs := int(math.Ceil(wait.Seconds()))
				if secs < 1 {
					secs = 1
				}
				w.Header().Set("Retry-After", strconv.Itoa(secs))
				writeError(w, r, http.StatusTooManyRequests, CodeRateLimited, "too many requests, slow down")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// MaxBytes caps the request body size.
func MaxBytes(n int64) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.ContentLength > n {
				writeError(w, r, http.StatusRequestEntityTooLarge, CodeTooLarge, fmt.Sprintf("body exceeds %d bytes", n))
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, n)
			next.ServeHTTP(w, r)
		})
	}
}

func isMaxBytesErr(err error) bool {
	var mbe *http.MaxBytesError
	return errors.As(err, &mbe)
}
