package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/social"
)

// MaxSocialBodyBytes caps request bodies for social/multiplayer endpoints.
const MaxSocialBodyBytes = 16 << 10

// SocialMetrics counts social endpoint requests by route and status.
func SocialMetrics(m *obs.Metrics) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			sw := &statusWriter{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(sw, r)
			route := "social"
			if info := infoFrom(r.Context()); info != nil && info.Route != "" {
				route = info.Route
			}
			m.IncSocialRequest(route, sw.status)
		})
	}
}

func (s *Server) socialDisabled(w http.ResponseWriter, r *http.Request) bool {
	if !s.cfg.SocialEnabled {
		writeError(w, r, http.StatusServiceUnavailable, CodeSocialDisabled, "social features are disabled")
		return true
	}
	return false
}

// decodeSocialBody decodes a single JSON object; 16 KiB is enforced by the
// MaxBytes middleware, and oversized chunked bodies map to 413 here too.
func decodeSocialBody(r *http.Request, dst any) *badRequest {
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil {
		if isMaxBytesErr(err) {
			return &badRequest{http.StatusRequestEntityTooLarge, CodeTooLarge, fmt.Sprintf("body exceeds %d bytes", MaxSocialBodyBytes)}
		}
		return &badRequest{http.StatusBadRequest, CodeInvalidRequest, "body must be a JSON object: " + jsonErrMsg(err)}
	}
	if _, err := dec.Token(); err != io.EOF {
		if err != nil && isMaxBytesErr(err) {
			return &badRequest{http.StatusRequestEntityTooLarge, CodeTooLarge, fmt.Sprintf("body exceeds %d bytes", MaxSocialBodyBytes)}
		}
		return &badRequest{http.StatusBadRequest, CodeInvalidRequest, "body must contain a single JSON object"}
	}
	return nil
}

func (s *Server) writeSocialError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, social.ErrInvalidHandle):
		writeError(w, r, http.StatusBadRequest, CodeInvalidHandle, "handle must be 3-20 characters of letters, digits, space, _ or -, and not reserved")
	case errors.Is(err, social.ErrHandleTaken):
		writeError(w, r, http.StatusConflict, CodeHandleTaken, "that handle is already taken")
	case errors.Is(err, social.ErrUnauthorized), errors.Is(err, social.ErrPlayerNotFound):
		writeError(w, r, http.StatusUnauthorized, CodeUnauthorized, "invalid or missing token")
	case errors.Is(err, social.ErrInvalidEvent):
		writeError(w, r, http.StatusBadRequest, CodeInvalidEvent, "invalid event")
	case errors.Is(err, social.ErrInvalidSquad):
		writeError(w, r, http.StatusBadRequest, CodeInvalidRequest, "squad name must be 2-24 characters")
	case errors.Is(err, social.ErrInvalidScope):
		writeError(w, r, http.StatusBadRequest, CodeInvalidRequest, "scope must be global or squad")
	case errors.Is(err, social.ErrSquadNotFound):
		writeError(w, r, http.StatusNotFound, CodeSquadNotFound, "no squad with that code")
	case errors.Is(err, social.ErrSquadFull):
		writeError(w, r, http.StatusConflict, CodeSquadFull, "that squad is full")
	default:
		s.log.Error("social_error", "request_id", RequestIDFrom(r.Context()), "error", err.Error())
		writeError(w, r, http.StatusInternalServerError, CodeInternal, "internal error")
	}
}

// socialAuth resolves the required Bearer token to a player id.
func (s *Server) socialAuth(r *http.Request) (string, *badRequest) {
	h := strings.TrimSpace(r.Header.Get("Authorization"))
	const prefix = "bearer "
	if len(h) < len(prefix) || !strings.EqualFold(h[:len(prefix)], prefix) {
		return "", &badRequest{http.StatusUnauthorized, CodeUnauthorized, "Authorization: Bearer <token> required"}
	}
	token := strings.TrimSpace(h[len(prefix):])
	id, err := s.social.Authenticate(token)
	if err != nil {
		return "", &badRequest{http.StatusUnauthorized, CodeUnauthorized, "invalid token"}
	}
	return id, nil
}

// socialCallerID resolves an optional Bearer token; invalid tokens are ignored
// (public endpoints stay public).
func (s *Server) socialCallerID(r *http.Request) string {
	h := strings.TrimSpace(r.Header.Get("Authorization"))
	const prefix = "bearer "
	if len(h) < len(prefix) || !strings.EqualFold(h[:len(prefix)], prefix) {
		return ""
	}
	id, err := s.social.Authenticate(strings.TrimSpace(h[len(prefix):]))
	if err != nil {
		return ""
	}
	return id
}

// ---------------------------------------------------------------------------
// Players

type createPlayerReq struct {
	Handle string `json:"handle"`
}

type createPlayerResp struct {
	Player social.PlayerSummary `json:"player"`
	Token  string               `json:"token"`
	Squad  *social.SquadSummary `json:"squad"`
}

type meResp struct {
	Player social.PlayerSummary `json:"player"`
	Squad  *social.SquadSummary `json:"squad"`
}

func (s *Server) createPlayer(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	var req createPlayerReq
	if bad := decodeSocialBody(r, &req); bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	p, token, sq, err := s.social.CreatePlayer(req.Handle)
	if err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, createPlayerResp{Player: p, Token: token, Squad: sq})
}

func (s *Server) getMe(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	id, bad := s.socialAuth(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	p, sq, err := s.social.GetMe(id)
	if err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, meResp{Player: p, Squad: sq})
}

func (s *Server) patchMe(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	id, bad := s.socialAuth(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	var req createPlayerReq
	if bad := decodeSocialBody(r, &req); bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	p, sq, err := s.social.UpdateHandle(id, req.Handle)
	if err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, meResp{Player: p, Squad: sq})
}

func (s *Server) deleteMe(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	id, bad := s.socialAuth(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	if err := s.social.DeletePlayer(id); err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------------------------------------------------------------------------
// Events

type eventReq struct {
	EventID string `json:"event_id"`
	Kind    string `json:"kind"`
	Ref     string `json:"ref"`
}

func (s *Server) postEvent(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	id, bad := s.socialAuth(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	var req eventReq
	if bad := decodeSocialBody(r, &req); bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	res, err := s.social.AwardEvent(id, social.Event{EventID: req.EventID, Kind: req.Kind, Ref: req.Ref})
	if err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// ---------------------------------------------------------------------------
// Squads

type squadNameReq struct {
	Name string `json:"name"`
}

type squadCodeReq struct {
	Code string `json:"code"`
}

type squadResp struct {
	Squad *social.SquadSummary `json:"squad"`
}

func (s *Server) createSquad(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	id, bad := s.socialAuth(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	var req squadNameReq
	if bad := decodeSocialBody(r, &req); bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	sq, err := s.social.CreateSquad(id, req.Name)
	if err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, squadResp{Squad: sq})
}

func (s *Server) joinSquad(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	id, bad := s.socialAuth(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	var req squadCodeReq
	if bad := decodeSocialBody(r, &req); bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	sq, err := s.social.JoinSquad(id, req.Code)
	if err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, squadResp{Squad: sq})
}

func (s *Server) leaveSquad(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	id, bad := s.socialAuth(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	if err := s.social.LeaveSquad(id); err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, squadResp{Squad: nil})
}

func (s *Server) getMySquad(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	id, bad := s.socialAuth(r)
	if bad != nil {
		writeError(w, r, bad.status, bad.code, bad.msg)
		return
	}
	sq, err := s.social.GetSquad(id)
	if err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, squadResp{Squad: sq})
}

// ---------------------------------------------------------------------------
// Leaderboard

func (s *Server) leaderboard(w http.ResponseWriter, r *http.Request) {
	if s.socialDisabled(w, r) {
		return
	}
	q := r.URL.Query()
	scope := strings.ToLower(strings.TrimSpace(q.Get("scope")))
	if scope == "" {
		scope = "global"
	}
	if scope != "global" && scope != "squad" {
		writeError(w, r, http.StatusBadRequest, CodeInvalidRequest, "scope must be global or squad")
		return
	}
	limit := 50
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			writeError(w, r, http.StatusBadRequest, CodeInvalidRequest, "limit must be an integer 1..50")
			return
		}
		if n < 1 {
			n = 1
		}
		if n > 50 {
			n = 50
		}
		limit = n
	}
	lb, err := s.social.Leaderboard(scope, q.Get("code"), s.socialCallerID(r), limit)
	if err != nil {
		s.writeSocialError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, lb)
}

// ---------------------------------------------------------------------------
// Share card (server-rendered HTML)

var shareBadgeLabels = map[string]string{
	social.BadgeFirstLine:       "First Line",
	social.BadgeBoundaryBreaker: "Boundary Breaker",
	social.BadgeNeuronWhisperer: "Neuron Whisperer",
	social.BadgeDownhill:        "Downhill",
	social.BadgeTokenTeller:     "Token Teller",
	social.BadgeSpineComplete:   "Journey Complete",
	social.BadgeStretchSolver:   "Stretch Solver",
	social.BadgeStretchMaster:   "Stretch Master",
	social.BadgeStreak3:         "3-Day Streak",
	social.BadgeSquadStarter:    "Squad Starter",
}

type sharePage struct {
	Title       string
	Description string
	URL         string
	Handle      string
	Lessons     int
	Total       int
	PointsWeek  int
	PointsTotal int
	Streak      int
	Badges      []string
	Tagline     string
}

// shareTagline sums up the curriculum (four tracks: classical ML, deep learning,
// language and vision) for the share card body and its og:description.
const shareTagline = "Learn AI by doing, from a line of best fit to generated text and images."

const shareTemplateHTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{.Title}}</title>
<meta name="description" content="{{.Description}}">
<link rel="canonical" href="{{.URL}}">
<meta property="og:title" content="{{.Title}}">
<meta property="og:description" content="{{.Description}}">
<meta property="og:url" content="{{.URL}}">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="TeamAGI">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="{{.Title}}">
<meta name="twitter:description" content="{{.Description}}">
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    padding: 24px; background: #0b1020;
    background-image: radial-gradient(circle at 20% 0%, #1c2a55 0%, #0b1020 55%);
    color: #e8ecf8; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }
  .card {
    width: 100%; max-width: 560px; padding: 32px; border-radius: 20px;
    background: #121a33; border: 1px solid #253261;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45);
  }
  .eyebrow { margin: 0 0 8px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: #8fa3d8; }
  h1 { margin: 0 0 12px; font-size: 34px; line-height: 1.15; overflow-wrap: anywhere; }
  .stats { margin: 0 0 18px; font-size: 16px; color: #c3cdea; }
  .stats strong { color: #ffffff; }
  .streak { margin: 0 0 18px; font-size: 14px; color: #9fe3b0; }
  .badges { list-style: none; display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 24px; padding: 0; }
  .badge {
    padding: 6px 12px; border-radius: 999px; font-size: 13px; font-weight: 600;
    background: #1d2b57; color: #b9c8f5; border: 1px solid #33488a;
  }
  .badge.muted { background: transparent; color: #7f8cb5; border-style: dashed; font-weight: 400; }
  .cta {
    display: inline-block; padding: 12px 20px; border-radius: 12px; font-weight: 700;
    text-decoration: none; background: #4f7cff; color: #ffffff;
  }
  .cta:hover { background: #3f6aeb; }
  .foot { margin: 14px 0 0; font-size: 12px; color: #7f8cb5; }
</style>
</head>
<body>
<main class="card">
  <p class="eyebrow">TeamAGI · Weekly progress</p>
  <h1>{{.Handle}}</h1>
  <p class="stats"><strong>{{.PointsWeek}}</strong> points this week · {{.Lessons}}/{{.Total}} lessons</p>
  <p class="streak">{{.Streak}}-day streak · {{.PointsTotal}} lifetime points</p>
  <ul class="badges">
    {{- range .Badges}}<li class="badge">{{.}}</li>{{else}}<li class="badge muted">No badges yet</li>{{end -}}
  </ul>
  <a class="cta" href="/">Learn AI by doing on TeamAGI</a>
  <p class="foot">{{.Tagline}}</p>
</main>
</body>
</html>
`

var shareTmpl = template.Must(template.New("share").Parse(shareTemplateHTML))

const shareNotFoundHTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Player not found · TeamAGI</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: #0b1020; color: #e8ecf8; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  main { text-align: center; padding: 24px; }
  a { color: #7ea0ff; }
</style>
</head>
<body>
<main>
  <h1>Player not found</h1>
  <p>This TeamAGI share card does not exist.</p>
  <p><a href="/">Go to TeamAGI</a></p>
</main>
</body>
</html>
`

// renderShareHTML renders the public share card. All player text goes through
// html/template auto-escaping (text and attribute context).
func renderShareHTML(p social.PlayerSummary, baseURL string) string {
	base := strings.TrimRight(baseURL, "/")
	lessons := len(p.LessonsCompleted)
	page := sharePage{
		Title: p.Handle + " on TeamAGI",
		Description: fmt.Sprintf("%d/%d lessons · %d points this week. %s",
			lessons, social.TotalLessons, p.PointsWeek, shareTagline),
		URL:         base + "/share/" + url.PathEscape(p.PlayerID),
		Handle:      p.Handle,
		Lessons:     lessons,
		Total:       social.TotalLessons,
		PointsWeek:  p.PointsWeek,
		PointsTotal: p.PointsTotal,
		Streak:      p.Streak,
		Tagline:     shareTagline,
	}
	for _, id := range p.Badges {
		if label, ok := shareBadgeLabels[id]; ok {
			page.Badges = append(page.Badges, label)
		} else {
			page.Badges = append(page.Badges, id)
		}
	}
	var b bytes.Buffer
	if err := shareTmpl.Execute(&b, page); err != nil {
		return shareNotFoundHTML
	}
	return b.String()
}

func (s *Server) writeShareNotFound(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusNotFound)
	_, _ = io.WriteString(w, shareNotFoundHTML)
}

func (s *Server) shareNotFound(w http.ResponseWriter, _ *http.Request) {
	s.writeShareNotFound(w)
}

func (s *Server) shareCard(w http.ResponseWriter, r *http.Request) {
	if !s.cfg.SocialEnabled {
		s.writeShareNotFound(w)
		return
	}
	id := r.PathValue("playerId")
	if id == "" || len(id) > 64 {
		s.writeShareNotFound(w)
		return
	}
	p, err := s.social.ShareCard(id)
	if err != nil {
		if errors.Is(err, social.ErrPlayerNotFound) {
			s.writeShareNotFound(w)
			return
		}
		s.log.Error("share_error", "request_id", RequestIDFrom(r.Context()), "error", err.Error())
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	body := renderShareHTML(p, s.cfg.PublicBaseURL)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	_, _ = io.WriteString(w, body)
}
