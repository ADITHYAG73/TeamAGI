package httpapi

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/provider"
)

// Request limits for /api/feedback.
const (
	MaxAnswerRunes   = 1000
	MaxMasteryKeys   = 32
	MaxRecentTagsIn  = 20
	MaxAttemptNumber = 1000
	ClientTimeoutMs  = 10000
)

var (
	masteryKeyRe = regexp.MustCompile(`^[a-z0-9._-]{1,48}$`)
	idRe         = regexp.MustCompile(`^[a-z0-9.-]{1,64}$`)
)

func (s *Server) healthz(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// allBreakersOpen reports whether every live rung's circuit breaker is open
// (false when there are no live rungs).
func (s *Server) allBreakersOpen() bool {
	breakers := s.chain.BreakerStates()
	if len(breakers) == 0 {
		return false
	}
	for _, st := range breakers {
		if st != provider.BreakerOpen {
			return false
		}
	}
	return true
}

func (s *Server) readyz(w http.ResponseWriter, _ *http.Request) {
	breakers := s.chain.BreakerStates()
	allOpen := s.allBreakersOpen()
	writeJSON(w, http.StatusOK, map[string]any{
		"status":             "ready",
		"provider":           s.cfg.Provider,
		"provider_requested": s.cfg.ProviderRequested,
		"model":              s.primaryModel,
		"chain":              s.chain.Names(),
		"breakers":           breakers,
		"degraded_mode":      !s.chain.HasLive() || allOpen,
		"cache_entries":      s.cacheLen(),
		"content_version":    s.manifest.ContentVersion,
		"prompt_version":     s.manifest.PromptVersion,
		"version":            s.version,
		"commit":             s.commit,
		"uptime_s":           int64(time.Since(s.started).Seconds()),
	})
}

func (s *Server) publicConfig(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"contract_version": provider.ContractVersion,
		"content_version":  s.manifest.ContentVersion,
		"prompt_version":   s.manifest.PromptVersion,
		// provider is the resolved adapter (never "auto"); provider_requested
		// is the PROVIDER setting as configured (e.g. "auto").
		"provider":           s.cfg.Provider,
		"provider_requested": s.cfg.ProviderRequested,
		"model":              s.primaryModel,
		"explain_steps":      s.manifest.ExplainStepIDs(),
		"limits": map[string]any{
			"rate_limit_per_min":      s.cfg.RateLimitPerMin,
			"rate_limit_burst":        s.cfg.RateLimitBurst,
			"upstream_per_ip_per_day": s.cfg.UpstreamPerIPPerDay,
			"max_answer_chars":        MaxAnswerRunes,
			"max_body_bytes":          MaxBodyBytes,
			"feedback_max_words":      content.MaxFeedbackWords,
			"client_timeout_ms":       ClientTimeoutMs,
		},
		"enums": map[string]any{
			"verdict":          content.Verdicts,
			"next_step_action": content.Actions,
			"source":           []string{provider.SourceLive, provider.SourceCache, provider.SourceCacheFallback, provider.SourceStub},
			"answer_kind":      []string{"free_text"},
		},
		"features": map[string]any{
			"coach":      true,
			"live_model": s.chain.HasLive(),
			// coach_live: a live model rung is configured and at least one
			// breaker admits calls right now, so Explain feedback is expected
			// to be model-generated (source "live") rather than a fallback.
			"coach_live":    s.chain.HasLive() && !s.allBreakersOpen(),
			"fallback_stub": s.cfg.FallbackToStub || s.cfg.Provider == "stub",
			"social":        s.cfg.SocialEnabled,
		},
		"version": s.version,
	})
}

func (s *Server) metricsHandler(w http.ResponseWriter, r *http.Request) {
	if s.cfg.MetricsToken != "" {
		got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if subtle.ConstantTimeCompare([]byte(got), []byte(s.cfg.MetricsToken)) != 1 {
			w.Header().Set("WWW-Authenticate", `Bearer realm="metrics"`)
			writeError(w, r, http.StatusUnauthorized, CodeUnauthorized, "metrics token required")
			return
		}
	}
	writeJSON(w, http.StatusOK, s.metrics.Snapshot())
}

func (s *Server) apiNotFound(w http.ResponseWriter, r *http.Request) {
	writeError(w, r, http.StatusNotFound, CodeNotFound, "no such API route")
}

// feedbackRequest is the POST /api/feedback body (contract v1).
type feedbackRequest struct {
	ContractVersion string                   `json:"contract_version"`
	LessonID        string                   `json:"lesson_id"`
	StepID          string                   `json:"step_id"`
	Answer          *provider.Answer         `json:"answer"`
	LearnerContext  *provider.LearnerContext `json:"learner_context"`
}

type badRequest struct {
	status int
	code   string
	msg    string
}

func (s *Server) feedback(w http.ResponseWriter, r *http.Request) {
	info := infoFrom(r.Context())
	req, bad := s.decodeFeedback(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	if info != nil {
		info.StepID = req.StepID
		info.AnswerSHA = obs.SHA12(req.Answer.Text)
		info.AnswerLen = utf8.RuneCountInString(req.Answer.Text)
	}

	fb, tr, err := s.chain.EvaluateTrace(r.Context(), req)
	if info != nil {
		info.Cached = tr.CacheHit
		info.UpstreamMs = tr.UpstreamMs
		info.Attempts = tr.Attempts
	}
	if err != nil {
		switch {
		case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
			writeError(w, r, http.StatusGatewayTimeout, CodeTimeout, "feedback took too long")
		case errors.Is(err, provider.ErrBudgetExhausted):
			w.Header().Set("Retry-After", strconv.Itoa(secondsUntilUTCMidnight()))
			writeError(w, r, http.StatusTooManyRequests, CodeRateLimited, "daily coach limit reached")
		default:
			writeError(w, r, http.StatusBadGateway, CodeProviderError, "feedback provider unavailable")
		}
		return
	}
	if info != nil {
		info.Provider, info.Source, info.Degraded = fb.Provider, fb.Source, fb.Degraded
	}
	writeJSON(w, http.StatusOK, fb)
}

func (s *Server) decodeFeedback(r *http.Request) (provider.EvaluateRequest, *badRequest) {
	var out provider.EvaluateRequest
	invalid := func(format string, a ...any) *badRequest {
		return &badRequest{http.StatusBadRequest, CodeInvalidRequest, fmt.Sprintf(format, a...)}
	}
	if ct := r.Header.Get("Content-Type"); ct != "" {
		mt, _, err := mime.ParseMediaType(ct)
		if err != nil || mt != "application/json" {
			return out, &badRequest{http.StatusUnsupportedMediaType, CodeUnsupportedType, "Content-Type must be application/json"}
		}
	} else {
		return out, &badRequest{http.StatusUnsupportedMediaType, CodeUnsupportedType, "Content-Type must be application/json"}
	}

	var body feedbackRequest
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(&body); err != nil {
		if isMaxBytesErr(err) {
			return out, &badRequest{http.StatusRequestEntityTooLarge, CodeTooLarge, fmt.Sprintf("body exceeds %d bytes", MaxBodyBytes)}
		}
		return out, invalid("body must be a JSON object: %s", jsonErrMsg(err))
	}
	if _, err := dec.Token(); err != io.EOF {
		if err != nil && isMaxBytesErr(err) {
			return out, &badRequest{http.StatusRequestEntityTooLarge, CodeTooLarge, fmt.Sprintf("body exceeds %d bytes", MaxBodyBytes)}
		}
		return out, invalid("body must contain a single JSON object")
	}

	if body.ContractVersion != provider.ContractVersion {
		return out, invalid("contract_version must be %q", provider.ContractVersion)
	}
	if !idRe.MatchString(body.StepID) {
		return out, invalid("step_id is required")
	}
	step, ok := s.manifest.Step(body.StepID)
	if !ok || step.Explain == nil {
		return out, &badRequest{http.StatusNotFound, CodeStepNotFound, "no feedback exercise with this step_id"}
	}
	if body.LessonID != step.LessonID {
		return out, invalid("lesson_id does not match step_id")
	}
	if body.Answer == nil {
		return out, invalid("answer is required")
	}
	if body.Answer.Kind != "free_text" {
		return out, invalid(`answer.kind must be "free_text"`)
	}
	text := strings.TrimSpace(body.Answer.Text)
	if text == "" {
		return out, invalid("answer.text is required")
	}
	if !utf8.ValidString(text) {
		return out, invalid("answer.text must be valid UTF-8")
	}
	if utf8.RuneCountInString(text) > MaxAnswerRunes {
		return out, invalid("answer.text exceeds %d characters", MaxAnswerRunes)
	}

	lc := provider.LearnerContext{AttemptNumber: 1}
	if body.LearnerContext != nil {
		lc = *body.LearnerContext
		if len(lc.RecentMisconceptions) > MaxRecentTagsIn {
			return out, invalid("learner_context.recent_misconceptions has too many entries")
		}
		if len(lc.Mastery) > MaxMasteryKeys {
			return out, invalid("learner_context.mastery has too many entries")
		}
		for k := range lc.Mastery {
			if !masteryKeyRe.MatchString(k) {
				return out, invalid("learner_context.mastery keys must match %s", masteryKeyRe.String())
			}
		}
		if lc.AttemptNumber < 0 || lc.AttemptNumber > MaxAttemptNumber {
			return out, invalid("learner_context.attempt_number must be 0..%d", MaxAttemptNumber)
		}
	}

	out = provider.EvaluateRequest{
		LessonID:  step.LessonID,
		StepID:    step.ID,
		Step:      step,
		Answer:    provider.Answer{Kind: body.Answer.Kind, Text: text},
		Context:   provider.NormalizeContext(lc, s.manifest),
		ClientKey: ClientIPFrom(r.Context()),
	}
	return out, nil
}

func jsonErrMsg(err error) string {
	var se *json.SyntaxError
	var te *json.UnmarshalTypeError
	switch {
	case errors.As(err, &se):
		return fmt.Sprintf("syntax error at byte %d", se.Offset)
	case errors.As(err, &te):
		return fmt.Sprintf("field %q has the wrong type", te.Field)
	case errors.Is(err, io.EOF):
		return "empty body"
	default:
		return "malformed JSON"
	}
}

func secondsUntilUTCMidnight() int {
	now := time.Now().UTC()
	next := time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, time.UTC)
	return int(next.Sub(now).Seconds()) + 1
}
