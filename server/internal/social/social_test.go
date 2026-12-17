package social

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeClock is an injectable clock for deterministic week/streak tests.
type fakeClock struct {
	mu sync.Mutex
	t  time.Time
}

func newClock(t time.Time) *fakeClock { return &fakeClock{t: t.UTC()} }

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.t
}

func (c *fakeClock) Set(t time.Time) {
	c.mu.Lock()
	c.t = t.UTC()
	c.mu.Unlock()
}

func (c *fakeClock) Advance(d time.Duration) {
	c.mu.Lock()
	c.t = c.t.Add(d)
	c.mu.Unlock()
}

var wednesday = time.Date(2026, 12, 16, 10, 0, 0, 0, time.UTC)

func newTestService(t *testing.T, clk *fakeClock) *Service {
	t.Helper()
	if clk == nil {
		clk = newClock(wednesday)
	}
	svc, err := New(Options{Store: NewMemoryStore(), Now: clk.Now})
	if err != nil {
		t.Fatal(err)
	}
	return svc
}

func mustCreate(t *testing.T, svc *Service, handle string) (PlayerSummary, string) {
	t.Helper()
	p, token, sq, err := svc.CreatePlayer(handle)
	if err != nil {
		t.Fatalf("create %q: %v", handle, err)
	}
	if sq != nil {
		t.Fatalf("create %q: squad should be nil", handle)
	}
	return p, token
}

func mustEvent(t *testing.T, svc *Service, id string, ev Event) EventResult {
	t.Helper()
	res, err := svc.AwardEvent(id, ev)
	if err != nil {
		t.Fatalf("event %+v: %v", ev, err)
	}
	return res
}

func TestCreatePlayerAndAuth(t *testing.T) {
	svc := newTestService(t, nil)
	p, token, sq, err := svc.CreatePlayer("  Aditya  ")
	if err != nil {
		t.Fatal(err)
	}
	if sq != nil {
		t.Fatal("new player squad must be nil")
	}
	if p.Handle != "Aditya" {
		t.Fatalf("handle not trimmed: %q", p.Handle)
	}
	if !regexp.MustCompile(`^p_[0-9a-f]{12}$`).MatchString(p.PlayerID) {
		t.Fatalf("player id format: %q", p.PlayerID)
	}
	if !regexp.MustCompile(`^[0-9a-f]{64}$`).MatchString(token) {
		t.Fatalf("token must be 64 hex chars: %q", token)
	}
	if p.PointsWeek != 0 || p.PointsTotal != 0 || p.Streak != 0 {
		t.Fatalf("fresh player points: %+v", p)
	}
	if p.Squad != nil || p.Badges == nil || len(p.Badges) != 0 {
		t.Fatalf("fresh player squad/badges: %+v", p)
	}
	if p.LessonsCompleted == nil || p.StretchesSolved == nil || p.ExplainsCorrect == nil {
		t.Fatalf("fresh player slices must be non-nil: %+v", p)
	}
	if p.CreatedAt != "2026-12-16T10:00:00Z" {
		t.Fatalf("created_at: %q", p.CreatedAt)
	}

	id, err := svc.Authenticate(token)
	if err != nil || id != p.PlayerID {
		t.Fatalf("auth: %q %v", id, err)
	}
	if _, err := svc.Authenticate(strings.Repeat("0", 64)); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("wrong token: %v", err)
	}
	if _, err := svc.Authenticate(""); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("empty token: %v", err)
	}
	// The raw token is never stored: the snapshot only has its sha256.
	svc.mu.Lock()
	stored := svc.snap.Players[p.PlayerID].TokenHash
	svc.mu.Unlock()
	if stored == token || stored != hashToken(token) {
		t.Fatalf("token hash storage wrong: %q", stored)
	}
}

func TestHandleValidation(t *testing.T) {
	good := []string{"Aditya", "abc", "a b c", "User_1", "x-y-z", "123", "A1_b-2 c", strings.Repeat("a", 20)}
	for _, h := range good {
		if got, err := ValidateHandle(h); err != nil || got != strings.TrimSpace(h) {
			t.Errorf("handle %q should be valid: %q %v", h, got, err)
		}
	}
	bad := []string{
		"", "  ", "ab", strings.Repeat("a", 21),
		"bad!", "a@b", "tab\there", "line\nbreak", "emoji😀", "___", "---", "   ",
		"admin", "ADMIN", "TeamAGI", "teamagi", "null", "NULL", "undefined", "Undefined",
	}
	for _, h := range bad {
		if _, err := ValidateHandle(h); !errors.Is(err, ErrInvalidHandle) {
			t.Errorf("handle %q should be invalid, got %v", h, err)
		}
	}
}

func TestDuplicateHandleCaseInsensitive(t *testing.T) {
	svc := newTestService(t, nil)
	mustCreate(t, svc, "Aditya")
	_, _, _, err := svc.CreatePlayer("  aDiTyA ")
	if !errors.Is(err, ErrHandleTaken) {
		t.Fatalf("want ErrHandleTaken, got %v", err)
	}
	if _, _, _, err := svc.CreatePlayer("!!"); !errors.Is(err, ErrInvalidHandle) {
		t.Fatalf("want ErrInvalidHandle, got %v", err)
	}
	// A different player can't rename onto an existing handle, but can recase
	// their own handle.
	p2, tok2 := mustCreate(t, svc, "Builder")
	id2, _ := svc.Authenticate(tok2)
	if _, _, err := svc.UpdateHandle(id2, "aditya"); !errors.Is(err, ErrHandleTaken) {
		t.Fatalf("rename onto taken: %v", err)
	}
	if _, _, err := svc.UpdateHandle(id2, "BUILDER"); err != nil {
		t.Fatalf("recase own handle: %v", err)
	}
	p3, _, err := svc.GetMe(id2)
	if err != nil || p3.Handle != "BUILDER" || p3.PlayerID != p2.PlayerID {
		t.Fatalf("recased: %+v %v", p3, err)
	}
	if _, _, err := svc.UpdateHandle(id2, "admin"); !errors.Is(err, ErrInvalidHandle) {
		t.Fatalf("rename to reserved: %v", err)
	}
}

func TestEventPointsAndIdempotency(t *testing.T) {
	svc := newTestService(t, nil)
	p, tok := mustCreate(t, svc, "Aditya")
	id, err := svc.Authenticate(tok)
	if err != nil {
		t.Fatal(err)
	}

	res := mustEvent(t, svc, id, Event{EventID: "11111111-1111-4111-8111-111111111111", Kind: KindLessonComplete, Ref: "regression"})
	if res.Awarded != 10 || res.Duplicate {
		t.Fatalf("lesson award: %+v", res)
	}
	if res.Player.PointsWeek != 10 || res.Player.PointsTotal != 10 {
		t.Fatalf("points after lesson: %+v", res.Player)
	}
	if len(res.Player.LessonsCompleted) != 1 || res.Player.LessonsCompleted[0] != "regression" {
		t.Fatalf("lessons set: %v", res.Player.LessonsCompleted)
	}
	if len(res.Player.Badges) != 1 || res.Player.Badges[0] != BadgeFirstLine {
		t.Fatalf("badges: %v", res.Player.Badges)
	}

	// Duplicate (same player, kind, ref) even with a new event_id.
	dup := mustEvent(t, svc, id, Event{EventID: "22222222-2222-4222-8222-222222222222", Kind: KindLessonComplete, Ref: "regression"})
	if dup.Awarded != 0 || !dup.Duplicate || dup.Player.PointsWeek != 10 || dup.Player.PointsTotal != 10 {
		t.Fatalf("duplicate lesson: %+v", dup)
	}

	res = mustEvent(t, svc, id, Event{EventID: "33333333-3333-4333-8333-333333333333", Kind: KindStretchSolved, Ref: "regression"})
	if res.Awarded != 5 || res.Duplicate {
		t.Fatalf("stretch award: %+v", res)
	}
	res = mustEvent(t, svc, id, Event{EventID: "44444444-4444-4444-8444-444444444444", Kind: KindExplainCorrect, Ref: "classification"})
	if res.Awarded != 3 || res.Duplicate {
		t.Fatalf("explain award: %+v", res)
	}
	if len(res.Player.StretchesSolved) != 1 || len(res.Player.ExplainsCorrect) != 1 {
		t.Fatalf("sets: %+v", res.Player)
	}
	res = mustEvent(t, svc, id, Event{EventID: "55555555-5555-4555-8555-555555555555", Kind: KindDailyActive, Ref: "2026-12-16"})
	if res.Awarded != 1 || res.Duplicate || res.Player.PointsWeek != 19 || res.Player.PointsTotal != 19 {
		t.Fatalf("daily award: %+v", res)
	}
	dup = mustEvent(t, svc, id, Event{EventID: "66666666-6666-4666-8666-666666666666", Kind: KindDailyActive, Ref: "2026-12-16"})
	if dup.Awarded != 0 || !dup.Duplicate {
		t.Fatalf("duplicate daily: %+v", dup)
	}
	// Another lesson awards independently.
	res = mustEvent(t, svc, id, Event{EventID: "77777777-7777-4777-8777-777777777777", Kind: KindLessonComplete, Ref: "classification"})
	if res.Awarded != 10 || res.Player.PointsWeek != 29 {
		t.Fatalf("second lesson: %+v", res)
	}
	// Other players are independent.
	_, tokB := mustCreate(t, svc, "Builder")
	idB, _ := svc.Authenticate(tokB)
	resB := mustEvent(t, svc, idB, Event{EventID: "88888888-8888-4888-8888-888888888888", Kind: KindLessonComplete, Ref: "regression"})
	if resB.Awarded != 10 || resB.Player.PointsWeek != 10 {
		t.Fatalf("player B: %+v", resB)
	}
	if p.PlayerID == "" {
		t.Fatal("unused")
	}
}

func TestEventValidation(t *testing.T) {
	svc := newTestService(t, nil)
	_, tok := mustCreate(t, svc, "Aditya")
	id, _ := svc.Authenticate(tok)
	bad := []Event{
		{EventID: "", Kind: KindLessonComplete, Ref: "regression"},
		{EventID: "e", Kind: "bogus", Ref: "regression"},
		{EventID: "e", Kind: KindLessonComplete, Ref: "unknown-lesson"},
		{EventID: "e", Kind: KindLessonComplete, Ref: ""},
		{EventID: "e", Kind: KindStretchSolved, Ref: "bad lesson"},
		{EventID: "e", Kind: KindExplainCorrect, Ref: "regression.explain"},
		{EventID: "e", Kind: KindDailyActive, Ref: "2026-12-14"}, // two days ago
		{EventID: "e", Kind: KindDailyActive, Ref: "2026-12-17"}, // future
		{EventID: "e", Kind: KindDailyActive, Ref: "16-12-2026"},
		{EventID: "e", Kind: KindDailyActive, Ref: "2026-02-30"},
		{EventID: "e", Kind: KindDailyActive, Ref: ""},
	}
	for _, ev := range bad {
		if _, err := svc.AwardEvent(id, ev); !errors.Is(err, ErrInvalidEvent) {
			t.Errorf("event %+v: want ErrInvalidEvent, got %v", ev, err)
		}
	}
	// Yesterday's UTC date is accepted for timezone skew.
	res, err := svc.AwardEvent(id, Event{EventID: "e", Kind: KindDailyActive, Ref: "2026-12-15"})
	if err != nil || res.Awarded != 1 {
		t.Fatalf("yesterday daily: %+v %v", res, err)
	}
	// All five spine lessons are accepted.
	for _, lesson := range SpineLessons {
		if _, err := svc.AwardEvent(id, Event{EventID: "e-" + lesson, Kind: KindLessonComplete, Ref: lesson}); err != nil {
			t.Fatalf("lesson %q: %v", lesson, err)
		}
	}
	// The five deep lessons are accepted for every lesson-scoped kind.
	for _, lesson := range DeepLessons {
		for _, kind := range []string{KindLessonComplete, KindStretchSolved, KindExplainCorrect} {
			if _, err := svc.AwardEvent(id, Event{EventID: "d-" + kind + "-" + lesson, Kind: kind, Ref: lesson}); err != nil {
				t.Fatalf("deep lesson %q kind %q: %v", lesson, kind, err)
			}
		}
	}
	if len(KnownLessons) != 11 || len(SpineLessons) != 5 {
		t.Fatalf("lesson lists: known=%v spine=%v", KnownLessons, SpineLessons)
	}
	if _, err := svc.AwardEvent("p_missing", Event{EventID: "e", Kind: KindLessonComplete, Ref: "regression"}); !errors.Is(err, ErrPlayerNotFound) {
		t.Fatalf("unknown player: %v", err)
	}
}

func TestWeeklyRollover(t *testing.T) {
	clk := newClock(wednesday) // 2026-12-16, ISO week 2026-W51
	svc := newTestService(t, clk)
	_, tok := mustCreate(t, svc, "Aditya")
	id, _ := svc.Authenticate(tok)

	mustEvent(t, svc, id, Event{EventID: "e1", Kind: KindLessonComplete, Ref: "regression"})
	mustEvent(t, svc, id, Event{EventID: "e2", Kind: KindStretchSolved, Ref: "regression"})
	mustEvent(t, svc, id, Event{EventID: "e3", Kind: KindExplainCorrect, Ref: "regression"})

	p, _, err := svc.GetMe(id)
	if err != nil {
		t.Fatal(err)
	}
	if p.PointsWeek != 18 || p.PointsTotal != 18 {
		t.Fatalf("before rollover: %+v", p)
	}
	lb, err := svc.Leaderboard("global", "", "", 50)
	if err != nil {
		t.Fatal(err)
	}
	if lb.Week != "2026-W51" || lb.WeekStart != "2026-12-14T00:00:00Z" || lb.ResetsAt != "2026-12-21T00:00:00Z" {
		t.Fatalf("week fields: %+v", lb)
	}
	if lb.GeneratedAt != "2026-12-16T10:00:00Z" {
		t.Fatalf("generated_at: %q", lb.GeneratedAt)
	}

	// Sunday 23:59:59 UTC is still the same week.
	clk.Set(time.Date(2026, 12, 20, 23, 59, 59, 0, time.UTC))
	p, _, _ = svc.GetMe(id)
	if p.PointsWeek != 18 {
		t.Fatalf("sunday still same week: %+v", p)
	}

	// Monday 00:00:00 UTC starts the new week: points_week resets, totals and
	// lifetime sets survive.
	clk.Set(time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC))
	p, _, err = svc.GetMe(id)
	if err != nil {
		t.Fatal(err)
	}
	if p.PointsWeek != 0 || p.PointsTotal != 18 {
		t.Fatalf("after rollover: %+v", p)
	}
	if len(p.LessonsCompleted) != 1 || len(p.StretchesSolved) != 1 || len(p.ExplainsCorrect) != 1 {
		t.Fatalf("lifetime sets lost: %+v", p)
	}

	// Lesson/stretch/explain dedupe is once-ever, so replaying is a duplicate.
	dup := mustEvent(t, svc, id, Event{EventID: "e4", Kind: KindLessonComplete, Ref: "regression"})
	if dup.Awarded != 0 || !dup.Duplicate || dup.Player.PointsWeek != 0 {
		t.Fatalf("replay after rollover: %+v", dup)
	}
	// A new lesson awards in the new week.
	res := mustEvent(t, svc, id, Event{EventID: "e5", Kind: KindLessonComplete, Ref: "classification"})
	if res.Awarded != 10 || res.Player.PointsWeek != 10 || res.Player.PointsTotal != 28 {
		t.Fatalf("new lesson after rollover: %+v", res)
	}

	lb, err = svc.Leaderboard("global", "", "", 50)
	if err != nil {
		t.Fatal(err)
	}
	if lb.Week != "2026-W52" || lb.WeekStart != "2026-12-21T00:00:00Z" || lb.ResetsAt != "2026-12-28T00:00:00Z" {
		t.Fatalf("new week fields: %+v", lb)
	}
	if len(lb.Entries) != 1 || lb.Entries[0].Points != 10 {
		t.Fatalf("leaderboard after rollover: %+v", lb.Entries)
	}
}

func TestStreakAndBadges(t *testing.T) {
	clk := newClock(time.Date(2026, 12, 16, 9, 0, 0, 0, time.UTC))
	svc := newTestService(t, clk)
	_, tok := mustCreate(t, svc, "Aditya")
	id, _ := svc.Authenticate(tok)

	// Day 1 (Dec 16).
	res := mustEvent(t, svc, id, Event{EventID: "d1", Kind: KindDailyActive, Ref: "2026-12-16"})
	if res.Player.Streak != 1 || res.Player.PointsWeek != 1 {
		t.Fatalf("day1: %+v", res.Player)
	}
	// Day 2 (Dec 17): another event also counts as activity for that day.
	clk.Set(time.Date(2026, 12, 17, 9, 0, 0, 0, time.UTC))
	res = mustEvent(t, svc, id, Event{EventID: "d2", Kind: KindDailyActive, Ref: "2026-12-17"})
	if res.Player.Streak != 2 || res.Player.PointsWeek != 2 {
		t.Fatalf("day2: %+v", res.Player)
	}
	// Day 3 (Dec 18): streak hits 3 -> streak_3 badge.
	clk.Set(time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC))
	res = mustEvent(t, svc, id, Event{EventID: "d3", Kind: KindDailyActive, Ref: "2026-12-18"})
	if res.Player.Streak != 3 {
		t.Fatalf("day3 streak: %d", res.Player.Streak)
	}
	if !containsString(res.Player.Badges, BadgeStreak3) {
		t.Fatalf("missing streak_3: %v", res.Player.Badges)
	}
	// Skip a day: streak resets to 1.
	clk.Set(time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC))
	res = mustEvent(t, svc, id, Event{EventID: "d4", Kind: KindDailyActive, Ref: "2026-12-20"})
	if res.Player.Streak != 1 {
		t.Fatalf("gap should reset streak: %d", res.Player.Streak)
	}

	// All badges from real data.
	clk.Set(wednesday)
	svc2 := newTestService(t, clk)
	p, tok2 := mustCreate(t, svc2, "Builder")
	id2, _ := svc2.Authenticate(tok2)
	for _, l := range SpineLessons {
		mustEvent(t, svc2, id2, Event{EventID: "l-" + l, Kind: KindLessonComplete, Ref: l})
		mustEvent(t, svc2, id2, Event{EventID: "s-" + l, Kind: KindStretchSolved, Ref: l})
	}
	// The first five lessons alone do not finish the journey (client copy: "all lessons").
	if p5, _, _ := svc2.GetMe(id2); containsString(p5.Badges, BadgeSpineComplete) || containsString(p5.Badges, BadgeStretchMaster) {
		t.Fatalf("journey badges after 5 of %d lessons: %v", TotalLessons, p5.Badges)
	}
	for _, l := range DeepLessons {
		mustEvent(t, svc2, id2, Event{EventID: "l-" + l, Kind: KindLessonComplete, Ref: l})
		mustEvent(t, svc2, id2, Event{EventID: "s-" + l, Kind: KindStretchSolved, Ref: l})
	}
	mustEvent(t, svc2, id2, Event{EventID: "x", Kind: KindExplainCorrect, Ref: "regression"})
	clk.Set(clk.Now().Add(24 * time.Hour))
	mustEvent(t, svc2, id2, Event{EventID: "a2", Kind: KindDailyActive, Ref: "2026-12-17"})
	clk.Set(clk.Now().Add(24 * time.Hour))
	mustEvent(t, svc2, id2, Event{EventID: "a3", Kind: KindDailyActive, Ref: "2026-12-18"})
	if _, err := svc2.CreateSquad(id2, "Builders"); err != nil {
		t.Fatal(err)
	}
	p, _, _ = svc2.GetMe(id2)
	want := []string{
		BadgeFirstLine, BadgeBoundaryBreaker, BadgeNeuronWhisperer, BadgeDownhill, BadgeTokenTeller,
		BadgeSpineComplete, BadgeStretchSolver, BadgeStretchMaster, BadgeStreak3, BadgeSquadStarter,
	}
	if strings.Join(p.Badges, ",") != strings.Join(want, ",") {
		t.Fatalf("badges:\n got %v\nwant %v", p.Badges, want)
	}
}

func TestSquadLifecycle(t *testing.T) {
	svc := newTestService(t, nil)
	p1, tok1 := mustCreate(t, svc, "Alice")
	p2, tok2 := mustCreate(t, svc, "Bob")
	p3, tok3 := mustCreate(t, svc, "Carol")
	id1, _ := svc.Authenticate(tok1)
	id2, _ := svc.Authenticate(tok2)
	id3, _ := svc.Authenticate(tok3)

	for _, bad := range []string{"", "a", " x ", strings.Repeat("a", 25), "bad\nname"} {
		if _, err := svc.CreateSquad(id1, bad); !errors.Is(err, ErrInvalidSquad) {
			t.Errorf("squad name %q: want ErrInvalidSquad, got %v", bad, err)
		}
	}

	sq, err := svc.CreateSquad(id1, "  Builders  ")
	if err != nil {
		t.Fatal(err)
	}
	if sq.Name != "Builders" || !regexp.MustCompile(`^[A-Z0-9]{6}$`).MatchString(sq.Code) {
		t.Fatalf("squad: %+v", sq)
	}
	if sq.MemberCount != 1 || len(sq.Members) != 1 || sq.Members[0].Handle != "Alice" || !sq.Members[0].IsYou {
		t.Fatalf("creator membership: %+v", sq)
	}
	if sq.CreatedAt != "2026-12-16T10:00:00Z" {
		t.Fatalf("squad created_at: %q", sq.CreatedAt)
	}

	// Join is case-insensitive and uses the caller's perspective for is_you.
	joined, err := svc.JoinSquad(id2, " "+strings.ToLower(sq.Code)+" ")
	if err != nil {
		t.Fatal(err)
	}
	if joined.MemberCount != 2 {
		t.Fatalf("member count: %d", joined.MemberCount)
	}
	if joined.Members[0].Handle != "Alice" || joined.Members[0].IsYou {
		t.Fatalf("alice row: %+v", joined.Members[0])
	}
	if joined.Members[1].Handle != "Bob" || !joined.Members[1].IsYou {
		t.Fatalf("bob row: %+v", joined.Members[1])
	}
	// Re-joining the same squad is idempotent.
	again, err := svc.JoinSquad(id2, sq.Code)
	if err != nil || again.MemberCount != 2 {
		t.Fatalf("rejoin: %+v %v", again, err)
	}

	// Player summary embeds the compact squad ref; GET squad shows members.
	me, meSquad, err := svc.GetMe(id2)
	if err != nil || me.Squad == nil || me.Squad.Name != "Builders" || me.Squad.Code != sq.Code {
		t.Fatalf("me squad ref: %+v %v", me.Squad, err)
	}
	if meSquad == nil || meSquad.MemberCount != 2 {
		t.Fatalf("me full squad: %+v", meSquad)
	}
	if !containsString(me.Badges, BadgeSquadStarter) {
		t.Fatalf("squad_starter badge missing: %v", me.Badges)
	}

	// Unknown / malformed codes -> ErrSquadNotFound.
	for _, code := range []string{"ZZZZZZ", "nope", "", "ABC"} {
		if _, err := svc.JoinSquad(id3, code); !errors.Is(err, ErrSquadNotFound) {
			t.Errorf("join %q: want ErrSquadNotFound, got %v", code, err)
		}
	}

	// Carol creates her own squad, then joins Alice's: her old empty squad is
	// removed and she is only in the new one.
	carolSquad, err := svc.CreateSquad(id3, "Rivals")
	if err != nil {
		t.Fatal(err)
	}
	moved, err := svc.JoinSquad(id3, sq.Code)
	if err != nil {
		t.Fatal(err)
	}
	if moved.MemberCount != 3 || moved.Code != sq.Code {
		t.Fatalf("carol moved: %+v", moved)
	}
	if _, err := svc.JoinSquad(id1, carolSquad.Code); !errors.Is(err, ErrSquadNotFound) {
		t.Fatalf("abandoned empty squad should be deleted: %v", err)
	}
	me3, sq3, _ := svc.GetMe(id3)
	if me3.Squad == nil || me3.Squad.Code != sq.Code || sq3.MemberCount != 3 {
		t.Fatalf("carol squad state: %+v %+v", me3.Squad, sq3)
	}

	// Leave keeps the squad_starter badge.
	if err := svc.LeaveSquad(id3); err != nil {
		t.Fatal(err)
	}
	me3, sq3, _ = svc.GetMe(id3)
	if me3.Squad != nil || sq3 != nil {
		t.Fatalf("after leave: %+v %+v", me3.Squad, sq3)
	}
	if !containsString(me3.Badges, BadgeSquadStarter) {
		t.Fatalf("squad_starter must persist after leaving: %v", me3.Badges)
	}
	if s, err := svc.GetSquad(id3); err != nil || s != nil {
		t.Fatalf("get squad after leave: %+v %v", s, err)
	}
	// Leaving when not in a squad is a no-op.
	if err := svc.LeaveSquad(id3); err != nil {
		t.Fatalf("double leave: %v", err)
	}

	// Deleting a player removes them from the squad.
	if err := svc.DeletePlayer(id2); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Authenticate(tok2); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("deleted token must not authenticate: %v", err)
	}
	after, err := svc.GetSquad(id1)
	if err != nil || after.MemberCount != 1 || after.Members[0].Handle != p1.Handle {
		t.Fatalf("squad after delete: %+v %v", after, err)
	}
	if p2.PlayerID == "" || p3.PlayerID == "" {
		t.Fatal("unused")
	}
}

func TestSquadFull(t *testing.T) {
	svc := newTestService(t, nil)
	creator, ctok := mustCreate(t, svc, "Creator")
	cid, _ := svc.Authenticate(ctok)
	sq, err := svc.CreateSquad(cid, "Big Tent")
	if err != nil {
		t.Fatal(err)
	}
	ids := make([]string, 0, MaxSquadMembers)
	for i := 0; i < MaxSquadMembers-1; i++ {
		_, tok := mustCreate(t, svc, "Member "+string(rune('A'+i%26))+string(rune('a'+i/26)))
		id, _ := svc.Authenticate(tok)
		ids = append(ids, id)
		if _, err := svc.JoinSquad(id, sq.Code); err != nil {
			t.Fatalf("join %d: %v", i, err)
		}
	}
	full, err := svc.GetSquad(cid)
	if err != nil || full.MemberCount != MaxSquadMembers {
		t.Fatalf("full squad: %+v %v", full, err)
	}
	// The 21st player is rejected; the existing member re-joining still works.
	_, extraTok := mustCreate(t, svc, "Latecomer")
	extraID, _ := svc.Authenticate(extraTok)
	if _, err := svc.JoinSquad(extraID, sq.Code); !errors.Is(err, ErrSquadFull) {
		t.Fatalf("want ErrSquadFull, got %v", err)
	}
	if _, err := svc.JoinSquad(ids[0], sq.Code); err != nil {
		t.Fatalf("existing member rejoin on full squad: %v", err)
	}
	if creator.PlayerID == "" {
		t.Fatal("unused")
	}
}

func TestLeaderboardOrderingAndTieBreak(t *testing.T) {
	clk := newClock(wednesday)
	svc := newTestService(t, clk)
	_, tokA := mustCreate(t, svc, "Alpha")
	_, tokB := mustCreate(t, svc, "Bravo")
	_, tokC := mustCreate(t, svc, "Charlie")
	_, tokD := mustCreate(t, svc, "Delta")
	_, tokE := mustCreate(t, svc, "Echo")
	_, tokF := mustCreate(t, svc, "Foxtrot")
	idA, _ := svc.Authenticate(tokA)
	idB, _ := svc.Authenticate(tokB)
	idC, _ := svc.Authenticate(tokC)
	idD, _ := svc.Authenticate(tokD)
	idE, _ := svc.Authenticate(tokE)
	idF, _ := svc.Authenticate(tokF)

	// Echo: 20 points (2 lessons).
	mustEvent(t, svc, idE, Event{EventID: "1", Kind: KindLessonComplete, Ref: "regression"})
	mustEvent(t, svc, idE, Event{EventID: "2", Kind: KindLessonComplete, Ref: "classification"})
	// Alpha: 15 points (3 stretches, 0 lessons).
	for i, l := range []string{"regression", "classification", "neuron"} {
		clk.Set(wednesday.Add(time.Duration(i+1) * time.Minute))
		mustEvent(t, svc, idA, Event{EventID: "a" + l, Kind: KindStretchSolved, Ref: l})
	}
	// Bravo: 15 points (5 explains, 0 lessons). Same points & lessons as Alpha,
	// but fewer stretches -> Alpha ranks above Bravo.
	for i, l := range SpineLessons {
		clk.Set(wednesday.Add(time.Duration(i+10) * time.Minute))
		mustEvent(t, svc, idB, Event{EventID: "b" + l, Kind: KindExplainCorrect, Ref: l})
	}
	// Charlie and Delta: 10 points, 1 lesson each; Charlie updated first.
	clk.Set(wednesday.Add(30 * time.Minute))
	mustEvent(t, svc, idC, Event{EventID: "c", Kind: KindLessonComplete, Ref: "regression"})
	clk.Set(wednesday.Add(31 * time.Minute))
	mustEvent(t, svc, idD, Event{EventID: "d", Kind: KindLessonComplete, Ref: "regression"})
	// Foxtrot: 10 points, 1 lesson, updated last (after Delta).
	clk.Set(wednesday.Add(32 * time.Minute))
	mustEvent(t, svc, idF, Event{EventID: "f", Kind: KindLessonComplete, Ref: "regression"})

	lb, err := svc.Leaderboard("global", "", "", 50)
	if err != nil {
		t.Fatal(err)
	}
	gotOrder := make([]string, len(lb.Entries))
	for i, e := range lb.Entries {
		gotOrder[i] = e.Handle
		if e.Rank != i+1 {
			t.Errorf("rank: entry %d has %d", i, e.Rank)
		}
		if e.IsYou {
			t.Errorf("anonymous leaderboard must not mark is_you: %+v", e)
		}
	}
	wantOrder := []string{"Echo", "Alpha", "Bravo", "Charlie", "Delta", "Foxtrot"}
	if strings.Join(gotOrder, ",") != strings.Join(wantOrder, ",") {
		t.Fatalf("order:\n got %v\nwant %v", gotOrder, wantOrder)
	}
	// Spot-check entry fields.
	echo := lb.Entries[0]
	if echo.Points != 20 || echo.LessonsCompleted != 2 || echo.StretchesSolved != 0 || echo.PlayerID != idE {
		t.Fatalf("echo entry: %+v", echo)
	}
	if lb.Entries[1].Points != 15 || lb.Entries[1].StretchesSolved != 3 || lb.Entries[1].LessonsCompleted != 0 {
		t.Fatalf("alpha entry: %+v", lb.Entries[1])
	}
	if lb.Scope != "global" || lb.Squad != nil {
		t.Fatalf("global meta: %+v", lb)
	}

	// limit truncates.
	lb, _ = svc.Leaderboard("global", "", "", 2)
	if len(lb.Entries) != 2 || lb.Entries[0].Handle != "Echo" || lb.Entries[1].Handle != "Alpha" {
		t.Fatalf("limit 2: %+v", lb.Entries)
	}

	// is_you marks the caller only.
	lb, _ = svc.Leaderboard("global", "", idC, 50)
	for _, e := range lb.Entries {
		if e.IsYou != (e.PlayerID == idC) {
			t.Errorf("is_you wrong for %s: %+v", e.Handle, e)
		}
	}

	// Weekly rollover zeroes the board.
	clk.Set(time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC))
	lb, _ = svc.Leaderboard("global", "", "", 50)
	for _, e := range lb.Entries {
		if e.Points != 0 {
			t.Errorf("points_week should reset: %+v", e)
		}
	}
}

func TestLeaderboardSquadScope(t *testing.T) {
	svc := newTestService(t, nil)
	_, tok1 := mustCreate(t, svc, "Alice")
	_, tok2 := mustCreate(t, svc, "Bob")
	_, tok3 := mustCreate(t, svc, "Carol")
	id1, _ := svc.Authenticate(tok1)
	id2, _ := svc.Authenticate(tok2)
	id3, _ := svc.Authenticate(tok3)

	sq, err := svc.CreateSquad(id1, "Builders")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.JoinSquad(id2, sq.Code); err != nil {
		t.Fatal(err)
	}
	mustEvent(t, svc, id1, Event{EventID: "1", Kind: KindLessonComplete, Ref: "regression"})
	mustEvent(t, svc, id2, Event{EventID: "2", Kind: KindStretchSolved, Ref: "regression"})
	mustEvent(t, svc, id3, Event{EventID: "3", Kind: KindLessonComplete, Ref: "regression"})

	// Explicit code (case-insensitive): only squad members.
	lb, err := svc.Leaderboard("squad", strings.ToLower(sq.Code), "", 50)
	if err != nil {
		t.Fatal(err)
	}
	if lb.Scope != "squad" || lb.Squad == nil || lb.Squad.Name != "Builders" || lb.Squad.Code != sq.Code || lb.Squad.Members != 2 {
		t.Fatalf("squad meta: %+v", lb)
	}
	if len(lb.Entries) != 2 || lb.Entries[0].Handle != "Alice" || lb.Entries[0].Points != 10 ||
		lb.Entries[1].Handle != "Bob" || lb.Entries[1].Points != 5 {
		t.Fatalf("squad entries: %+v", lb.Entries)
	}

	// No code: uses the caller's squad and marks is_you.
	lb, err = svc.Leaderboard("squad", "", id2, 50)
	if err != nil {
		t.Fatal(err)
	}
	if len(lb.Entries) != 2 || !lb.Entries[1].IsYou || lb.Entries[0].IsYou {
		t.Fatalf("caller squad is_you: %+v", lb.Entries)
	}

	// No code and no squad / no caller -> not found.
	if _, err := svc.Leaderboard("squad", "", id3, 50); !errors.Is(err, ErrSquadNotFound) {
		t.Fatalf("caller without squad: %v", err)
	}
	if _, err := svc.Leaderboard("squad", "", "", 50); !errors.Is(err, ErrSquadNotFound) {
		t.Fatalf("anonymous squad scope: %v", err)
	}
	if _, err := svc.Leaderboard("squad", "ZZZZZZ", "", 50); !errors.Is(err, ErrSquadNotFound) {
		t.Fatalf("unknown code: %v", err)
	}
	if _, err := svc.Leaderboard("weird", "", "", 50); !errors.Is(err, ErrInvalidScope) {
		t.Fatalf("bad scope: %v", err)
	}
}

func TestShareCard(t *testing.T) {
	svc := newTestService(t, nil)
	p, tok := mustCreate(t, svc, "Aditya")
	id, _ := svc.Authenticate(tok)
	mustEvent(t, svc, id, Event{EventID: "1", Kind: KindLessonComplete, Ref: "regression"})

	got, err := svc.ShareCard(id)
	if err != nil {
		t.Fatal(err)
	}
	if got.PlayerID != p.PlayerID || got.Handle != "Aditya" || got.PointsWeek != 10 || len(got.LessonsCompleted) != 1 {
		t.Fatalf("share card: %+v", got)
	}
	if _, err := svc.ShareCard("p_doesnotexist"); !errors.Is(err, ErrPlayerNotFound) {
		t.Fatalf("unknown share card: %v", err)
	}
}

func TestFileStorePersistenceRoundTrip(t *testing.T) {
	dir := t.TempDir()
	clk := newClock(wednesday)
	store, err := NewFileStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	svc, err := New(Options{Store: store, Now: clk.Now})
	if err != nil {
		t.Fatal(err)
	}
	p1, tok1 := mustCreate(t, svc, "Aditya")
	_, tok2 := mustCreate(t, svc, "Builder")
	id1, _ := svc.Authenticate(tok1)
	id2, _ := svc.Authenticate(tok2)
	mustEvent(t, svc, id1, Event{EventID: "1", Kind: KindLessonComplete, Ref: "regression"})
	mustEvent(t, svc, id1, Event{EventID: "2", Kind: KindStretchSolved, Ref: "regression"})
	mustEvent(t, svc, id2, Event{EventID: "3", Kind: KindExplainCorrect, Ref: "classification"})
	sq, err := svc.CreateSquad(id1, "Builders")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.JoinSquad(id2, sq.Code); err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(dir, "social.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("social.json not written: %v", err)
	}
	// The raw token must never appear on disk.
	if strings.Contains(string(raw), tok1) || strings.Contains(string(raw), tok2) {
		t.Fatal("raw token leaked to disk")
	}
	var decoded Snapshot
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("social.json is not valid JSON: %v", err)
	}
	if len(decoded.Players) != 2 || len(decoded.Squads) != 1 {
		t.Fatalf("persisted counts: %d players %d squads", len(decoded.Players), len(decoded.Squads))
	}
	// Atomic write leaves no temp files behind.
	entries, _ := os.ReadDir(dir)
	for _, e := range entries {
		if e.Name() != "social.json" {
			t.Errorf("unexpected leftover file: %s", e.Name())
		}
	}

	// Reload from disk with a fresh Service.
	store2, err := NewFileStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	svc2, err := New(Options{Store: store2, Now: clk.Now})
	if err != nil {
		t.Fatal(err)
	}
	gotID, err := svc2.Authenticate(tok1)
	if err != nil || gotID != p1.PlayerID {
		t.Fatalf("auth after reload: %q %v", gotID, err)
	}
	me, meSquad, err := svc2.GetMe(id1)
	if err != nil {
		t.Fatal(err)
	}
	if me.Handle != "Aditya" || me.PointsWeek != 15 || me.PointsTotal != 15 ||
		len(me.LessonsCompleted) != 1 || len(me.StretchesSolved) != 1 {
		t.Fatalf("reloaded player: %+v", me)
	}
	if meSquad == nil || meSquad.Code != sq.Code || meSquad.MemberCount != 2 {
		t.Fatalf("reloaded squad: %+v", meSquad)
	}
	// Dedupe survives reload.
	dup, err := svc2.AwardEvent(id1, Event{EventID: "1", Kind: KindLessonComplete, Ref: "regression"})
	if err != nil || !dup.Duplicate || dup.Awarded != 0 {
		t.Fatalf("dedupe after reload: %+v %v", dup, err)
	}
	// Leaderboard survives reload.
	lb, err := svc2.Leaderboard("global", "", "", 50)
	if err != nil || len(lb.Entries) != 2 || lb.Entries[0].Handle != "Aditya" || lb.Entries[0].Points != 15 {
		t.Fatalf("leaderboard after reload: %+v %v", lb, err)
	}
	// Mutations in the reloaded service persist again.
	if _, err := svc2.AwardEvent(id1, Event{EventID: "4", Kind: KindLessonComplete, Ref: "classification"}); err != nil {
		t.Fatal(err)
	}
	svc3, err := New(Options{Store: mustFileStore(t, dir), Now: clk.Now})
	if err != nil {
		t.Fatal(err)
	}
	me3, _, _ := svc3.GetMe(id1)
	if me3.PointsWeek != 25 || me3.PointsTotal != 25 || len(me3.LessonsCompleted) != 2 {
		t.Fatalf("second reload: %+v", me3)
	}
}

func mustFileStore(t *testing.T, dir string) *FileStore {
	t.Helper()
	s, err := NewFileStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestFileStoreMissingAndCorrupt(t *testing.T) {
	dir := t.TempDir()
	store, err := NewFileStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	snap, err := store.Load()
	if err != nil || len(snap.Players) != 0 || len(snap.Squads) != 0 {
		t.Fatalf("missing file should load empty: %+v %v", snap, err)
	}
	if err := os.WriteFile(filepath.Join(dir, "social.json"), []byte("{not json"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Load(); err == nil {
		t.Fatal("corrupt file must return an error")
	}
	if _, err := New(Options{Store: store}); err == nil {
		t.Fatal("New must surface a corrupt store")
	}
	if _, err := StoreFromDir(""); err == nil {
		if _, ok := mustStoreFromDir(t, "").(*MemoryStore); !ok {
			t.Fatal("empty dir must select MemoryStore")
		}
	}
	if _, ok := mustStoreFromDir(t, dir).(*FileStore); !ok {
		t.Fatal("non-empty dir must select FileStore")
	}
}

func mustStoreFromDir(t *testing.T, dir string) Store {
	t.Helper()
	s, err := StoreFromDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestMemoryStoreDeepCopy(t *testing.T) {
	m := NewMemoryStore()
	snap := emptySnapshot()
	snap.Players["p_1"] = &Player{ID: "p_1", Handle: "A", Awarded: map[string]bool{"k": true}, Lessons: []string{"regression"}}
	if err := m.Save(snap); err != nil {
		t.Fatal(err)
	}
	// Mutating the caller's snapshot must not affect the store.
	snap.Players["p_1"].Handle = "Hacked"
	snap.Players["p_1"].Lessons[0] = "mutated"
	snap.Players["p_1"].Awarded["other"] = true
	snap.Players["p_2"] = &Player{ID: "p_2"}
	got, err := m.Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Players) != 1 || got.Players["p_1"].Handle != "A" || got.Players["p_1"].Lessons[0] != "regression" || got.Players["p_1"].Awarded["other"] {
		t.Fatalf("store aliased caller data: %+v", got.Players)
	}
	// Mutating a loaded copy must not affect the store either.
	got.Players["p_1"].Handle = "Changed"
	got2, _ := m.Load()
	if got2.Players["p_1"].Handle != "A" {
		t.Fatalf("load returned aliased data: %+v", got2.Players["p_1"])
	}
}

func TestConcurrentEventsAwardOnce(t *testing.T) {
	svc := newTestService(t, nil)
	_, tok := mustCreate(t, svc, "Racer")
	id, _ := svc.Authenticate(tok)

	const n = 24
	var wg sync.WaitGroup
	awarded := make(chan int, n)
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			res, err := svc.AwardEvent(id, Event{EventID: "e", Kind: KindLessonComplete, Ref: "regression"})
			if err != nil {
				t.Errorf("award: %v", err)
				return
			}
			awarded <- res.Awarded
			_, _, _ = svc.GetMe(id)
			_, _ = svc.Leaderboard("global", "", id, 50)
		}(i)
	}
	wg.Wait()
	close(awarded)
	total := 0
	wins := 0
	for a := range awarded {
		total += a
		if a > 0 {
			wins++
		}
	}
	if total != 10 || wins != 1 {
		t.Fatalf("concurrent same event: total=%d wins=%d", total, wins)
	}
	p, _, _ := svc.GetMe(id)
	if p.PointsWeek != 10 || p.PointsTotal != 10 || len(p.LessonsCompleted) != 1 {
		t.Fatalf("final player: %+v", p)
	}
}
