package httpapi

import (
	"net/http"
	"reflect"
	"strings"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// Deps are the collaborators handlers need.
type Deps struct {
	Auth      *service.Auth
	People    *service.People
	PlanTypes *service.PlanTypes
	Plans     *service.Plans
	Ledger    *service.Ledger
	Reports   *service.Reports
	// Reward areas (plan 3). Engine is in Deps because every reward collaborator lives here;
	// it contributes no routes.
	RewardSettings *service.RewardSettings
	StreakRules    *service.StreakRules
	Challenges     *service.Challenges
	Achievements   *service.Achievements
	Awards         *service.Awards
	Engine         *service.RewardEngine
	Recaps         *service.Recaps
	RewardViews    *service.RewardViews
	Insights       *service.Insights
	// Deposit requests and reminders (plan 4).
	DepositRequests *service.DepositRequests
	Reminders       *service.Reminders
	// Idempotency and Clock enable Idempotency-Key support on money POSTs; without Idempotency the
	// header is ignored; a nil Clock means the system clock.
	Idempotency  IdempotencyStore
	Clock        clock.Clock
	CookieSecure bool
}

// routeRegistry is a ServeMux that remembers every pattern registered on it.
type routeRegistry struct {
	*http.ServeMux
	patterns []string
}

func (r *routeRegistry) Handle(pattern string, handler http.Handler) {
	r.patterns = append(r.patterns, pattern)
	r.ServeMux.Handle(pattern, handler)
}

func (r *routeRegistry) HandleFunc(pattern string, handler func(http.ResponseWriter, *http.Request)) {
	r.Handle(pattern, http.HandlerFunc(handler))
}

func NewRouter(db Pinger, deps Deps) http.Handler {
	return RequireJSONForWrites(jsonNotFound(registerRoutes(db, deps).ServeMux))
}

// jsonNotFound turns the mux's plain-text 404 for a path no route matches into the API's JSON
// error. Handlers' own JSON 404s and the mux's 405 (with its Allow header) pass through untouched.
func jsonNotFound(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(&notFoundRewriter{ResponseWriter: w}, r)
	})
}

type notFoundRewriter struct {
	http.ResponseWriter
	swallowBody bool
}

func (n *notFoundRewriter) WriteHeader(status int) {
	if status == http.StatusNotFound && !strings.HasPrefix(n.Header().Get("Content-Type"), "application/json") {
		WriteError(n.ResponseWriter, status, CodeNotFound, "not found")
		n.swallowBody = true
		return
	}
	n.ResponseWriter.WriteHeader(status)
}

func (n *notFoundRewriter) Write(body []byte) (int, error) {
	if n.swallowBody {
		return len(body), nil
	}
	return n.ResponseWriter.Write(body)
}

// Routes lists every "METHOD /path" pattern the full router registers, taken from the same
// registration code NewRouter runs, so a test can notice a route that was added without coverage.
func Routes() []string {
	var full Deps
	deps := reflect.ValueOf(&full).Elem()
	for i := 0; i < deps.NumField(); i++ {
		if field := deps.Field(i); field.Kind() == reflect.Pointer {
			field.Set(reflect.New(field.Type().Elem())) // every dependency on, so none can be forgotten
		}
	}
	return registerRoutes(nil, full).patterns
}

// routeScope is what every area's route group gets from registerRoutes, so an area can wrap its own
// routes without editing router.go.
type routeScope struct {
	requireAuth func(http.Handler) http.Handler
	parentOnly  func(http.HandlerFunc) http.Handler
	// idempotent adds Idempotency-Key support; wrap it inside requireAuth and RequireParent.
	idempotent func(http.Handler) http.Handler
}

func registerRoutes(db Pinger, deps Deps) *routeRegistry {
	mux := &routeRegistry{ServeMux: http.NewServeMux()}
	idempotent := func(next http.Handler) http.Handler { return next }
	if deps.Idempotency != nil {
		var clk clock.Clock = clock.Real{} // a missing Clock means the system clock
		if deps.Clock != nil {
			clk = deps.Clock
		}
		idempotent = Idempotent(deps.Idempotency, clk)
	}
	mux.HandleFunc("GET /api/v1/health", healthHandler(db))

	if deps.Auth != nil {
		auth := authHandlers{auth: deps.Auth, cookieSecure: deps.CookieSecure}
		requireAuth := RequireAuth(deps.Auth, deps.CookieSecure)
		mux.HandleFunc("POST /api/v1/auth/login", auth.login)
		mux.Handle("POST /api/v1/auth/logout", requireAuth(http.HandlerFunc(auth.logout)))
		mux.Handle("GET /api/v1/auth/me", requireAuth(http.HandlerFunc(auth.me)))
	}

	if deps.Auth != nil && deps.People != nil {
		people := peopleHandlers{people: deps.People}
		requireAuth := RequireAuth(deps.Auth, deps.CookieSecure)
		parentOnly := func(h http.HandlerFunc) http.Handler { return requireAuth(RequireParent(h)) }
		mux.Handle("GET /api/v1/users", parentOnly(people.list))
		mux.Handle("POST /api/v1/users", parentOnly(people.create))
		mux.Handle("PATCH /api/v1/users/{id}", parentOnly(people.update))
		mux.Handle("POST /api/v1/users/{id}/password", parentOnly(people.resetPassword))
		mux.Handle("GET /api/v1/security/password-policies", parentOnly(people.listPolicies))
		mux.Handle("PUT /api/v1/security/password-policies/{role}", parentOnly(people.savePolicy))
		mux.Handle("POST /api/v1/me/password", requireAuth(http.HandlerFunc(people.changeOwnPassword)))
		mux.Handle("PATCH /api/v1/me", requireAuth(http.HandlerFunc(people.updateMe)))
		mux.Handle("GET /api/v1/security/password-policy", requireAuth(http.HandlerFunc(people.ownPolicy)))
	}

	if deps.Auth != nil && deps.PlanTypes != nil {
		planTypes := planTypeHandlers{planTypes: deps.PlanTypes}
		requireAuth := RequireAuth(deps.Auth, deps.CookieSecure)
		parentOnly := func(h http.HandlerFunc) http.Handler { return requireAuth(RequireParent(h)) }
		mux.Handle("GET /api/v1/plan-types", parentOnly(planTypes.list))
		mux.Handle("POST /api/v1/plan-types", parentOnly(planTypes.create))
		mux.Handle("GET /api/v1/plan-types/{id}", parentOnly(planTypes.get))
		mux.Handle("PATCH /api/v1/plan-types/{id}", parentOnly(planTypes.update))
	}
	if deps.Auth != nil && deps.Plans != nil {
		plans := planHandlers{plans: deps.Plans}
		requireAuth := RequireAuth(deps.Auth, deps.CookieSecure)
		parentOnly := func(h http.HandlerFunc) http.Handler { return requireAuth(RequireParent(h)) }
		mux.Handle("GET /api/v1/plans", requireAuth(http.HandlerFunc(plans.list)))
		mux.Handle("POST /api/v1/plans", requireAuth(RequireParent(idempotent(http.HandlerFunc(plans.open)))))
		mux.Handle("GET /api/v1/plans/{id}", requireAuth(http.HandlerFunc(plans.get)))
		mux.Handle("PATCH /api/v1/plans/{id}", parentOnly(plans.update))
	}
	if deps.Auth != nil && deps.Ledger != nil {
		ledger := ledgerHandlers{ledger: deps.Ledger}
		requireAuth := RequireAuth(deps.Auth, deps.CookieSecure)
		parentMoney := func(h http.HandlerFunc) http.Handler { return requireAuth(RequireParent(idempotent(h))) }
		mux.Handle("GET /api/v1/plans/{id}/entries", requireAuth(http.HandlerFunc(ledger.entries)))
		mux.Handle("POST /api/v1/plans/{id}/deposits", parentMoney(ledger.deposit))
		takeOuts := takeOutHandlers{ledger: deps.Ledger}
		mux.Handle("POST /api/v1/plans/{id}/withdrawals", parentMoney(takeOuts.withdraw))
		mux.Handle("POST /api/v1/plans/{id}/payouts", parentMoney(takeOuts.payOut))
		mux.Handle("POST /api/v1/plans/{id}/rollovers", parentMoney(takeOuts.rollOver))
		reversals := reversalHandlers{ledger: deps.Ledger}
		mux.Handle("POST /api/v1/entries/{id}/reversal", parentMoney(reversals.reverse))
	}
	if deps.Auth != nil && deps.Reports != nil {
		reports := reportHandlers{reports: deps.Reports}
		requireAuth := RequireAuth(deps.Auth, deps.CookieSecure)
		mux.Handle("GET /api/v1/home", requireAuth(http.HandlerFunc(reports.home)))
		mux.Handle("GET /api/v1/plans/{id}/series", requireAuth(http.HandlerFunc(reports.series)))
		mux.Handle("GET /api/v1/plans/{id}/summary", requireAuth(http.HandlerFunc(reports.summary)))
		mux.Handle("GET /api/v1/kids/{id}/home", requireAuth(RequireParent(http.HandlerFunc(reports.kidHome))))
		mux.Handle("GET /api/v1/overview", requireAuth(RequireParent(http.HandlerFunc(reports.overview))))
		mux.Handle("GET /api/v1/liability", requireAuth(RequireParent(http.HandlerFunc(reports.liability))))
	}
	if deps.Auth != nil {
		requireAuth := RequireAuth(deps.Auth, deps.CookieSecure)
		scope := routeScope{
			requireAuth: requireAuth,
			parentOnly:  func(h http.HandlerFunc) http.Handler { return requireAuth(RequireParent(h)) },
			idempotent:  idempotent,
		}
		if deps.RewardSettings != nil {
			registerRewardSettingsRoutes(mux, deps, scope)
		}
		if deps.StreakRules != nil {
			registerStreakRulesRoutes(mux, deps, scope)
		}
		if deps.Challenges != nil {
			registerChallengesRoutes(mux, deps, scope)
		}
		if deps.Achievements != nil {
			registerAchievementsRoutes(mux, deps, scope)
		}
		if deps.Awards != nil {
			registerAwardsRoutes(mux, deps, scope)
		}
		if deps.Recaps != nil {
			registerRecapsRoutes(mux, deps, scope)
		}
		if deps.RewardViews != nil {
			registerKidRewardsRoutes(mux, deps, scope)
		}
		if deps.Insights != nil {
			registerInsightsRoutes(mux, deps, scope)
		}
		if deps.DepositRequests != nil {
			registerDepositRequestsRoutes(mux, deps, scope)
		}
		if deps.Reminders != nil {
			registerRemindersRoutes(mux, deps, scope)
		}
	}
	return mux
}
