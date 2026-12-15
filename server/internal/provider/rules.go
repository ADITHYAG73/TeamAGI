package provider

import (
	"strings"

	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
)

// Analysis is the deterministic, keyword-rule reading of an answer.
type Analysis struct {
	Verdict       string
	Misconception *content.Misconception // first matching tag in manifest order
	Evidence      string                 // learner's own words that triggered the tag
	Matched       []*content.Component
	Missing       []*content.Component
}

// Analyze applies the step's rubric rules to the learner's answer.
func Analyze(step *content.Step, text string) Analysis {
	var a Analysis
	e := step.Explain
	if e == nil {
		a.Verdict = content.VerdictUnclear
		return a
	}
	for i := range e.Misconceptions {
		mc := &e.Misconceptions[i]
		for _, re := range mc.Res {
			if loc := re.FindStringIndex(text); loc != nil {
				a.Misconception = mc
				a.Evidence = quoteAround(text, loc[0], loc[1])
				break
			}
		}
		if a.Misconception != nil {
			break
		}
	}
	for i := range e.RequiredComponents {
		c := &e.RequiredComponents[i]
		hit := false
		for _, re := range c.Res {
			if re.MatchString(text) {
				hit = true
				break
			}
		}
		if hit {
			a.Matched = append(a.Matched, c)
		} else {
			a.Missing = append(a.Missing, c)
		}
	}
	switch {
	case a.Misconception != nil:
		a.Verdict = a.Misconception.Verdict
	case content.WordCount(text) < 3:
		a.Verdict = content.VerdictUnclear
	case len(a.Missing) == 0:
		a.Verdict = content.VerdictCorrect
	case len(a.Matched) > 0:
		a.Verdict = content.VerdictPartial
	default:
		a.Verdict = content.VerdictIncorrect
	}
	return a
}

// NextStepFor derives the deterministic next step for a verdict/tag.
func NextStepFor(m *content.Manifest, step *content.Step, verdict string, mc *content.Misconception) NextStep {
	switch {
	case mc != nil && mc.RemediationStep != "":
		return NextStep{Action: content.ActionRemediate, StepID: strPtr(mc.RemediationStep), Reason: mc.Label}
	case verdict == content.VerdictCorrect:
		return NextStep{Action: content.ActionContinue, StepID: strPtr(m.NextStepAfter(step.ID)), Reason: "Ready for the next idea"}
	default:
		return NextStep{Action: content.ActionRetry, StepID: strPtr(step.ID), Reason: "Add the missing piece and try again"}
	}
}

// quoteAround returns the learner's words around [start,end), at most 8 words.
func quoteAround(text string, start, end int) string {
	q := strings.TrimSpace(text[start:end])
	return limitWords(strings.Trim(q, " ,.;:!?"), 8)
}

// leadingQuote returns the first <= 8 words of the answer.
func leadingQuote(text string) string {
	return strings.TrimRight(limitWords(strings.TrimSpace(text), 8), " ,.;:!?")
}

func limitWords(s string, n int) string {
	f := strings.Fields(s)
	if len(f) <= n {
		return strings.Join(f, " ")
	}
	return strings.Join(f[:n], " ")
}

// EnforceWordLimit keeps text within max words. It prefers cutting at a
// sentence boundary; if even the first sentence is too long it cuts words and
// appends an ellipsis. truncated reports whether anything was removed.
func EnforceWordLimit(text string, max int) (out string, truncated bool) {
	text = strings.TrimSpace(text)
	if content.WordCount(text) <= max {
		return text, false
	}
	var kept []string
	count := 0
	for _, s := range splitSentences(text) {
		n := content.WordCount(s)
		if count+n > max {
			break
		}
		kept = append(kept, s)
		count += n
	}
	if len(kept) > 0 {
		return strings.Join(kept, " "), true
	}
	f := strings.Fields(text)
	var b []string
	count = 0
	for _, w := range f {
		if content.WordCount(w) > 0 {
			if count == max {
				break
			}
			count++
		}
		b = append(b, w)
	}
	return strings.TrimRight(strings.Join(b, " "), " ,;:—-") + "…", true
}

func splitSentences(s string) []string {
	var out []string
	start := 0
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c == '.' || c == '!' || c == '?') && (i+1 == len(s) || s[i+1] == ' ') {
			if seg := strings.TrimSpace(s[start : i+1]); seg != "" {
				out = append(out, seg)
			}
			start = i + 1
		}
	}
	if seg := strings.TrimSpace(s[start:]); seg != "" {
		out = append(out, seg)
	}
	return out
}
