// Package provider implements the adaptive-feedback engine: the Explainer
// interface, its adapters (nexus, fireworks, freealt, cache, archetype
// fallback, stub) and the Chain that runs the fallback ladder from
// docs/ARCHITECTURE.md §3.5.
package provider

import (
	"context"
	"errors"
	"fmt"

	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
)

// ContractVersion is the /api/feedback contract version.
const ContractVersion = "1"

// Sources (which ladder rung answered).
const (
	SourceLive          = "live"
	SourceCache         = "cache"
	SourceCacheFallback = "cache_fallback"
	SourceStub          = "stub"
)

// Explainer is implemented by every feedback adapter.
type Explainer interface {
	Name() string
	Evaluate(ctx context.Context, req EvaluateRequest) (EvaluateResult, error)
}

// Answer is the learner's submitted answer.
type Answer struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
}

// LearnerContext is the minimal, PII-free learner state sent by the client.
type LearnerContext struct {
	RecentMisconceptions []string           `json:"recent_misconceptions"`
	Mastery              map[string]float64 `json:"mastery"`
	AttemptNumber        int                `json:"attempt_number"`
	HintUsed             bool               `json:"hint_used"`
}

// EvaluateRequest is a validated feedback request with its step resolved
// from the manifest.
type EvaluateRequest struct {
	LessonID string
	StepID   string
	Step     *content.Step
	Answer   Answer
	Context  LearnerContext
	// ClientKey identifies the caller for per-IP quotas (hashed IP). Never sent upstream.
	ClientKey string
}

// DetectedMisconception is the misconception the grader found, if any.
type DetectedMisconception struct {
	Tag           string  `json:"tag"`
	Confidence    float64 `json:"confidence"`
	EvidenceQuote string  `json:"evidence_quote"`
}

// NextStep is the recommended next move. StepID is null when unknown.
type NextStep struct {
	Action string  `json:"action"`
	StepID *string `json:"step_id"`
	Reason string  `json:"reason"`
}

// Feedback is the /api/feedback 200 response body (contract v1).
type Feedback struct {
	ContractVersion       string                 `json:"contract_version"`
	Verdict               string                 `json:"verdict"`
	FeedbackText          string                 `json:"feedback_text"`
	DetectedMisconception *DetectedMisconception `json:"detected_misconception"`
	NextStep              NextStep               `json:"next_step"`
	Confidence            float64                `json:"confidence"`
	Source                string                 `json:"source"`
	Provider              string                 `json:"provider"`
	Model                 string                 `json:"model"`
	LatencyMs             int64                  `json:"latency_ms"`
	Degraded              bool                   `json:"degraded"`

	// truncated records that feedback_text was cut to the word limit (metrics only).
	truncated bool
}

// EvaluateResult is what an Explainer returns.
type EvaluateResult = Feedback

// Error kinds.
const (
	KindTimeout     = "timeout"
	KindRateLimited = "rate_limited"
	KindServer      = "server"
	KindNetwork     = "network"
	KindAuth        = "auth"
	KindBadRequest  = "bad_request"
	KindBadOutput   = "bad_output"
	KindCanceled    = "canceled"
	KindCircuitOpen = "circuit_open"
)

// Error is an adapter failure classified for retry and circuit-breaker logic.
type Error struct {
	Provider  string
	Kind      string
	Status    int
	Retryable bool
	Err       error
}

func (e *Error) Error() string {
	if e.Status != 0 {
		return fmt.Sprintf("%s: %s (status %d): %v", e.Provider, e.Kind, e.Status, e.Err)
	}
	return fmt.Sprintf("%s: %s: %v", e.Provider, e.Kind, e.Err)
}

func (e *Error) Unwrap() error { return e.Err }

// KindOf returns the error kind, or "unknown".
func KindOf(err error) string {
	var pe *Error
	if errors.As(err, &pe) {
		return pe.Kind
	}
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return KindTimeout
	case errors.Is(err, context.Canceled):
		return KindCanceled
	}
	return "unknown"
}

// IsRetryable reports whether err is worth one more attempt
// (timeout, 429, 5xx, network — never auth or other 4xx).
func IsRetryable(err error) bool {
	var pe *Error
	if errors.As(err, &pe) {
		return pe.Retryable
	}
	return false
}

// Sentinel errors.
var (
	// ErrMiss: the cache has no entry for this request.
	ErrMiss = errors.New("cache miss")
	// ErrNoMatch: the archetype fallback has no authored entry for this answer.
	ErrNoMatch = errors.New("no archetype match")
	// ErrBudgetExhausted: live calls are capped and no fallback rung answered.
	ErrBudgetExhausted = errors.New("upstream budget exhausted")
	// ErrAllFailed: every rung failed.
	ErrAllFailed = errors.New("all providers failed")
)

func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
