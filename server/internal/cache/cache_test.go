package cache

import (
	"strings"
	"testing"
	"time"
)

func base() KeyInput {
	return KeyInput{
		PromptVersion: "p1", LessonID: "classification", StepID: "classification.explain",
		AnswerKind: "free_text", AnswerText: "Yes, 26 is above the line",
		RecentMisconceptions: []string{"CLS_BOUNDARY_SIDE_FLIPPED"},
		Mastery:              map[string]float64{"cls.boundary": 0.5},
		AttemptNumber:        1,
	}
}

func TestKeyFormatAndStability(t *testing.T) {
	k := Key(base())
	if !strings.HasPrefix(k, "fb_") || len(k) != 3+24 {
		t.Fatalf("bad key %q", k)
	}
	if Key(base()) != k {
		t.Fatal("key not deterministic")
	}
}

func TestKeyNormalizesAnswer(t *testing.T) {
	a := base()
	b := base()
	b.AnswerText = "  YES,   26 is above\tthe line \n"
	if Key(a) != Key(b) {
		t.Fatal("case/whitespace variants should share a key")
	}
	c := base()
	c.AnswerText = "Yes, 26 is above the line" // same
	c.AnswerText = strings.Replace(c.AnswerText, "Yes", "No", 1)
	if Key(a) == Key(c) {
		t.Fatal("different answers must differ")
	}
}

func TestKeyContextSensitivity(t *testing.T) {
	a := Key(base())
	// Same mastery band -> same key.
	m := base()
	m.Mastery = map[string]float64{"cls.boundary": 0.7}
	if Key(m) != a {
		t.Fatal("mastery within the same band should share a key")
	}
	// Different band -> different key.
	m.Mastery = map[string]float64{"cls.boundary": 0.9}
	if Key(m) == a {
		t.Fatal("different mastery band should change key")
	}
	// Attempt 3 and 7 bucket together.
	x, y := base(), base()
	x.AttemptNumber, y.AttemptNumber = 3, 7
	if Key(x) != Key(y) {
		t.Fatal("attempts >=3 should bucket")
	}
	h := base()
	h.HintUsed = true
	if Key(h) == a {
		t.Fatal("hint flag should change key")
	}
	p := base()
	p.PromptVersion = "p2"
	if Key(p) == a {
		t.Fatal("prompt version bump must invalidate")
	}
	// Tag order does not matter.
	t1, t2 := base(), base()
	t1.RecentMisconceptions = []string{"A_X", "B_Y"}
	t2.RecentMisconceptions = []string{"B_Y", "A_X"}
	if Key(t1) != Key(t2) {
		t.Fatal("tag order should not matter")
	}
}

func TestNormalizeAnswer(t *testing.T) {
	got := NormalizeAnswer("  It’s  “HOT” — ok ")
	if got != `it's "hot" - ok` {
		t.Fatalf("got %q", got)
	}
}

func TestCacheTTL(t *testing.T) {
	now := time.Unix(0, 0)
	c := New[int](10, time.Minute)
	c.SetClock(func() time.Time { return now })
	c.Set("a", 1)
	if v, ok := c.Get("a"); !ok || v != 1 {
		t.Fatal("want hit")
	}
	now = now.Add(61 * time.Second)
	if _, ok := c.Get("a"); ok {
		t.Fatal("want expiry")
	}
	if c.Len() != 0 {
		t.Fatal("expired entry should be removed on access")
	}
}

func TestCacheLRUEviction(t *testing.T) {
	c := New[int](2, 0)
	c.Set("a", 1)
	c.Set("b", 2)
	c.Get("a") // a is now most recent
	c.Set("c", 3)
	if _, ok := c.Get("b"); ok {
		t.Fatal("b should be evicted (least recently used)")
	}
	if _, ok := c.Get("a"); !ok {
		t.Fatal("a should survive")
	}
	if c.Len() != 2 {
		t.Fatalf("len %d", c.Len())
	}
	c.Set("a", 10)
	if v, _ := c.Get("a"); v != 10 {
		t.Fatal("update in place")
	}
	c.Delete("a")
	if _, ok := c.Get("a"); ok {
		t.Fatal("delete")
	}
}
