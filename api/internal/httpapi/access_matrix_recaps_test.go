package httpapi_test

import (
	"fmt"
	"testing"
)

func recapsMatrixRows() []matrixRow {
	kidRoute := func(suffix string) func(matrixIDs, bool) string {
		return func(ids matrixIDs, other bool) string {
			id := ids.kidA
			if other {
				id = ids.kidB
			}
			return fmt.Sprintf("/api/v1/kids/%d/recaps%s", id, suffix)
		}
	}
	return []matrixRow{
		{pattern: "GET /api/v1/kids/{id}/recaps", access: accessAnyone, scoped: true, path: kidRoute(""), parentStatus: 200, kidStatus: 200},
		// Only the kid marks a recap seen: a parent looking is not the kid's first sign-in.
		{pattern: "POST /api/v1/kids/{id}/recaps/{month}/seen", access: accessAnyone, scoped: true, path: kidRoute("/2026-06/seen"),
			parentStatus: 403, kidMayWrite: true, kidStatus: 204},
	}
}

// seedRecapsMatrix inserts one June recap for kid A and one for kid B.
func seedRecapsMatrix(t *testing.T, w *matrixWorld) {
	for _, kid := range []int64{w.ids.kidA, w.ids.kidB} {
		if _, err := w.api.DB.Exec(`INSERT INTO monthly_recaps (kid_id, month, data) VALUES ($1, '2026-06-01', '{}')`, kid); err != nil {
			t.Fatalf("seed recap: %v", err)
		}
	}
}
