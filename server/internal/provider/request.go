package provider

import (
	"math"
	"strings"

	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
)

// MaxRecentMisconceptions is how many recent tags are used (prompt + cache key).
const MaxRecentMisconceptions = 3

// NormalizeContext canonicalises a learner context so that the prompt and the
// cache key see the same values: known tags only, de-duplicated, at most 3;
// mastery clamped to 0..1; attempt_number at least 1.
func NormalizeContext(lc LearnerContext, m *content.Manifest) LearnerContext {
	out := LearnerContext{HintUsed: lc.HintUsed, AttemptNumber: lc.AttemptNumber}
	if out.AttemptNumber < 1 {
		out.AttemptNumber = 1
	}
	seen := map[string]bool{}
	for _, t := range lc.RecentMisconceptions {
		t = strings.ToUpper(strings.TrimSpace(t))
		if t == "" || seen[t] || !m.IsKnownTag(t) {
			continue
		}
		seen[t] = true
		out.RecentMisconceptions = append(out.RecentMisconceptions, t)
		if len(out.RecentMisconceptions) == MaxRecentMisconceptions {
			break
		}
	}
	if len(lc.Mastery) > 0 {
		out.Mastery = make(map[string]float64, len(lc.Mastery))
		for k, v := range lc.Mastery {
			if math.IsNaN(v) {
				v = 0
			}
			out.Mastery[k] = math.Max(0, math.Min(1, v))
		}
	}
	return out
}
