package httpapi

import (
	"encoding/json"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/ADITHYAG73/TeamAGI/server/internal/config"
	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/provider"
	"github.com/ADITHYAG73/TeamAGI/server/internal/web"
)

const demoBody = `{"contract_version":"1","lesson_id":"classification","step_id":"classification.explain",
 "answer":{"kind":"free_text","text":"Yes, 26 is above the line, so it's a cold day and nobody will buy lemonade."},
 "learner_context":{"recent_misconceptions":["CLS_BOUNDARY_SIDE_FLIPPED"],"mastery":{"cls.boundary":0.5},"attempt_number":1,"hint_used":false}}`

func testServer(t *testing.T, mutate func(*config.Config), static fs.FS) http.Handler {
	t.Helper()
	cfg, err := config.Load(func(string) string { return "" })
	if err != nil {
		t.Fatal(err)
	}
	cfg.RateLimitPerMin, cfg.RateLimitBurst = 600, 100
	if mutate != nil {
		mutate(&cfg)
	}
	m := content.MustLoad()
	metrics := obs.NewMetrics()
	log := slog.New(slog.DiscardHandler)
	built, err := provider.FromConfig(cfg, m, log, metrics)
	if err != nil {
		t.Fatal(err)
	}
	if static == nil {
		static = fstest.MapFS{}
	}
	return New(Deps{Config: cfg, Manifest: m, Chain: built.Chain, CacheLen: built.Cache.Len, Metrics: metrics, Log: log,
		Static: static, Version: "test", Commit: "abc"}).Handler()
}

func do(h http.Handler, method, path, body string, hdr map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func decodeErr(t *testing.T, rec *httptest.ResponseRecorder) errorDetail {
	t.Helper()
	var b errorBody
	if err := json.Unmarshal(rec.Body.Bytes(), &b); err != nil {
		t.Fatalf("error body not JSON: %q", rec.Body.String())
	}
	if b.Error.RequestID == "" || b.Error.RequestID != rec.Header().Get("X-Request-Id") {
		t.Fatalf("request id missing/mismatch: %+v", b.Error)
	}
	return b.Error
}

func TestFeedbackHappyPathStub(t *testing.T) {
	h := testServer(t, nil, nil)
	rec := do(h, "POST", "/api/feedback", demoBody, nil)
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	var raw map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"contract_version", "verdict", "feedback_text", "detected_misconception", "next_step",
		"confidence", "source", "provider", "model", "latency_ms", "degraded"} {
		if _, ok := raw[k]; !ok {
			t.Errorf("response missing %q", k)
		}
	}
	var fb provider.Feedback
	_ = json.Unmarshal(rec.Body.Bytes(), &fb)
	if fb.Verdict != "partially_correct" || !fb.Degraded || fb.Source != provider.SourceCacheFallback {
		t.Fatalf("%+v", fb)
	}
	if fb.DetectedMisconception == nil || fb.DetectedMisconception.Tag != "CLS_BOUNDARY_SIDE_FLIPPED" {
		t.Fatalf("tag %+v", fb.DetectedMisconception)
	}
	if content.WordCount(fb.FeedbackText) > 55 {
		t.Fatal("word limit")
	}
	if rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get("X-Request-Id") == "" {
		t.Fatalf("headers %v", rec.Header())
	}
}

func TestFeedbackUnknownStep404(t *testing.T) {
	h := testServer(t, nil, nil)
	for _, step := range []string{"classification.nope", "regression.hook"} {
		body := strings.Replace(demoBody, "classification.explain", step, 1)
		rec := do(h, "POST", "/api/feedback", body, nil)
		if rec.Code != 404 || decodeErr(t, rec).Code != CodeStepNotFound {
			t.Fatalf("%s: %d %s", step, rec.Code, rec.Body.String())
		}
	}
}

func TestFeedbackInvalidJSON400(t *testing.T) {
	h := testServer(t, nil, nil)
	cases := map[string]string{
		"malformed":       `{"contract_version":`,
		"trailing":        `{"contract_version":"1"} {}`,
		"wrong version":   strings.Replace(demoBody, `"contract_version":"1"`, `"contract_version":"2"`, 1),
		"lesson mismatch": strings.Replace(demoBody, `"lesson_id":"classification"`, `"lesson_id":"training"`, 1),
		"empty answer":    strings.Replace(demoBody, `"text":"Yes`, `"text":"   ","x":"`, 1),
		"bad kind":        strings.Replace(demoBody, `"free_text"`, `"choice"`, 1),
		"bad type":        strings.Replace(demoBody, `"attempt_number":1`, `"attempt_number":"one"`, 1),
		"bad mastery key": strings.Replace(demoBody, `"cls.boundary"`, `"CLS BOUNDARY!"`, 1),
		"missing step_id": `{"contract_version":"1","lesson_id":"classification"}`,
		"too long answer": strings.Replace(demoBody, `"text":"Yes`, `"text":"`+strings.Repeat("a", 1200), 1),
	}
	for name, body := range cases {
		rec := do(h, "POST", "/api/feedback", body, nil)
		if rec.Code != 400 || decodeErr(t, rec).Code != CodeInvalidRequest {
			t.Errorf("%s: status %d body %s", name, rec.Code, rec.Body.String())
		}
	}
}

func TestFeedbackContentTypeAndSize(t *testing.T) {
	h := testServer(t, nil, nil)
	rec := do(h, "POST", "/api/feedback", demoBody, map[string]string{"Content-Type": "text/plain"})
	if rec.Code != 415 {
		t.Fatalf("want 415, got %d", rec.Code)
	}
	big := `{"contract_version":"1","pad":"` + strings.Repeat("x", 70<<10) + `"}`
	rec = do(h, "POST", "/api/feedback", big, nil)
	if rec.Code != 413 || decodeErr(t, rec).Code != CodeTooLarge {
		t.Fatalf("want 413, got %d %s", rec.Code, rec.Body.String())
	}
}

func TestFeedbackRateLimited(t *testing.T) {
	h := testServer(t, func(c *config.Config) { c.RateLimitPerMin, c.RateLimitBurst = 1, 2 }, nil)
	for i := 0; i < 2; i++ {
		if rec := do(h, "POST", "/api/feedback", demoBody, nil); rec.Code != 200 {
			t.Fatalf("req %d: %d", i, rec.Code)
		}
	}
	rec := do(h, "POST", "/api/feedback", demoBody, nil)
	if rec.Code != 429 || rec.Header().Get("Retry-After") == "" || decodeErr(t, rec).Code != CodeRateLimited {
		t.Fatalf("want 429 with Retry-After, got %d", rec.Code)
	}
	// Health is never rate limited.
	if rec := do(h, "GET", "/api/healthz", "", nil); rec.Code != 200 {
		t.Fatal("healthz limited")
	}
}

func TestOriginEnforcement(t *testing.T) {
	h := testServer(t, func(c *config.Config) { c.EnforceOrigin = true; c.AllowedOrigins = []string{"https://ok.example"} }, nil)
	if rec := do(h, "POST", "/api/feedback", demoBody, map[string]string{"Origin": "https://evil.example"}); rec.Code != 403 {
		t.Fatalf("want 403, got %d", rec.Code)
	}
	rec := do(h, "POST", "/api/feedback", demoBody, map[string]string{"Origin": "https://ok.example"})
	if rec.Code != 200 || rec.Header().Get("Access-Control-Allow-Origin") != "https://ok.example" {
		t.Fatalf("listed origin: %d %v", rec.Code, rec.Header())
	}
	// Same-origin (Origin host == Host) is allowed without listing.
	if rec := do(h, "POST", "/api/feedback", demoBody, map[string]string{"Origin": "http://example.com"}); rec.Code != 200 {
		t.Fatalf("same-origin: %d", rec.Code)
	}
	pre := do(h, "OPTIONS", "/api/feedback", "", map[string]string{"Origin": "https://ok.example", "Access-Control-Request-Method": "POST"})
	if pre.Code != 204 || !strings.Contains(pre.Header().Get("Access-Control-Allow-Methods"), "POST") {
		t.Fatalf("preflight %d %v", pre.Code, pre.Header())
	}
}

func TestAPIEndpoints(t *testing.T) {
	h := testServer(t, func(c *config.Config) { c.MetricsToken = "s3cret" }, nil)
	if rec := do(h, "GET", "/api/healthz", "", nil); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"ok"`) {
		t.Fatal("healthz")
	}
	rec := do(h, "GET", "/api/readyz", "", nil)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"degraded_mode":true`) || !strings.Contains(rec.Body.String(), `"version":"test"`) {
		t.Fatalf("readyz %s", rec.Body.String())
	}
	rec = do(h, "GET", "/api/config", "", nil)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "classification.explain") || strings.Contains(rec.Body.String(), "s3cret") {
		t.Fatalf("config %s", rec.Body.String())
	}
	if rec := do(h, "GET", "/api/metrics", "", nil); rec.Code != 401 {
		t.Fatalf("metrics without token: %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/metrics", "", map[string]string{"Authorization": "Bearer s3cret"}); rec.Code != 200 || !strings.Contains(rec.Body.String(), "requests_total") {
		t.Fatalf("metrics with token: %d", rec.Code)
	}
	rec = do(h, "GET", "/api/does-not-exist", "", nil)
	if rec.Code != 404 || decodeErr(t, rec).Code != CodeNotFound || !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("unknown api: %d %s", rec.Code, rec.Body.String())
	}
	// Caller-supplied well-formed request ids are echoed.
	rec = do(h, "GET", "/api/healthz", "", map[string]string{"X-Request-Id": "client-req-12345"})
	if rec.Header().Get("X-Request-Id") != "client-req-12345" {
		t.Fatal("request id not echoed")
	}
}

func TestStaticSPAFallbackAndCacheHeaders(t *testing.T) {
	fsys := fstest.MapFS{
		"index.html":           {Data: []byte("<!doctype html><title>TeamAGI</title>")},
		"assets/app-abc123.js": {Data: []byte("console.log(1)")},
		"sw.js":                {Data: []byte("self.x=1")},
		"manifest.webmanifest": {Data: []byte("{}")},
		".gitkeep":             {Data: []byte("")},
	}
	h := testServer(t, nil, fsys)

	rec := do(h, "GET", "/", "", nil)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "TeamAGI") || rec.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("index: %d %v", rec.Code, rec.Header())
	}
	rec = do(h, "GET", "/lesson/classification/2", "", nil)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "TeamAGI") {
		t.Fatalf("SPA fallback: %d", rec.Code)
	}
	rec = do(h, "GET", "/assets/app-abc123.js", "", nil)
	if rec.Code != 200 || !strings.Contains(rec.Header().Get("Cache-Control"), "immutable") || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/javascript") {
		t.Fatalf("asset: %d %v", rec.Code, rec.Header())
	}
	etag := rec.Header().Get("ETag")
	if rec := do(h, "GET", "/assets/app-abc123.js", "", map[string]string{"If-None-Match": etag}); rec.Code != 304 {
		t.Fatalf("etag revalidation: %d", rec.Code)
	}
	if rec := do(h, "GET", "/sw.js", "", nil); rec.Header().Get("Cache-Control") != "no-cache" {
		t.Fatal("sw.js must be no-cache")
	}
	if rec := do(h, "GET", "/manifest.webmanifest", "", nil); rec.Header().Get("Content-Type") != "application/manifest+json" {
		t.Fatalf("webmanifest mime: %s", rec.Header().Get("Content-Type"))
	}
	if rec := do(h, "GET", "/assets/missing.js", "", nil); rec.Code != 404 {
		t.Fatalf("missing asset: %d", rec.Code)
	}
	if rec := do(h, "GET", "/.gitkeep", "", nil); rec.Code != 404 {
		t.Fatalf("dotfiles must not be served: %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/nope", "", nil); rec.Code != 404 || !strings.Contains(rec.Body.String(), `"error"`) {
		t.Fatal("api 404 must stay JSON even with SPA")
	}
}

func TestStaticNotBuilt(t *testing.T) {
	// The real embedded dist (only .gitkeep in a fresh checkout) must not panic.
	h := testServer(t, nil, web.Dist())
	rec := do(h, "GET", "/", "", nil)
	if s := NewStatic(web.Dist()); s.Built() {
		if rec.Code != 200 {
			t.Fatalf("built frontend should serve: %d", rec.Code)
		}
		return
	}
	body, _ := io.ReadAll(rec.Body)
	if rec.Code != 503 || !strings.Contains(string(body), "frontend not built") {
		t.Fatalf("not-built: %d %q", rec.Code, body)
	}
	if rec := do(h, "GET", "/api/healthz", "", nil); rec.Code != 200 {
		t.Fatal("api must work without frontend")
	}
}

func TestRecoverReturnsJSON500(t *testing.T) {
	h := Chain(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") }),
		RequestID(), Recover(slog.New(slog.DiscardHandler)))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/x", nil))
	if rec.Code != 500 || decodeErr(t, rec).Code != CodeInternal {
		t.Fatalf("recover: %d %s", rec.Code, rec.Body.String())
	}
}
