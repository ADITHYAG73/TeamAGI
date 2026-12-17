// Package social implements the TeamAGI multiplayer backend: anonymous player
// profiles, server-awarded weekly points, squads, the weekly leaderboard and
// share-card data (docs/MULTIPLAYER.md).
//
// No PII is stored: a player is a display handle plus the sha256 hash of a
// server-issued secret token. The server never trusts client-computed points.
package social

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

// Sentinel errors. HTTP handlers map these to status codes / error codes.
var (
	ErrInvalidHandle  = errors.New("invalid handle")
	ErrHandleTaken    = errors.New("handle taken")
	ErrUnauthorized   = errors.New("unauthorized")
	ErrPlayerNotFound = errors.New("player not found")
	ErrInvalidEvent   = errors.New("invalid event")
	ErrInvalidSquad   = errors.New("invalid squad")
	ErrSquadNotFound  = errors.New("squad not found")
	ErrSquadFull      = errors.New("squad full")
	ErrInvalidScope   = errors.New("invalid scope")
)

// Event kinds and their fixed point awards (contract §1).
const (
	KindLessonComplete = "lesson_complete"
	KindStretchSolved  = "stretch_solved"
	KindExplainCorrect = "explain_correct"
	KindDailyActive    = "daily_active"
)

// PointsAward is the fixed point value for an event kind.
func PointsAward(kind string) (int, bool) {
	switch kind {
	case KindLessonComplete:
		return 10, true
	case KindStretchSolved:
		return 5, true
	case KindExplainCorrect:
		return 3, true
	case KindDailyActive:
		return 1, true
	default:
		return 0, false
	}
}

// SpineLessons are the five lesson ids of the learning spine, in order.
var SpineLessons = []string{"regression", "classification", "neuron", "training", "next-token"}

// DeepLessons are the follow-on lesson ids after the original five, in order.
// Together with SpineLessons they make up the full curriculum (KnownLessons).
var DeepLessons = []string{"backprop", "embeddings", "attention", "convolution", "diffusion", "rag"}

// KnownLessons is every lesson id accepted as an event ref for lesson-scoped
// event kinds (lesson_complete, stretch_solved, explain_correct). It is also
// the set spine_complete ("Journey complete") and stretch_master are defined
// over, matching the client's badge copy ("all lessons/stretches").
var KnownLessons = append(copyStrings(SpineLessons), DeepLessons...)

// TotalLessons is the number of lessons in the curriculum.
var TotalLessons = len(KnownLessons)

// Badge ids (contract §1).
const (
	BadgeFirstLine       = "first_line"
	BadgeBoundaryBreaker = "boundary_breaker"
	BadgeNeuronWhisperer = "neuron_whisperer"
	BadgeDownhill        = "downhill"
	BadgeTokenTeller     = "token_teller"
	BadgeSpineComplete   = "spine_complete"
	BadgeStretchSolver   = "stretch_solver"
	BadgeStretchMaster   = "stretch_master"
	BadgeStreak3         = "streak_3"
	BadgeSquadStarter    = "squad_starter"
)

// Squad limits.
const (
	MaxSquadMembers = 20
	SquadCodeLen    = 6
	squadAlphabet   = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
)

// reservedHandles cannot be claimed (compared case-insensitively).
var reservedHandles = map[string]bool{
	"admin":     true,
	"teamagi":   true,
	"null":      true,
	"undefined": true,
}

// ---------------------------------------------------------------------------
// Persisted model (also the on-disk JSON shape).

// Player is the stored player record. It never holds the raw token.
type Player struct {
	ID            string          `json:"player_id"`
	Handle        string          `json:"handle"`
	TokenHash     string          `json:"token_hash"`
	PointsWeek    int             `json:"points_week"`
	PointsTotal   int             `json:"points_total"`
	Lessons       []string        `json:"lessons_completed,omitempty"`
	Stretches     []string        `json:"stretches_solved,omitempty"`
	Explains      []string        `json:"explains_correct,omitempty"`
	Streak        int             `json:"streak,omitempty"`
	LastActiveDay string          `json:"last_active_day,omitempty"`
	Week          string          `json:"week"`
	Awarded       map[string]bool `json:"awarded,omitempty"`
	SquadCode     string          `json:"squad_code,omitempty"`
	SquadStarter  bool            `json:"squad_starter,omitempty"`
	CreatedAt     time.Time       `json:"created_at"`
	UpdatedAt     time.Time       `json:"updated_at"`
}

// Squad is the stored squad record. Members holds player ids in join order.
type Squad struct {
	Name      string    `json:"name"`
	Code      string    `json:"code"`
	Members   []string  `json:"members"`
	CreatedAt time.Time `json:"created_at"`
}

// Snapshot is the full persisted state.
type Snapshot struct {
	Version int                `json:"version"`
	Players map[string]*Player `json:"players"`
	Squads  map[string]*Squad  `json:"squads"`
}

const snapshotVersion = 1

func emptySnapshot() Snapshot {
	return Snapshot{
		Version: snapshotVersion,
		Players: map[string]*Player{},
		Squads:  map[string]*Squad{},
	}
}

func normalize(s *Snapshot) {
	if s.Version == 0 {
		s.Version = snapshotVersion
	}
	if s.Players == nil {
		s.Players = map[string]*Player{}
	}
	if s.Squads == nil {
		s.Squads = map[string]*Squad{}
	}
	for _, p := range s.Players {
		if p == nil {
			continue
		}
		if p.Awarded == nil {
			p.Awarded = map[string]bool{}
		}
	}
	for _, q := range s.Squads {
		if q == nil {
			continue
		}
		if q.Members == nil {
			q.Members = []string{}
		}
	}
}

// ---------------------------------------------------------------------------
// Public JSON shapes (contract §2.6 / §2.4).

// PlayerSquad is the compact squad reference embedded in PlayerSummary.
type PlayerSquad struct {
	Name string `json:"name"`
	Code string `json:"code"`
}

// PlayerSummary is returned everywhere a player is described.
type PlayerSummary struct {
	PlayerID         string       `json:"player_id"`
	Handle           string       `json:"handle"`
	PointsWeek       int          `json:"points_week"`
	PointsTotal      int          `json:"points_total"`
	LessonsCompleted []string     `json:"lessons_completed"`
	StretchesSolved  []string     `json:"stretches_solved"`
	ExplainsCorrect  []string     `json:"explains_correct"`
	Streak           int          `json:"streak"`
	Badges           []string     `json:"badges"`
	Squad            *PlayerSquad `json:"squad"`
	CreatedAt        string       `json:"created_at"`
}

// SquadMember is one member row in SquadSummary.
type SquadMember struct {
	Handle     string `json:"handle"`
	PointsWeek int    `json:"points_week"`
	IsYou      bool   `json:"is_you"`
}

// SquadSummary describes a squad with its members.
type SquadSummary struct {
	Name        string        `json:"name"`
	Code        string        `json:"code"`
	Members     []SquadMember `json:"members"`
	MemberCount int           `json:"member_count"`
	CreatedAt   string        `json:"created_at"`
}

// LeaderboardEntry is one ranked row.
type LeaderboardEntry struct {
	Rank             int    `json:"rank"`
	PlayerID         string `json:"player_id"`
	Handle           string `json:"handle"`
	Points           int    `json:"points"`
	LessonsCompleted int    `json:"lessons_completed"`
	StretchesSolved  int    `json:"stretches_solved"`
	Streak           int    `json:"streak"`
	IsYou            bool   `json:"is_you"`
}

// LeaderboardSquad describes the squad filter on a leaderboard response.
type LeaderboardSquad struct {
	Name    string `json:"name"`
	Code    string `json:"code"`
	Members int    `json:"members"`
}

// Leaderboard is the GET /api/leaderboard response body.
type Leaderboard struct {
	Scope       string             `json:"scope"`
	Week        string             `json:"week"`
	WeekStart   string             `json:"week_start"`
	ResetsAt    string             `json:"resets_at"`
	GeneratedAt string             `json:"generated_at"`
	Squad       *LeaderboardSquad  `json:"squad"`
	Entries     []LeaderboardEntry `json:"entries"`
}

// Event is a client-submitted points event.
type Event struct {
	EventID string
	Kind    string
	Ref     string
}

// EventResult is the result of awarding an event.
type EventResult struct {
	Awarded   int           `json:"awarded"`
	Duplicate bool          `json:"duplicate"`
	Player    PlayerSummary `json:"player"`
}

// ---------------------------------------------------------------------------
// Service

// Options configures a Service.
type Options struct {
	// Store persists snapshots. Nil selects a fresh MemoryStore.
	Store Store
	// Now is the clock (defaults to time.Now). Tests inject a fake clock.
	Now func() time.Time
}

// Service holds all social state behind one mutex and persists every mutation.
type Service struct {
	mu         sync.Mutex
	store      Store
	snap       Snapshot
	tokenIndex map[string]string // token hash -> player id
	// Now is the injectable clock. Set it before serving; it is read under mu.
	Now func() time.Time
}

// New loads the snapshot from the store and returns a ready Service.
func New(opts Options) (*Service, error) {
	store := opts.Store
	if store == nil {
		store = NewMemoryStore()
	}
	snap, err := store.Load()
	if err != nil {
		return nil, err
	}
	normalize(&snap)
	now := opts.Now
	if now == nil {
		now = time.Now
	}
	s := &Service{
		store:      store,
		snap:       snap,
		tokenIndex: map[string]string{},
		Now:        now,
	}
	for id, p := range snap.Players {
		if p != nil && p.TokenHash != "" {
			s.tokenIndex[p.TokenHash] = id
		}
	}
	return s, nil
}

func (s *Service) nowLocked() time.Time {
	t := s.Now().UTC()
	if t.IsZero() {
		t = time.Now().UTC()
	}
	return t.Truncate(time.Second)
}

func (s *Service) saveLocked() error {
	normalize(&s.snap)
	if err := s.store.Save(s.snap); err != nil {
		return fmt.Errorf("persist social state: %w", err)
	}
	return nil
}

// ---------------------------------------------------------------------------
// Time helpers (UTC, ISO week, Monday 00:00 UTC rollover)

func formatTime(t time.Time) string {
	return t.UTC().Truncate(time.Second).Format(time.RFC3339)
}

func dayString(t time.Time) string {
	return t.UTC().Format("2006-01-02")
}

// WeekStart returns Monday 00:00:00 UTC of the ISO week containing t.
func WeekStart(t time.Time) time.Time {
	t = t.UTC()
	offset := (int(t.Weekday()) + 6) % 7 // Monday = 0
	return time.Date(t.Year(), t.Month(), t.Day()-offset, 0, 0, 0, 0, time.UTC)
}

// WeekLabel returns the ISO week label like "2026-W51" for t in UTC.
func WeekLabel(t time.Time) string {
	y, w := t.UTC().ISOWeek()
	return fmt.Sprintf("%04d-W%02d", y, w)
}

// rollPlayerLocked resets a player's weekly points when the week changed.
// Lifetime totals, sets and awarded keys are kept.
func (s *Service) rollPlayerLocked(p *Player, week string) bool {
	if p.Week == week {
		return false
	}
	p.PointsWeek = 0
	p.Week = week
	return true
}

func (s *Service) rollAllLocked(week string) bool {
	dirty := false
	for _, p := range s.snap.Players {
		if p != nil && s.rollPlayerLocked(p, week) {
			dirty = true
		}
	}
	return dirty
}

// ---------------------------------------------------------------------------
// Handle / token helpers

// ValidateHandle trims and validates a handle per contract §2.1.
// It returns the trimmed display handle or ErrInvalidHandle.
func ValidateHandle(raw string) (string, error) {
	h := strings.TrimSpace(raw)
	n := utf8.RuneCountInString(h)
	if n < 3 || n > 20 {
		return "", ErrInvalidHandle
	}
	hasAlnum := false
	for _, r := range h {
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			hasAlnum = true
		case r == ' ' || r == '_' || r == '-':
			// allowed separators
		default:
			return "", ErrInvalidHandle
		}
	}
	if !hasAlnum {
		return "", ErrInvalidHandle
	}
	if reservedHandles[strings.ToLower(h)] {
		return "", ErrInvalidHandle
	}
	return h, nil
}

func (s *Service) handleTakenLocked(handle, exceptID string) bool {
	for id, p := range s.snap.Players {
		if p == nil || id == exceptID {
			continue
		}
		if strings.EqualFold(p.Handle, handle) {
			return true
		}
	}
	return false
}

func randomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func (s *Service) newPlayerIDLocked() (string, error) {
	for i := 0; i < 8; i++ {
		h, err := randomHex(6) // 12 hex chars: p_ab12cd34ef56
		if err != nil {
			return "", err
		}
		id := "p_" + h
		if _, exists := s.snap.Players[id]; !exists {
			return id, nil
		}
	}
	return "", errors.New("could not allocate player id")
}

func newSquadCode() (string, error) {
	// Rejection sampling keeps the distribution uniform (252 = 36*7).
	out := make([]byte, 0, SquadCodeLen)
	buf := make([]byte, 32)
	for len(out) < SquadCodeLen {
		if _, err := rand.Read(buf); err != nil {
			return "", err
		}
		for _, b := range buf {
			if int(b) >= 252 {
				continue
			}
			out = append(out, squadAlphabet[int(b)%len(squadAlphabet)])
			if len(out) == SquadCodeLen {
				break
			}
		}
	}
	return string(out), nil
}

func (s *Service) newSquadCodeLocked() (string, error) {
	for i := 0; i < 32; i++ {
		code, err := newSquadCode()
		if err != nil {
			return "", err
		}
		if _, exists := s.snap.Squads[code]; !exists {
			return code, nil
		}
	}
	return "", errors.New("could not allocate squad code")
}

// ---------------------------------------------------------------------------
// Summaries

func copyStrings(in []string) []string {
	out := make([]string, len(in))
	copy(out, in)
	return out
}

func containsString(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

func appendUnique(list []string, v string) []string {
	if containsString(list, v) {
		return list
	}
	return append(list, v)
}

// Badges computes the badge list from a player's real data.
func Badges(p *Player) []string {
	out := []string{}
	lesson := func(id string) bool { return containsString(p.Lessons, id) }
	if lesson("regression") {
		out = append(out, BadgeFirstLine)
	}
	if lesson("classification") {
		out = append(out, BadgeBoundaryBreaker)
	}
	if lesson("neuron") {
		out = append(out, BadgeNeuronWhisperer)
	}
	if lesson("training") {
		out = append(out, BadgeDownhill)
	}
	if lesson("next-token") {
		out = append(out, BadgeTokenTeller)
	}
	allLessons := true
	for _, id := range KnownLessons {
		if !lesson(id) {
			allLessons = false
			break
		}
	}
	if allLessons {
		out = append(out, BadgeSpineComplete)
	}
	if len(p.Stretches) >= 1 {
		out = append(out, BadgeStretchSolver)
	}
	allStretches := true
	for _, id := range KnownLessons {
		if !containsString(p.Stretches, id) {
			allStretches = false
			break
		}
	}
	if allStretches {
		out = append(out, BadgeStretchMaster)
	}
	if p.Streak >= 3 {
		out = append(out, BadgeStreak3)
	}
	if p.SquadStarter {
		out = append(out, BadgeSquadStarter)
	}
	return out
}

func (s *Service) summaryLocked(p *Player) PlayerSummary {
	var sq *PlayerSquad
	if p.SquadCode != "" {
		if q := s.snap.Squads[p.SquadCode]; q != nil {
			sq = &PlayerSquad{Name: q.Name, Code: q.Code}
		}
	}
	return PlayerSummary{
		PlayerID:         p.ID,
		Handle:           p.Handle,
		PointsWeek:       p.PointsWeek,
		PointsTotal:      p.PointsTotal,
		LessonsCompleted: copyStrings(p.Lessons),
		StretchesSolved:  copyStrings(p.Stretches),
		ExplainsCorrect:  copyStrings(p.Explains),
		Streak:           p.Streak,
		Badges:           Badges(p),
		Squad:            sq,
		CreatedAt:        formatTime(p.CreatedAt),
	}
}

// squadSummaryLocked builds a SquadSummary, rolling member weeks as needed.
func (s *Service) squadSummaryLocked(q *Squad, week, callerID string) (*SquadSummary, bool) {
	dirty := false
	members := make([]SquadMember, 0, len(q.Members))
	for _, id := range q.Members {
		p := s.snap.Players[id]
		if p == nil {
			continue
		}
		if s.rollPlayerLocked(p, week) {
			dirty = true
		}
		members = append(members, SquadMember{
			Handle:     p.Handle,
			PointsWeek: p.PointsWeek,
			IsYou:      id == callerID,
		})
	}
	sort.SliceStable(members, func(i, j int) bool {
		if members[i].PointsWeek != members[j].PointsWeek {
			return members[i].PointsWeek > members[j].PointsWeek
		}
		return strings.ToLower(members[i].Handle) < strings.ToLower(members[j].Handle)
	})
	return &SquadSummary{
		Name:        q.Name,
		Code:        q.Code,
		Members:     members,
		MemberCount: len(members),
		CreatedAt:   formatTime(q.CreatedAt),
	}, dirty
}

// ---------------------------------------------------------------------------
// Players

// CreatePlayer creates a profile and returns its summary, the one-time token
// and a nil squad.
func (s *Service) CreatePlayer(handle string) (PlayerSummary, string, *SquadSummary, error) {
	h, err := ValidateHandle(handle)
	if err != nil {
		return PlayerSummary{}, "", nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.nowLocked()
	if s.handleTakenLocked(h, "") {
		return PlayerSummary{}, "", nil, ErrHandleTaken
	}
	id, err := s.newPlayerIDLocked()
	if err != nil {
		return PlayerSummary{}, "", nil, err
	}
	token, err := randomHex(32) // 64 hex chars
	if err != nil {
		return PlayerSummary{}, "", nil, err
	}
	th := hashToken(token)
	p := &Player{
		ID:        id,
		Handle:    h,
		TokenHash: th,
		Week:      WeekLabel(now),
		Awarded:   map[string]bool{},
		CreatedAt: now,
		UpdatedAt: now,
	}
	s.snap.Players[id] = p
	s.tokenIndex[th] = id
	if err := s.saveLocked(); err != nil {
		delete(s.snap.Players, id)
		delete(s.tokenIndex, th)
		return PlayerSummary{}, "", nil, err
	}
	return s.summaryLocked(p), token, nil, nil
}

// Authenticate resolves a raw bearer token to a player id in constant time.
func (s *Service) Authenticate(token string) (string, error) {
	token = strings.TrimSpace(token)
	if token == "" {
		return "", ErrUnauthorized
	}
	h := hashToken(token)
	s.mu.Lock()
	defer s.mu.Unlock()
	id, ok := s.tokenIndex[h]
	if !ok {
		return "", ErrUnauthorized
	}
	p := s.snap.Players[id]
	if p == nil {
		return "", ErrUnauthorized
	}
	if subtle.ConstantTimeCompare([]byte(p.TokenHash), []byte(h)) != 1 {
		return "", ErrUnauthorized
	}
	return id, nil
}

// GetMe returns the caller's summary and full squad (or nil).
func (s *Service) GetMe(playerID string) (PlayerSummary, *SquadSummary, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return PlayerSummary{}, nil, ErrPlayerNotFound
	}
	now := s.nowLocked()
	week := WeekLabel(now)
	dirty := s.rollPlayerLocked(p, week)
	var sq *SquadSummary
	if p.SquadCode != "" {
		if q := s.snap.Squads[p.SquadCode]; q != nil {
			var d bool
			sq, d = s.squadSummaryLocked(q, week, playerID)
			dirty = dirty || d
		}
	}
	if dirty {
		if err := s.saveLocked(); err != nil {
			return PlayerSummary{}, nil, err
		}
	}
	return s.summaryLocked(p), sq, nil
}

// UpdateHandle renames the caller's profile.
func (s *Service) UpdateHandle(playerID, handle string) (PlayerSummary, *SquadSummary, error) {
	h, err := ValidateHandle(handle)
	if err != nil {
		return PlayerSummary{}, nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return PlayerSummary{}, nil, ErrPlayerNotFound
	}
	if s.handleTakenLocked(h, playerID) {
		return PlayerSummary{}, nil, ErrHandleTaken
	}
	now := s.nowLocked()
	week := WeekLabel(now)
	dirty := s.rollPlayerLocked(p, week)
	if p.Handle != h {
		p.Handle = h
		dirty = true
	}
	var sq *SquadSummary
	if p.SquadCode != "" {
		if q := s.snap.Squads[p.SquadCode]; q != nil {
			var d bool
			sq, d = s.squadSummaryLocked(q, week, playerID)
			dirty = dirty || d
		}
	}
	if dirty {
		if err := s.saveLocked(); err != nil {
			return PlayerSummary{}, nil, err
		}
	}
	return s.summaryLocked(p), sq, nil
}

// DeletePlayer removes the profile and leaves any squad.
func (s *Service) DeletePlayer(playerID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return ErrPlayerNotFound
	}
	s.leaveSquadLocked(p)
	delete(s.tokenIndex, p.TokenHash)
	delete(s.snap.Players, playerID)
	return s.saveLocked()
}

func (s *Service) leaveSquadLocked(p *Player) {
	code := p.SquadCode
	p.SquadCode = ""
	if code == "" {
		return
	}
	q := s.snap.Squads[code]
	if q == nil {
		return
	}
	kept := q.Members[:0]
	for _, id := range q.Members {
		if id != p.ID {
			kept = append(kept, id)
		}
	}
	q.Members = kept
	if len(q.Members) == 0 {
		delete(s.snap.Squads, code)
	}
}

// ---------------------------------------------------------------------------
// Events

// AwardEvent validates an event and awards its fixed points once.
func (s *Service) AwardEvent(playerID string, ev Event) (EventResult, error) {
	eventID := strings.TrimSpace(ev.EventID)
	if eventID == "" || len(eventID) > 100 {
		return EventResult{}, ErrInvalidEvent
	}
	for _, r := range eventID {
		if r < 0x20 || r == 0x7f {
			return EventResult{}, ErrInvalidEvent
		}
	}
	kind := strings.TrimSpace(ev.Kind)
	pts, ok := PointsAward(kind)
	if !ok {
		return EventResult{}, ErrInvalidEvent
	}
	ref := strings.TrimSpace(ev.Ref)
	if ref == "" || len(ref) > 64 {
		return EventResult{}, ErrInvalidEvent
	}
	isLessonKind := kind == KindLessonComplete || kind == KindStretchSolved || kind == KindExplainCorrect
	if isLessonKind && !containsString(KnownLessons, ref) {
		return EventResult{}, ErrInvalidEvent
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return EventResult{}, ErrPlayerNotFound
	}
	now := s.nowLocked()
	week := WeekLabel(now)
	dirty := s.rollPlayerLocked(p, week)

	activityDay := dayString(now)
	if kind == KindDailyActive {
		if !validDailyRef(ref, now) {
			return EventResult{}, ErrInvalidEvent
		}
		activityDay = ref
	}

	key := kind + "|" + ref
	if p.Awarded[key] {
		if dirty {
			if err := s.saveLocked(); err != nil {
				return EventResult{}, err
			}
		}
		return EventResult{Awarded: 0, Duplicate: true, Player: s.summaryLocked(p)}, nil
	}

	p.Awarded[key] = true
	p.PointsWeek += pts
	p.PointsTotal += pts
	switch kind {
	case KindLessonComplete:
		p.Lessons = appendUnique(p.Lessons, ref)
	case KindStretchSolved:
		p.Stretches = appendUnique(p.Stretches, ref)
	case KindExplainCorrect:
		p.Explains = appendUnique(p.Explains, ref)
	}
	updateStreak(p, activityDay)
	p.UpdatedAt = now
	if err := s.saveLocked(); err != nil {
		return EventResult{}, err
	}
	return EventResult{Awarded: pts, Duplicate: false, Player: s.summaryLocked(p)}, nil
}

func validDailyRef(ref string, now time.Time) bool {
	parsed, err := time.Parse("2006-01-02", ref)
	if err != nil || parsed.Format("2006-01-02") != ref {
		return false
	}
	today := dayString(now)
	yesterday := dayString(now.AddDate(0, 0, -1))
	return ref == today || ref == yesterday
}

func updateStreak(p *Player, activityDay string) {
	if activityDay == "" {
		return
	}
	if p.LastActiveDay == activityDay {
		return
	}
	if p.LastActiveDay == "" {
		p.Streak = 1
		p.LastActiveDay = activityDay
		return
	}
	if activityDay < p.LastActiveDay {
		return // out-of-order (e.g. yesterday's daily_active after today's)
	}
	prev, err1 := time.Parse("2006-01-02", p.LastActiveDay)
	cur, err2 := time.Parse("2006-01-02", activityDay)
	if err1 == nil && err2 == nil && cur.Sub(prev) == 24*time.Hour {
		p.Streak++
	} else {
		p.Streak = 1
	}
	p.LastActiveDay = activityDay
}

// ---------------------------------------------------------------------------
// Squads

// ValidateSquadName trims and validates a squad name (2..24 chars).
func ValidateSquadName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	n := utf8.RuneCountInString(name)
	if n < 2 || n > 24 {
		return "", ErrInvalidSquad
	}
	for _, r := range name {
		if unicode.IsControl(r) {
			return "", ErrInvalidSquad
		}
	}
	return name, nil
}

func normalizeSquadCode(raw string) string {
	return strings.ToUpper(strings.TrimSpace(raw))
}

func validSquadCode(code string) bool {
	if len(code) != SquadCodeLen {
		return false
	}
	for _, r := range code {
		if !(r >= 'A' && r <= 'Z') && !(r >= '0' && r <= '9') {
			return false
		}
	}
	return true
}

// CreateSquad creates a squad and joins the caller (leaving any old squad).
func (s *Service) CreateSquad(playerID, name string) (*SquadSummary, error) {
	n, err := ValidateSquadName(name)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return nil, ErrPlayerNotFound
	}
	now := s.nowLocked()
	week := WeekLabel(now)
	s.rollPlayerLocked(p, week)
	code, err := s.newSquadCodeLocked()
	if err != nil {
		return nil, err
	}
	s.leaveSquadLocked(p)
	q := &Squad{Name: n, Code: code, Members: []string{playerID}, CreatedAt: now}
	s.snap.Squads[code] = q
	p.SquadCode = code
	p.SquadStarter = true
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	sum, _ := s.squadSummaryLocked(q, week, playerID)
	return sum, nil
}

// JoinSquad joins a squad by code (case-insensitive), leaving any old squad.
func (s *Service) JoinSquad(playerID, code string) (*SquadSummary, error) {
	code = normalizeSquadCode(code)
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return nil, ErrPlayerNotFound
	}
	if !validSquadCode(code) {
		return nil, ErrSquadNotFound
	}
	q := s.snap.Squads[code]
	if q == nil {
		return nil, ErrSquadNotFound
	}
	now := s.nowLocked()
	week := WeekLabel(now)
	dirty := s.rollPlayerLocked(p, week)
	if p.SquadCode == code {
		sum, d := s.squadSummaryLocked(q, week, playerID)
		if dirty || d {
			if err := s.saveLocked(); err != nil {
				return nil, err
			}
		}
		return sum, nil
	}
	if len(q.Members) >= MaxSquadMembers {
		return nil, ErrSquadFull
	}
	s.leaveSquadLocked(p)
	q.Members = append(q.Members, playerID)
	p.SquadCode = code
	p.SquadStarter = true
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	sum, _ := s.squadSummaryLocked(q, week, playerID)
	return sum, nil
}

// LeaveSquad removes the caller from their squad (no-op when not in one).
func (s *Service) LeaveSquad(playerID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return ErrPlayerNotFound
	}
	if p.SquadCode == "" {
		return nil
	}
	s.leaveSquadLocked(p)
	return s.saveLocked()
}

// GetSquad returns the caller's squad summary, or nil when not in a squad.
func (s *Service) GetSquad(playerID string) (*SquadSummary, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return nil, ErrPlayerNotFound
	}
	if p.SquadCode == "" {
		return nil, nil
	}
	q := s.snap.Squads[p.SquadCode]
	if q == nil {
		return nil, nil
	}
	now := s.nowLocked()
	week := WeekLabel(now)
	dirty := s.rollPlayerLocked(p, week)
	sum, d := s.squadSummaryLocked(q, week, playerID)
	if dirty || d {
		if err := s.saveLocked(); err != nil {
			return nil, err
		}
	}
	return sum, nil
}

// ---------------------------------------------------------------------------
// Leaderboard

// Leaderboard builds the weekly ranking. scope is "global" or "squad".
// code is optional for squad scope; callerID is optional (marks is_you and
// supplies the caller's squad when code is empty).
func (s *Service) Leaderboard(scope, code, callerID string, limit int) (Leaderboard, error) {
	if scope == "" {
		scope = "global"
	}
	if scope != "global" && scope != "squad" {
		return Leaderboard{}, ErrInvalidScope
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 50 {
		limit = 50
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.nowLocked()
	week := WeekLabel(now)
	dirty := s.rollAllLocked(week)

	var candidates []*Player
	var lbSquad *LeaderboardSquad
	if scope == "squad" {
		var q *Squad
		if c := normalizeSquadCode(code); c != "" {
			if validSquadCode(c) {
				q = s.snap.Squads[c]
			}
			if q == nil {
				return Leaderboard{}, ErrSquadNotFound
			}
		} else {
			if callerID == "" {
				return Leaderboard{}, ErrSquadNotFound
			}
			p := s.snap.Players[callerID]
			if p == nil || p.SquadCode == "" {
				return Leaderboard{}, ErrSquadNotFound
			}
			q = s.snap.Squads[p.SquadCode]
			if q == nil {
				return Leaderboard{}, ErrSquadNotFound
			}
		}
		for _, id := range q.Members {
			if p := s.snap.Players[id]; p != nil {
				candidates = append(candidates, p)
			}
		}
		lbSquad = &LeaderboardSquad{Name: q.Name, Code: q.Code, Members: len(candidates)}
	} else {
		for _, p := range s.snap.Players {
			if p != nil {
				candidates = append(candidates, p)
			}
		}
	}

	sort.SliceStable(candidates, func(i, j int) bool {
		a, b := candidates[i], candidates[j]
		if a.PointsWeek != b.PointsWeek {
			return a.PointsWeek > b.PointsWeek
		}
		if len(a.Lessons) != len(b.Lessons) {
			return len(a.Lessons) > len(b.Lessons)
		}
		if len(a.Stretches) != len(b.Stretches) {
			return len(a.Stretches) > len(b.Stretches)
		}
		if !a.UpdatedAt.Equal(b.UpdatedAt) {
			return a.UpdatedAt.Before(b.UpdatedAt)
		}
		return a.ID < b.ID
	})

	if len(candidates) > limit {
		candidates = candidates[:limit]
	}
	entries := make([]LeaderboardEntry, 0, len(candidates))
	for i, p := range candidates {
		entries = append(entries, LeaderboardEntry{
			Rank:             i + 1,
			PlayerID:         p.ID,
			Handle:           p.Handle,
			Points:           p.PointsWeek,
			LessonsCompleted: len(p.Lessons),
			StretchesSolved:  len(p.Stretches),
			Streak:           p.Streak,
			IsYou:            callerID != "" && p.ID == callerID,
		})
	}
	ws := WeekStart(now)
	if dirty {
		if err := s.saveLocked(); err != nil {
			return Leaderboard{}, err
		}
	}
	return Leaderboard{
		Scope:       scope,
		Week:        week,
		WeekStart:   formatTime(ws),
		ResetsAt:    formatTime(ws.AddDate(0, 0, 7)),
		GeneratedAt: formatTime(now),
		Squad:       lbSquad,
		Entries:     entries,
	}, nil
}

// ---------------------------------------------------------------------------
// Share card data

// ShareCard returns the public summary for /share/{playerId}.
func (s *Service) ShareCard(playerID string) (PlayerSummary, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.snap.Players[playerID]
	if p == nil {
		return PlayerSummary{}, ErrPlayerNotFound
	}
	now := s.nowLocked()
	if s.rollPlayerLocked(p, WeekLabel(now)) {
		if err := s.saveLocked(); err != nil {
			return PlayerSummary{}, err
		}
	}
	return s.summaryLocked(p), nil
}

// Stats returns a small snapshot of state sizes for metrics/diagnostics.
func (s *Service) Stats() (players, squads int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.snap.Players), len(s.snap.Squads)
}
