package httpapi_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// access says who may call a route.
type access int

const (
	accessPublic access = iota // no session needed
	accessAnyone               // any signed-in user, own data only
	accessParent               // parents only
)

// matrixIDs are the real ids a row's path template and body are filled with.
type matrixIDs struct {
	kidA, kidB, planA, planB, entryA, entryB, planTypeID int64
	// extra holds ids an area's seed<Area>Matrix creates (for example a rule or an award), by name.
	extra map[string]int64
}

// matrixRow is one route: its access class, a concrete request, and what a parent gets back.
// otherPath, when set, is the same request aimed at kid B's data.
type matrixRow struct {
	pattern      string
	access       access
	path         func(ids matrixIDs, other bool) string
	body         func(ids matrixIDs) any
	parentStatus int
	// kidMayWrite marks the only state-changing routes a kid may succeed on.
	kidMayWrite bool
	kidStatus   int
	scoped      bool   // a kid gets 404 on kid B's data
	publicCode  string // the error code a public route gives anonymous callers
}

func fixed(path string) func(matrixIDs, bool) string {
	return func(matrixIDs, bool) string { return path }
}

func planRoute(suffix string) func(matrixIDs, bool) string {
	return func(ids matrixIDs, other bool) string {
		id := ids.planA
		if other {
			id = ids.planB
		}
		return fmt.Sprintf("/api/v1/plans/%d%s", id, suffix)
	}
}

func matrixRows() []matrixRow {
	const base = "/api/v1"
	empty := func(matrixIDs) any { return nil }
	rows := []matrixRow{
		{pattern: "GET /api/v1/health", access: accessPublic, path: fixed(base + "/health"), parentStatus: 200},
		{pattern: "POST /api/v1/auth/login", access: accessPublic, path: fixed(base + "/auth/login"),
			body:         func(matrixIDs) any { return map[string]string{"username": "dad", "password": "wrong-password"} },
			parentStatus: 401, publicCode: "invalid_credentials"},
		{pattern: "POST /api/v1/auth/logout", access: accessAnyone, path: fixed(base + "/auth/logout"), body: empty,
			parentStatus: 204, kidMayWrite: true, kidStatus: 204},
		{pattern: "GET /api/v1/auth/me", access: accessAnyone, path: fixed(base + "/auth/me"), parentStatus: 200, kidStatus: 200},

		{pattern: "GET /api/v1/users", access: accessParent, path: fixed(base + "/users"), parentStatus: 200},
		{pattern: "POST /api/v1/users", access: accessParent, path: fixed(base + "/users"),
			body: func(matrixIDs) any {
				return map[string]string{"role": "kid", "username": "newkid", "display_name": "New Kid", "password": "temp-pass-1"}
			}, parentStatus: 201},
		{pattern: "PATCH /api/v1/users/{id}", access: accessParent,
			path:         func(ids matrixIDs, _ bool) string { return fmt.Sprintf("%s/users/%d", base, ids.kidB) },
			body:         func(matrixIDs) any { return map[string]string{"display_name": "Bee"} },
			parentStatus: 200},
		{pattern: "POST /api/v1/users/{id}/password", access: accessParent,
			path:         func(ids matrixIDs, _ bool) string { return fmt.Sprintf("%s/users/%d/password", base, ids.kidB) },
			body:         func(matrixIDs) any { return map[string]string{"password": "reset-pass-1"} },
			parentStatus: 204},
		{pattern: "GET /api/v1/security/password-policies", access: accessParent, path: fixed(base + "/security/password-policies"), parentStatus: 200},
		{pattern: "PUT /api/v1/security/password-policies/{role}", access: accessParent, path: fixed(base + "/security/password-policies/kid"),
			body: func(matrixIDs) any {
				return map[string]any{"min_length": 8, "require_lower": true, "require_upper": false, "require_digit": true,
					"require_symbol": false, "allow_username": false, "expiry_days": 0, "max_failed_attempts": 5, "lock_minutes": 5}
			}, parentStatus: 200},
		{pattern: "POST /api/v1/me/password", access: accessAnyone, path: fixed(base + "/me/password"),
			body: func(matrixIDs) any {
				return map[string]string{"current_password": "unused", "new_password": "unused"}
			}, parentStatus: 204, kidMayWrite: true, kidStatus: 204},
		{pattern: "PATCH /api/v1/me", access: accessAnyone, path: fixed(base + "/me"),
			body:         func(matrixIDs) any { return map[string]string{"language": "he"} },
			parentStatus: 200, kidMayWrite: true, kidStatus: 200},
		{pattern: "GET /api/v1/security/password-policy", access: accessAnyone, path: fixed(base + "/security/password-policy"), parentStatus: 200, kidStatus: 200},

		{pattern: "GET /api/v1/plan-types", access: accessParent, path: fixed(base + "/plan-types"), parentStatus: 200},
		{pattern: "POST /api/v1/plan-types", access: accessParent, path: fixed(base + "/plan-types"),
			body: func(matrixIDs) any { return matrixPlanType("Another") }, parentStatus: 201},
		{pattern: "GET /api/v1/plan-types/{id}", access: accessParent,
			path:         func(ids matrixIDs, _ bool) string { return fmt.Sprintf("%s/plan-types/%d", base, ids.planTypeID) },
			parentStatus: 200},
		{pattern: "PATCH /api/v1/plan-types/{id}", access: accessParent,
			path:         func(ids matrixIDs, _ bool) string { return fmt.Sprintf("%s/plan-types/%d", base, ids.planTypeID) },
			body:         func(matrixIDs) any { return map[string]string{"description": "changed"} },
			parentStatus: 200},

		{pattern: "GET /api/v1/plans", access: accessAnyone, path: fixed(base + "/plans"), parentStatus: 200, kidStatus: 200},
		{pattern: "POST /api/v1/plans", access: accessParent, path: fixed(base + "/plans"),
			body: func(ids matrixIDs) any {
				return map[string]any{"kid_id": ids.kidA, "plan_type_id": ids.planTypeID, "name": "Second"}
			}, parentStatus: 201},
		{pattern: "GET /api/v1/plans/{id}", access: accessAnyone, scoped: true, path: planRoute(""), parentStatus: 200, kidStatus: 200},
		{pattern: "PATCH /api/v1/plans/{id}", access: accessParent, path: planRoute(""),
			body:         func(matrixIDs) any { return map[string]string{"name": "Renamed"} },
			parentStatus: 200},
		{pattern: "PUT /api/v1/plans/{id}/emblem", access: accessAnyone, scoped: true, path: planRoute("/emblem"),
			body:         func(matrixIDs) any { return map[string]string{"emblem": "rocket"} },
			parentStatus: 200, kidMayWrite: true, kidStatus: 200},
		{pattern: "GET /api/v1/plans/{id}/entries", access: accessAnyone, scoped: true, path: planRoute("/entries"), parentStatus: 200, kidStatus: 200},
		{pattern: "POST /api/v1/plans/{id}/deposits", access: accessParent, path: planRoute("/deposits"),
			body: func(matrixIDs) any {
				return map[string]any{"amount_agorot": 1000, "source": "external"}
			}, parentStatus: 201},
		{pattern: "POST /api/v1/plans/{id}/withdrawals", access: accessParent, path: planRoute("/withdrawals?dry_run=true"),
			body:         func(matrixIDs) any { return map[string]any{"amount_agorot": 100} },
			parentStatus: 200},
		{pattern: "POST /api/v1/plans/{id}/payouts", access: accessParent, path: planRoute("/payouts"),
			body:         func(matrixIDs) any { return map[string]any{"amount_agorot": 100} },
			parentStatus: 409}, // an active plan cannot be paid out
		{pattern: "POST /api/v1/plans/{id}/rollovers", access: accessParent, path: planRoute("/rollovers"),
			body: func(ids matrixIDs) any {
				return map[string]any{"target_plan_id": ids.planB, "amount_agorot": 100, "charge_tax": true}
			}, parentStatus: 409}, // an active plan cannot be rolled over
		{pattern: "POST /api/v1/entries/{id}/reversal", access: accessParent,
			path:         func(ids matrixIDs, _ bool) string { return fmt.Sprintf("%s/entries/%d/reversal", base, ids.entryB) },
			body:         func(matrixIDs) any { return map[string]string{"note": "oops"} },
			parentStatus: 201},

		{pattern: "GET /api/v1/home", access: accessAnyone, path: fixed(base + "/home"), parentStatus: 403, kidStatus: 200}, // kids only: a parent has no home screen
		{pattern: "GET /api/v1/plans/{id}/series", access: accessAnyone, scoped: true, path: planRoute("/series"), parentStatus: 200, kidStatus: 200},
		{pattern: "GET /api/v1/plans/{id}/summary", access: accessAnyone, scoped: true, path: planRoute("/summary"), parentStatus: 200, kidStatus: 200},
		{pattern: "GET /api/v1/kids/{id}/home", access: accessParent,
			path:         func(ids matrixIDs, _ bool) string { return fmt.Sprintf("%s/kids/%d/home", base, ids.kidA) },
			parentStatus: 200},
		{pattern: "GET /api/v1/overview", access: accessParent, path: fixed(base + "/overview"), parentStatus: 200},
		{pattern: "GET /api/v1/liability", access: accessParent, path: fixed(base + "/liability"), parentStatus: 200},
	}
	for _, area := range [][]matrixRow{
		settingsMatrixRows(), streaksMatrixRows(), challengesMatrixRows(), achievementsMatrixRows(),
		awardsMatrixRows(), recapsMatrixRows(), kidrewardsMatrixRows(), insightsMatrixRows(),
		requestsMatrixRows(), remindersMatrixRows(),
	} {
		rows = append(rows, area...)
	}
	return rows
}

func matrixPlanType(name string) map[string]any {
	body := validPlanType()
	body["name"] = name
	body["withdrawal_rule"], body["penalty_months"], body["tax_rate_bp"] = "free", 0, 0
	body["monthly_cap_agorot"], body["total_cap_agorot"] = nil, nil
	return body
}

type matrixWorld struct {
	api       *testutil.API
	ids       matrixIDs
	anonymous *testutil.Client
	kidA      *testutil.Client
	dad       *testutil.Client
	kidAFresh func() *testutil.Client
}

func newMatrixWorld(t *testing.T) matrixWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	api.SeedKid("ben", kidPassword)
	ids := matrixIDs{extra: map[string]int64{}}
	if err := api.DB.QueryRow(`SELECT id FROM users WHERE username = 'ann'`).Scan(&ids.kidA); err != nil {
		t.Fatal(err)
	}
	if err := api.DB.QueryRow(`SELECT id FROM users WHERE username = 'ben'`).Scan(&ids.kidB); err != nil {
		t.Fatal(err)
	}
	planType := createPlanType(t, dad, matrixPlanType("Free"))
	ids.planTypeID = int64(planType["id"].(float64))
	open := func(kid int64) int64 {
		plan := openPlan(t, dad, map[string]any{"kid_id": kid, "plan_type_id": ids.planTypeID, "name": "Plan"})
		id := int64(plan["id"].(float64))
		if res := dad.Do("POST", fmt.Sprintf("/api/v1/plans/%d/deposits", id), map[string]any{"amount_agorot": 5000, "source": "external"}); res.Status != http.StatusCreated {
			t.Fatalf("seed deposit: %d %s", res.Status, res.Body)
		}
		return id
	}
	ids.planA, ids.planB = open(ids.kidA), open(ids.kidB)
	for planID, dst := range map[int64]*int64{ids.planA: &ids.entryA, ids.planB: &ids.entryB} {
		if err := api.DB.QueryRow(`SELECT id FROM ledger_entries WHERE plan_id = $1 AND kind = 'deposit'`, planID).Scan(dst); err != nil {
			t.Fatal(err)
		}
	}
	w := matrixWorld{api: api, ids: ids, anonymous: api.NewClient(), kidA: api.LoginAs("ann", kidPassword), dad: dad,
		kidAFresh: func() *testutil.Client { return api.LoginAs("ann", kidPassword) }}
	for _, seed := range []func(*testing.T, *matrixWorld){
		seedSettingsMatrix, seedStreaksMatrix, seedChallengesMatrix, seedAchievementsMatrix,
		seedAwardsMatrix, seedRecapsMatrix, seedKidrewardsMatrix, seedInsightsMatrix,
		seedRequestsMatrix, seedRemindersMatrix,
	} {
		seed(t, &w)
	}
	return w
}

// kidWritableRoutes are the rows marked kidMayWrite, sorted.
func kidWritableRoutes() []string {
	var routes []string
	for _, row := range matrixRows() {
		if row.kidMayWrite {
			routes = append(routes, row.pattern)
		}
	}
	slices.Sort(routes)
	return routes
}

// A kid is view-only: this list changes only when the spec grants a kid a new write, and then the
// task that adds it updates this test in its own commit.
func TestAccessMatrix_KidWritableRoutesArePinned(t *testing.T) {
	want := []string{"POST /api/v1/auth/logout", "POST /api/v1/me/password", "PATCH /api/v1/me", "POST /api/v1/kids/{id}/recaps/{month}/seen",
		"POST /api/v1/deposit-requests", "POST /api/v1/deposit-requests/{id}/cancel",
		"PUT /api/v1/plans/{id}/emblem"}
	slices.Sort(want)
	if got := kidWritableRoutes(); !slices.Equal(got, want) {
		t.Errorf("rows marked kidMayWrite = %v, want exactly %v", got, want)
	}
}

// writeCounts is the number of ledger and audit rows.
func (w matrixWorld) writeCounts() [2]int {
	var counts [2]int
	if err := w.api.DB.QueryRow(`SELECT (SELECT count(*) FROM ledger_entries), (SELECT count(*) FROM audit_log)`).Scan(&counts[0], &counts[1]); err != nil {
		w.api.T.Fatal(err)
	}
	return counts
}

func (w matrixWorld) call(c *testutil.Client, row matrixRow, other bool) *testutil.Response {
	method, _, _ := strings.Cut(row.pattern, " ")
	var body any
	if row.body != nil {
		body = row.body(w.ids)
	}
	return c.Do(method, row.path(w.ids, other), body)
}

func TestAccessMatrix_EveryRouteHasARow(t *testing.T) {
	var inTable []string
	for _, row := range matrixRows() {
		inTable = append(inTable, row.pattern)
	}
	registered := httpapi.Routes()
	for _, pattern := range registered {
		if !slices.Contains(inTable, pattern) {
			t.Errorf("route %q is registered on the router but has no row in the access matrix", pattern)
		}
	}
	for _, pattern := range inTable {
		if !slices.Contains(registered, pattern) {
			t.Errorf("matrix row %q matches no registered route", pattern)
		}
	}
}

// The subtests share one world and run in order: kid A before the parent, because the parent rows reset
// kid B's password and create data; the parent logs out last. Do not reorder or parallelise them.
func TestAccessMatrix(t *testing.T) {
	w := newMatrixWorld(t)
	rows := matrixRows()

	t.Run("no session", func(t *testing.T) {
		for _, row := range rows {
			res := w.call(w.anonymous, row, false)
			if row.access == accessPublic {
				// health answers 200; login with bad credentials answers 401 invalid_credentials, not unauthenticated
				if res.Status != row.parentStatus || res.ErrorCode() != row.publicCode {
					t.Errorf("%s: public route gave %d %s, want %d %q", row.pattern, res.Status, res.Body, row.parentStatus, row.publicCode)
				}
				continue
			}
			if res.Status != http.StatusUnauthorized || res.ErrorCode() != "unauthenticated" {
				t.Errorf("%s: want 401 unauthenticated, got %d %s", row.pattern, res.Status, res.Body)
			}
		}
	})

	t.Run("kid A", func(t *testing.T) {
		var kidSucceeded []string
		for _, row := range rows {
			if row.access == accessPublic {
				continue
			}
			kid := w.kidA
			if row.kidMayWrite && strings.HasSuffix(row.pattern, "/auth/logout") {
				kid = w.kidAFresh() // logging out must not end the session the other rows use
			}
			writesBefore := w.writeCounts()
			var res *testutil.Response
			if row.pattern == "POST /api/v1/me/password" {
				res = kid.Do("POST", "/api/v1/me/password", map[string]string{"current_password": kidPassword, "new_password": "kid-new-pass-2"})
				// restore so later rows still sign in with the usual password
				if res.Status == http.StatusNoContent {
					if back := kid.Do("POST", "/api/v1/me/password", map[string]string{"current_password": "kid-new-pass-2", "new_password": kidPassword}); back.Status != http.StatusNoContent {
						t.Fatalf("restore kid password: %d %s", back.Status, back.Body)
					}
				}
			} else {
				res = w.call(kid, row, false)
			}
			method, _, _ := strings.Cut(row.pattern, " ")

			switch row.access {
			case accessParent:
				if after := w.writeCounts(); after != writesBefore {
					t.Errorf("%s: a refused kid request changed the database: ledger/audit rows %v -> %v", row.pattern, writesBefore, after)
				}
				if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
					t.Errorf("%s: kid want 403 forbidden, got %d %s", row.pattern, res.Status, res.Body)
				}
			case accessAnyone:
				if res.Status != row.kidStatus {
					t.Errorf("%s: kid want %d, got %d %s", row.pattern, row.kidStatus, res.Status, res.Body)
				}
			}
			if row.scoped {
				other := w.call(w.kidA, row, true)
				if other.Status != http.StatusNotFound || other.ErrorCode() != "not_found" {
					t.Errorf("%s on kid B's plan: want 404 not_found, got %d %s", row.pattern, other.Status, other.Body)
				}
			}
			if method != http.MethodGet && res.Status >= 200 && res.Status < 300 {
				kidSucceeded = append(kidSucceeded, row.pattern)
			}
		}
		want := kidWritableRoutes()
		slices.Sort(kidSucceeded)
		if !slices.Equal(kidSucceeded, want) {
			t.Errorf("state-changing routes a kid succeeded on: %v, want exactly %v", kidSucceeded, want)
		}
		for _, row := range rows {
			method, _, _ := strings.Cut(row.pattern, " ")
			if row.kidMayWrite && method == http.MethodGet {
				t.Errorf("%s is marked as a kid write but is a read", row.pattern)
			}
		}
	})

	t.Run("parent", func(t *testing.T) {
		logout := matrixRow{}
		for _, row := range rows {
			if row.access == accessPublic {
				continue
			}
			if strings.HasSuffix(row.pattern, "/auth/logout") {
				logout = row
				continue
			}
			var res *testutil.Response
			if row.pattern == "POST /api/v1/me/password" {
				res = w.dad.Do("POST", "/api/v1/me/password", map[string]string{"current_password": parentPassword, "new_password": "Parent-pass-456!"})
			} else {
				res = w.call(w.dad, row, false)
			}
			if res.Status != row.parentStatus {
				t.Errorf("%s: parent want %d, got %d %s", row.pattern, row.parentStatus, res.Status, res.Body)
			}
		}
		if res := w.call(w.dad, logout, false); res.Status != logout.parentStatus {
			t.Errorf("%s: parent want %d, got %d %s", logout.pattern, logout.parentStatus, res.Status, res.Body)
		}
		if res := w.call(w.dad, matrixRow{pattern: "GET /api/v1/users", path: fixed("/api/v1/users")}, false); res.Status != http.StatusUnauthorized {
			t.Errorf("parent session should be gone after logout, got %d", res.Status)
		}
	})
}
