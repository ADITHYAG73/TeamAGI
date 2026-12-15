// Package ratelimit implements the server's cost controls: a per-key token
// bucket for requests, a per-key daily quota for upstream (cache-miss) calls,
// a global daily cap, and a concurrency semaphore.
package ratelimit

import (
	"context"
	"math"
	"sync"
	"time"
)

// Clock is the time source (overridable in tests).
type Clock func() time.Time

// ---------------------------------------------------------------------------
// Token bucket per key

// KeyedBucket is a token bucket per key (client IP). Idle buckets are swept
// so memory stays bounded.
type KeyedBucket struct {
	mu       sync.Mutex
	rate     float64 // tokens per second
	burst    float64
	now      Clock
	buckets  map[string]*bucket
	maxKeys  int
	lastSwep time.Time
}

type bucket struct {
	tokens float64
	last   time.Time
}

// NewKeyedBucket allows perMinute sustained requests with the given burst.
func NewKeyedBucket(perMinute, burst int, now Clock) *KeyedBucket {
	if now == nil {
		now = time.Now
	}
	if burst < 1 {
		burst = 1
	}
	return &KeyedBucket{
		rate:    float64(perMinute) / 60.0,
		burst:   float64(burst),
		now:     now,
		buckets: map[string]*bucket{},
		maxKeys: 100_000,
	}
}

// Allow consumes one token for key. When denied, retryAfter is how long until
// a token is available.
func (k *KeyedBucket) Allow(key string) (ok bool, retryAfter time.Duration) {
	k.mu.Lock()
	defer k.mu.Unlock()
	now := k.now()
	k.sweep(now)
	b, exists := k.buckets[key]
	if !exists {
		b = &bucket{tokens: k.burst, last: now}
		k.buckets[key] = b
	}
	elapsed := now.Sub(b.last).Seconds()
	if elapsed > 0 {
		b.tokens = math.Min(k.burst, b.tokens+elapsed*k.rate)
		b.last = now
	}
	if b.tokens >= 1 {
		b.tokens--
		return true, 0
	}
	if k.rate <= 0 {
		return false, time.Minute
	}
	wait := time.Duration((1 - b.tokens) / k.rate * float64(time.Second))
	return false, wait
}

// sweep drops buckets that have fully refilled (equivalent to absent).
func (k *KeyedBucket) sweep(now time.Time) {
	if now.Sub(k.lastSwep) < time.Minute && len(k.buckets) < k.maxKeys {
		return
	}
	k.lastSwep = now
	full := time.Duration(k.burst / math.Max(k.rate, 1e-9) * float64(time.Second))
	for key, b := range k.buckets {
		if now.Sub(b.last) >= full {
			delete(k.buckets, key)
		}
	}
}

// ---------------------------------------------------------------------------
// Daily quotas (UTC day)

// DailyQuota limits how many units each key may use per UTC day, and how many
// all keys together may use (global cap). A limit of 0 means "none allowed".
type DailyQuota struct {
	mu        sync.Mutex
	perKey    int
	global    int
	now       Clock
	day       string
	perKeyUse map[string]int
	globalUse int
}

// NewDailyQuota returns a quota with the given per-key and global limits.
func NewDailyQuota(perKey, global int, now Clock) *DailyQuota {
	if now == nil {
		now = time.Now
	}
	return &DailyQuota{perKey: perKey, global: global, now: now, perKeyUse: map[string]int{}}
}

// Denial reasons.
const (
	ReasonPerKey = "per_ip_daily"
	ReasonGlobal = "global_daily"
)

// Take reserves one unit for key. It returns "" on success or the reason.
func (q *DailyQuota) Take(key string) string {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.roll()
	if q.globalUse >= q.global {
		return ReasonGlobal
	}
	if q.perKeyUse[key] >= q.perKey {
		return ReasonPerKey
	}
	q.globalUse++
	q.perKeyUse[key]++
	return ""
}

// Refund returns a unit (e.g. when the call never reached upstream).
func (q *DailyQuota) Refund(key string) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.roll()
	if q.perKeyUse[key] > 0 {
		q.perKeyUse[key]--
		q.globalUse--
	}
}

// GlobalUsed returns today's global usage.
func (q *DailyQuota) GlobalUsed() int {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.roll()
	return q.globalUse
}

// GlobalRemaining returns how many global units remain today.
func (q *DailyQuota) GlobalRemaining() int {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.roll()
	if r := q.global - q.globalUse; r > 0 {
		return r
	}
	return 0
}

func (q *DailyQuota) roll() {
	d := q.now().UTC().Format("2006-01-02")
	if d != q.day {
		q.day = d
		q.globalUse = 0
		q.perKeyUse = map[string]int{}
	}
}

// ---------------------------------------------------------------------------
// Semaphore

// Semaphore bounds concurrent upstream calls.
type Semaphore struct{ ch chan struct{} }

// NewSemaphore returns a semaphore with n slots.
func NewSemaphore(n int) *Semaphore {
	if n < 1 {
		n = 1
	}
	return &Semaphore{ch: make(chan struct{}, n)}
}

// Acquire blocks until a slot is free or ctx is done.
func (s *Semaphore) Acquire(ctx context.Context) error {
	select {
	case s.ch <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// TryAcquire takes a slot without blocking.
func (s *Semaphore) TryAcquire() bool {
	select {
	case s.ch <- struct{}{}:
		return true
	default:
		return false
	}
}

// Release frees a slot.
func (s *Semaphore) Release() { <-s.ch }

// InUse returns the number of held slots.
func (s *Semaphore) InUse() int { return len(s.ch) }
