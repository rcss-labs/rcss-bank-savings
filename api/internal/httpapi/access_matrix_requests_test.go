package httpapi_test

import (
	"fmt"
	"testing"
)

func requestsMatrixRows() []matrixRow {
	requestRoute := func(suffix string) func(matrixIDs, bool) string {
		return func(ids matrixIDs, other bool) string {
			name := "request_a"
			if other {
				name = "request_b"
			}
			return fmt.Sprintf("/api/v1/deposit-requests/%d%s", ids.extra[name], suffix)
		}
	}
	decideRoute := func(name, suffix string) func(matrixIDs, bool) string {
		return func(ids matrixIDs, _ bool) string {
			return fmt.Sprintf("/api/v1/deposit-requests/%d%s", ids.extra[name], suffix)
		}
	}
	return []matrixRow{
		{pattern: "GET /api/v1/deposit-requests", access: accessParent, path: fixed("/api/v1/deposit-requests"), parentStatus: 200},
		{pattern: "POST /api/v1/deposit-requests/{id}/approve", access: accessParent, path: decideRoute("request_approve", "/approve"),
			parentStatus: 201},
		{pattern: "POST /api/v1/deposit-requests/{id}/decline", access: accessParent, path: decideRoute("request_decline", "/decline"),
			body: func(matrixIDs) any { return map[string]any{"reason": "not now"} }, parentStatus: 200},
		{pattern: "POST /api/v1/deposit-requests", access: accessAnyone, path: fixed("/api/v1/deposit-requests"),
			body: func(ids matrixIDs) any {
				return map[string]any{"plan_id": ids.planA, "amount_agorot": 100, "source": "external"}
			}, parentStatus: 403, kidMayWrite: true, kidStatus: 201},
		{pattern: "POST /api/v1/deposit-requests/{id}/cancel", access: accessAnyone, scoped: true, path: requestRoute("/cancel"),
			parentStatus: 403, kidMayWrite: true, kidStatus: 200},
		{pattern: "GET /api/v1/kids/{id}/deposit-requests", access: accessAnyone, scoped: true,
			path: func(ids matrixIDs, other bool) string {
				kid := ids.kidA
				if other {
					kid = ids.kidB
				}
				return fmt.Sprintf("/api/v1/kids/%d/deposit-requests", kid)
			}, parentStatus: 200, kidStatus: 200},
		{pattern: "GET /api/v1/plans/{id}/deposit-request-options", access: accessAnyone, scoped: true,
			path: planRoute("/deposit-request-options"), parentStatus: 200, kidStatus: 200},
	}
}

// seedRequestsMatrix inserts pending requests (kid A's, kid B's, and one each for the parent's approve and decline rows) and stores their ids.
func seedRequestsMatrix(t *testing.T, w *matrixWorld) {
	for name, kidAndPlan := range map[string][2]int64{
		"request_a":       {w.ids.kidA, w.ids.planA},
		"request_b":       {w.ids.kidB, w.ids.planB},
		"request_approve": {w.ids.kidA, w.ids.planA},
		"request_decline": {w.ids.kidA, w.ids.planA},
	} {
		var id int64
		err := w.api.DB.QueryRow(`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source, created_at)
			VALUES ($1, $2, 100, 'external', $3) RETURNING id`, kidAndPlan[0], kidAndPlan[1], w.api.Clock.Now()).Scan(&id)
		if err != nil {
			t.Fatalf("seed request: %v", err)
		}
		w.ids.extra[name] = id
	}
}
