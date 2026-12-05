package httpapi_test

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

type userJSON struct {
	ID                 int64  `json:"id"`
	Role               string `json:"role"`
	Username           string `json:"username"`
	DisplayName        string `json:"display_name"`
	Language           string `json:"language"`
	PocketMoneyAgorot  int64  `json:"pocket_money_agorot"`
	MinSavingAgorot    int64  `json:"min_saving_agorot"`
	Active             bool   `json:"active"`
	MustChangePassword bool   `json:"must_change_password"`
}

func createUser(t *testing.T, parent *testutil.Client, role, username, plain string) userJSON {
	t.Helper()
	res := parent.Do("POST", "/api/v1/users", map[string]string{
		"role": role, "username": username, "display_name": username, "password": plain})
	if res.Status != http.StatusCreated {
		t.Fatalf("create %s: status %d body %s", username, res.Status, res.Body)
	}
	var u userJSON
	res.JSON(&u)
	return u
}

func TestCreateKid_TemporaryPasswordForcesChange(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := createUser(t, dad, "kid", "noa", "temp-pass-1")
	if !kid.MustChangePassword || kid.Role != "kid" || !kid.Active {
		t.Fatalf("unexpected user %+v", kid)
	}
	c := api.NewClient()
	res := login(c, "noa", "temp-pass-1")
	if res.Status != 200 {
		t.Fatalf("login status %d body %s", res.Status, res.Body)
	}
	if !getMe(t, c).PasswordChangeRequired {
		t.Fatal("session should be flagged")
	}
	if got := c.Do("GET", "/api/v1/auth/me", nil).Status; got != 200 {
		t.Fatalf("me status %d", got)
	}
	if got := c.Do("GET", "/api/v1/security/password-policy", nil).Status; got != 200 {
		t.Fatalf("flagged session must see the policy rules, got %d", got)
	}
	if res := c.Do("PATCH", "/api/v1/me", map[string]string{"language": "en"}); res.ErrorCode() != "password_change_required" {
		t.Fatalf("flagged session reached /me: %d %s", res.Status, res.Body)
	}
}

func TestCreateUser_UsernameTakenCode(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	createUser(t, dad, "kid", "noa", "temp-pass-1")
	res := dad.Do("POST", "/api/v1/users", map[string]string{
		"role": "kid", "username": "NOA", "display_name": "x", "password": "temp-pass-1"})
	if res.Status != http.StatusConflict || res.ErrorCode() != "username_taken" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
}

func TestCreateUser_PolicyFailureListsRules(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	res := dad.Do("POST", "/api/v1/users", map[string]string{
		"role": "kid", "username": "noa", "display_name": "Noa", "password": "abc"})
	if res.Status != http.StatusUnprocessableEntity || res.ErrorCode() != "password_policy_failed" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	var body struct {
		Error struct {
			Rules []string `json:"rules"`
		} `json:"error"`
	}
	res.JSON(&body)
	want := map[string]bool{"min_length": true, "digit": true}
	if len(body.Error.Rules) != 2 {
		t.Fatalf("rules %v", body.Error.Rules)
	}
	for _, r := range body.Error.Rules {
		if !want[r] {
			t.Fatalf("unexpected rule %s in %v", r, body.Error.Rules)
		}
	}
}

func TestResetPassword_RevokesSessions(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kidClient := api.SeedKid("noa", kidPassword)
	if kidClient.Do("GET", "/api/v1/auth/me", nil).Status != 200 {
		t.Fatal("kid session should work")
	}
	res := dad.Do("POST", fmt.Sprintf("/api/v1/users/%d/password", kidClient.UserID), map[string]string{"password": "newtemp-77"})
	if res.Status != http.StatusNoContent {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if got := kidClient.Do("GET", "/api/v1/auth/me", nil).Status; got != 401 {
		t.Fatalf("old session status %d, want 401", got)
	}
	c := api.NewClient()
	if login(c, "noa", kidPassword).Status != 401 {
		t.Fatal("old password should fail")
	}
	if login(c, "noa", "newtemp-77").Status != 200 || !getMe(t, c).PasswordChangeRequired {
		t.Fatal("temporary password should sign in flagged")
	}
	weak := dad.Do("POST", fmt.Sprintf("/api/v1/users/%d/password", kidClient.UserID), map[string]string{"password": "x"})
	if weak.Status != 422 {
		t.Fatalf("weak reset status %d", weak.Status)
	}
	if dad.Do("POST", "/api/v1/users/999999/password", map[string]string{"password": "newtemp-77"}).Status != 404 {
		t.Fatal("unknown user should be 404")
	}
}

func TestChangeOwnPassword_WrongCurrentRejected(t *testing.T) {
	api := testutil.NewAPI(t)
	kid := api.SeedKid("noa", kidPassword)
	res := kid.Do("POST", "/api/v1/me/password", map[string]string{"current_password": "nope-nope-1", "new_password": "another-pass-9"})
	if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_credentials" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if login(api.NewClient(), "noa", kidPassword).Status != 200 {
		t.Fatal("password must be unchanged")
	}
}

func TestChangeOwnPassword_PolicyEnforced(t *testing.T) {
	api := testutil.NewAPI(t)
	kid := api.SeedKid("noa", kidPassword)
	res := kid.Do("POST", "/api/v1/me/password", map[string]string{"current_password": kidPassword, "new_password": "short"})
	if res.Status != 422 || res.ErrorCode() != "password_policy_failed" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
}

func TestChangeOwnPassword_ClearsFlagAndKeepsCurrentSession(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	createUser(t, dad, "kid", "noa", "temp-pass-1")
	first := api.NewClient()
	login(first, "noa", "temp-pass-1")
	other := api.NewClient()
	login(other, "noa", "temp-pass-1")

	res := first.Do("POST", "/api/v1/me/password", map[string]string{"current_password": "temp-pass-1", "new_password": "my-own-pass-5"})
	if res.Status != http.StatusNoContent {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if getMe(t, first).PasswordChangeRequired {
		t.Fatal("current session flag should be cleared")
	}
	if first.Do("PATCH", "/api/v1/me", map[string]string{"language": "en"}).Status != 200 {
		t.Fatal("current session should work normally")
	}
	if other.Do("GET", "/api/v1/auth/me", nil).Status != 401 {
		t.Fatal("other session should be revoked")
	}
	c := api.NewClient()
	login(c, "noa", "my-own-pass-5")
	if getMe(t, c).PasswordChangeRequired {
		t.Fatal("new sign-in should not be flagged")
	}
}

func TestKid_CanChangeOwnLanguageAndPassword_NothingElse(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)

	if res := kid.Do("PATCH", "/api/v1/me", map[string]string{"language": "en"}); res.Status != 200 {
		t.Fatalf("language: %d %s", res.Status, res.Body)
	}
	var u userJSON
	res := dad.Do("GET", "/api/v1/users", nil)
	var list []userJSON
	res.JSON(&list)
	for _, x := range list {
		if x.ID == kid.UserID {
			u = x
		}
	}
	if u.Language != "en" {
		t.Fatalf("language not saved: %+v", u)
	}
	for _, body := range []map[string]any{{"display_name": "Hacker"}, {"language": "xx"}, {"language": "en", "active": false}} {
		if res := kid.Do("PATCH", "/api/v1/me", body); res.Status != 400 || res.ErrorCode() != "invalid_input" {
			t.Fatalf("body %v: status %d %s", body, res.Status, res.Body)
		}
	}
	id := kid.UserID
	for _, tc := range [][2]string{
		{"GET", "/api/v1/users"},
		{"POST", "/api/v1/users"},
		{"PATCH", fmt.Sprintf("/api/v1/users/%d", id)},
		{"POST", fmt.Sprintf("/api/v1/users/%d/password", id)},
		{"GET", "/api/v1/security/password-policies"},
		{"PUT", "/api/v1/security/password-policies/kid"},
	} {
		res := kid.Do(tc[0], tc[1], map[string]string{})
		if res.Status != 403 || res.ErrorCode() != "forbidden" {
			t.Errorf("%s %s: status %d body %s", tc[0], tc[1], res.Status, res.Body)
		}
	}
	if res := kid.Do("GET", "/api/v1/security/password-policy", nil); res.Status != 200 {
		t.Fatalf("own policy: %d %s", res.Status, res.Body)
	}
}

// Two parents deactivating each other at the same moment: exactly one wins.
func TestUpdateUser_LastParentCode(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	api.SeedParent("mom", parentPassword)
	for round := 0; round < 5; round++ {
		if _, err := api.DB.Exec(`UPDATE users SET active = true WHERE role = 'parent'`); err != nil {
			t.Fatal(err)
		}
		dad := api.LoginAs("dad", parentPassword)
		mom := api.LoginAs("mom", parentPassword)
		var wg sync.WaitGroup
		statuses := make([]int, 2)
		codes := make([]string, 2)
		for i, pair := range [][2]*testutil.Client{{dad, mom}, {mom, dad}} {
			wg.Add(1)
			go func() {
				defer wg.Done()
				res := pair[0].Do("PATCH", fmt.Sprintf("/api/v1/users/%d", pair[1].UserID), map[string]any{"active": false})
				statuses[i], codes[i] = res.Status, res.ErrorCode()
			}()
		}
		wg.Wait()
		// The loser is refused either by the last-parent rule (409) or, when the winner's deactivation
		// lands first, because its own session is no longer valid (401).
		ok, refused := 0, 0
		for _, st := range statuses {
			switch st {
			case 200:
				ok++
			case 401, 409:
				refused++
			}
		}
		if ok != 1 || refused != 1 {
			t.Fatalf("round %d: statuses %v, want one 200 and one 401 or 409", round, statuses)
		}
		for i, st := range statuses {
			if st == 409 && codes[i] != "last_parent" {
				t.Fatalf("round %d: refusal code %q, want last_parent", round, codes[i])
			}
		}
	}
}

func TestChangePassword_UnchangedCode(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	createUser(t, dad, "kid", "noa", "temp-pass-1")
	c := api.NewClient()
	login(c, "noa", "temp-pass-1")
	res := c.Do("POST", "/api/v1/me/password", map[string]string{"current_password": "temp-pass-1", "new_password": "temp-pass-1"})
	if res.Status != 400 || res.ErrorCode() != "password_unchanged" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
}

func TestUpdateUser_EmptyPatchRejectedWithoutAudit(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := createUser(t, dad, "kid", "noa", "temp-pass-1")
	var before, after int
	api.DB.QueryRow(`SELECT count(*) FROM audit_log`).Scan(&before)
	res := dad.Do("PATCH", fmt.Sprintf("/api/v1/users/%d", kid.ID), map[string]any{})
	if res.Status != 400 || res.ErrorCode() != "invalid_input" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	api.DB.QueryRow(`SELECT count(*) FROM audit_log`).Scan(&after)
	if before != after {
		t.Fatalf("audit rows %d -> %d", before, after)
	}
}

func TestListUsers_ParentsFirst(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	createUser(t, dad, "kid", "aaa", "temp-pass-1")
	var list []userJSON
	dad.Do("GET", "/api/v1/users", nil).JSON(&list)
	if len(list) != 2 || list[0].Role != "parent" {
		t.Fatalf("order %+v", list)
	}
}

func TestDeactivate_RevokesSessions(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	if res := dad.Do("PATCH", fmt.Sprintf("/api/v1/users/%d", kid.UserID), map[string]any{"active": false}); res.Status != 200 {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if kid.Do("GET", "/api/v1/auth/me", nil).Status != 401 {
		t.Fatal("deactivated user's session should be gone")
	}
	var n int
	if err := api.DB.QueryRow(`SELECT count(*) FROM sessions WHERE user_id = $1`, kid.UserID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("sessions left: %d (%v)", n, err)
	}
}

func TestUpdateUser_SelfDeactivateCode(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	res := dad.Do("PATCH", fmt.Sprintf("/api/v1/users/%d", dad.UserID), map[string]any{"active": false})
	if res.Status != http.StatusConflict || res.ErrorCode() != "cannot_deactivate_self" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
}

func findUserID(t *testing.T, parent *testutil.Client, username string) int64 {
	t.Helper()
	var list []userJSON
	parent.Do("GET", "/api/v1/users", nil).JSON(&list)
	for _, u := range list {
		if u.Username == username {
			return u.ID
		}
	}
	t.Fatalf("user %s not listed", username)
	return 0
}

func TestKidSettings_MinSavingBounds(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := createUser(t, dad, "kid", "noa", "temp-pass-1")
	path := fmt.Sprintf("/api/v1/users/%d", kid.ID)

	for name, body := range map[string]map[string]any{
		"negative min":           {"min_saving_agorot": -1},
		"min above pocket money": {"pocket_money_agorot": 5000, "min_saving_agorot": 5001},
		"min above existing":     {"min_saving_agorot": 10001},
		"negative pocket":        {"pocket_money_agorot": -5},
		"pocket below min":       {"pocket_money_agorot": 1000},
		"bad language":           {"language": "fr"},
		"empty name":             {"display_name": "  "},
	} {
		if res := dad.Do("PATCH", path, body); res.Status != 400 || res.ErrorCode() != "invalid_input" {
			t.Errorf("%s: status %d body %s", name, res.Status, res.Body)
		}
	}
	res := dad.Do("PATCH", path, map[string]any{"pocket_money_agorot": 5000, "min_saving_agorot": 5000, "display_name": "Noa K"})
	if res.Status != 200 {
		t.Fatalf("valid update: %d %s", res.Status, res.Body)
	}
	var u userJSON
	res.JSON(&u)
	if u.PocketMoneyAgorot != 5000 || u.MinSavingAgorot != 5000 || u.DisplayName != "Noa K" {
		t.Fatalf("got %+v", u)
	}
	if dad.Do("PATCH", "/api/v1/users/999999", map[string]any{"active": true}).Status != 404 {
		t.Fatal("unknown user should be 404")
	}
}

func TestAudit_RecordsActorAndNeverPasswords(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := createUser(t, dad, "kid", "noa", "secret-temp-1")
	dad.Do("POST", fmt.Sprintf("/api/v1/users/%d/password", kid.ID), map[string]string{"password": "secret-reset-2"})
	dad.Do("PATCH", fmt.Sprintf("/api/v1/users/%d", kid.ID), map[string]any{"min_saving_agorot": 100})
	login(api.NewClient(), "noa", "secret-reset-2")
	nc := api.NewClient()
	login(nc, "noa", "secret-reset-2")
	nc.Do("POST", "/api/v1/me/password", map[string]string{"current_password": "secret-reset-2", "new_password": "secret-own-3"})

	rows, err := api.DB.Query(`SELECT actor_id, action, detail::text FROM audit_log ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	actions := map[string]int64{}
	for rows.Next() {
		var actor int64
		var action, detail string
		if err := rows.Scan(&actor, &action, &detail); err != nil {
			t.Fatal(err)
		}
		actions[action] = actor
		if strings.Contains(detail, "secret-") || strings.Contains(detail, "argon2") {
			t.Fatalf("audit detail leaks a password: %s", detail)
		}
	}
	for action, actor := range map[string]int64{
		"user.create": dad.UserID, "user.password_reset": dad.UserID,
		"user.update": dad.UserID, "user.password_change": kid.ID,
	} {
		if got, ok := actions[action]; !ok || got != actor {
			t.Errorf("action %s: actor %d (present %v), want %d", action, got, ok, actor)
		}
	}
}

// With the account one failure short of the lock, a wrong current password races the right one.
// Serially there are two outcomes: the right one runs first (password changed, so the wrong guess
// then fails against the new password and the counter ends at 1, no lock) or the wrong one runs
// first (locked, counter 0, the right one refused). A change together with a cleared lock and
// counter 0 means the right guess got in after the lock was set.
func TestChangeOwnPassword_RaceBetweenWrongAndRightGuessCannotBypassLock(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedKid("noa", kidPassword)
	var originalHash string
	if err := api.DB.QueryRow(`SELECT password_hash FROM users WHERE username = 'noa'`).Scan(&originalHash); err != nil {
		t.Fatal(err)
	}
	for round := 0; round < 6; round++ {
		if _, err := api.DB.Exec(`UPDATE users SET password_hash = $1, failed_attempts = 4, locked_until = NULL WHERE username = 'noa'`, originalHash); err != nil {
			t.Fatal(err)
		}
		wrongClient := api.LoginAs("noa", kidPassword)
		rightClient := api.LoginAs("noa", kidPassword)
		if _, err := api.DB.Exec(`UPDATE users SET failed_attempts = 4 WHERE username = 'noa'`); err != nil {
			t.Fatal(err)
		}
		statuses := make(chan int, 2)
		var wg sync.WaitGroup
		for _, guess := range []struct {
			client  *testutil.Client
			current string
		}{{wrongClient, "Wrong-pass-123!"}, {rightClient, kidPassword}} {
			wg.Add(1)
			go func() {
				defer wg.Done()
				res := guess.client.Do("POST", "/api/v1/me/password", map[string]string{"current_password": guess.current, "new_password": "brand-new-pass-77"})
				statuses <- res.Status
			}()
		}
		wg.Wait()
		close(statuses)
		changed := false
		for status := range statuses {
			changed = changed || status == http.StatusNoContent || status == http.StatusOK
		}
		var locked bool
		var failed int
		if err := api.DB.QueryRow(`SELECT locked_until IS NOT NULL, failed_attempts FROM users WHERE username = 'noa'`).Scan(&locked, &failed); err != nil {
			t.Fatal(err)
		}
		rightFirst := changed && !locked && failed == 1
		wrongFirst := !changed && locked && failed == 0
		if !rightFirst && !wrongFirst {
			t.Fatalf("round %d: changed=%v locked=%v failed_attempts=%d is not a serial outcome", round, changed, locked, failed)
		}
	}
}
