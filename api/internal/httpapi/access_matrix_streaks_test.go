package httpapi_test

import (
	"fmt"
	"net/http"
	"testing"
)

func streakRulePath(ids matrixIDs, _ bool) string {
	return fmt.Sprintf("/api/v1/rewards/streak-rules/%d", ids.extra["streakRule"])
}

// streaksMatrixRows lists this area's routes for the access matrix.
func streaksMatrixRows() []matrixRow {
	return []matrixRow{
		{pattern: "GET /api/v1/rewards/streak-rules", access: accessParent, path: fixed("/api/v1/rewards/streak-rules"), parentStatus: 200},
		{pattern: "POST /api/v1/rewards/streak-rules", access: accessParent, path: fixed("/api/v1/rewards/streak-rules"),
			body: func(matrixIDs) any {
				return map[string]any{"name": "Another", "applies_to_all": true, "amount_agorot": 2600, "months": 2, "bonus_agorot": 100, "repeats": false}
			}, parentStatus: 201},
		{pattern: "PATCH /api/v1/rewards/streak-rules/{id}", access: accessParent, path: streakRulePath,
			body:         func(matrixIDs) any { return map[string]any{"name": "Renamed"} },
			parentStatus: 200},
		{pattern: "DELETE /api/v1/rewards/streak-rules/{id}", access: accessParent, path: streakRulePath, parentStatus: 204},
	}
}

// seedStreaksMatrix creates one rule and stores its id in ids.extra["streakRule"].
func seedStreaksMatrix(t *testing.T, w *matrixWorld) {
	t.Helper()
	res := w.dad.Do("POST", "/api/v1/rewards/streak-rules", map[string]any{
		"name": "Matrix rule", "applies_to_all": true, "amount_agorot": 2500, "months": 3, "bonus_agorot": 500, "repeats": true})
	if res.Status != http.StatusCreated {
		t.Fatalf("seed streak rule: %d %s", res.Status, res.Body)
	}
	var rule struct {
		ID int64 `json:"id"`
	}
	res.JSON(&rule)
	w.ids.extra["streakRule"] = rule.ID
}
