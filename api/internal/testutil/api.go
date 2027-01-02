package testutil

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// API is the real router on a fresh test database with a controllable clock.
// Note: package testutil imports store/service/httpapi, so those packages' own
// tests must be external (package x_test) to avoid an import cycle.
type API struct {
	T      *testing.T
	DB     *sql.DB
	Store  *store.Store
	Auth   *service.Auth
	Clock  *clock.FixedClock
	Ledger *service.Ledger
	Job    *service.InterestJob
	// Engine and Awards are the reward collaborators, wired to the job and the ledger as in main.
	Engine *service.RewardEngine
	Awards *service.Awards
	// Requests is the deposit request service (plan 4), wired as in main.
	Requests *service.DepositRequests
	// Handler serves requests; tests may wrap it or mount extra routes before creating clients.
	Handler http.Handler
}

// NewAPI starts the clock at 2026-06-15 09:00 Asia/Jerusalem.
func NewAPI(t *testing.T) *API {
	t.Helper()
	return NewAPIOn(t, NewDB(t))
}

// NewAPIOn is NewAPI on a pool the caller has already opened on a migrated schema.
func NewAPIOn(t *testing.T, d *sql.DB) *API {
	t.Helper()
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatal(err)
	}
	clk := clock.Fixed(time.Date(2026, 6, 15, 9, 0, 0, 0, loc))
	st := store.New(d)
	auth, err := service.NewAuth(st, clk)
	if err != nil {
		t.Fatal(err)
	}
	people := service.NewPeople(st, clk)
	plans := service.NewPlans(st, clk, loc)
	ledger := service.NewLedger(st, plans, clk, loc)
	job := service.NewInterestJob(st, clk, loc)
	ledger.Settler = job
	settings := service.NewRewardSettings(st, clk, loc)
	awards := service.NewAwards(st, clk, loc, plans, settings)
	engine := service.NewRewardEngine(st, clk, loc, settings, awards)
	job.AfterMonthClosed = engine.AfterMonthClosed
	job.AfterRun = engine.AfterRun
	ledger.AfterChange = engine.AfterLedgerChange
	awards.AfterChange = engine.AfterLedgerChange
	requests := service.NewDepositRequests(st, clk, loc, plans, ledger, settings)
	return &API{T: t, DB: d, Store: st, Auth: auth, Clock: clk, Ledger: ledger, Job: job, Engine: engine, Awards: awards, Requests: requests,
		Handler: httpapi.NewRouter(httpapi.SQLPinger(d), httpapi.Deps{Auth: auth, People: people, PlanTypes: service.NewPlanTypes(st), Plans: plans, Ledger: ledger,
			Reports: service.NewReports(st, plans, clk, loc), Idempotency: st, Clock: clk,
			RewardSettings: settings, StreakRules: service.NewStreakRules(st, clk, loc, settings),
			Challenges: service.NewChallenges(st, clk, loc), Achievements: service.NewAchievements(st, clk, loc),
			Awards: awards, Recaps: service.NewRecaps(st, clk, loc),
			RewardViews:     service.NewRewardViews(st, clk, loc, settings),
			Insights:        service.NewInsights(st, clk, loc, plans, settings),
			DepositRequests: requests, Reminders: service.NewReminders(st, clk, loc, settings)})}
}

// RunJob runs the interest job once and fails the test on any error in its summary.
func (a *API) RunJob() service.RunSummary {
	a.T.Helper()
	summary, err := a.Job.Run(a.T.Context())
	if err != nil {
		a.T.Fatalf("interest job: %v", err)
	}
	if len(summary.Errors) != 0 {
		a.T.Fatalf("interest job errors: %v", summary.Errors)
	}
	return summary
}

// Client is an HTTP client with its own cookie jar.
type Client struct {
	api      *API
	cookies  map[string]string
	UserID   int64
	Username string
}

// NewClient returns an anonymous client.
func (a *API) NewClient() *Client {
	return &Client{api: a, cookies: map[string]string{}}
}

// Response is a recorded reply.
type Response struct {
	t      *testing.T
	Status int
	Header http.Header
	Body   []byte
}

// JSON decodes the body into v.
func (r *Response) JSON(v any) {
	r.t.Helper()
	if err := json.Unmarshal(r.Body, v); err != nil {
		r.t.Fatalf("decode response %q: %v", r.Body, err)
	}
}

// ErrorCode returns error.code from an error body ("" if none).
func (r *Response) ErrorCode() string {
	var e struct {
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	_ = json.Unmarshal(r.Body, &e)
	return e.Error.Code
}

// Do sends a request; a non-nil body is JSON-encoded and sent with Content-Type application/json.
func (c *Client) Do(method, path string, body any) *Response {
	c.api.T.Helper()
	return c.DoRaw(method, path, body, "application/json")
}

// DoRaw is Do with an explicit Content-Type ("" sends none).
func (c *Client) DoRaw(method, path string, body any, contentType string) *Response {
	c.api.T.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			c.api.T.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	for name, value := range c.cookies {
		req.AddCookie(&http.Cookie{Name: name, Value: value})
	}
	rec := httptest.NewRecorder()
	c.api.Handler.ServeHTTP(rec, req)
	res := rec.Result()
	for _, ck := range res.Cookies() {
		if ck.MaxAge < 0 || ck.Value == "" {
			delete(c.cookies, ck.Name)
		} else {
			c.cookies[ck.Name] = ck.Value
		}
	}
	return &Response{t: c.api.T, Status: rec.Code, Header: res.Header, Body: rec.Body.Bytes()}
}

// LoginAs signs in and returns the client; it fails the test if sign-in is refused.
func (a *API) LoginAs(username, plain string) *Client {
	a.T.Helper()
	c := a.NewClient()
	res := c.Do("POST", "/api/v1/auth/login", map[string]string{"username": username, "password": plain})
	if res.Status != http.StatusOK {
		a.T.Fatalf("login as %s: status %d body %s", username, res.Status, res.Body)
	}
	var me struct {
		ID int64 `json:"id"`
	}
	res.JSON(&me)
	c.UserID, c.Username = me.ID, username
	return c
}

func (a *API) seed(role, username, plain string) *Client {
	a.T.Helper()
	hash, err := password.Hash(plain)
	if err != nil {
		a.T.Fatal(err)
	}
	_, err = a.Store.InsertUser(a.T.Context(), store.NewUser{
		Role: role, Username: username, DisplayName: username,
		PasswordHash: hash, PasswordSetAt: a.Clock.Now(),
	})
	if err != nil {
		a.T.Fatalf("seed %s: %v", username, err)
	}
	return a.LoginAs(username, plain)
}

// SeedParent inserts a parent directly (no must_change_password) and signs in.
// The password must satisfy the parent policy or the session will be flagged.
func (a *API) SeedParent(username, plain string) *Client {
	a.T.Helper()
	return a.seed(store.RoleParent, username, plain)
}

// SeedKid is SeedParent for a kid; the password must satisfy the kid policy.
func (a *API) SeedKid(username, plain string) *Client {
	a.T.Helper()
	return a.seed(store.RoleKid, username, plain)
}

// Cookie returns the jar's value for name ("" if absent).
func (c *Client) Cookie(name string) string { return c.cookies[name] }

// SetCookie plants a cookie in the jar (e.g. to replay a revoked token).
func (c *Client) SetCookie(name, value string) { c.cookies[name] = value }
