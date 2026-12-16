package httpapi

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"testing/fstest"

	"github.com/ADITHYAG73/TeamAGI/server/internal/config"
	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/provider"
)

// End-to-end tests of the live Coach path: real config.Load (PROVIDER=auto
// resolution), real provider.FromConfig wiring, real HTTP adapter, against a
// fake OpenAI-compatible Chat Completions server.

const (
	fakeRoutedModel  = "accounts/fireworks/models/fake-routed-model"
	fakeFeedbackText = "You wrote \"26 is above the line\"; above the line is the hot side, so 26 sells lemonade."
)

// fakeModelJSON is a valid contract object for classification.explain.
var fakeModelJSON = `{"verdict":"partially_correct","feedback_text":` + mustJSON(fakeFeedbackText) +
	`,"detected_misconception":{"tag":"CLS_BOUNDARY_SIDE_FLIPPED","confidence":0.9,"evidence_quote":"26 is above the line"},` +
	`"next_step":{"action":"remediate","step_id":"classification.repair","reason":"Boundary side flipped"},"confidence":0.9}`

func mustJSON(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}

type fakeUpstream struct {
	srv      *httptest.Server
	calls    atomic.Int32
	lastAuth atomic.Value // string
	lastMdl  atomic.Value // string
}

// newFakeUpstream starts a fake OpenAI-compatible server. status != 200 makes
// every call fail with that status.
func newFakeUpstream(t *testing.T, status int) *fakeUpstream {
	t.Helper()
	f := &fakeUpstream{}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.calls.Add(1)
		if r.Method != http.MethodPost || r.URL.Path != "/v1/chat/completions" {
			t.Errorf("fake upstream: unexpected %s %s", r.Method, r.URL.Path)
		}
		f.lastAuth.Store(r.Header.Get("Authorization"))
		var body struct {
			Model string `json:"model"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		f.lastMdl.Store(body.Model)
		w.Header().Set("Content-Type", "application/json")
		if status != http.StatusOK {
			w.WriteHeader(status)
			io.WriteString(w, `{"error":{"message":"fake upstream failure"}}`)
			return
		}
		b, _ := json.Marshal(map[string]any{
			"id":      "chatcmpl-fake",
			"object":  "chat.completion",
			"model":   fakeRoutedModel,
			"choices": []map[string]any{{"index": 0, "message": map[string]string{"role": "assistant", "content": fakeModelJSON}, "finish_reason": "stop"}},
			"usage":   map[string]int{"prompt_tokens": 400, "completion_tokens": 90},
		})
		w.Write(b)
	}))
	t.Cleanup(f.srv.Close)
	return f
}

// liveServer builds the full handler from an env map via config.Load.
func liveServer(t *testing.T, envm map[string]string) http.Handler {
	t.Helper()
	cfg, err := config.Load(func(k string) string { return envm[k] })
	if err != nil {
		t.Fatalf("config: %v", err)
	}
	cfg.RateLimitPerMin, cfg.RateLimitBurst = 600, 100
	m := content.MustLoad()
	metrics := obs.NewMetrics()
	log := slog.New(slog.DiscardHandler)
	built, err := provider.FromConfig(cfg, m, log, metrics)
	if err != nil {
		t.Fatal(err)
	}
	return New(Deps{Config: cfg, Manifest: m, Chain: built.Chain, CacheLen: built.Cache.Len, PrimaryModel: built.PrimaryModel,
		Metrics: metrics, Log: log, Static: fstest.MapFS{}, Version: "test", Commit: "abc"}).Handler()
}

type publicCfg struct {
	Provider          string `json:"provider"`
	ProviderRequested string `json:"provider_requested"`
	Model             string `json:"model"`
	Features          struct {
		Coach        bool `json:"coach"`
		LiveModel    bool `json:"live_model"`
		CoachLive    bool `json:"coach_live"`
		FallbackStub bool `json:"fallback_stub"`
	} `json:"features"`
}

func getPublicCfg(t *testing.T, h http.Handler) publicCfg {
	t.Helper()
	rec := do(h, "GET", "/api/config", "", nil)
	if rec.Code != 200 {
		t.Fatalf("config %d", rec.Code)
	}
	var pc publicCfg
	if err := json.Unmarshal(rec.Body.Bytes(), &pc); err != nil {
		t.Fatal(err)
	}
	return pc
}

func postFeedback(t *testing.T, h http.Handler) provider.Feedback {
	t.Helper()
	rec := do(h, "POST", "/api/feedback", demoBody, nil)
	if rec.Code != 200 {
		t.Fatalf("feedback status %d: %s", rec.Code, rec.Body.String())
	}
	var fb provider.Feedback
	if err := json.Unmarshal(rec.Body.Bytes(), &fb); err != nil {
		t.Fatal(err)
	}
	t.Logf("feedback response: %s", rec.Body.String())
	return fb
}

func TestLiveCoachEndToEnd(t *testing.T) {
	for _, tc := range []struct {
		name string
		env  func(base string) map[string]string
	}{
		{"auto+nexus key", func(base string) map[string]string {
			return map[string]string{"NEXUS_API_KEY": "nx-test-key", "FIREWORKS_BASE_URL": base}
		}},
		{"explicit nexus", func(base string) map[string]string {
			return map[string]string{"PROVIDER": "nexus", "NEXUS_API_KEY": "nx-test-key", "FIREWORKS_BASE_URL": base}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			up := newFakeUpstream(t, http.StatusOK)
			h := liveServer(t, tc.env(up.srv.URL+"/v1"))

			pc := getPublicCfg(t, h)
			if pc.Provider != "nexus" || pc.Model != "auto" || !pc.Features.LiveModel || !pc.Features.CoachLive {
				t.Fatalf("/api/config before: %+v", pc)
			}

			fb := postFeedback(t, h)
			if fb.Source != provider.SourceLive || fb.Degraded {
				t.Fatalf("want live, non-degraded: %+v", fb)
			}
			if fb.Provider != "nexus" || fb.Model != fakeRoutedModel {
				t.Fatalf("provider/model: %q %q", fb.Provider, fb.Model)
			}
			if fb.FeedbackText != fakeFeedbackText || fb.Verdict != "partially_correct" {
				t.Fatalf("feedback not propagated: %q %q", fb.Verdict, fb.FeedbackText)
			}
			if fb.DetectedMisconception == nil || fb.DetectedMisconception.Tag != "CLS_BOUNDARY_SIDE_FLIPPED" {
				t.Fatalf("misconception: %+v", fb.DetectedMisconception)
			}
			if up.calls.Load() != 1 {
				t.Fatalf("upstream calls %d", up.calls.Load())
			}
			if got := up.lastAuth.Load(); got != "Bearer nx-test-key" {
				t.Fatalf("auth header %q", got)
			}
			if got := up.lastMdl.Load(); got != "auto" {
				t.Fatalf("request model %q", got)
			}

			// The identical request is now an exact cache hit; no new upstream call.
			fb2 := postFeedback(t, h)
			if fb2.Source != provider.SourceCache || fb2.Degraded || fb2.FeedbackText != fakeFeedbackText || up.calls.Load() != 1 {
				t.Fatalf("second call should be a cache hit of the live answer: %+v calls=%d", fb2, up.calls.Load())
			}
		})
	}
}

func TestLiveCoachFallsBackOnUpstream500(t *testing.T) {
	up := newFakeUpstream(t, http.StatusInternalServerError)
	h := liveServer(t, map[string]string{"NEXUS_API_KEY": "nx-test-key", "FIREWORKS_BASE_URL": up.srv.URL + "/v1"})

	fb := postFeedback(t, h)
	if fb.Source == provider.SourceLive || !fb.Degraded {
		t.Fatalf("want degraded fallback, got %+v", fb)
	}
	if fb.Source != provider.SourceCacheFallback && fb.Source != provider.SourceStub {
		t.Fatalf("source %q", fb.Source)
	}
	if fb.FeedbackText == "" || fb.FeedbackText == fakeFeedbackText {
		t.Fatalf("fallback text: %q", fb.FeedbackText)
	}
	// 500 is retryable: one retry, then fall through.
	if n := up.calls.Load(); n != 2 {
		t.Fatalf("upstream calls %d, want 2 (1 retry)", n)
	}
}

func TestLiveCoachStubWhenNoKeys(t *testing.T) {
	h := liveServer(t, map[string]string{})
	pc := getPublicCfg(t, h)
	if pc.Provider != "stub" || pc.ProviderRequested != "auto" || pc.Features.LiveModel || pc.Features.CoachLive || !pc.Features.FallbackStub {
		t.Fatalf("/api/config with no keys: %+v", pc)
	}
	fb := postFeedback(t, h)
	if fb.Source == provider.SourceLive || !fb.Degraded {
		t.Fatalf("no keys must not be live: %+v", fb)
	}
}

func TestLiveCoachOllama(t *testing.T) {
	up := newFakeUpstream(t, http.StatusOK)
	h := liveServer(t, map[string]string{"PROVIDER": "ollama", "OLLAMA_BASE_URL": up.srv.URL + "/v1"})
	pc := getPublicCfg(t, h)
	if pc.Provider != "ollama" || pc.Model != config.DefaultOllamaModel || !pc.Features.CoachLive {
		t.Fatalf("/api/config ollama: %+v", pc)
	}
	fb := postFeedback(t, h)
	if fb.Source != provider.SourceLive || fb.Provider != "ollama" || fb.FeedbackText != fakeFeedbackText {
		t.Fatalf("ollama live: %+v", fb)
	}
	if got := up.lastAuth.Load(); got != "" {
		t.Fatalf("ollama must send no Authorization, got %q", got)
	}
}
