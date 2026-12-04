package httpapi_test

import (
	"fmt"
	"testing"
)

// insightsMatrixRows lists this area's routes for the access matrix. The matrix plan is a plain
// (non-goal) plan, so the forecast answers 409 for a parent and the kid alike once the plan is found.
func insightsMatrixRows() []matrixRow {
	return []matrixRow{
		{pattern: "GET /api/v1/plans/{id}/forecast", access: accessAnyone, scoped: true, path: planRoute("/forecast"),
			parentStatus: 409, kidStatus: 409},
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

// seedInsightsMatrix needs nothing beyond the shared world.
func seedInsightsMatrix(t *testing.T, w *matrixWorld) {}
