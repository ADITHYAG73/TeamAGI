package config

import (
	"strings"
	"testing"
	"time"
)

func env(m map[string]string) Getenv { return func(k string) string { return m[k] } }

func TestDefaultsAreValid(t *testing.T) {
	c, err := Load(env(nil))
	if err != nil {
		t.Fatalf("defaults should validate: %v", err)
	}
	if c.Provider != ProviderStub || c.Port != 8080 || c.Env != "dev" {
		t.Fatalf("unexpected defaults: %+v", c)
	}
	if c.RequestTimeout != 25*time.Second || c.UpstreamTimeout != 20*time.Second {
		t.Fatalf("timeouts: %s %s", c.RequestTimeout, c.UpstreamTimeout)
	}
	if c.FireworksBaseURL != DefaultFireworksBaseURL {
		t.Fatalf("base url default: %s", c.FireworksBaseURL)
	}
	if !c.FallbackToStub || c.LogFormat != "text" || c.EnforceOrigin || c.TrustProxy {
		t.Fatalf("dev defaults wrong: %+v", c)
	}
	if c.DataDir != "var/data" || c.PublicBaseURL != "http://localhost:8080" || !c.SocialEnabled {
		t.Fatalf("social defaults wrong: data_dir=%q public_base_url=%q social_enabled=%t", c.DataDir, c.PublicBaseURL, c.SocialEnabled)
	}
	if c.SocialRateLimitPerMin != 10 || c.SocialRateLimitBurst != 10 {
		t.Fatalf("social rate limits: %d %d", c.SocialRateLimitPerMin, c.SocialRateLimitBurst)
	}
}

func TestSocialConfigOverrides(t *testing.T) {
	c, err := Load(env(map[string]string{
		"DATA_DIR":        "memory",
		"PUBLIC_BASE_URL": "https://teamagi.example/",
		"SOCIAL_ENABLED":  "false",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if c.DataDir != "" || c.PublicBaseURL != "https://teamagi.example" || c.SocialEnabled {
		t.Fatalf("overrides wrong: %+v", c)
	}
	c, err = Load(env(map[string]string{"DATA_DIR": "/tmp/teamagi-data"}))
	if err != nil || c.DataDir != "/tmp/teamagi-data" {
		t.Fatalf("custom data dir: %v %q", err, c.DataDir)
	}
	if s := c.String(); !strings.Contains(s, "data_dir=/tmp/teamagi-data") || !strings.Contains(s, "public_base_url=") {
		t.Fatalf("String missing social fields: %s", s)
	}
}

func TestProdDefaults(t *testing.T) {
	c, err := Load(env(map[string]string{"ENV": "prod"}))
	if err != nil {
		t.Fatal(err)
	}
	if !c.EnforceOrigin || !c.TrustProxy || c.LogFormat != "json" || len(c.AllowedOrigins) != 0 {
		t.Fatalf("prod defaults wrong: %+v", c)
	}
}

func TestNexusRequiresKeyAndAutoModel(t *testing.T) {
	_, err := Load(env(map[string]string{"PROVIDER": "nexus"}))
	if err == nil || !strings.Contains(err.Error(), "NEXUS_API_KEY") {
		t.Fatalf("want NEXUS_API_KEY error, got %v", err)
	}
	c, err := Load(env(map[string]string{"PROVIDER": "nexus", "NEXUS_API_KEY": "k"}))
	if err != nil || c.FireworksModel != "auto" {
		t.Fatalf("nexus should default model auto: %v %q", err, c.FireworksModel)
	}
	_, err = Load(env(map[string]string{"PROVIDER": "nexus", "NEXUS_API_KEY": "k", "FIREWORKS_MODEL": "glm"}))
	if err == nil {
		t.Fatal("nexus with non-auto model must fail")
	}
}

func TestFireworksAndFreeAltRequirements(t *testing.T) {
	if _, err := Load(env(map[string]string{"PROVIDER": "fireworks", "FIREWORKS_API_KEY": "k"})); err == nil {
		t.Fatal("fireworks without model must fail")
	}
	if _, err := Load(env(map[string]string{"PROVIDER": "fireworks", "FIREWORKS_API_KEY": "k", "FIREWORKS_MODEL": "m"})); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(env(map[string]string{"PROVIDER": "freealt", "FREEALT_BASE_URL": "https://x.example/v1"})); err == nil {
		t.Fatal("freealt without key/model must fail")
	}
}

func TestValidationErrors(t *testing.T) {
	cases := map[string]map[string]string{
		"PROVIDER":                  {"PROVIDER": "openai"},
		"PORT":                      {"PORT": "abc"},
		"REQUEST_TIMEOUT":           {"REQUEST_TIMEOUT": "soon"},
		"UPSTREAM_TIMEOUT":          {"UPSTREAM_TIMEOUT": "30s"},
		"FALLBACK_TO_STUB":          {"FALLBACK_TO_STUB": "maybe"},
		"FIREWORKS_BASE_URL":        {"FIREWORKS_BASE_URL": "http://evil.example"},
		"ALLOWED_ORIGINS":           {"ALLOWED_ORIGINS": "not a url"},
		"LOG_FORMAT":                {"LOG_FORMAT": "xml"},
		"RATE_LIMIT_BURST":          {"RATE_LIMIT_BURST": "0"},
		"PUBLIC_BASE_URL":           {"PUBLIC_BASE_URL": "http://evil.example"},
		"SOCIAL_ENABLED":            {"SOCIAL_ENABLED": "sometimes"},
		"SOCIAL_RATE_LIMIT_PER_MIN": {"SOCIAL_RATE_LIMIT_PER_MIN": "0"},
	}
	for name, m := range cases {
		_, err := Load(env(m))
		if err == nil || !strings.Contains(err.Error(), name) {
			t.Errorf("%s: want error naming the variable, got %v", name, err)
		}
	}
}

func TestStringRedactsSecrets(t *testing.T) {
	c, err := Load(env(map[string]string{
		"PROVIDER": "nexus", "NEXUS_API_KEY": "fw_SECRETSECRETSECRET",
		"FIREWORKS_API_KEY": "fw_OTHERSECRET", "FREEALT_API_KEY": "sk-FREESECRET", "METRICS_TOKEN": "tok-SECRET",
	}))
	if err != nil {
		t.Fatal(err)
	}
	s := c.String()
	for _, secret := range []string{"SECRET", "fw_", "sk-", "tok-"} {
		if strings.Contains(s, secret) {
			t.Fatalf("String() leaks %q: %s", secret, s)
		}
	}
	if !strings.Contains(s, "nexus_api_key=<redacted>") {
		t.Fatalf("expected redaction marker: %s", s)
	}
}

func TestProviderAutoResolution(t *testing.T) {
	cases := []struct {
		name      string
		env       map[string]string
		want      string
		wantModel string
	}{
		{"no keys -> stub", nil, ProviderStub, ""},
		{"explicit auto, no keys -> stub", map[string]string{"PROVIDER": "auto"}, ProviderStub, ""},
		{"nexus key -> nexus", map[string]string{"NEXUS_API_KEY": "k"}, ProviderNexus, "auto"},
		{"nexus wins over fireworks", map[string]string{"NEXUS_API_KEY": "k", "FIREWORKS_API_KEY": "f", "FIREWORKS_MODEL": "accounts/x/models/y"}, ProviderNexus, "auto"},
		{"fireworks key, default model", map[string]string{"FIREWORKS_API_KEY": "f"}, ProviderFireworks, DefaultAutoFireworksModel},
		{"fireworks key, explicit model", map[string]string{"FIREWORKS_API_KEY": "f", "FIREWORKS_MODEL": "accounts/x/models/y"}, ProviderFireworks, "accounts/x/models/y"},
		{"freealt fully configured", map[string]string{"FREEALT_BASE_URL": "https://x.example/v1", "FREEALT_API_KEY": "a", "FREEALT_MODEL": "m"}, ProviderFreeAlt, ""},
		{"freealt partial -> stub", map[string]string{"FREEALT_BASE_URL": "https://x.example/v1", "FREEALT_API_KEY": "a"}, ProviderStub, ""},
		{"explicit stub ignores keys", map[string]string{"PROVIDER": "stub", "NEXUS_API_KEY": "k"}, ProviderStub, ""},
	}
	for _, tc := range cases {
		c, err := Load(env(tc.env))
		if err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		if c.Provider != tc.want || c.FireworksModel != tc.wantModel {
			t.Errorf("%s: provider=%q model=%q, want %q %q", tc.name, c.Provider, c.FireworksModel, tc.want, tc.wantModel)
		}
		wantReq := strings.ToLower(tc.env["PROVIDER"])
		if wantReq == "" {
			wantReq = ProviderAuto
		}
		if c.ProviderRequested != wantReq {
			t.Errorf("%s: provider_requested=%q want %q", tc.name, c.ProviderRequested, wantReq)
		}
	}
}

func TestProviderOllama(t *testing.T) {
	c, err := Load(env(map[string]string{"PROVIDER": "ollama"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.Provider != ProviderOllama || c.OllamaBaseURL != DefaultOllamaBaseURL || c.OllamaModel != DefaultOllamaModel {
		t.Fatalf("ollama defaults: %+v", c)
	}
	c, err = Load(env(map[string]string{"PROVIDER": "ollama", "OLLAMA_BASE_URL": "http://localhost:11434/v1/", "OLLAMA_MODEL": "qwen2.5:7b"}))
	if err != nil || c.OllamaBaseURL != "http://localhost:11434/v1" || c.OllamaModel != "qwen2.5:7b" {
		t.Fatalf("ollama overrides: %v %+v", err, c)
	}
	if _, err := Load(env(map[string]string{"PROVIDER": "ollama", "OLLAMA_BASE_URL": "http://evil.example/v1"})); err == nil || !strings.Contains(err.Error(), "OLLAMA_BASE_URL") {
		t.Fatalf("non-local http ollama url must fail: %v", err)
	}
	// Ollama is never auto-selected.
	if c, _ := Load(env(map[string]string{"OLLAMA_MODEL": "llama3.2"})); c.Provider != ProviderStub {
		t.Fatalf("auto must not pick ollama: %q", c.Provider)
	}
}
