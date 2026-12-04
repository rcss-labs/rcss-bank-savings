package config

import (
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestLoad_Defaults(t *testing.T) {
	cfg, err := Load(env(map[string]string{"DATABASE_URL": "postgres://x"}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DatabaseURL != "postgres://x" || cfg.ListenAddr != ":8080" || cfg.CookieSecure || cfg.Timezone != "Asia/Jerusalem" {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
}

func TestLoad_MissingDatabaseURL(t *testing.T) {
	_, err := Load(env(nil))
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") {
		t.Fatalf("want error naming DATABASE_URL, got %v", err)
	}
}

func TestLoad_CookieSecureParsesBool(t *testing.T) {
	cfg, err := Load(env(map[string]string{"DATABASE_URL": "x", "COOKIE_SECURE": "true"}))
	if err != nil || !cfg.CookieSecure {
		t.Fatalf("want true, got %+v, %v", cfg, err)
	}
	if _, err := Load(env(map[string]string{"DATABASE_URL": "x", "COOKIE_SECURE": "banana"})); err == nil {
		t.Fatal("want error for banana")
	}
}
