package httpapi_test

import (
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const (
	parentPassword = "Parent-pass-123!"
	kidPassword    = "kidpass123"
)

type me struct {
	ID                     int64  `json:"id"`
	Role                   string `json:"role"`
	Username               string `json:"username"`
	DisplayName            string `json:"display_name"`
	Language               string `json:"language"`
	PasswordChangeRequired bool   `json:"password_change_required"`
}

func login(c *testutil.Client, username, plain string) *testutil.Response {
	return c.Do("POST", "/api/v1/auth/login", map[string]string{"username": username, "password": plain})
}

func advance(api *testutil.API, d time.Duration) { api.Clock.Set(api.Clock.Now().Add(d)) }

func getMe(t *testing.T, c *testutil.Client) me {
	t.Helper()
	res := c.Do("GET", "/api/v1/auth/me", nil)
	if res.Status != 200 {
		t.Fatalf("me: status %d body %s", res.Status, res.Body)
	}
	var m me
	res.JSON(&m)
	return m
}

func TestLogin_Success_SetsCookieAndMe(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)

	c := api.NewClient()
	res := login(c, "dad", parentPassword)
	if res.Status != 200 {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	var cookie *http.Cookie
	for _, ck := range (&http.Response{Header: res.Header}).Cookies() {
		if ck.Name == "bank_session" {
			cookie = ck
		}
	}
	if cookie == nil {
		t.Fatal("no bank_session cookie")
	}
	if !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode || cookie.Path != "/" || cookie.Secure {
		t.Fatalf("cookie attributes wrong: %+v", cookie)
	}
	// 32 random bytes in unpadded base64url is 43 characters.
	if len(cookie.Value) != 43 {
		t.Fatalf("token length %d", len(cookie.Value))
	}
	m := getMe(t, c)
	if m.Username != "dad" || m.Role != "parent" || m.PasswordChangeRequired {
		t.Fatalf("me = %+v", m)
	}
	// Only the hash of the token is stored.
	var n int
	if err := api.DB.QueryRow(`SELECT count(*) FROM sessions WHERE token_hash = convert_to($1, 'UTF8')`, cookie.Value).Scan(&n); err != nil || n != 0 {
		t.Fatalf("raw token stored? n=%d err=%v", n, err)
	}
	raw, err := base64.RawURLEncoding.DecodeString(cookie.Value)
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256([]byte(cookie.Value))
	if len(raw) != 32 {
		t.Fatalf("token is %d bytes, want 32", len(raw))
	}
	if err := api.DB.QueryRow(`SELECT count(*) FROM sessions WHERE token_hash = $1`, sum[:]).Scan(&n); err != nil || n != 1 {
		t.Fatalf("sha256(token) not stored: n=%d err=%v", n, err)
	}
}

// sessionCookie returns the bank_session cookie set by a response, or nil.
func sessionCookie(res *testutil.Response) *http.Cookie {
	for _, ck := range (&http.Response{Header: res.Header}).Cookies() {
		if ck.Name == httpapi.SessionCookieName {
			return ck
		}
	}
	return nil
}

func TestLogin_CookieMaxAgeMatchesIdleTimeout(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	api.SeedKid("sam", kidPassword)

	cases := map[string]struct {
		username string
		password string
		maxAge   int
	}{
		"parent": {username: "dad", password: parentPassword, maxAge: 86400},
		"kid":    {username: "sam", password: kidPassword, maxAge: 2592000},
	}
	for name, tc := range cases {
		res := login(api.NewClient(), tc.username, tc.password)
		cookie := sessionCookie(res)
		if cookie == nil {
			t.Fatalf("%s: no bank_session cookie", name)
		}
		if cookie.MaxAge != tc.maxAge {
			t.Errorf("%s: Max-Age %d, want %d", name, cookie.MaxAge, tc.maxAge)
		}
	}
}

func TestRequireAuth_RefreshesCookie(t *testing.T) {
	api := testutil.NewAPI(t)
	probe(api)
	api.SeedParent("dad", parentPassword)
	api.SeedKid("sam", kidPassword)

	cases := map[string]struct {
		username string
		password string
		maxAge   int
	}{
		"parent": {username: "dad", password: parentPassword, maxAge: 86400},
		"kid":    {username: "sam", password: kidPassword, maxAge: 2592000},
	}
	for name, tc := range cases {
		c := api.LoginAs(tc.username, tc.password)
		token := c.Cookie(httpapi.SessionCookieName)
		res := c.Do("GET", "/api/v1/auth/me", nil)
		if res.Status != 200 {
			t.Fatalf("%s: me %d %s", name, res.Status, res.Body)
		}
		cookie := sessionCookie(res)
		if cookie == nil {
			t.Fatalf("%s: authenticated request set no cookie", name)
		}
		if cookie.Value != token {
			t.Errorf("%s: refreshed cookie carries a different token", name)
		}
		if cookie.MaxAge != tc.maxAge {
			t.Errorf("%s: refreshed Max-Age %d, want %d", name, cookie.MaxAge, tc.maxAge)
		}
		if !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode || cookie.Path != "/" {
			t.Errorf("%s: refreshed cookie attributes wrong: %+v", name, cookie)
		}
	}
}

func TestRequireAuth_NoCookieOnRejectedRequest(t *testing.T) {
	api := testutil.NewAPI(t)
	probe(api)
	api.SeedParent("dad", parentPassword)

	anonymous := api.NewClient().Do("GET", "/api/v1/probe/any", nil)
	if anonymous.Status != 401 {
		t.Fatalf("anonymous: %d %s", anonymous.Status, anonymous.Body)
	}
	if cookie := sessionCookie(anonymous); cookie != nil {
		t.Errorf("anonymous 401 set a cookie: %+v", cookie)
	}

	bogus := api.NewClient()
	bogus.SetCookie(httpapi.SessionCookieName, "not-a-real-token")
	rejected := bogus.Do("GET", "/api/v1/probe/any", nil)
	if rejected.Status != 401 {
		t.Fatalf("bogus token: %d %s", rejected.Status, rejected.Body)
	}
	if cookie := sessionCookie(rejected); cookie != nil {
		t.Errorf("rejected 401 set a cookie: %+v", cookie)
	}
}

func TestLogin_UnknownWrongAndInactiveLookTheSame(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	api.SeedKid("sam", kidPassword)
	if _, err := api.DB.Exec(`UPDATE users SET active = false WHERE username = 'sam'`); err != nil {
		t.Fatal(err)
	}
	c := api.NewClient()
	cases := map[string][2]string{
		"unknown":  {"nobody", parentPassword},
		"wrong":    {"dad", "Wrong-pass-123!"},
		"inactive": {"sam", kidPassword},
	}
	for name, cred := range cases {
		res := login(c, cred[0], cred[1])
		if res.Status != 401 || res.ErrorCode() != httpapi.CodeInvalidCredentials {
			t.Errorf("%s: status %d code %q", name, res.Status, res.ErrorCode())
		}
	}
}

func TestLogin_LocksAfterMaxFailedAttempts(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	c := api.NewClient()
	for i := 1; i <= 5; i++ {
		if res := login(c, "dad", "Wrong-pass-123!"); res.ErrorCode() != httpapi.CodeInvalidCredentials {
			t.Fatalf("attempt %d: %d %s", i, res.Status, res.Body)
		}
	}
	res := login(c, "dad", parentPassword)
	if res.Status != 423 || res.ErrorCode() != httpapi.CodeAccountLocked {
		t.Fatalf("sixth attempt: %d %s", res.Status, res.Body)
	}
	advance(api, 4*time.Minute)
	if res := login(c, "dad", parentPassword); res.ErrorCode() != httpapi.CodeAccountLocked {
		t.Fatalf("after 4 minutes: %d %s", res.Status, res.Body)
	}
	advance(api, 61*time.Second)
	if res := login(c, "dad", parentPassword); res.Status != 200 {
		t.Fatalf("after 5 minutes: %d %s", res.Status, res.Body)
	}
}

func TestLogin_SuccessResetsFailedAttempts(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	c := api.NewClient()
	for round := 0; round < 3; round++ {
		for i := 0; i < 4; i++ {
			login(c, "dad", "Wrong-pass-123!")
		}
		if res := login(c, "dad", parentPassword); res.Status != 200 {
			t.Fatalf("round %d: %d %s", round, res.Status, res.Body)
		}
	}
}

func TestLogin_UsernameIsCaseInsensitive(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("Dad", parentPassword)
	if res := login(api.NewClient(), "dAD", parentPassword); res.Status != 200 {
		t.Fatalf("%d %s", res.Status, res.Body)
	}
}

func TestLogin_RejectsOversizedPasswordAndBadBody(t *testing.T) {
	api := testutil.NewAPI(t)
	c := api.NewClient()
	if res := login(c, "dad", strings.Repeat("a", httpapi.MaxPasswordBytes+1)); res.Status != 400 || res.ErrorCode() != httpapi.CodeInvalidInput {
		t.Fatalf("oversized: %d %s", res.Status, res.Body)
	}
	if res := c.Do("POST", "/api/v1/auth/login", map[string]string{"username": "dad", "extra": "x"}); res.Status != 400 {
		t.Fatalf("unknown field: %d %s", res.Status, res.Body)
	}
	huge := strings.Repeat("a", httpapi.MaxBodyBytes+10)
	if res := c.Do("POST", "/api/v1/auth/login", map[string]string{"username": huge, "password": "x"}); res.Status != 400 {
		t.Fatalf("huge body: %d", res.Status)
	}
}

func TestLogin_FlagsPasswordChange_WhenMustChange(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	if _, err := api.DB.Exec(`UPDATE users SET must_change_password = true`); err != nil {
		t.Fatal(err)
	}
	if m := getMe(t, api.LoginAs("dad", parentPassword)); !m.PasswordChangeRequired {
		t.Fatal("not flagged")
	}
}

func TestLogin_FlagsPasswordChange_WhenExpired(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	if _, err := api.DB.Exec(`UPDATE password_policies SET expiry_days = 30 WHERE role = 'parent'`); err != nil {
		t.Fatal(err)
	}
	if m := getMe(t, api.LoginAs("dad", parentPassword)); m.PasswordChangeRequired {
		t.Fatal("flagged before expiry")
	}
	advance(api, 31*24*time.Hour)
	if m := getMe(t, api.LoginAs("dad", parentPassword)); !m.PasswordChangeRequired {
		t.Fatal("not flagged after expiry")
	}
}

func TestLogout_ClearsCookie(t *testing.T) {
	api := testutil.NewAPI(t)
	c := api.SeedParent("dad", parentPassword)

	res := c.Do("POST", "/api/v1/auth/logout", nil)
	if res.Status != 204 {
		t.Fatalf("logout: %d %s", res.Status, res.Body)
	}
	var sessionCookies []*http.Cookie
	for _, ck := range (&http.Response{Header: res.Header}).Cookies() {
		if ck.Name == httpapi.SessionCookieName {
			sessionCookies = append(sessionCookies, ck)
		}
	}
	if len(sessionCookies) != 1 {
		t.Fatalf("logout set %d bank_session cookies, want exactly 1", len(sessionCookies))
	}
	if sessionCookies[0].Value != "" || sessionCookies[0].MaxAge >= 0 {
		t.Fatalf("logout cookie not cleared: %+v", sessionCookies[0])
	}
}

func TestLogin_FlagsPasswordChange_WhenPolicyTightened(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	if _, err := api.DB.Exec(`UPDATE password_policies SET min_length = 20 WHERE role = 'parent'`); err != nil {
		t.Fatal(err)
	}
	if m := getMe(t, api.LoginAs("dad", parentPassword)); !m.PasswordChangeRequired {
		t.Fatal("not flagged")
	}
}

// probe mounts routes the real router does not have yet, behind the real middleware.
func probe(api *testutil.API) {
	mux := http.NewServeMux()
	ok := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { httpapi.WriteJSON(w, 200, map[string]string{"ok": "1"}) })
	mux.Handle("GET /api/v1/probe/any", httpapi.RequireAuth(api.Auth, false)(ok))
	mux.Handle("GET /api/v1/probe/parent", httpapi.RequireAuth(api.Auth, false)(httpapi.RequireParent(ok)))
	mux.Handle("/", api.Handler)
	api.Handler = mux
}

func TestFlaggedSession_BlockedFromOtherRoutes(t *testing.T) {
	api := testutil.NewAPI(t)
	probe(api)
	api.SeedParent("dad", parentPassword)
	if _, err := api.DB.Exec(`UPDATE users SET must_change_password = true`); err != nil {
		t.Fatal(err)
	}
	c := api.LoginAs("dad", parentPassword)
	res := c.Do("GET", "/api/v1/probe/any", nil)
	if res.Status != 403 || res.ErrorCode() != httpapi.CodePasswordChangeNeeded {
		t.Fatalf("probe: %d %s", res.Status, res.Body)
	}
	if res := c.Do("GET", "/api/v1/auth/me", nil); res.Status != 200 {
		t.Fatalf("me: %d", res.Status)
	}
	if res := c.Do("POST", "/api/v1/auth/logout", nil); res.Status != 204 {
		t.Fatalf("logout: %d", res.Status)
	}
}

func TestSession_IdleExpiry_ParentAndKid(t *testing.T) {
	api := testutil.NewAPI(t)
	parent := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("sam", kidPassword)

	advance(api, 24*time.Hour+time.Minute)
	if res := parent.Do("GET", "/api/v1/auth/me", nil); res.Status != 401 || res.ErrorCode() != httpapi.CodeUnauthenticated {
		t.Fatalf("parent after 24h01m: %d %s", res.Status, res.Body)
	}
	if res := kid.Do("GET", "/api/v1/auth/me", nil); res.Status != 200 {
		t.Fatalf("kid after 1 day: %d", res.Status)
	}

	advance(api, 29*24*time.Hour)
	if res := kid.Do("GET", "/api/v1/auth/me", nil); res.Status != 200 {
		t.Fatalf("kid after 29 days idle: %d", res.Status)
	}
	advance(api, 30*24*time.Hour+time.Minute)
	if res := kid.Do("GET", "/api/v1/auth/me", nil); res.Status != 401 {
		t.Fatalf("kid after 30d01m idle: %d", res.Status)
	}
}

func TestSession_UseRefreshesIdleTimer(t *testing.T) {
	api := testutil.NewAPI(t)
	parent := api.SeedParent("dad", parentPassword)
	for i := 0; i < 3; i++ {
		advance(api, 20*time.Hour)
		if res := parent.Do("GET", "/api/v1/auth/me", nil); res.Status != 200 {
			t.Fatalf("step %d: %d", i, res.Status)
		}
	}
}

func TestSession_RevokedOnDeactivate(t *testing.T) {
	api := testutil.NewAPI(t)
	kid := api.SeedKid("sam", kidPassword)
	if _, err := api.DB.Exec(`UPDATE users SET active = false WHERE username = 'sam'`); err != nil {
		t.Fatal(err)
	}
	if res := kid.Do("GET", "/api/v1/auth/me", nil); res.Status != 401 {
		t.Fatalf("status %d", res.Status)
	}
}

func TestLogout_InvalidatesToken(t *testing.T) {
	api := testutil.NewAPI(t)
	c := api.SeedParent("dad", parentPassword)
	token := c.Cookie("bank_session")
	if token == "" {
		t.Fatal("no token")
	}
	if res := c.Do("POST", "/api/v1/auth/logout", nil); res.Status != 204 {
		t.Fatalf("logout: %d", res.Status)
	}
	// Replay the old token with a fresh client: the server must have revoked it.
	replay := api.NewClient()
	replay.SetCookie("bank_session", token)
	if res := replay.Do("GET", "/api/v1/auth/me", nil); res.Status != 401 {
		t.Fatalf("replayed token: %d", res.Status)
	}
}

func TestRequireParent_KidGetsForbidden(t *testing.T) {
	api := testutil.NewAPI(t)
	probe(api)
	parent := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("sam", kidPassword)
	if res := kid.Do("GET", "/api/v1/probe/parent", nil); res.Status != 403 || res.ErrorCode() != httpapi.CodeForbidden {
		t.Fatalf("kid: %d %s", res.Status, res.Body)
	}
	if res := parent.Do("GET", "/api/v1/probe/parent", nil); res.Status != 200 {
		t.Fatalf("parent: %d", res.Status)
	}
	if res := api.NewClient().Do("GET", "/api/v1/probe/parent", nil); res.Status != 401 {
		t.Fatalf("anonymous: %d", res.Status)
	}
}

func TestWrite_RequiresJSONContentType(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	c := api.NewClient()
	body := map[string]string{"username": "dad", "password": parentPassword}
	for _, ct := range []string{"", "text/plain", "application/x-www-form-urlencoded"} {
		res := c.DoRaw("POST", "/api/v1/auth/login", body, ct)
		if res.Status != 400 || res.ErrorCode() != httpapi.CodeInvalidInput {
			t.Errorf("content-type %q: %d %s", ct, res.Status, res.Body)
		}
	}
	if res := c.DoRaw("POST", "/api/v1/auth/login", body, "application/json; charset=utf-8"); res.Status != 200 {
		t.Errorf("json with charset: %d %s", res.Status, res.Body)
	}
}

// attempt is one concurrent sign-in outcome.
type attempt struct {
	status int
	code   string
}

func fire(api *testutil.API, n int, username, plain string, out chan<- attempt, wg *sync.WaitGroup) {
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res := login(api.NewClient(), username, plain)
			out <- attempt{res.Status, res.ErrorCode()}
		}()
	}
}

func TestLogin_ParallelWrongGuessesLockTheAccount(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	out := make(chan attempt, 16)
	var wg sync.WaitGroup
	fire(api, 5, "dad", "Wrong-pass-123!", out, &wg)
	wg.Wait()
	if res := login(api.NewClient(), "dad", parentPassword); res.Status != 423 || res.ErrorCode() != httpapi.CodeAccountLocked {
		t.Fatalf("right password after parallel guesses: %d %s", res.Status, res.Body)
	}
}

// With the account one failure short of the lock, a wrong guess races a correct one.
// Serially there are only two outcomes: the correct guess runs first (session issued,
// counter reset then bumped to 1, no lock) or the wrong guess runs first (locked,
// counter 0, correct guess refused). A session together with a cleared lock and
// counter 0 means the correct guess got in after the lock was set.
func TestLogin_RaceBetweenWrongAndRightGuessCannotBypassLock(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	for round := 0; round < 6; round++ {
		if _, err := api.DB.Exec(`UPDATE users SET failed_attempts = 4, locked_until = NULL`); err != nil {
			t.Fatal(err)
		}
		out := make(chan attempt, 2)
		var wg sync.WaitGroup
		fire(api, 1, "dad", "Wrong-pass-123!", out, &wg)
		fire(api, 1, "dad", parentPassword, out, &wg)
		wg.Wait()
		close(out)
		succeeded := false
		for a := range out {
			succeeded = succeeded || a.status == 200
		}
		var locked bool
		var failed int
		if err := api.DB.QueryRow(`SELECT locked_until IS NOT NULL, failed_attempts FROM users`).Scan(&locked, &failed); err != nil {
			t.Fatal(err)
		}
		serialRightFirst := succeeded && !locked && failed == 1
		serialWrongFirst := !succeeded && locked && failed == 0
		if !serialRightFirst && !serialWrongFirst {
			t.Fatalf("round %d: succeeded=%v locked=%v failed_attempts=%d is not a serial outcome", round, succeeded, locked, failed)
		}
	}
}

func TestMe_IncludesLanguage(t *testing.T) {
	api := testutil.NewAPI(t)
	kid := api.SeedKid("noa", kidPassword)
	if got := getMe(t, kid).Language; got != "he" {
		t.Fatalf("default language %q, want he", got)
	}
	if res := kid.Do("PATCH", "/api/v1/me", map[string]string{"language": "en"}); res.Status != 200 {
		t.Fatalf("set language: %d %s", res.Status, res.Body)
	}
	if got := getMe(t, kid).Language; got != "en" {
		t.Fatalf("language %q after change, want en", got)
	}
}
