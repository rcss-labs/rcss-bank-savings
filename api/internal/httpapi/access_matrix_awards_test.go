package httpapi_test

import (
	"fmt"
	"testing"
)

func awardsMatrixRows() []matrixRow {
	awardRoute := func(name, suffix string) func(matrixIDs, bool) string {
		return func(ids matrixIDs, _ bool) string {
			return fmt.Sprintf("/api/v1/rewards/awards/%d%s", ids.extra[name], suffix)
		}
	}
	return []matrixRow{
		{pattern: "GET /api/v1/rewards/awards", access: accessParent, path: fixed("/api/v1/rewards/awards"), parentStatus: 200},
		{pattern: "POST /api/v1/rewards/awards/{id}/approve", access: accessParent, path: awardRoute("award_approve", "/approve"),
			body: func(matrixIDs) any { return map[string]any{} }, parentStatus: 200},
		{pattern: "POST /api/v1/rewards/awards/{id}/decline", access: accessParent, path: awardRoute("award_decline", "/decline"),
			parentStatus: 200},
		{pattern: "POST /api/v1/plans/{id}/bonuses", access: accessParent, path: planRoute("/bonuses"),
			body:         func(matrixIDs) any { return map[string]any{"amount_agorot": 100, "note": "Well done"} },
			parentStatus: 201},
	}
}

// seedAwardsMatrix creates two waiting awards for kid A, one for the approve row and one for the decline row.
func seedAwardsMatrix(t *testing.T, w *matrixWorld) {
	for _, name := range []string{"award_approve", "award_decline"} {
		var id int64
		err := w.api.DB.QueryRow(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot,
				status, waiting_reason, target_plan_id)
			SELECT $1, 'achievement', (SELECT min(id) FROM achievements WHERE NOT EXISTS
				(SELECT 1 FROM awards x WHERE x.achievement_id = achievements.id AND x.kid_id = $1)),
				$3, '2026-06-01', '2026-06-15', 100, 'waiting', 'monthly_limit', $2 RETURNING id`,
			w.ids.kidA, w.ids.planA, name).Scan(&id)
		if err != nil {
			t.Fatalf("seed award: %v", err)
		}
		w.ids.extra[name] = id
	}
}
