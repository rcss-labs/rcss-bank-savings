package httpapi_test

import (
	"fmt"
	"testing"
)

// insightsMatrixRows lists this area's routes for the access matrix. The forecast needs a goal plan,
// which seedInsightsMatrix opens for kid A.
func insightsMatrixRows() []matrixRow {
	return []matrixRow{
		{pattern: "GET /api/v1/plans/{id}/forecast", access: accessAnyone, scoped: true,
			path: func(ids matrixIDs, other bool) string {
				if other {
					return fmt.Sprintf("/api/v1/plans/%d/forecast", ids.planB)
				}
				return fmt.Sprintf("/api/v1/plans/%d/forecast", ids.extra["insightsGoalPlan"])
			},
			parentStatus: 200, kidStatus: 200},
		{pattern: "GET /api/v1/plans/{id}/simulation", access: accessAnyone, scoped: true,
			path:         planRoute("/simulation?monthly_deposit_agorot=1000&months=6"),
			parentStatus: 200, kidStatus: 200},
		{pattern: "GET /api/v1/kids/{id}/earnings", access: accessAnyone, scoped: true,
			path: func(ids matrixIDs, other bool) string {
				id := ids.kidA
				if other {
					id = ids.kidB
				}
				return fmt.Sprintf("/api/v1/kids/%d/earnings", id)
			},
			parentStatus: 200, kidStatus: 200},
	}
}

// seedInsightsMatrix opens a goal plan for kid A.
func seedInsightsMatrix(t *testing.T, w *matrixWorld) {
	body := matrixPlanType("Goal")
	body["is_goal"] = true
	goalType := createPlanType(t, w.dad, body)
	plan := openPlan(t, w.dad, map[string]any{"kid_id": w.ids.kidA, "plan_type_id": goalType["id"], "name": "Goal",
		"goal_name": "Bike", "goal_amount_agorot": 100000})
	w.ids.extra["insightsGoalPlan"] = int64(plan["id"].(float64))
}
