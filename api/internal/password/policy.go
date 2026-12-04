// Package password holds the configurable password policy and the salted
// argon2id hashing used for every user's password.
package password

import (
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Policy is the password policy an admin sets inside the app.
type Policy struct {
	MinLength         int
	RequireLower      bool
	RequireUpper      bool
	RequireDigit      bool
	RequireSymbol     bool
	AllowUsername     bool
	ExpiryDays        int
	MaxFailedAttempts int
	LockMinutes       int
}

// Rule names one policy requirement a candidate password can fail.
type Rule string

const (
	RuleMinLength        Rule = "min_length"
	RuleLower            Rule = "lower"
	RuleUpper            Rule = "upper"
	RuleDigit            Rule = "digit"
	RuleSymbol           Rule = "symbol"
	RuleContainsUsername Rule = "contains_username"
)

// Check returns every rule the candidate fails, in a fixed order. It returns
// nil when the candidate passes the policy.
func Check(policy Policy, username, candidate string) []Rule {
	var failed []Rule

	if utf8.RuneCountInString(candidate) < policy.MinLength {
		failed = append(failed, RuleMinLength)
	}

	var hasLower, hasUpper, hasDigit, hasSymbol bool
	for _, character := range candidate {
		switch {
		case unicode.IsLower(character):
			hasLower = true
		case unicode.IsUpper(character):
			hasUpper = true
		case unicode.IsDigit(character):
			hasDigit = true
		case !unicode.IsLetter(character) && !unicode.IsSpace(character) && !unicode.IsMark(character):
			hasSymbol = true
		}
	}

	if policy.RequireLower && !hasLower {
		failed = append(failed, RuleLower)
	}
	if policy.RequireUpper && !hasUpper {
		failed = append(failed, RuleUpper)
	}
	if policy.RequireDigit && !hasDigit {
		failed = append(failed, RuleDigit)
	}
	if policy.RequireSymbol && !hasSymbol {
		failed = append(failed, RuleSymbol)
	}

	if !policy.AllowUsername && username != "" &&
		strings.Contains(strings.ToLower(candidate), strings.ToLower(username)) {
		failed = append(failed, RuleContainsUsername)
	}

	return failed
}

// ValidatePolicy rejects policy settings outside the ranges the admin UI allows.
func ValidatePolicy(policy Policy) error {
	if policy.MinLength < 4 || policy.MinLength > 128 {
		return fmt.Errorf("minimum length must be between 4 and 128, got %d", policy.MinLength)
	}
	if policy.ExpiryDays < 0 || policy.ExpiryDays > 3650 {
		return fmt.Errorf("expiry days must be between 0 and 3650, got %d", policy.ExpiryDays)
	}
	if policy.MaxFailedAttempts < 1 || policy.MaxFailedAttempts > 100 {
		return fmt.Errorf("max failed attempts must be between 1 and 100, got %d", policy.MaxFailedAttempts)
	}
	if policy.LockMinutes < 1 || policy.LockMinutes > 1440 {
		return fmt.Errorf("lock minutes must be between 1 and 1440, got %d", policy.LockMinutes)
	}
	return nil
}

// Expired reports whether a password set at setAt must be changed by now.
// A policy with zero expiry days never expires; otherwise the password expires
// once ExpiryDays full days have passed since it was set.
func Expired(policy Policy, setAt time.Time, now time.Time) bool {
	if policy.ExpiryDays == 0 {
		return false
	}
	expiresAt := setAt.Add(time.Duration(policy.ExpiryDays) * 24 * time.Hour)
	return !now.Before(expiresAt)
}
