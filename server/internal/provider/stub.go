package provider

import (
	"context"
	"fmt"

	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
)

// Stub is the last rung: a deterministic template driven by the step's rubric
// rules that quotes the learner's own words. It always succeeds.
type Stub struct{ m *content.Manifest }

// NewStub returns the stub explainer.
func NewStub(m *content.Manifest) *Stub { return &Stub{m: m} }

// Name implements Explainer.
func (s *Stub) Name() string { return "stub" }

// Evaluate implements Explainer.
func (s *Stub) Evaluate(_ context.Context, req EvaluateRequest) (EvaluateResult, error) {
	step := req.Step
	a := Analyze(step, req.Answer.Text)
	quote := leadingQuote(req.Answer.Text)
	e := step.Explain

	var text string
	var dm *DetectedMisconception
	conf := 0.4
	switch {
	case a.Misconception != nil:
		quote = a.Evidence
		dm = &DetectedMisconception{Tag: a.Misconception.Tag, Confidence: 0.6, EvidenceQuote: a.Evidence}
		text = fmt.Sprintf("You wrote \"%s\". %s", quote, a.Misconception.Fallback)
		conf = 0.6
	case a.Verdict == content.VerdictCorrect:
		text = fmt.Sprintf("You wrote \"%s\". %s", quote, e.CorrectFallback)
		conf = 0.6
	case a.Verdict == content.VerdictPartial && len(a.Missing) > 0 && a.Missing[0].Nudge != "":
		text = fmt.Sprintf("You wrote \"%s\" — good start. %s", quote, a.Missing[0].Nudge)
	case quote == "":
		text = e.GenericFallback
	default:
		text = fmt.Sprintf("You wrote \"%s\". %s", quote, e.GenericFallback)
	}
	text, _ = EnforceWordLimit(text, content.MaxFeedbackWords)
	return Feedback{
		ContractVersion:       ContractVersion,
		Verdict:               a.Verdict,
		FeedbackText:          text,
		DetectedMisconception: dm,
		NextStep:              NextStepFor(s.m, step, a.Verdict, a.Misconception),
		Confidence:            conf,
		Source:                SourceStub,
		Provider:              s.Name(),
		Model:                 "rules-v1",
		Degraded:              true,
	}, nil
}

// Archetype is the cache_fallback rung: local keyword rules select an
// authored, per-misconception feedback entry from the manifest. It answers
// only when a tag fires or the answer is fully correct; otherwise ErrNoMatch.
type Archetype struct{ m *content.Manifest }

// NewArchetype returns the archetype-cache explainer.
func NewArchetype(m *content.Manifest) *Archetype { return &Archetype{m: m} }

// Name implements Explainer.
func (a *Archetype) Name() string { return "archetype" }

// Evaluate implements Explainer.
func (a *Archetype) Evaluate(_ context.Context, req EvaluateRequest) (EvaluateResult, error) {
	step := req.Step
	an := Analyze(step, req.Answer.Text)
	var text string
	var dm *DetectedMisconception
	switch {
	case an.Misconception != nil:
		text = an.Misconception.Fallback
		dm = &DetectedMisconception{Tag: an.Misconception.Tag, Confidence: 0.6, EvidenceQuote: an.Evidence}
	case an.Verdict == content.VerdictCorrect:
		text = step.Explain.CorrectFallback
	default:
		return Feedback{}, ErrNoMatch
	}
	text, _ = EnforceWordLimit(text, content.MaxFeedbackWords)
	return Feedback{
		ContractVersion:       ContractVersion,
		Verdict:               an.Verdict,
		FeedbackText:          text,
		DetectedMisconception: dm,
		NextStep:              NextStepFor(a.m, step, an.Verdict, an.Misconception),
		Confidence:            0.6,
		Source:                SourceCacheFallback,
		Provider:              a.Name(),
		Model:                 "authored-v1",
		Degraded:              true,
	}, nil
}
