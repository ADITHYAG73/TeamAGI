package provider

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/ADITHYAG73/TeamAGI/server/internal/cache"
	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
)

// FeedbackCache is the L0 rung: an exact-key lookup over the embedded seed
// (never evicted) and a bounded runtime TTL+LRU store written through by live
// answers.
type FeedbackCache struct {
	promptVersion string
	seed          map[string]Feedback
	runtime       *cache.Cache[Feedback]
}

// NewFeedbackCache builds an empty cache.
func NewFeedbackCache(promptVersion string, maxEntries int, ttl time.Duration) *FeedbackCache {
	return &FeedbackCache{
		promptVersion: promptVersion,
		seed:          map[string]Feedback{},
		runtime:       cache.New[Feedback](maxEntries, ttl),
	}
}

// Name implements Explainer.
func (c *FeedbackCache) Name() string { return "cache" }

// KeyFor derives the cache key for a request.
func (c *FeedbackCache) KeyFor(req EvaluateRequest) string {
	return cache.Key(cache.KeyInput{
		PromptVersion:        c.promptVersion,
		LessonID:             req.LessonID,
		StepID:               req.StepID,
		AnswerKind:           req.Answer.Kind,
		AnswerText:           req.Answer.Text,
		RecentMisconceptions: req.Context.RecentMisconceptions,
		Mastery:              req.Context.Mastery,
		AttemptNumber:        req.Context.AttemptNumber,
		HintUsed:             req.Context.HintUsed,
	})
}

// Evaluate implements Explainer: returns the cached feedback or ErrMiss.
func (c *FeedbackCache) Evaluate(_ context.Context, req EvaluateRequest) (EvaluateResult, error) {
	key := c.KeyFor(req)
	if fb, ok := c.seed[key]; ok {
		return fb, nil
	}
	if fb, ok := c.runtime.Get(key); ok {
		return fb, nil
	}
	return Feedback{}, ErrMiss
}

// Store writes a (live) answer through to the runtime cache.
func (c *FeedbackCache) Store(req EvaluateRequest, fb Feedback) {
	c.runtime.Set(c.KeyFor(req), fb)
}

// Len returns seed + runtime entry counts.
func (c *FeedbackCache) Len() int { return len(c.seed) + c.runtime.Len() }

// SeedFile is the format of content/cache_seed.json. Entries are keyed by
// their inputs (not by hash) so a prompt_version bump re-keys them and so the
// file stays human-reviewable.
type SeedFile struct {
	Version int         `json:"version"`
	Entries []SeedEntry `json:"entries"`
}

// SeedEntry is one pre-warmed answer.
type SeedEntry struct {
	PromptVersion  string         `json:"prompt_version,omitempty"` // entries for another prompt version are skipped
	LessonID       string         `json:"lesson_id"`
	StepID         string         `json:"step_id"`
	Answer         Answer         `json:"answer"`
	LearnerContext LearnerContext `json:"learner_context"`
	Feedback       Feedback       `json:"feedback"`
}

// LoadSeed parses seed JSON (an empty object is valid) and installs entries
// whose step exists in the manifest. It returns loaded and skipped counts.
func (c *FeedbackCache) LoadSeed(data []byte, m *content.Manifest) (loaded, skipped int, err error) {
	var f SeedFile
	if err := json.Unmarshal(data, &f); err != nil {
		return 0, 0, fmt.Errorf("cache seed: %w", err)
	}
	for i, e := range f.Entries {
		step, ok := m.Step(e.StepID)
		if !ok || step.Explain == nil || step.LessonID != e.LessonID {
			return loaded, skipped, fmt.Errorf("cache seed entry %d: unknown explain step %q", i, e.StepID)
		}
		if e.PromptVersion != "" && e.PromptVersion != c.promptVersion {
			skipped++
			continue
		}
		fb, verr := ValidateFeedback(e.Feedback, step, m, e.Answer.Text)
		if verr != nil {
			return loaded, skipped, fmt.Errorf("cache seed entry %d: %w", i, verr)
		}
		if fb.Provider == "" {
			fb.Provider = "seed"
		}
		req := EvaluateRequest{LessonID: e.LessonID, StepID: e.StepID, Step: step, Answer: e.Answer, Context: NormalizeContext(e.LearnerContext, m)}
		c.seed[c.KeyFor(req)] = fb
		loaded++
	}
	return loaded, skipped, nil
}
