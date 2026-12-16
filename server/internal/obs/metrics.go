package obs

import (
	"sort"
	"sync"
	"sync/atomic"
	"time"
)

// LatencyBucketsMs are the upper bounds (inclusive) of the latency histograms.
var LatencyBucketsMs = []int64{5, 25, 100, 250, 500, 1000, 2500, 5000, 10000}

// Histogram is a fixed-bucket, lock-free latency histogram.
type Histogram struct {
	counts []atomic.Int64 // len(LatencyBucketsMs)+1, last = +Inf
	sum    atomic.Int64
	n      atomic.Int64
}

func newHistogram() *Histogram {
	return &Histogram{counts: make([]atomic.Int64, len(LatencyBucketsMs)+1)}
}

// Observe records one duration.
func (h *Histogram) Observe(d time.Duration) {
	ms := d.Milliseconds()
	i := sort.Search(len(LatencyBucketsMs), func(i int) bool { return ms <= LatencyBucketsMs[i] })
	h.counts[i].Add(1)
	h.sum.Add(ms)
	h.n.Add(1)
}

// HistogramSnapshot is the JSON form of a histogram.
type HistogramSnapshot struct {
	Buckets map[string]int64 `json:"buckets_ms"`
	Count   int64            `json:"count"`
	SumMs   int64            `json:"sum_ms"`
}

func (h *Histogram) snapshot() HistogramSnapshot {
	out := HistogramSnapshot{Buckets: map[string]int64{}, Count: h.n.Load(), SumMs: h.sum.Load()}
	for i, b := range LatencyBucketsMs {
		out.Buckets["le_"+itoa(b)] = h.counts[i].Load()
	}
	out.Buckets["le_inf"] = h.counts[len(LatencyBucketsMs)].Load()
	return out
}

// labeled is a small concurrent map of named counters.
type labeled struct {
	mu sync.Mutex
	m  map[string]*atomic.Int64
}

func (l *labeled) inc(key string) {
	l.mu.Lock()
	c, ok := l.m[key]
	if !ok {
		c = new(atomic.Int64)
		l.m[key] = c
	}
	l.mu.Unlock()
	c.Add(1)
}

func (l *labeled) snapshot() map[string]int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := make(map[string]int64, len(l.m))
	for k, v := range l.m {
		out[k] = v.Load()
	}
	return out
}

// Metrics is the process-wide metrics registry. All methods are safe for
// concurrent use. It never stores PII: labels are fixed enums.
type Metrics struct {
	start time.Time

	RequestsTotal        atomic.Int64
	RateLimitedTotal     atomic.Int64
	BudgetExhaustedTotal atomic.Int64
	InflightUpstream     atomic.Int64
	FeedbackTruncated    atomic.Int64
	UpstreamLengthStops  atomic.Int64

	feedback       labeled // outcome
	sources        labeled // source rung
	upstreamErrors labeled // provider:kind
	statuses       labeled // http status class
	social         labeled // route|status

	RequestLatency  *Histogram
	UpstreamLatency *Histogram

	gaugesMu sync.Mutex
	gauges   map[string]func() int64
}

// NewMetrics returns an empty registry.
func NewMetrics() *Metrics {
	return &Metrics{
		start:           time.Now(),
		feedback:        labeled{m: map[string]*atomic.Int64{}},
		sources:         labeled{m: map[string]*atomic.Int64{}},
		upstreamErrors:  labeled{m: map[string]*atomic.Int64{}},
		statuses:        labeled{m: map[string]*atomic.Int64{}},
		social:          labeled{m: map[string]*atomic.Int64{}},
		RequestLatency:  newHistogram(),
		UpstreamLatency: newHistogram(),
		gauges:          map[string]func() int64{},
	}
}

// Feedback outcomes.
const (
	OutcomeCacheHit     = "cache_hit"
	OutcomeUpstreamOK   = "upstream_ok"
	OutcomeDegradedStub = "degraded_stub"
	OutcomeError        = "error"
)

// IncFeedback counts a /api/feedback outcome.
func (m *Metrics) IncFeedback(outcome string) { m.feedback.inc(outcome) }

// IncSource counts which ladder rung answered.
func (m *Metrics) IncSource(source string) { m.sources.inc(source) }

// IncUpstreamError counts an upstream failure by provider and error kind.
func (m *Metrics) IncUpstreamError(provider, kind string) {
	m.upstreamErrors.inc(provider + ":" + kind)
}

// IncSocialRequest counts a social/multiplayer endpoint hit by route and status.
func (m *Metrics) IncSocialRequest(route string, status int) {
	m.social.inc(route + "|" + itoa(int64(status)))
}

// IncStatus counts a response status code class (2xx, 4xx, ...).
func (m *Metrics) IncStatus(code int) {
	m.statuses.inc(itoa(int64(code/100)) + "xx")
}

// RegisterGauge adds a named gauge read at snapshot time.
func (m *Metrics) RegisterGauge(name string, f func() int64) {
	m.gaugesMu.Lock()
	m.gauges[name] = f
	m.gaugesMu.Unlock()
}

// Uptime returns time since the registry was created.
func (m *Metrics) Uptime() time.Duration { return time.Since(m.start) }

// Snapshot is the JSON body of GET /api/metrics.
type Snapshot struct {
	UptimeSeconds        int64             `json:"uptime_s"`
	RequestsTotal        int64             `json:"requests_total"`
	ResponsesByClass     map[string]int64  `json:"responses_total"`
	FeedbackTotal        map[string]int64  `json:"feedback_total"`
	FeedbackBySource     map[string]int64  `json:"feedback_by_source"`
	SocialRequestsTotal  map[string]int64  `json:"social_requests_total"`
	UpstreamErrorsTotal  map[string]int64  `json:"upstream_errors_total"`
	RateLimitedTotal     int64             `json:"rate_limited_total"`
	BudgetExhaustedTotal int64             `json:"budget_exhausted_total"`
	InflightUpstream     int64             `json:"inflight_upstream"`
	FeedbackTruncated    int64             `json:"feedback_truncated_total"`
	UpstreamLengthStops  int64             `json:"upstream_length_stops_total"`
	Gauges               map[string]int64  `json:"gauges"`
	RequestLatencyMs     HistogramSnapshot `json:"request_latency"`
	UpstreamLatencyMs    HistogramSnapshot `json:"upstream_latency"`
}

// Snapshot returns a consistent-enough point-in-time copy of all counters.
func (m *Metrics) Snapshot() Snapshot {
	g := map[string]int64{}
	m.gaugesMu.Lock()
	for k, f := range m.gauges {
		g[k] = f()
	}
	m.gaugesMu.Unlock()
	return Snapshot{
		UptimeSeconds:        int64(m.Uptime().Seconds()),
		RequestsTotal:        m.RequestsTotal.Load(),
		ResponsesByClass:     m.statuses.snapshot(),
		FeedbackTotal:        m.feedback.snapshot(),
		FeedbackBySource:     m.sources.snapshot(),
		SocialRequestsTotal:  m.social.snapshot(),
		UpstreamErrorsTotal:  m.upstreamErrors.snapshot(),
		RateLimitedTotal:     m.RateLimitedTotal.Load(),
		BudgetExhaustedTotal: m.BudgetExhaustedTotal.Load(),
		InflightUpstream:     m.InflightUpstream.Load(),
		FeedbackTruncated:    m.FeedbackTruncated.Load(),
		UpstreamLengthStops:  m.UpstreamLengthStops.Load(),
		Gauges:               g,
		RequestLatencyMs:     m.RequestLatency.snapshot(),
		UpstreamLatencyMs:    m.UpstreamLatency.snapshot(),
	}
}

func itoa(v int64) string {
	if v == 0 {
		return "0"
	}
	neg := v < 0
	if neg {
		v = -v
	}
	var b [20]byte
	i := len(b)
	for v > 0 {
		i--
		b[i] = byte('0' + v%10)
		v /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}
