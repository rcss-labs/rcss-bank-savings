package httpapi_test

import (
	"fmt"
	"net/http"
	"testing"
)

func challengesMatrixRows() []matrixRow {
	const path = "/api/v1/rewards/challenges"
	challengePath := func(ids matrixIDs, _ bool) string { return fmt.Sprintf("%s/%d", path, ids.extra["challenge"]) }
	return []matrixRow{
		{pattern: "GET /api/v1/rewards/challenges", access: accessParent, path: fixed(path), parentStatus: 200},
		{pattern: "POST /api/v1/rewards/challenges", access: accessParent, path: fixed(path),
			body: func(ids matrixIDs) any {
				return map[string]any{"name": "Another", "description": "", "applies_to_all": true, "starts_on": "2026-06-15",
					"ends_on": "2026-06-30", "kind": "parent_decides", "bonus_agorot": 100}
			}, parentStatus: 201},
		{pattern: "POST /api/v1/rewards/challenges/{id}/completions", access: accessParent,
			path: func(ids matrixIDs, _ bool) string {
				return fmt.Sprintf("%s/%d/completions", path, ids.extra["challenge"])
			},
			body: func(ids matrixIDs) any { return map[string]any{"kid_id": ids.kidA} }, parentStatus: 201},
		{pattern: "PATCH /api/v1/rewards/challenges/{id}", access: accessParent, path: challengePath,
			body: func(matrixIDs) any { return map[string]any{"name": "Renamed"} }, parentStatus: 200},
		{pattern: "DELETE /api/v1/rewards/challenges/{id}", access: accessParent, path: challengePath, parentStatus: 204},
	}
}

// seedChallengesMatrix creates the challenge the PATCH and DELETE rows act on.
func seedChallengesMatrix(t *testing.T, w *matrixWorld) {
	res := w.dad.Do("POST", "/api/v1/rewards/challenges", map[string]any{"name": "Seed", "description": "", "applies_to_all": true,
		"starts_on": "2026-06-15", "ends_on": "2026-06-30", "kind": "parent_decides", "bonus_agorot": 100})
	if res.Status != http.StatusCreated {
		t.Fatalf("seed challenge: %d %s", res.Status, res.Body)
	}
	var created map[string]any
	res.JSON(&created)
	w.ids.extra["challenge"] = int64(created["id"].(float64))
}
