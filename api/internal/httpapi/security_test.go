package httpapi_test

import (
	"net/http"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

type policyJSON struct {
	Role              string `json:"role"`
	MinLength         int    `json:"min_length"`
	RequireLower      bool   `json:"require_lower"`
	RequireUpper      bool   `json:"require_upper"`
	RequireDigit      bool   `json:"require_digit"`
	RequireSymbol     bool   `json:"require_symbol"`
	AllowUsername     bool   `json:"allow_username"`
	ExpiryDays        int    `json:"expiry_days"`
	MaxFailedAttempts int    `json:"max_failed_attempts"`
	LockMinutes       int    `json:"lock_minutes"`
}

func policyBody(p policyJSON) map[string]any {
	return map[string]any{
		"min_length": p.MinLength, "require_lower": p.RequireLower, "require_upper": p.RequireUpper,
		"require_digit": p.RequireDigit, "require_symbol": p.RequireSymbol, "allow_username": p.AllowUsername,
		"expiry_days": p.ExpiryDays, "max_failed_attempts": p.MaxFailedAttempts, "lock_minutes": p.LockMinutes,
	}
}

func getPolicies(t *testing.T, c *testutil.Client) map[string]policyJSON {
	t.Helper()
	res := c.Do("GET", "/api/v1/security/password-policies", nil)
	if res.Status != 200 {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	var list []policyJSON
	res.JSON(&list)
	out := map[string]policyJSON{}
	for _, p := range list {
		out[p.Role] = p
	}
	return out
}

func TestPolicy_UpdateValidatesBounds(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	policies := getPolicies(t, dad)
	if policies["parent"].MinLength != 12 || policies["kid"].MinLength != 8 {
		t.Fatalf("defaults %+v", policies)
	}
	bad := policies["kid"]
	bad.MinLength = 2
	if res := dad.Do("PUT", "/api/v1/security/password-policies/kid", policyBody(bad)); res.Status != 400 || res.ErrorCode() != "invalid_input" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if res := dad.Do("PUT", "/api/v1/security/password-policies/kid", map[string]any{"min_length": 8}); res.Status != 400 {
		t.Fatalf("partial body status %d", res.Status)
	}
	if res := dad.Do("PUT", "/api/v1/security/password-policies/uncle", policyBody(policies["kid"])); res.Status != 404 {
		t.Fatalf("unknown role status %d", res.Status)
	}
	if got := getPolicies(t, dad)["kid"].MinLength; got != 8 {
		t.Fatalf("invalid update must not persist, got %d", got)
	}
}

func TestPolicy_KidPolicyCanBeLighterThanParent(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	light := policyJSON{MinLength: 4, MaxFailedAttempts: 5, LockMinutes: 5}
	res := dad.Do("PUT", "/api/v1/security/password-policies/kid", policyBody(light))
	if res.Status != http.StatusOK {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	got := getPolicies(t, dad)
	if got["kid"].MinLength != 4 || got["parent"].MinLength != 12 {
		t.Fatalf("policies %+v", got)
	}
	createUser(t, dad, "kid", "noa", "abcd")
	kid := api.SeedKid("lior", kidPassword)
	var own policyJSON
	kid.Do("GET", "/api/v1/security/password-policy", nil).JSON(&own)
	if own.MinLength != 4 || own.Role != "kid" {
		t.Fatalf("own policy %+v", own)
	}
}

func TestPolicy_TightenedForcesChangeAtNextLogin(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	strict := policyJSON{MinLength: 16, RequireLower: true, RequireDigit: true, MaxFailedAttempts: 5, LockMinutes: 5}
	if res := dad.Do("PUT", "/api/v1/security/password-policies/kid", policyBody(strict)); res.Status != 200 {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if kid.Do("GET", "/api/v1/auth/me", nil).Status != 200 {
		t.Fatal("existing session must be untouched")
	}
	c := api.NewClient()
	login(c, "noa", kidPassword)
	if !getMe(t, c).PasswordChangeRequired {
		t.Fatal("next sign-in should require a new password")
	}
}
