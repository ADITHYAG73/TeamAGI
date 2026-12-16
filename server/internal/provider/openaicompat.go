package provider

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
)

// Generation settings. MaxTokens is a safety cap set far above a realistic
// reply (a <=55-word JSON object is ~150-250 tokens) so routed reasoning models
// are not cut off; every "length" stop is logged and counted.
const (
	Temperature = 0.2
	MaxTokens   = 1024
	maxBodySize = 1 << 20 // 1 MiB cap on upstream response bodies
)

// LLMConfig configures one OpenAI-compatible adapter.
type LLMConfig struct {
	Name    string // nexus | fireworks | freealt | ollama
	BaseURL string // e.g. https://api.fireworks.ai/inference/v1
	APIKey  string // empty = no Authorization header (e.g. local Ollama)
	Model   string
	Client  *http.Client
}

// LLM is an Explainer backed by an OpenAI-compatible Chat Completions API.
// The nexus, fireworks and freealt adapters are all instances of it.
type LLM struct {
	cfg      LLMConfig
	m        *content.Manifest
	log      *slog.Logger
	metrics  *obs.Metrics
	noJSONRF atomic.Bool // set if the endpoint rejects response_format
}

// NewLLM returns an OpenAI-compatible adapter.
func NewLLM(cfg LLMConfig, m *content.Manifest, log *slog.Logger, metrics *obs.Metrics) *LLM {
	if cfg.Client == nil {
		cfg.Client = &http.Client{Transport: defaultTransport()}
	}
	cfg.BaseURL = strings.TrimRight(cfg.BaseURL, "/")
	return &LLM{cfg: cfg, m: m, log: log, metrics: metrics}
}

// NewNexus: Fireworks endpoint, Nexus-scoped key, model "auto" only.
func NewNexus(baseURL, apiKey string, m *content.Manifest, log *slog.Logger, metrics *obs.Metrics) *LLM {
	return NewLLM(LLMConfig{Name: "nexus", BaseURL: baseURL, APIKey: apiKey, Model: "auto"}, m, log, metrics)
}

// NewFireworks: Fireworks endpoint, platform key, explicit model.
func NewFireworks(baseURL, apiKey, model string, m *content.Manifest, log *slog.Logger, metrics *obs.Metrics) *LLM {
	return NewLLM(LLMConfig{Name: "fireworks", BaseURL: baseURL, APIKey: apiKey, Model: model}, m, log, metrics)
}

// NewOllama: a local Ollama server's OpenAI-compatible endpoint
// (default http://127.0.0.1:11434/v1). No API key is sent.
func NewOllama(baseURL, model string, m *content.Manifest, log *slog.Logger, metrics *obs.Metrics) *LLM {
	return NewLLM(LLMConfig{Name: "ollama", BaseURL: baseURL, Model: model}, m, log, metrics)
}

// NewFreeAlt: any OpenAI-compatible free tier.
func NewFreeAlt(baseURL, apiKey, model string, m *content.Manifest, log *slog.Logger, metrics *obs.Metrics) *LLM {
	return NewLLM(LLMConfig{Name: "freealt", BaseURL: baseURL, APIKey: apiKey, Model: model}, m, log, metrics)
}

func defaultTransport() *http.Transport {
	t := http.DefaultTransport.(*http.Transport).Clone()
	t.MaxIdleConnsPerHost = 8
	t.IdleConnTimeout = 90 * time.Second
	t.TLSHandshakeTimeout = 5 * time.Second
	t.ResponseHeaderTimeout = 20 * time.Second
	return t
}

// Name implements Explainer.
func (l *LLM) Name() string { return l.cfg.Name }

// Model returns the configured model id.
func (l *LLM) Model() string { return l.cfg.Model }

// Evaluate implements Explainer: one completion, plus one repair turn if the
// reply is not a valid contract object.
func (l *LLM) Evaluate(ctx context.Context, req EvaluateRequest) (EvaluateResult, error) {
	msgs := BuildMessages(l.m, req)
	out, routed, err := l.complete(ctx, msgs)
	if err != nil {
		return Feedback{}, err
	}
	fb, perr := ParseModelOutput(out, req.Step, l.m, req.Answer.Text)
	if perr != nil {
		l.log.Warn("upstream_bad_output", "provider", l.cfg.Name, "model", l.cfg.Model, "err", perr.Error(), "repair", true)
		msgs = append(msgs, ChatMessage{Role: "assistant", Content: out}, RepairMessage(perr))
		out, routed, err = l.complete(ctx, msgs)
		if err != nil {
			return Feedback{}, err
		}
		fb, perr = ParseModelOutput(out, req.Step, l.m, req.Answer.Text)
		if perr != nil {
			return Feedback{}, &Error{Provider: l.cfg.Name, Kind: KindBadOutput, Err: perr}
		}
	}
	fb.Source = SourceLive
	fb.Provider = l.cfg.Name
	// Report the model that actually answered: routers such as Fireworks
	// "auto" echo the concrete model id in the response's "model" field.
	fb.Model = l.cfg.Model
	if routed != "" {
		fb.Model = routed
	}
	fb.Degraded = false
	return fb, nil
}

type chatRequest struct {
	Model          string        `json:"model"`
	Messages       []ChatMessage `json:"messages"`
	Temperature    float64       `json:"temperature"`
	MaxTokens      int           `json:"max_tokens"`
	ResponseFormat *responseFmt  `json:"response_format,omitempty"`
}

type responseFmt struct {
	Type string `json:"type"`
}

type chatResponse struct {
	Model   string `json:"model"`
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
		FinishReason string `json:"finish_reason"`
	} `json:"choices"`
	Usage struct {
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
}

func (l *LLM) complete(ctx context.Context, msgs []ChatMessage) (string, string, error) {
	out, routed, err := l.completeOnce(ctx, msgs, !l.noJSONRF.Load())
	var pe *Error
	if err != nil && errors.As(err, &pe) && pe.Kind == KindBadRequest && pe.Status == http.StatusBadRequest &&
		strings.Contains(strings.ToLower(pe.Err.Error()), "response_format") && !l.noJSONRF.Load() {
		// The endpoint/model does not support JSON mode: remember and retry without it.
		l.noJSONRF.Store(true)
		l.log.Warn("upstream_json_mode_unsupported", "provider", l.cfg.Name, "model", l.cfg.Model)
		return l.completeOnce(ctx, msgs, false)
	}
	return out, routed, err
}

// completeOnce returns the reply content and the model id the endpoint
// reports having used ("" if absent).
func (l *LLM) completeOnce(ctx context.Context, msgs []ChatMessage, jsonMode bool) (string, string, error) {
	start := time.Now()
	body := chatRequest{Model: l.cfg.Model, Messages: msgs, Temperature: Temperature, MaxTokens: MaxTokens}
	if jsonMode {
		body.ResponseFormat = &responseFmt{Type: "json_object"}
	}
	buf, err := json.Marshal(body)
	if err != nil {
		return "", "", &Error{Provider: l.cfg.Name, Kind: KindBadRequest, Err: err}
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, l.cfg.BaseURL+"/chat/completions", bytes.NewReader(buf))
	if err != nil {
		return "", "", &Error{Provider: l.cfg.Name, Kind: KindBadRequest, Err: err}
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
	if l.cfg.APIKey != "" {
		httpReq.Header.Set("Authorization", "Bearer "+l.cfg.APIKey)
	}
	httpReq.Header.Set("User-Agent", "TeamAGI-server/1")

	l.metrics.InflightUpstream.Add(1)
	resp, err := l.cfg.Client.Do(httpReq)
	l.metrics.InflightUpstream.Add(-1)
	if err != nil {
		e := classifyTransportErr(l.cfg.Name, ctx, err)
		l.logCall(start, 0, "", 0, 0, e.Kind)
		return "", "", e
	}
	defer resp.Body.Close()
	data, rerr := io.ReadAll(io.LimitReader(resp.Body, maxBodySize+1))
	if rerr != nil {
		e := classifyTransportErr(l.cfg.Name, ctx, rerr)
		l.logCall(start, resp.StatusCode, "", 0, 0, e.Kind)
		return "", "", e
	}
	if len(data) > maxBodySize {
		e := &Error{Provider: l.cfg.Name, Kind: KindBadOutput, Status: resp.StatusCode, Err: errors.New("response body exceeds 1 MiB")}
		l.logCall(start, resp.StatusCode, "", 0, 0, e.Kind)
		return "", "", e
	}
	if resp.StatusCode/100 != 2 {
		e := classifyStatus(l.cfg.Name, resp.StatusCode, data)
		l.logCall(start, resp.StatusCode, "", 0, 0, e.Kind)
		l.log.Debug("upstream_error_body", "provider", l.cfg.Name, "status", resp.StatusCode, "body", string(data))
		return "", "", e
	}
	var cr chatResponse
	if err := json.Unmarshal(data, &cr); err != nil || len(cr.Choices) == 0 {
		e := &Error{Provider: l.cfg.Name, Kind: KindBadOutput, Status: resp.StatusCode, Err: fmt.Errorf("unexpected response shape: %v", err)}
		l.logCall(start, resp.StatusCode, "", 0, 0, e.Kind)
		return "", "", e
	}
	ch := cr.Choices[0]
	if ch.FinishReason == "length" {
		l.metrics.UpstreamLengthStops.Add(1)
		l.log.Warn("upstream_length_stop", "provider", l.cfg.Name, "model", l.cfg.Model, "max_tokens", MaxTokens,
			"completion_tokens", cr.Usage.CompletionTokens)
	}
	l.logCall(start, resp.StatusCode, ch.FinishReason, cr.Usage.PromptTokens, cr.Usage.CompletionTokens, "ok")
	return ch.Message.Content, cr.Model, nil
}

func (l *LLM) logCall(start time.Time, status int, finish string, inTok, outTok int, outcome string) {
	d := time.Since(start)
	l.metrics.UpstreamLatency.Observe(d)
	l.log.Info("upstream_call", "provider", l.cfg.Name, "model", l.cfg.Model, "status", status,
		"latency_ms", d.Milliseconds(), "prompt_tokens", inTok, "completion_tokens", outTok,
		"finish_reason", finish, "outcome", outcome)
}

func classifyTransportErr(provider string, ctx context.Context, err error) *Error {
	switch {
	case errors.Is(err, context.Canceled) && ctx.Err() == context.Canceled:
		return &Error{Provider: provider, Kind: KindCanceled, Err: err}
	case errors.Is(err, context.DeadlineExceeded) || ctx.Err() == context.DeadlineExceeded:
		return &Error{Provider: provider, Kind: KindTimeout, Retryable: true, Err: err}
	}
	var ne net.Error
	if errors.As(err, &ne) && ne.Timeout() {
		return &Error{Provider: provider, Kind: KindTimeout, Retryable: true, Err: err}
	}
	return &Error{Provider: provider, Kind: KindNetwork, Retryable: true, Err: err}
}

func classifyStatus(provider string, status int, body []byte) *Error {
	msg := errors.New(http.StatusText(status) + ": " + extractErrMessage(body))
	switch {
	case status == http.StatusUnauthorized || status == http.StatusForbidden:
		return &Error{Provider: provider, Kind: KindAuth, Status: status, Err: msg}
	case status == http.StatusTooManyRequests:
		return &Error{Provider: provider, Kind: KindRateLimited, Status: status, Retryable: true, Err: msg}
	case status == http.StatusRequestTimeout:
		return &Error{Provider: provider, Kind: KindTimeout, Status: status, Retryable: true, Err: msg}
	case status >= 500:
		return &Error{Provider: provider, Kind: KindServer, Status: status, Retryable: true, Err: msg}
	default:
		return &Error{Provider: provider, Kind: KindBadRequest, Status: status, Err: msg}
	}
}

// extractErrMessage pulls error.message (OpenAI shape) or returns the raw body.
func extractErrMessage(body []byte) string {
	var v struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
		Message string `json:"message"`
	}
	if json.Unmarshal(body, &v) == nil {
		if v.Error.Message != "" {
			return v.Error.Message
		}
		if v.Message != "" {
			return v.Message
		}
	}
	return strings.TrimSpace(string(body))
}
