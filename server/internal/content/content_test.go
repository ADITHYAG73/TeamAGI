package content

import (
	"strings"
	"testing"
)

func TestManifestLoads(t *testing.T) {
	m, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Lessons) != 5 {
		t.Fatalf("want 5 lessons, got %d", len(m.Lessons))
	}
	want := []string{"classification.explain", "next-token.explain", "training.explain"}
	got := m.ExplainStepIDs()
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("explain steps %v", got)
	}
	for _, id := range []string{"regression.hook", "regression.explore", "neuron.explore", "classification.repair"} {
		if !m.HasStep(id) {
			t.Errorf("missing step %s", id)
		}
	}
	if s, _ := m.Step("regression.hook"); s.Explain != nil {
		t.Fatal("regression has no explain step")
	}
}

func TestExplainStepsComplete(t *testing.T) {
	m := MustLoad()
	for _, id := range m.ExplainStepIDs() {
		s, _ := m.Step(id)
		e := s.Explain
		if len(e.Misconceptions) == 0 || len(e.RequiredComponents) == 0 || len(e.Rubric.Criteria) == 0 {
			t.Errorf("%s incomplete", id)
		}
		tax := s.Taxonomy()
		if tax[len(tax)-1] != TagOther {
			t.Errorf("%s taxonomy must end with other", id)
		}
		for _, mc := range e.Misconceptions {
			if WordCount(mc.Fallback) > MaxFeedbackWords {
				t.Errorf("%s/%s fallback too long", id, mc.Tag)
			}
		}
	}
}

func TestDemoFallbackText(t *testing.T) {
	m := MustLoad()
	s, _ := m.Step("classification.explain")
	mc, ok := s.Misconception("CLS_BOUNDARY_SIDE_FLIPPED")
	if !ok {
		t.Fatal("missing tag")
	}
	want := "You got the call right, but your reason is backwards: you said 26 is above the line — above the line means hotter, not colder. Hot day, big batch. Your instinct about the line was right; just flip which side is which."
	if mc.Fallback != want {
		t.Fatalf("fallback text changed:\n%s", mc.Fallback)
	}
}

func TestNextStepAfter(t *testing.T) {
	m := MustLoad()
	cases := map[string]string{
		"classification.explain": "neuron.hook",
		"regression.check":       "classification.hook",
		"training.hook":          "training.explore",
		"next-token.explain":     "",
	}
	for in, want := range cases {
		if got := m.NextStepAfter(in); got != want {
			t.Errorf("NextStepAfter(%s)=%q want %q", in, got, want)
		}
	}
}

func TestWordCount(t *testing.T) {
	// "—" is not a word; "°C!" is (it has a letter).
	if n := WordCount("Hot day — big batch. 26 °C!"); n != 6 {
		t.Fatalf("got %d", n)
	}
}

func TestParseRejectsBadManifest(t *testing.T) {
	bad := `{"content_version":"x","prompt_version":"p","lessons":[{"id":"a","misconception_tags":["T_X"],"steps":[{"id":"b.hook","kind":"hook"}]}]}`
	if _, err := Parse([]byte(bad)); err == nil {
		t.Fatal("step id without lesson prefix must fail")
	}
}
