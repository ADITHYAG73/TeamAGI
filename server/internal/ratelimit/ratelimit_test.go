package ratelimit

import (
	"context"
	"testing"
	"time"
)

type fakeClock struct{ t time.Time }

func (f *fakeClock) now() time.Time { return f.t }

func TestKeyedBucketBurstAndRefill(t *testing.T) {
	clk := &fakeClock{t: time.Unix(1000, 0)}
	b := NewKeyedBucket(10, 5, clk.now) // 1 token / 6s, burst 5
	for i := 0; i < 5; i++ {
		if ok, _ := b.Allow("ip1"); !ok {
			t.Fatalf("burst request %d denied", i)
		}
	}
	ok, wait := b.Allow("ip1")
	if ok {
		t.Fatal("6th request should be denied")
	}
	if wait <= 0 || wait > 6*time.Second {
		t.Fatalf("retry-after %s", wait)
	}
	// Other keys are independent.
	if ok, _ := b.Allow("ip2"); !ok {
		t.Fatal("ip2 should be allowed")
	}
	clk.t = clk.t.Add(6 * time.Second)
	if ok, _ := b.Allow("ip1"); !ok {
		t.Fatal("token should refill after 6s")
	}
	if ok, _ := b.Allow("ip1"); ok {
		t.Fatal("only one token refilled")
	}
}

func TestDailyQuota(t *testing.T) {
	clk := &fakeClock{t: time.Date(2026, 12, 16, 23, 0, 0, 0, time.UTC)}
	q := NewDailyQuota(2, 3, clk.now)
	if q.Take("a") != "" || q.Take("a") != "" {
		t.Fatal("first two should pass")
	}
	if r := q.Take("a"); r != ReasonPerKey {
		t.Fatalf("want per-key denial, got %q", r)
	}
	if q.Take("b") != "" {
		t.Fatal("b first should pass")
	}
	if r := q.Take("c"); r != ReasonGlobal {
		t.Fatalf("want global denial, got %q", r)
	}
	q.Refund("b")
	if q.GlobalRemaining() != 1 {
		t.Fatalf("remaining %d", q.GlobalRemaining())
	}
	clk.t = clk.t.Add(2 * time.Hour) // next UTC day
	if q.Take("a") != "" || q.GlobalUsed() != 1 {
		t.Fatal("quota should reset at UTC midnight")
	}
}

func TestZeroQuotaDeniesAll(t *testing.T) {
	q := NewDailyQuota(0, 0, nil)
	if q.Take("a") == "" {
		t.Fatal("zero cap must deny")
	}
}

func TestSemaphore(t *testing.T) {
	s := NewSemaphore(2)
	if !s.TryAcquire() || !s.TryAcquire() {
		t.Fatal("two slots")
	}
	if s.TryAcquire() {
		t.Fatal("third must fail")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	if err := s.Acquire(ctx); err == nil {
		t.Fatal("acquire should time out")
	}
	s.Release()
	if err := s.Acquire(context.Background()); err != nil {
		t.Fatal(err)
	}
	if s.InUse() != 2 {
		t.Fatalf("in use %d", s.InUse())
	}
}
