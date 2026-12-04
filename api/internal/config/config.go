// Package config loads runtime settings from environment variables.
package config

import (
	"errors"
	"fmt"
	"strconv"
)

type Config struct {
	DatabaseURL  string
	ListenAddr   string
	CookieSecure bool
	Timezone     string
}

// Load reads settings through getenv so tests need no real environment.
func Load(getenv func(string) string) (Config, error) {
	cfg := Config{
		DatabaseURL: getenv("DATABASE_URL"),
		ListenAddr:  ":8080",
		Timezone:    "Asia/Jerusalem",
	}
	if cfg.DatabaseURL == "" {
		return Config{}, errors.New("DATABASE_URL is required")
	}
	if v := getenv("LISTEN_ADDR"); v != "" {
		cfg.ListenAddr = v
	}
	if v := getenv("TIMEZONE"); v != "" {
		cfg.Timezone = v
	}
	if v := getenv("COOKIE_SECURE"); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			return Config{}, fmt.Errorf("COOKIE_SECURE must be a boolean: %w", err)
		}
		cfg.CookieSecure = b
	}
	return cfg, nil
}
