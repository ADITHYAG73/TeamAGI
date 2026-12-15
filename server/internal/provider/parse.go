package provider

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"

	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
)

// rawOutput mirrors the JSON object the model is asked to produce. Loose
// types so a slightly-off model reply can still be coerced.
type rawOutput struct {
	Verdict               string          `json:"verdict"`
	FeedbackText          string          `json:"feedback_text"`
	DetectedMisconception json.RawMessage `json:"detected_misconception"`
	NextStep              *struct {
		Action string          `json:"action"`
		StepID json.RawMessage `json:"step_id"`
		Reason string          `json:"reason"`
	} `json:"next_step"`
	Confidence json.RawMessage `json:"confidence"`
}

var (
	thinkRe = regexp.MustCompile(`(?is)<think>.*?</think>`)
	fenceRe = regexp.MustCompile("(?s)```(?:json|JSON)?\\s*(.*?)```")
)

// ExtractJSONObject strips reasoning blocks and markdown fences and returns
// the first balanced top-level JSON object in s.
func ExtractJSONObject(s string) (string, error) {
	s = thinkRe.ReplaceAllString(s, "")
	if m := fenceRe.FindStringSubmatch(s); m != nil && strings.Contains(m[1], "{") {
		s = m[1]
	}
	start := strings.IndexByte(s, '{')
	if start < 0 {
		return "", errors.New("no JSON object found")
	}
	depth, inStr, esc := 0, false, false
	for i := start; i < len(s); i++ {
		c := s[i]
		if inStr {
			switch {
			case esc:
				esc = false
			case c == '\\':
				esc = true
			case c == '"':
				inStr = false
			}
			continue
		}
		switch c {
		case '"':
			inStr = true
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				return s[start : i+1], nil
			}
		}
	}
	return "", errors.New("unbalanced JSON object")
}

// ParseModelOutput turns raw model text into validated Feedback (without
// provenance fields). It returns an error suitable for a repair turn when the
// output is unusable.
func ParseModelOutput(raw string, step *content.Step, m *content.Manifest, answer string) (Feedback, error) {
	obj, err := ExtractJSONObject(raw)
	if err != nil {
		return Feedback{}, err
	}
	var r rawOutput
	if err := json.Unmarshal([]byte(obj), &r); err != nil {
		return Feedback{}, fmt.Errorf("invalid JSON: %w", err)
	}
	fb := Feedback{
		ContractVersion: ContractVersion,
		Verdict:         normalizeVerdict(r.Verdict),
		FeedbackText:    strings.TrimSpace(r.FeedbackText),
		Confidence:      coerceFloat(r.Confidence, 0.5),
	}
	if !content.IsVerdict(fb.Verdict) {
		return Feedback{}, fmt.Errorf("verdict %q is not one of %v", r.Verdict, content.Verdicts)
	}
	if fb.FeedbackText == "" {
		return Feedback{}, errors.New("feedback_text is empty")
	}
	if dm, err := parseMisconception(r.DetectedMisconception); err != nil {
		return Feedback{}, err
	} else {
		fb.DetectedMisconception = dm
	}
	if r.NextStep != nil {
		fb.NextStep = NextStep{Action: strings.ToLower(strings.TrimSpace(r.NextStep.Action)), Reason: strings.TrimSpace(r.NextStep.Reason)}
		var sid string
		if len(r.NextStep.StepID) > 0 && string(r.NextStep.StepID) != "null" {
			_ = json.Unmarshal(r.NextStep.StepID, &sid)
		}
		fb.NextStep.StepID = strPtr(strings.TrimSpace(sid))
	}
	return ValidateFeedback(fb, step, m, answer)
}

// ValidateFeedback enforces the contract invariants on a feedback value:
// closed enums, tag in the step taxonomy (else "other"), evidence quote taken
// from the learner's answer, clamped confidences, next_step.step_id in the
// lesson graph (else null and action downgraded to retry), word limit.
func ValidateFeedback(fb Feedback, step *content.Step, m *content.Manifest, answer string) (Feedback, error) {
	fb.ContractVersion = ContractVersion
	fb.Verdict = normalizeVerdict(fb.Verdict)
	if !content.IsVerdict(fb.Verdict) {
		return fb, fmt.Errorf("verdict %q is not one of %v", fb.Verdict, content.Verdicts)
	}
	fb.FeedbackText = cleanText(fb.FeedbackText)
	if fb.FeedbackText == "" {
		return fb, errors.New("feedback_text is empty")
	}
	var cut bool
	fb.FeedbackText, cut = EnforceWordLimit(fb.FeedbackText, content.MaxFeedbackWords)
	fb.truncated = fb.truncated || cut
	fb.Confidence = clamp01(fb.Confidence)

	if dm := fb.DetectedMisconception; dm != nil {
		tag := strings.ToUpper(strings.TrimSpace(dm.Tag))
		if strings.EqualFold(tag, content.TagOther) {
			tag = content.TagOther
		}
		if _, ok := step.Misconception(tag); !ok && tag != content.TagOther {
			tag = content.TagOther
		}
		quote := strings.TrimSpace(strings.Trim(dm.EvidenceQuote, `"'“”`))
		if quote != "" && !strings.Contains(strings.ToLower(answer), strings.ToLower(quote)) {
			quote = "" // never let the model invent the learner's words
		}
		fb.DetectedMisconception = &DetectedMisconception{Tag: tag, Confidence: clamp01(dm.Confidence), EvidenceQuote: limitWords(quote, 8)}
	}

	ns := fb.NextStep
	ns.Action = strings.ToLower(strings.TrimSpace(ns.Action))
	if !content.IsAction(ns.Action) {
		ns.Action = defaultAction(fb.Verdict, fb.DetectedMisconception)
	}
	if ns.StepID != nil && !m.HasStep(*ns.StepID) {
		ns.StepID = nil
		ns.Action = content.ActionRetry
	}
	if ns.Reason == "" {
		ns.Reason = defaultReason(ns.Action)
	}
	ns.Reason = limitWords(ns.Reason, 12)
	fb.NextStep = ns
	return fb, nil
}

func parseMisconception(raw json.RawMessage) (*DetectedMisconception, error) {
	s := strings.TrimSpace(string(raw))
	if s == "" || s == "null" || s == `""` || strings.EqualFold(s, `"none"`) {
		return nil, nil
	}
	var v struct {
		Tag           string          `json:"tag"`
		Confidence    json.RawMessage `json:"confidence"`
		EvidenceQuote string          `json:"evidence_quote"`
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		return nil, fmt.Errorf("detected_misconception must be an object or null: %w", err)
	}
	if strings.TrimSpace(v.Tag) == "" || strings.EqualFold(v.Tag, "none") || strings.EqualFold(v.Tag, "null") {
		return nil, nil
	}
	return &DetectedMisconception{Tag: v.Tag, Confidence: coerceFloat(v.Confidence, 0.5), EvidenceQuote: v.EvidenceQuote}, nil
}

func normalizeVerdict(v string) string {
	v = strings.ToLower(strings.TrimSpace(v))
	v = strings.NewReplacer(" ", "_", "-", "_").Replace(v)
	switch v {
	case "partial", "partly_correct", "partially":
		return content.VerdictPartial
	case "wrong":
		return content.VerdictIncorrect
	case "right":
		return content.VerdictCorrect
	}
	return v
}

func defaultAction(verdict string, dm *DetectedMisconception) string {
	switch {
	case dm != nil && dm.Tag != content.TagOther:
		return content.ActionRemediate
	case verdict == content.VerdictCorrect:
		return content.ActionContinue
	default:
		return content.ActionRetry
	}
}

func defaultReason(action string) string {
	switch action {
	case content.ActionContinue:
		return "Ready for the next idea"
	case content.ActionRemediate:
		return "Review this idea"
	case content.ActionChallenge:
		return "Try a harder one"
	default:
		return "Try again"
	}
}

var mdRe = regexp.MustCompile(`(\*\*|__|` + "`" + `|^#+\s*)`)

func cleanText(s string) string {
	s = mdRe.ReplaceAllString(strings.TrimSpace(s), "")
	return strings.Join(strings.Fields(s), " ")
}

func coerceFloat(raw json.RawMessage, def float64) float64 {
	s := strings.Trim(strings.TrimSpace(string(raw)), `"`)
	if s == "" || s == "null" {
		return def
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return def
	}
	if f > 1 && f <= 100 && f == math.Trunc(f) { // a model answering in whole percent ("90")
		f /= 100
	}
	return f
}

func clamp01(f float64) float64 {
	if math.IsNaN(f) {
		return 0
	}
	return math.Max(0, math.Min(1, f))
}
