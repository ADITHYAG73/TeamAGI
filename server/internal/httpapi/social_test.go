package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/ADITHYAG73/TeamAGI/server/internal/config"
	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/provider"
	"github.com/ADITHYAG73/TeamAGI/server/internal/social"
)

type testClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *testClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.t
}

func (c *testClock) Set(t time.Time) {
	c.mu.Lock()
	c.t = t.UTC()
	c.mu.Unlock()
}

var socialWednesday = time.Date(2026, 12, 16, 10, 0, 0, 0, time.UTC)

// socialServer builds a handler with an injected social service and clock.
func socialServer(t *testing.T, mutate func(*config.Config), clk *testClock) http.Handler {
	t.Helper()
	cfg, err := config.Load(func(string) string { return "" })
	if err != nil {
		t.Fatal(err)
	}
	cfg.RateLimitPerMin, cfg.RateLimitBurst = 600, 100
	cfg.SocialRateLimitPerMin, cfg.SocialRateLimitBurst = 600, 100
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
	if clk == nil {
		clk = &testClock{t: socialWednesday}
	}
	svc, err := social.New(social.Options{Store: social.NewMemoryStore(), Now: clk.Now})
	if err != nil {
		t.Fatal(err)
	}
	static := fstest.MapFS{"index.html": {Data: []byte("<!doctype html><title>TeamAGI SPA</title>")}}
	return New(Deps{
		Config: cfg, Manifest: m, Chain: built.Chain, CacheLen: built.Cache.Len,
		Metrics: metrics, Log: log, Static: static, Version: "test", Commit: "abc", Social: svc,
	}).Handler()
}

func bearer(token string) map[string]string {
	return map[string]string{"Authorization": "Bearer " + token}
}

func decodeJSON(t *testing.T, rec *httptest.ResponseRecorder, dst any) {
	t.Helper()
	if err := json.Unmarshal(rec.Body.Bytes(), dst); err != nil {
		t.Fatalf("response not JSON (%d): %s", rec.Code, rec.Body.String())
	}
}

type createResp struct {
	Player social.PlayerSummary `json:"player"`
	Token  string               `json:"token"`
	Squad  json.RawMessage      `json:"squad"`
}

func createPlayerHTTP(t *testing.T, h http.Handler, handle string) (social.PlayerSummary, string) {
	t.Helper()
	rec := do(h, "POST", "/api/players", `{"handle":"`+handle+`"}`, nil)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create %q: %d %s", handle, rec.Code, rec.Body.String())
	}
	var out createResp
	decodeJSON(t, rec, &out)
	return out.Player, out.Token
}

func TestSocialCreatePlayerFlow(t *testing.T) {
	h := socialServer(t, nil, nil)

	rec := do(h, "POST", "/api/players", `{"handle":"Aditya"}`, nil)
	if rec.Code != 201 {
		t.Fatalf("create: %d %s", rec.Code, rec.Body.String())
	}
	if !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("content type: %s", rec.Header().Get("Content-Type"))
	}
	// Exact contract shape: player, token, squad=null.
	var raw map[string]json.RawMessage
	decodeJSON(t, rec, &raw)
	for _, k := range []string{"player", "token", "squad"} {
		if _, ok := raw[k]; !ok {
			t.Errorf("create response missing %q", k)
		}
	}
	if string(raw["squad"]) != "null" {
		t.Errorf("create squad should be null: %s", raw["squad"])
	}
	var playerRaw map[string]any
	_ = json.Unmarshal(raw["player"], &playerRaw)
	for _, k := range []string{"player_id", "handle", "points_week", "points_total", "lessons_completed",
		"stretches_solved", "explains_correct", "streak", "badges", "squad", "created_at"} {
		if _, ok := playerRaw[k]; !ok {
			t.Errorf("PlayerSummary missing %q", k)
		}
	}
	var out createResp
	decodeJSON(t, rec, &out)
	if len(out.Token) != 64 {
		t.Fatalf("token length: %d", len(out.Token))
	}
	if out.Player.Handle != "Aditya" || out.Player.CreatedAt != "2026-12-16T10:00:00Z" {
		t.Fatalf("player: %+v", out.Player)
	}
	token := out.Token

	// Duplicate handle (case-insensitive) -> 409 handle_taken.
	rec = do(h, "POST", "/api/players", `{"handle":"aDiTyA"}`, nil)
	if rec.Code != 409 || decodeErr(t, rec).Code != CodeHandleTaken {
		t.Fatalf("duplicate: %d %s", rec.Code, rec.Body.String())
	}
	// Invalid handles -> 400 invalid_handle.
	for _, body := range []string{`{"handle":"ab"}`, `{"handle":"admin"}`, `{"handle":"bad!"}`, `{"handle":""}`} {
		rec = do(h, "POST", "/api/players", body, nil)
		if rec.Code != 400 || decodeErr(t, rec).Code != CodeInvalidHandle {
			t.Errorf("invalid handle %s: %d %s", body, rec.Code, rec.Body.String())
		}
	}
	// Malformed JSON -> 400 invalid_request.
	if rec := do(h, "POST", "/api/players", `{"handle":`, nil); rec.Code != 400 || decodeErr(t, rec).Code != CodeInvalidRequest {
		t.Fatalf("malformed: %d", rec.Code)
	}

	// Auth required on me routes.
	for _, tc := range []struct{ method, path, body string }{
		{"GET", "/api/players/me", ""},
		{"PATCH", "/api/players/me", `{"handle":"NewName"}`},
		{"DELETE", "/api/players/me", ""},
	} {
		rec := do(h, tc.method, tc.path, tc.body, nil)
		if rec.Code != 401 || decodeErr(t, rec).Code != CodeUnauthorized {
			t.Errorf("%s %s without auth: %d", tc.method, tc.path, rec.Code)
		}
		rec = do(h, tc.method, tc.path, tc.body, bearer(strings.Repeat("a", 64)))
		if rec.Code != 401 || decodeErr(t, rec).Code != CodeUnauthorized {
			t.Errorf("%s %s bad token: %d", tc.method, tc.path, rec.Code)
		}
	}

	// GET me.
	rec = do(h, "GET", "/api/players/me", "", bearer(token))
	if rec.Code != 200 {
		t.Fatalf("get me: %d %s", rec.Code, rec.Body.String())
	}
	var me meResp
	decodeJSON(t, rec, &me)
	if me.Player.Handle != "Aditya" || me.Squad != nil {
		t.Fatalf("me: %+v", me)
	}

	// PATCH me.
	rec = do(h, "PATCH", "/api/players/me", `{"handle":"  NewName  "}`, bearer(token))
	if rec.Code != 200 {
		t.Fatalf("patch: %d %s", rec.Code, rec.Body.String())
	}
	decodeJSON(t, rec, &me)
	if me.Player.Handle != "NewName" {
		t.Fatalf("patched handle: %q", me.Player.Handle)
	}
	if rec := do(h, "PATCH", "/api/players/me", `{"handle":"admin"}`, bearer(token)); rec.Code != 400 || decodeErr(t, rec).Code != CodeInvalidHandle {
		t.Fatalf("patch invalid: %d", rec.Code)
	}
	createPlayerHTTP(t, h, "Other")
	if rec := do(h, "PATCH", "/api/players/me", `{"handle":"other"}`, bearer(token)); rec.Code != 409 || decodeErr(t, rec).Code != CodeHandleTaken {
		t.Fatalf("patch taken: %d %s", rec.Code, rec.Body.String())
	}

	// DELETE me -> 204 and token stops working.
	rec = do(h, "DELETE", "/api/players/me", "", bearer(token))
	if rec.Code != 204 || rec.Body.Len() != 0 {
		t.Fatalf("delete: %d %q", rec.Code, rec.Body.String())
	}
	if rec := do(h, "GET", "/api/players/me", "", bearer(token)); rec.Code != 401 {
		t.Fatalf("deleted token still works: %d", rec.Code)
	}
}

func TestSocialEventsHTTPAndRollover(t *testing.T) {
	clk := &testClock{t: socialWednesday}
	h := socialServer(t, nil, clk)
	_, token := createPlayerHTTP(t, h, "Aditya")

	rec := do(h, "POST", "/api/players/me/events",
		`{"event_id":"11111111-1111-4111-8111-111111111111","kind":"lesson_complete","ref":"regression"}`, bearer(token))
	if rec.Code != 200 {
		t.Fatalf("event: %d %s", rec.Code, rec.Body.String())
	}
	var res social.EventResult
	decodeJSON(t, rec, &res)
	if res.Awarded != 10 || res.Duplicate || res.Player.PointsWeek != 10 || res.Player.PointsTotal != 10 {
		t.Fatalf("event result: %+v", res)
	}
	if len(res.Player.LessonsCompleted) != 1 || res.Player.LessonsCompleted[0] != "regression" {
		t.Fatalf("lessons: %+v", res.Player.LessonsCompleted)
	}

	// Duplicate.
	rec = do(h, "POST", "/api/players/me/events",
		`{"event_id":"22222222-2222-4222-8222-222222222222","kind":"lesson_complete","ref":"regression"}`, bearer(token))
	decodeJSON(t, rec, &res)
	if rec.Code != 200 || res.Awarded != 0 || !res.Duplicate || res.Player.PointsWeek != 10 {
		t.Fatalf("duplicate event: %d %+v", rec.Code, res)
	}

	// Invalid events.
	for _, body := range []string{
		`{"event_id":"e","kind":"bogus","ref":"regression"}`,
		`{"event_id":"e","kind":"lesson_complete","ref":"nope"}`,
		`{"event_id":"e","kind":"daily_active","ref":"2020-01-01"}`,
		`{"event_id":"","kind":"lesson_complete","ref":"regression"}`,
		`{"kind":"lesson_complete","ref":"regression"}`,
	} {
		rec := do(h, "POST", "/api/players/me/events", body, bearer(token))
		if rec.Code != 400 || decodeErr(t, rec).Code != CodeInvalidEvent {
			t.Errorf("invalid event %s: %d %s", body, rec.Code, rec.Body.String())
		}
	}
	// Auth required.
	if rec := do(h, "POST", "/api/players/me/events", `{"event_id":"e","kind":"daily_active","ref":"2026-12-16"}`, nil); rec.Code != 401 {
		t.Fatalf("event without auth: %d", rec.Code)
	}
	// daily_active today.
	rec = do(h, "POST", "/api/players/me/events",
		`{"event_id":"33333333-3333-4333-8333-333333333333","kind":"daily_active","ref":"2026-12-16"}`, bearer(token))
	decodeJSON(t, rec, &res)
	if rec.Code != 200 || res.Awarded != 1 || res.Player.PointsWeek != 11 || res.Player.Streak != 1 {
		t.Fatalf("daily: %d %+v", rec.Code, res)
	}

	// Next Monday: week rolls over on read/mutation.
	clk.Set(time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC))
	rec = do(h, "GET", "/api/players/me", "", bearer(token))
	if rec.Code != 200 {
		t.Fatalf("me after rollover: %d", rec.Code)
	}
	var me meResp
	decodeJSON(t, rec, &me)
	if me.Player.PointsWeek != 0 || me.Player.PointsTotal != 11 {
		t.Fatalf("rollover me: %+v", me.Player)
	}
	if len(me.Player.LessonsCompleted) != 1 {
		t.Fatalf("lifetime sets lost: %+v", me.Player.LessonsCompleted)
	}
	rec = do(h, "GET", "/api/leaderboard", "", nil)
	var lb social.Leaderboard
	decodeJSON(t, rec, &lb)
	if lb.Week != "2026-W52" || lb.WeekStart != "2026-12-21T00:00:00Z" || lb.ResetsAt != "2026-12-28T00:00:00Z" {
		t.Fatalf("leaderboard week: %+v", lb)
	}
	// Replaying a lifetime-deduped lesson in the new week awards nothing.
	rec = do(h, "POST", "/api/players/me/events",
		`{"event_id":"44444444-4444-4444-8444-444444444444","kind":"lesson_complete","ref":"regression"}`, bearer(token))
	decodeJSON(t, rec, &res)
	if res.Awarded != 0 || !res.Duplicate {
		t.Fatalf("replay after rollover: %+v", res)
	}
}

func TestSocialSquadsHTTP(t *testing.T) {
	h := socialServer(t, nil, nil)
	alice, atok := createPlayerHTTP(t, h, "Alice")
	bob, btok := createPlayerHTTP(t, h, "Bob")
	_, ctok := createPlayerHTTP(t, h, "Carol")

	// Auth required.
	for _, tc := range []struct{ method, path, body string }{
		{"POST", "/api/squads", `{"name":"Builders"}`},
		{"POST", "/api/squads/join", `{"code":"AB12CD"}`},
		{"POST", "/api/squads/leave", ``},
		{"GET", "/api/squads/me", ""},
	} {
		if rec := do(h, tc.method, tc.path, tc.body, nil); rec.Code != 401 || decodeErr(t, rec).Code != CodeUnauthorized {
			t.Errorf("%s %s without auth: %d", tc.method, tc.path, rec.Code)
		}
	}

	// Invalid squad name -> 400.
	if rec := do(h, "POST", "/api/squads", `{"name":"x"}`, bearer(atok)); rec.Code != 400 || decodeErr(t, rec).Code != CodeInvalidRequest {
		t.Fatalf("invalid name: %d %s", rec.Code, rec.Body.String())
	}

	rec := do(h, "POST", "/api/squads", `{"name":" Builders "}`, bearer(atok))
	if rec.Code != 201 {
		t.Fatalf("create squad: %d %s", rec.Code, rec.Body.String())
	}
	var sr squadResp
	decodeJSON(t, rec, &sr)
	if sr.Squad == nil || sr.Squad.Name != "Builders" || sr.Squad.MemberCount != 1 || !sr.Squad.Members[0].IsYou {
		t.Fatalf("squad: %+v", sr.Squad)
	}
	if len(sr.Squad.Code) != 6 || sr.Squad.Code != strings.ToUpper(sr.Squad.Code) {
		t.Fatalf("code: %q", sr.Squad.Code)
	}
	code := sr.Squad.Code

	// Join with lowercase code.
	rec = do(h, "POST", "/api/squads/join", `{"code":"`+strings.ToLower(code)+`"}`, bearer(btok))
	if rec.Code != 200 {
		t.Fatalf("join: %d %s", rec.Code, rec.Body.String())
	}
	decodeJSON(t, rec, &sr)
	if sr.Squad.MemberCount != 2 || sr.Squad.Code != code {
		t.Fatalf("joined squad: %+v", sr.Squad)
	}
	var bobRow *social.SquadMember
	for i := range sr.Squad.Members {
		if sr.Squad.Members[i].Handle == "Bob" {
			bobRow = &sr.Squad.Members[i]
		}
	}
	if bobRow == nil || !bobRow.IsYou {
		t.Fatalf("bob row: %+v", sr.Squad.Members)
	}

	// GET /api/squads/me.
	rec = do(h, "GET", "/api/squads/me", "", bearer(btok))
	if rec.Code != 200 {
		t.Fatalf("squad me: %d", rec.Code)
	}
	decodeJSON(t, rec, &sr)
	if sr.Squad == nil || sr.Squad.MemberCount != 2 {
		t.Fatalf("squad me body: %+v", sr.Squad)
	}
	// GET /api/players/me embeds compact squad ref + full top-level squad.
	rec = do(h, "GET", "/api/players/me", "", bearer(btok))
	var me meResp
	decodeJSON(t, rec, &me)
	if me.Player.Squad == nil || me.Player.Squad.Name != "Builders" || me.Player.Squad.Code != code {
		t.Fatalf("player squad ref: %+v", me.Player.Squad)
	}
	if me.Squad == nil || me.Squad.MemberCount != 2 {
		t.Fatalf("me top-level squad: %+v", me.Squad)
	}
	if me.Player.PlayerID != bob.PlayerID || alice.PlayerID == "" {
		t.Fatal("unused")
	}

	// Unknown code -> 404 squad_not_found.
	if rec := do(h, "POST", "/api/squads/join", `{"code":"ZZZZZZ"}`, bearer(ctok)); rec.Code != 404 || decodeErr(t, rec).Code != CodeSquadNotFound {
		t.Fatalf("unknown code: %d %s", rec.Code, rec.Body.String())
	}

	// Leave -> 200 {"squad": null}; GET me -> null.
	rec = do(h, "POST", "/api/squads/leave", "", bearer(btok))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"squad":null`) {
		t.Fatalf("leave: %d %s", rec.Code, rec.Body.String())
	}
	rec = do(h, "GET", "/api/squads/me", "", bearer(btok))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"squad":null`) {
		t.Fatalf("squad me after leave: %d %s", rec.Code, rec.Body.String())
	}
}

func TestSocialLeaderboardHTTP(t *testing.T) {
	h := socialServer(t, nil, nil)
	a, atok := createPlayerHTTP(t, h, "Alpha")
	b, btok := createPlayerHTTP(t, h, "Bravo")
	c, ctok := createPlayerHTTP(t, h, "Carol")

	for _, ev := range []struct {
		tok, body string
	}{
		{atok, `{"event_id":"1","kind":"lesson_complete","ref":"regression"}`},
		{atok, `{"event_id":"2","kind":"lesson_complete","ref":"classification"}`},
		{btok, `{"event_id":"3","kind":"lesson_complete","ref":"regression"}`},
		{ctok, `{"event_id":"4","kind":"stretch_solved","ref":"regression"}`},
	} {
		if rec := do(h, "POST", "/api/players/me/events", ev.body, bearer(ev.tok)); rec.Code != 200 {
			t.Fatalf("event: %d %s", rec.Code, rec.Body.String())
		}
	}

	// Public global leaderboard: exact contract keys and ordering.
	rec := do(h, "GET", "/api/leaderboard", "", nil)
	if rec.Code != 200 {
		t.Fatalf("leaderboard: %d %s", rec.Code, rec.Body.String())
	}
	var raw map[string]json.RawMessage
	decodeJSON(t, rec, &raw)
	for _, k := range []string{"scope", "week", "week_start", "resets_at", "generated_at", "squad", "entries"} {
		if _, ok := raw[k]; !ok {
			t.Errorf("leaderboard missing %q", k)
		}
	}
	if string(raw["squad"]) != "null" {
		t.Errorf("global squad should be null: %s", raw["squad"])
	}
	var lb social.Leaderboard
	decodeJSON(t, rec, &lb)
	if lb.Scope != "global" || lb.Week != "2026-W51" || lb.WeekStart != "2026-12-14T00:00:00Z" ||
		lb.ResetsAt != "2026-12-21T00:00:00Z" || lb.GeneratedAt != "2026-12-16T10:00:00Z" {
		t.Fatalf("leaderboard meta: %+v", lb)
	}
	if len(lb.Entries) != 3 || lb.Entries[0].Handle != "Alpha" || lb.Entries[0].Points != 20 ||
		lb.Entries[1].Handle != "Bravo" || lb.Entries[1].Points != 10 ||
		lb.Entries[2].Handle != "Carol" || lb.Entries[2].Points != 5 {
		t.Fatalf("leaderboard entries: %+v", lb.Entries)
	}
	var entryRaw map[string]any
	_ = json.Unmarshal(raw["entries"], &[]any{})
	var entriesRaw []map[string]any
	_ = json.Unmarshal(raw["entries"], &entriesRaw)
	entryRaw = entriesRaw[0]
	for _, k := range []string{"rank", "player_id", "handle", "points", "lessons_completed", "stretches_solved", "streak", "is_you"} {
		if _, ok := entryRaw[k]; !ok {
			t.Errorf("leaderboard entry missing %q", k)
		}
	}
	if lb.Entries[0].LessonsCompleted != 2 || lb.Entries[1].LessonsCompleted != 1 || lb.Entries[2].StretchesSolved != 1 {
		t.Fatalf("entry counts: %+v", lb.Entries)
	}

	// limit + optional Bearer is_you.
	rec = do(h, "GET", "/api/leaderboard?limit=2", "", bearer(btok))
	decodeJSON(t, rec, &lb)
	if len(lb.Entries) != 2 || lb.Entries[0].IsYou || !lb.Entries[1].IsYou || lb.Entries[1].PlayerID != b.PlayerID {
		t.Fatalf("limit/is_you: %+v", lb.Entries)
	}
	// Invalid Bearer on public leaderboard is ignored (no is_you, still 200).
	rec = do(h, "GET", "/api/leaderboard", "", bearer("not-a-real-token"))
	decodeJSON(t, rec, &lb)
	if rec.Code != 200 || len(lb.Entries) != 3 {
		t.Fatalf("bad optional token: %d", rec.Code)
	}
	for _, e := range lb.Entries {
		if e.IsYou {
			t.Fatalf("bad token marked is_you: %+v", e)
		}
	}

	// limit clamping and validation.
	rec = do(h, "GET", "/api/leaderboard?limit=999", "", nil)
	decodeJSON(t, rec, &lb)
	if rec.Code != 200 || len(lb.Entries) != 3 {
		t.Fatalf("limit clamp: %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/leaderboard?limit=abc", "", nil); rec.Code != 400 {
		t.Fatalf("bad limit: %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/leaderboard?scope=nope", "", nil); rec.Code != 400 {
		t.Fatalf("bad scope: %d", rec.Code)
	}

	// Squad scope: create a squad with Alpha + Bravo, Carol outside.
	var sr squadResp
	rec = do(h, "POST", "/api/squads", `{"name":"Builders"}`, bearer(atok))
	decodeJSON(t, rec, &sr)
	code := sr.Squad.Code
	if rec := do(h, "POST", "/api/squads/join", `{"code":"`+code+`"}`, bearer(btok)); rec.Code != 200 {
		t.Fatalf("bob join: %d", rec.Code)
	}
	rec = do(h, "GET", "/api/leaderboard?scope=squad&code="+code, "", nil)
	decodeJSON(t, rec, &lb)
	if lb.Scope != "squad" || lb.Squad == nil || lb.Squad.Name != "Builders" || lb.Squad.Code != code || lb.Squad.Members != 2 {
		t.Fatalf("squad meta: %+v", lb)
	}
	if len(lb.Entries) != 2 || lb.Entries[0].PlayerID != a.PlayerID || lb.Entries[1].PlayerID != b.PlayerID {
		t.Fatalf("squad entries: %+v", lb.Entries)
	}
	// scope=squad without code uses the caller's squad.
	rec = do(h, "GET", "/api/leaderboard?scope=squad", "", bearer(btok))
	decodeJSON(t, rec, &lb)
	if rec.Code != 200 || lb.Squad == nil || lb.Squad.Code != code || !lb.Entries[1].IsYou {
		t.Fatalf("caller squad scope: %d %+v", rec.Code, lb)
	}
	// No code and no squad -> 404.
	if rec := do(h, "GET", "/api/leaderboard?scope=squad", "", nil); rec.Code != 404 || decodeErr(t, rec).Code != CodeSquadNotFound {
		t.Fatalf("anonymous squad scope: %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/leaderboard?scope=squad", "", bearer(ctok)); rec.Code != 404 || decodeErr(t, rec).Code != CodeSquadNotFound {
		t.Fatalf("squadless caller: %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/leaderboard?scope=squad&code=ZZZZZZ", "", nil); rec.Code != 404 || decodeErr(t, rec).Code != CodeSquadNotFound {
		t.Fatalf("unknown squad code: %d", rec.Code)
	}
	if c.PlayerID == "" {
		t.Fatal("unused")
	}
}

func TestShareCardHTML(t *testing.T) {
	h := socialServer(t, nil, nil)
	p, tok := createPlayerHTTP(t, h, "Aditya")
	if rec := do(h, "POST", "/api/players/me/events", `{"event_id":"1","kind":"lesson_complete","ref":"regression"}`, bearer(tok)); rec.Code != 200 {
		t.Fatalf("event: %d", rec.Code)
	}

	rec := do(h, "GET", "/share/"+p.PlayerID, "", nil)
	if rec.Code != 200 {
		t.Fatalf("share: %d %s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
		t.Fatalf("content type: %q", ct)
	}
	body := rec.Body.String()
	for _, want := range []string{
		`<meta property="og:title" content="Aditya on TeamAGI">`,
		`<meta property="og:description" content="1/11 lessons · 10 points this week. Learn AI by doing, from a line of best fit to generated text and images.">`,
		"1/11 lessons", // card body uses the real curriculum size
		`<meta property="og:url" content="http://localhost:8080/share/` + p.PlayerID + `">`,
		`<meta property="og:type" content="profile">`,
		`<meta name="twitter:card"`,
		`<meta name="twitter:title" content="Aditya on TeamAGI">`,
		`<meta name="twitter:description"`,
		`href="/"`,
		"Aditya",
		"First Line",
		"#0b1020", // dark card background
	} {
		if !strings.Contains(body, want) {
			t.Errorf("share HTML missing %q\n%s", want, body)
		}
	}
	if strings.Contains(body, tok) {
		t.Fatal("share HTML leaked the token")
	}
	if strings.Contains(body, "<script") {
		t.Fatal("share HTML must not need JS")
	}
	// Stale five-lesson copy from before the four-track curriculum must be gone.
	for _, stale := range []string{"/5", "mastery", "generated token", "Spine", "spine"} {
		if strings.Contains(body, stale) {
			t.Errorf("share HTML still contains stale copy %q", stale)
		}
	}
	if social.TotalLessons != 11 {
		t.Fatalf("TotalLessons = %d, want 11", social.TotalLessons)
	}

	// Custom PUBLIC_BASE_URL is used for og:url.
	h2 := socialServer(t, func(c *config.Config) { c.PublicBaseURL = "https://teamagi.example" }, nil)
	p2, _ := createPlayerHTTP(t, h2, "Builder")
	rec = do(h2, "GET", "/share/"+p2.PlayerID, "", nil)
	if !strings.Contains(rec.Body.String(), `<meta property="og:url" content="https://teamagi.example/share/`+p2.PlayerID+`">`) {
		t.Fatalf("og:url base: %s", rec.Body.String())
	}

	// Unknown player -> 404 HTML, never the SPA fallback.
	rec = do(h, "GET", "/share/p_000000000000", "", nil)
	if rec.Code != 404 || strings.Contains(rec.Body.String(), "TeamAGI SPA") || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("unknown share: %d %q", rec.Code, rec.Body.String())
	}
	rec = do(h, "GET", "/share/", "", nil)
	if rec.Code != 404 || strings.Contains(rec.Body.String(), "TeamAGI SPA") {
		t.Fatalf("empty share id: %d", rec.Code)
	}
	// The SPA fallback still works for other client-side routes.
	if rec := do(h, "GET", "/leaderboard", "", nil); rec.Code != 200 || !strings.Contains(rec.Body.String(), "TeamAGI SPA") {
		t.Fatalf("SPA fallback broken: %d", rec.Code)
	}
}

func TestShareHTMLTemplateEscaping(t *testing.T) {
	malicious := social.PlayerSummary{
		PlayerID:         `p_"><script>`,
		Handle:           `"><script>alert('x')</script>&`,
		PointsWeek:       7,
		PointsTotal:      9,
		LessonsCompleted: []string{"regression"},
		Badges:           []string{`<img src=x onerror=alert(1)>`, social.BadgeFirstLine},
	}
	html := renderShareHTML(malicious, "https://teamagi.example")
	for _, bad := range []string{`<script>`, `<img`, `"><script`} {
		if strings.Contains(html, bad) {
			t.Errorf("unescaped %q in share HTML:\n%s", bad, html)
		}
	}
	for _, want := range []string{
		`&#34;&gt;&lt;script&gt;`, // escaped handle in attributes
		`&lt;img src=x onerror=alert(1)&gt;`,
		`First Line`,
	} {
		if !strings.Contains(html, want) {
			t.Errorf("expected escaped fragment %q in:\n%s", want, html)
		}
	}
}

func TestSocialDisabled(t *testing.T) {
	h := socialServer(t, func(c *config.Config) { c.SocialEnabled = false }, nil)

	for _, tc := range []struct{ method, path, body string }{
		{"POST", "/api/players", `{"handle":"Aditya"}`},
		{"GET", "/api/players/me", ""},
		{"PATCH", "/api/players/me", `{"handle":"NewName"}`},
		{"DELETE", "/api/players/me", ""},
		{"POST", "/api/players/me/events", `{"event_id":"e","kind":"daily_active","ref":"2026-12-16"}`},
		{"POST", "/api/squads", `{"name":"Builders"}`},
		{"POST", "/api/squads/join", `{"code":"AB12CD"}`},
		{"POST", "/api/squads/leave", ""},
		{"GET", "/api/squads/me", ""},
		{"GET", "/api/leaderboard", ""},
	} {
		rec := do(h, tc.method, tc.path, tc.body, nil)
		if rec.Code != 503 || decodeErr(t, rec).Code != CodeSocialDisabled {
			t.Errorf("%s %s disabled: %d %s", tc.method, tc.path, rec.Code, rec.Body.String())
		}
	}
	if rec := do(h, "GET", "/share/p_000000000000", "", nil); rec.Code != 404 {
		t.Fatalf("share disabled: %d", rec.Code)
	}
	// The rest of the app keeps working.
	if rec := do(h, "GET", "/api/healthz", "", nil); rec.Code != 200 {
		t.Fatalf("healthz disabled: %d", rec.Code)
	}
	if rec := do(h, "POST", "/api/feedback", demoBody, nil); rec.Code != 200 {
		t.Fatalf("feedback disabled: %d %s", rec.Code, rec.Body.String())
	}
	rec := do(h, "GET", "/api/config", "", nil)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"social":false`) {
		t.Fatalf("config flag: %d %s", rec.Code, rec.Body.String())
	}
}

func TestSocialRateLimitSeparateFromFeedback(t *testing.T) {
	h := socialServer(t, func(c *config.Config) {
		// Feedback: 1/min burst 1. Social writes: 10/min burst 2.
		c.RateLimitPerMin, c.RateLimitBurst = 1, 1
		c.SocialRateLimitPerMin, c.SocialRateLimitBurst = 10, 2
	}, nil)

	// Exhaust the feedback bucket.
	if rec := do(h, "POST", "/api/feedback", demoBody, nil); rec.Code != 200 {
		t.Fatalf("feedback 1: %d", rec.Code)
	}
	if rec := do(h, "POST", "/api/feedback", demoBody, nil); rec.Code != 429 {
		t.Fatalf("feedback 2 should be limited: %d", rec.Code)
	}

	// Social writes have their own bucket: two allowed, third 429.
	for i, handle := range []string{"First", "Second"} {
		rec := do(h, "POST", "/api/players", `{"handle":"`+handle+`"}`, nil)
		if rec.Code != 201 {
			t.Fatalf("social write %d: %d %s", i, rec.Code, rec.Body.String())
		}
	}
	rec := do(h, "POST", "/api/players", `{"handle":"Third"}`, nil)
	if rec.Code != 429 || rec.Header().Get("Retry-After") == "" || decodeErr(t, rec).Code != CodeRateLimited {
		t.Fatalf("social write should be limited: %d %s", rec.Code, rec.Body.String())
	}
	// Social reads are not rate limited.
	for i := 0; i < 5; i++ {
		if rec := do(h, "GET", "/api/leaderboard", "", nil); rec.Code != 200 {
			t.Fatalf("leaderboard read %d: %d", i, rec.Code)
		}
	}
}

func TestSocialBodyCap(t *testing.T) {
	h := socialServer(t, nil, nil)
	big := `{"handle":"` + strings.Repeat("a", 20<<10) + `"}`
	rec := do(h, "POST", "/api/players", big, nil)
	if rec.Code != 413 || decodeErr(t, rec).Code != CodeTooLarge {
		t.Fatalf("create oversize: %d %s", rec.Code, rec.Body.String())
	}
	// A 16 KiB+ body on another social write endpoint is also rejected.
	_, tok := createPlayerHTTP(t, h, "Aditya")
	bigPatch := `{"handle":"` + strings.Repeat("b", 20<<10) + `"}`
	rec = do(h, "PATCH", "/api/players/me", bigPatch, bearer(tok))
	if rec.Code != 413 || decodeErr(t, rec).Code != CodeTooLarge {
		t.Fatalf("patch oversize: %d %s", rec.Code, rec.Body.String())
	}
	// Feedback keeps its own 64 KiB cap.
	pad := `{"contract_version":"1","pad":"` + strings.Repeat("x", 20<<10) + `"}`
	rec = do(h, "POST", "/api/feedback", pad, nil)
	if rec.Code == 413 {
		t.Fatalf("feedback cap changed: %d", rec.Code)
	}
}

func TestCORSAllowsAuthPatchDelete(t *testing.T) {
	h := socialServer(t, func(c *config.Config) {
		c.AllowedOrigins = []string{"http://localhost:5173"}
	}, nil)
	req := httptest.NewRequest("OPTIONS", "/api/players/me", nil)
	req.Header.Set("Origin", "http://localhost:5173")
	req.Header.Set("Access-Control-Request-Method", "PATCH")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 204 {
		t.Fatalf("preflight: %d", rec.Code)
	}
	methods := rec.Header().Get("Access-Control-Allow-Methods")
	headers := rec.Header().Get("Access-Control-Allow-Headers")
	for _, m := range []string{"GET", "POST", "PATCH", "DELETE"} {
		if !strings.Contains(methods, m) {
			t.Errorf("allow-methods missing %s: %q", m, methods)
		}
	}
	if !strings.Contains(headers, "Authorization") {
		t.Errorf("allow-headers missing Authorization: %q", headers)
	}
}
