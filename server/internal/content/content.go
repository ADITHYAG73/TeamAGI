// Package content embeds the lesson manifest (step ids, prompts, rubrics,
// misconception taxonomies, authored fallbacks) and the feedback cache seed.
//
// The server builds every model prompt from this manifest only, so the public
// /api/feedback endpoint cannot be used as a general-purpose LLM proxy.
package content

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
)

//go:embed manifest.json
var manifestJSON []byte

//go:embed cache_seed.json
var cacheSeedJSON []byte

// CacheSeedJSON returns the raw embedded cache seed file.
func CacheSeedJSON() []byte { return cacheSeedJSON }

// TagOther is the catch-all misconception tag always allowed for a step.
const TagOther = "other"

// MaxFeedbackWords is the hard limit on feedback_text length.
const MaxFeedbackWords = 55

// Verdict values (closed enum).
const (
	VerdictCorrect   = "correct"
	VerdictPartial   = "partially_correct"
	VerdictIncorrect = "incorrect"
	VerdictUnclear   = "unclear"
)

// Next-step actions (closed enum).
const (
	ActionContinue  = "continue"
	ActionRetry     = "retry"
	ActionRemediate = "remediate"
	ActionChallenge = "challenge"
)

// Verdicts lists the verdict enum.
var Verdicts = []string{VerdictCorrect, VerdictPartial, VerdictIncorrect, VerdictUnclear}

// Actions lists the next_step.action enum.
var Actions = []string{ActionContinue, ActionRetry, ActionRemediate, ActionChallenge}

// IsVerdict reports whether v is a valid verdict.
func IsVerdict(v string) bool { return contains(Verdicts, v) }

// IsAction reports whether a is a valid next_step action.
func IsAction(a string) bool { return contains(Actions, a) }

// Manifest is the parsed content manifest.
type Manifest struct {
	ContentVersion string   `json:"content_version"`
	PromptVersion  string   `json:"prompt_version"`
	Dataset        Dataset  `json:"dataset"`
	Lessons        []Lesson `json:"lessons"`
	steps          map[string]*Step
	order          []string // all non-repair steps in spine order
	allTags        map[string]bool
}

// Dataset is the shared lemonade-10 table.
type Dataset struct {
	ID      string   `json:"id"`
	Columns []string `json:"columns"`
	Rows    [][]any  `json:"rows"`
	Notes   string   `json:"notes"`
}

// Lesson is one of the five spine lessons.
type Lesson struct {
	ID                string   `json:"id"`
	Title             string   `json:"title"`
	Concept           string   `json:"concept"`
	MisconceptionTags []string `json:"misconception_tags"`
	Steps             []Step   `json:"steps"`
}

// Step is one lesson step. Only kind=explain steps carry an Explain spec and
// can be sent to /api/feedback.
type Step struct {
	ID       string       `json:"id"`
	Kind     string       `json:"kind"` // hook | explore | check | explain | repair
	Concepts []string     `json:"concepts"`
	Explain  *ExplainSpec `json:"explain,omitempty"`
	LessonID string       `json:"-"`
}

// ExplainSpec is everything needed to grade an Explain answer.
type ExplainSpec struct {
	Question           string          `json:"question"`
	Concept            string          `json:"concept"`
	ReferenceAnswer    string          `json:"reference_answer"`
	RequiredComponents []Component     `json:"required_components"`
	Rubric             Rubric          `json:"rubric"`
	Misconceptions     []Misconception `json:"misconceptions"`
	CorrectFallback    string          `json:"correct_fallback"`
	GenericFallback    string          `json:"generic_fallback"`
}

// Component is one required part of a full answer, detected by keyword rules.
type Component struct {
	ID          string           `json:"id"`
	Description string           `json:"description"`
	Nudge       string           `json:"nudge"`
	Patterns    []string         `json:"patterns"`
	Res         []*regexp.Regexp `json:"-"`
}

// Rubric holds grading criteria and boundary rulings for the prompt.
type Rubric struct {
	Criteria        []string `json:"criteria"`
	BoundaryRulings []string `json:"boundary_rulings"`
}

// Misconception is one entry of a step's closed taxonomy.
type Misconception struct {
	Tag             string           `json:"tag"`
	Label           string           `json:"label"`
	Description     string           `json:"description"`
	Verdict         string           `json:"verdict"`
	RemediationStep string           `json:"remediation_step"`
	Patterns        []string         `json:"patterns"`
	Fallback        string           `json:"fallback"`
	Res             []*regexp.Regexp `json:"-"`
}

var tagRe = regexp.MustCompile(`^[A-Z][A-Z0-9_]{1,63}$`)

// Load parses and validates the embedded manifest.
func Load() (*Manifest, error) { return Parse(manifestJSON) }

// MustLoad is Load that panics; used by tests and main after validation.
func MustLoad() *Manifest {
	m, err := Load()
	if err != nil {
		panic(err)
	}
	return m
}

// Parse parses and validates a manifest document.
func Parse(data []byte) (*Manifest, error) {
	var m Manifest
	if err := json.Unmarshal(data, &m); err != nil {
		return nil, fmt.Errorf("content: parse manifest: %w", err)
	}
	if err := m.index(); err != nil {
		return nil, err
	}
	return &m, nil
}

func (m *Manifest) index() error {
	var errs []error
	bad := func(f string, a ...any) { errs = append(errs, fmt.Errorf("content: "+f, a...)) }
	if m.ContentVersion == "" || m.PromptVersion == "" {
		bad("content_version and prompt_version are required")
	}
	m.steps = map[string]*Step{}
	m.allTags = map[string]bool{}
	for li := range m.Lessons {
		l := &m.Lessons[li]
		if l.ID == "" {
			bad("lesson %d has no id", li)
		}
		for _, t := range l.MisconceptionTags {
			if !tagRe.MatchString(t) {
				bad("lesson %s: bad tag %q", l.ID, t)
			}
			m.allTags[t] = true
		}
		for si := range l.Steps {
			s := &l.Steps[si]
			s.LessonID = l.ID
			if !strings.HasPrefix(s.ID, l.ID+".") {
				bad("step %q must be prefixed with lesson id %q", s.ID, l.ID)
			}
			if _, dup := m.steps[s.ID]; dup {
				bad("duplicate step id %q", s.ID)
			}
			m.steps[s.ID] = s
			if s.Kind != "repair" {
				m.order = append(m.order, s.ID)
			}
			if (s.Kind == "explain") != (s.Explain != nil) {
				bad("step %q: kind explain must carry an explain spec (and only it)", s.ID)
			}
		}
	}
	for _, s := range m.steps {
		if s.Explain == nil {
			continue
		}
		e := s.Explain
		if e.Question == "" || e.ReferenceAnswer == "" || e.GenericFallback == "" || e.CorrectFallback == "" {
			bad("step %q: question, reference_answer, correct_fallback, generic_fallback required", s.ID)
		}
		for _, fb := range []string{e.GenericFallback, e.CorrectFallback} {
			if WordCount(fb) > MaxFeedbackWords {
				bad("step %q: fallback over %d words", s.ID, MaxFeedbackWords)
			}
		}
		for ci := range e.RequiredComponents {
			c := &e.RequiredComponents[ci]
			res, err := compileAll(c.Patterns)
			if err != nil {
				bad("step %q component %q: %v", s.ID, c.ID, err)
			}
			c.Res = res
		}
		lessonTags := map[string]bool{}
		for _, t := range m.lesson(s.LessonID).MisconceptionTags {
			lessonTags[t] = true
		}
		for mi := range e.Misconceptions {
			mc := &e.Misconceptions[mi]
			if !lessonTags[mc.Tag] {
				bad("step %q: tag %q not in lesson taxonomy", s.ID, mc.Tag)
			}
			if !IsVerdict(mc.Verdict) {
				bad("step %q tag %q: bad verdict %q", s.ID, mc.Tag, mc.Verdict)
			}
			// m.steps is complete here: all lessons were indexed in the first loop.
			if mc.RemediationStep != "" && m.steps[mc.RemediationStep] == nil {
				bad("step %q tag %q: unknown remediation_step %q", s.ID, mc.Tag, mc.RemediationStep)
			}
			if mc.Fallback == "" || WordCount(mc.Fallback) > MaxFeedbackWords {
				bad("step %q tag %q: fallback missing or over %d words", s.ID, mc.Tag, MaxFeedbackWords)
			}
			res, err := compileAll(mc.Patterns)
			if err != nil {
				bad("step %q tag %q: %v", s.ID, mc.Tag, err)
			}
			mc.Res = res
		}
	}
	return errors.Join(errs...)
}

func compileAll(patterns []string) ([]*regexp.Regexp, error) {
	out := make([]*regexp.Regexp, 0, len(patterns))
	for _, p := range patterns {
		re, err := regexp.Compile("(?i)" + p)
		if err != nil {
			return nil, fmt.Errorf("bad pattern %q: %w", p, err)
		}
		out = append(out, re)
	}
	return out, nil
}

func (m *Manifest) lesson(id string) *Lesson {
	for i := range m.Lessons {
		if m.Lessons[i].ID == id {
			return &m.Lessons[i]
		}
	}
	return &Lesson{}
}

// Lesson returns the lesson by id.
func (m *Manifest) Lesson(id string) (*Lesson, bool) {
	for i := range m.Lessons {
		if m.Lessons[i].ID == id {
			return &m.Lessons[i], true
		}
	}
	return nil, false
}

// Step returns the step by id.
func (m *Manifest) Step(id string) (*Step, bool) {
	s, ok := m.steps[id]
	return s, ok
}

// HasStep reports whether id is a step in the lesson graph.
func (m *Manifest) HasStep(id string) bool {
	_, ok := m.steps[id]
	return ok
}

// IsKnownTag reports whether tag belongs to any lesson's taxonomy.
func (m *Manifest) IsKnownTag(tag string) bool { return m.allTags[tag] }

// NextStepAfter returns the step that follows id on the spine ("" at the end).
// For an explain/check step that is the next lesson's hook.
func (m *Manifest) NextStepAfter(id string) string {
	for i, s := range m.order {
		if s == id && i+1 < len(m.order) {
			return m.order[i+1]
		}
	}
	return ""
}

// ExplainStepIDs lists all steps that accept /api/feedback.
func (m *Manifest) ExplainStepIDs() []string {
	var out []string
	for id, s := range m.steps {
		if s.Explain != nil {
			out = append(out, id)
		}
	}
	sort.Strings(out)
	return out
}

// Taxonomy returns the allowed tags for an explain step (its misconceptions
// plus "other").
func (s *Step) Taxonomy() []string {
	if s.Explain == nil {
		return []string{TagOther}
	}
	out := make([]string, 0, len(s.Explain.Misconceptions)+1)
	for _, mc := range s.Explain.Misconceptions {
		out = append(out, mc.Tag)
	}
	return append(out, TagOther)
}

// Misconception looks up a tag in the step's taxonomy.
func (s *Step) Misconception(tag string) (*Misconception, bool) {
	if s.Explain == nil {
		return nil, false
	}
	for i := range s.Explain.Misconceptions {
		if s.Explain.Misconceptions[i].Tag == tag {
			return &s.Explain.Misconceptions[i], true
		}
	}
	return nil, false
}

// WordCount counts words the way the 55-word limit is enforced: whitespace
// separated tokens that contain at least one letter or digit.
func WordCount(s string) int {
	n := 0
	for _, f := range strings.Fields(s) {
		if hasAlnum(f) {
			n++
		}
	}
	return n
}

func hasAlnum(s string) bool {
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r > 127 && isLetterish(r) {
			return true
		}
	}
	return false
}

func isLetterish(r rune) bool {
	// Non-ASCII letters/digits count; common punctuation (dashes, quotes) does not.
	switch r {
	case '—', '–', '“', '”', '‘', '’', '…', '°':
		return false
	}
	return true
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}
