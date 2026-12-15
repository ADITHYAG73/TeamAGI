package cache

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sort"
	"strings"
	"unicode"
)

// KeyInput is everything that determines a feedback response. Provider and
// model are deliberately excluded (provenance lives in the cached value).
type KeyInput struct {
	PromptVersion        string
	LessonID             string
	StepID               string
	AnswerKind           string
	AnswerText           string
	RecentMisconceptions []string
	Mastery              map[string]float64
	AttemptNumber        int
	HintUsed             bool
}

// canonical is serialised with a fixed field order; json.Marshal sorts map keys.
type canonical struct {
	PromptVersion string `json:"prompt_version"`
	LessonID      string `json:"lesson_id"`
	StepID        string `json:"step_id"`
	AnswerKind    string `json:"answer_kind"`
	AnswerNorm    string `json:"answer_norm"`
	ContextDigest string `json:"context_digest"`
}

// Key returns "fb_" + first 24 hex chars of sha256(canonicalJSON(...)).
func Key(in KeyInput) string {
	b, _ := json.Marshal(canonical{
		PromptVersion: in.PromptVersion,
		LessonID:      in.LessonID,
		StepID:        in.StepID,
		AnswerKind:    in.AnswerKind,
		AnswerNorm:    NormalizeAnswer(in.AnswerText),
		ContextDigest: ContextDigest(in.RecentMisconceptions, in.Mastery, in.AttemptNumber, in.HintUsed),
	})
	sum := sha256.Sum256(b)
	return "fb_" + hex.EncodeToString(sum[:])[:24]
}

// ContextDigest summarises the learner context coarsely so near-identical
// contexts share cache entries: top-3 tags (sorted), bucketed mastery,
// attempt bucket (1, 2, 3+), hint flag.
func ContextDigest(tags []string, mastery map[string]float64, attempt int, hint bool) string {
	top := append([]string(nil), tags...)
	if len(top) > 3 {
		top = top[:3]
	}
	sort.Strings(top)
	buckets := map[string]string{}
	for k, v := range mastery {
		buckets[k] = MasteryBand(v)
	}
	a := attempt
	if a < 1 {
		a = 1
	}
	if a > 3 {
		a = 3
	}
	b, _ := json.Marshal(struct {
		Tags    []string          `json:"t"`
		Mastery map[string]string `json:"m"`
		Attempt int               `json:"a"`
		Hint    bool              `json:"h"`
	}{top, buckets, a, hint})
	return string(b)
}

// MasteryBand buckets a 0..1 mastery score into the product's three bands.
func MasteryBand(v float64) string {
	switch {
	case v < 0.5:
		return "shaky"
	case v < 0.8:
		return "getting_it"
	default:
		return "solid"
	}
}

var punctFold = strings.NewReplacer(
	"‘", "'", "’", "'", "“", `"`, "”", `"`,
	"–", "-", "—", "-", "…", "...", " ", " ",
)

// NormalizeAnswer lowercases, folds typographic punctuation, trims and
// collapses whitespace. (Full NFKC needs golang.org/x/text, which this module
// deliberately does not depend on; the fold covers what phone keyboards emit.)
func NormalizeAnswer(s string) string {
	s = punctFold.Replace(s)
	s = strings.ToLower(s)
	var b strings.Builder
	space := false
	for _, r := range s {
		if unicode.IsSpace(r) {
			space = true
			continue
		}
		if space && b.Len() > 0 {
			b.WriteByte(' ')
		}
		space = false
		b.WriteRune(r)
	}
	return b.String()
}
