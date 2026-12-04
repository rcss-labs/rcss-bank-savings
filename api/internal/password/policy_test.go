package password_test

import (
	"slices"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
)

// parentDefaultPolicy mirrors the spec default for parents: 12 characters with
// all four character types, username not allowed, no expiry.
func parentDefaultPolicy() password.Policy {
	return password.Policy{
		MinLength:         12,
		RequireLower:      true,
		RequireUpper:      true,
		RequireDigit:      true,
		RequireSymbol:     true,
		AllowUsername:     false,
		ExpiryDays:        0,
		MaxFailedAttempts: 5,
		LockMinutes:       5,
	}
}

func TestCheck_DefaultParentPolicy(t *testing.T) {
	policy := parentDefaultPolicy()

	if failed := password.Check(policy, "parent", "Abcdefgh1!xy"); len(failed) != 0 {
		t.Errorf("valid password failed rules %v", failed)
	}

	failed := password.Check(policy, "parent", "abcdefgh1!xy")
	if !slices.Equal(failed, []password.Rule{password.RuleUpper}) {
		t.Errorf("all-lowercase password failed rules %v, want [upper]", failed)
	}

	failed = password.Check(policy, "parent", "Short1!")
	if !slices.Contains(failed, password.RuleMinLength) {
		t.Errorf("short password failed rules %v, want to include min_length", failed)
	}
}

func TestCheck_ReportsEveryFailedRule(t *testing.T) {
	failed := password.Check(parentDefaultPolicy(), "parent", "aaaa")

	want := []password.Rule{
		password.RuleMinLength,
		password.RuleUpper,
		password.RuleDigit,
		password.RuleSymbol,
	}
	if !slices.Equal(failed, want) {
		t.Errorf("failed rules = %v, want %v", failed, want)
	}
}

func TestCheck_ContainsUsername(t *testing.T) {
	policy := password.Policy{MinLength: 8}
	candidate := "xxNOAxx12345"

	if failed := password.Check(policy, "noa", candidate); !slices.Contains(failed, password.RuleContainsUsername) {
		t.Errorf("failed rules %v, want to include contains_username", failed)
	}

	policy.AllowUsername = true
	if failed := password.Check(policy, "noa", candidate); len(failed) != 0 {
		t.Errorf("with AllowUsername, failed rules %v, want none", failed)
	}
}

func TestCheck_CountsCharactersNotBytes(t *testing.T) {
	// Eight characters, twelve bytes: the Hebrew letters are two bytes each.
	candidate := "שלום1234"

	if failed := password.Check(password.Policy{MinLength: 8}, "", candidate); len(failed) != 0 {
		t.Errorf("8-character password failed rules %v with MinLength 8", failed)
	}
	if failed := password.Check(password.Policy{MinLength: 9}, "", candidate); !slices.Contains(failed, password.RuleMinLength) {
		t.Errorf("8-character password passed MinLength 9; failed rules %v", failed)
	}
}

func TestCheck_CombiningMarksAreNotSymbols(t *testing.T) {
	// U+05B8 (Hebrew qamats) and U+0301 (combining acute) are marks, not symbols.
	policy := password.Policy{RequireSymbol: true}

	for _, candidate := range []string{"שָׁלום1", "Abcdefgh1́"} {
		if failed := password.Check(policy, "", candidate); !slices.Contains(failed, password.RuleSymbol) {
			t.Errorf("candidate %q passed the symbol rule via a combining mark; failed rules %v", candidate, failed)
		}
	}
}

func TestCheck_HebrewLettersAreNeitherLowerNorUpper(t *testing.T) {
	policy := password.Policy{MinLength: 4, RequireLower: true, RequireUpper: true}

	failed := password.Check(policy, "", "שלום")

	if !slices.Contains(failed, password.RuleLower) || !slices.Contains(failed, password.RuleUpper) {
		t.Errorf("Hebrew-only password failed rules %v, want lower and upper", failed)
	}
}

func TestValidatePolicy_Bounds(t *testing.T) {
	valid := password.Policy{
		MinLength:         8,
		ExpiryDays:        0,
		MaxFailedAttempts: 5,
		LockMinutes:       5,
	}

	tests := []struct {
		name   string
		change func(p *password.Policy)
		ok     bool
	}{
		{"min length below range", func(p *password.Policy) { p.MinLength = 3 }, false},
		{"min length at lower bound", func(p *password.Policy) { p.MinLength = 4 }, true},
		{"min length at upper bound", func(p *password.Policy) { p.MinLength = 128 }, true},
		{"min length above range", func(p *password.Policy) { p.MinLength = 129 }, false},
		{"expiry below range", func(p *password.Policy) { p.ExpiryDays = -1 }, false},
		{"expiry at lower bound", func(p *password.Policy) { p.ExpiryDays = 0 }, true},
		{"expiry at upper bound", func(p *password.Policy) { p.ExpiryDays = 3650 }, true},
		{"expiry above range", func(p *password.Policy) { p.ExpiryDays = 3651 }, false},
		{"max failed attempts below range", func(p *password.Policy) { p.MaxFailedAttempts = 0 }, false},
		{"max failed attempts at lower bound", func(p *password.Policy) { p.MaxFailedAttempts = 1 }, true},
		{"max failed attempts at upper bound", func(p *password.Policy) { p.MaxFailedAttempts = 100 }, true},
		{"max failed attempts above range", func(p *password.Policy) { p.MaxFailedAttempts = 101 }, false},
		{"lock minutes below range", func(p *password.Policy) { p.LockMinutes = 0 }, false},
		{"lock minutes at lower bound", func(p *password.Policy) { p.LockMinutes = 1 }, true},
		{"lock minutes at upper bound", func(p *password.Policy) { p.LockMinutes = 1440 }, true},
		{"lock minutes above range", func(p *password.Policy) { p.LockMinutes = 1441 }, false},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			policy := valid
			test.change(&policy)

			err := password.ValidatePolicy(policy)

			if test.ok && err != nil {
				t.Errorf("ValidatePolicy returned %v, want nil", err)
			}
			if !test.ok && err == nil {
				t.Errorf("ValidatePolicy returned nil, want an error")
			}
		})
	}
}

func TestExpired(t *testing.T) {
	setAt := time.Date(2026, time.December, 1, 9, 0, 0, 0, time.UTC)
	neverExpires := password.Policy{ExpiryDays: 0}
	thirtyDays := password.Policy{ExpiryDays: 30}

	if password.Expired(neverExpires, setAt, setAt.AddDate(10, 0, 0)) {
		t.Error("policy with 0 expiry days expired; want never")
	}
	if password.Expired(thirtyDays, setAt, setAt.AddDate(0, 0, 29)) {
		t.Error("30-day password expired on day 30; want valid until day 31")
	}
	if !password.Expired(thirtyDays, setAt, setAt.AddDate(0, 0, 30)) {
		t.Error("30-day password still valid on day 31; want expired")
	}
}
