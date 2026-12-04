package httpapi_test

import (
	"fmt"
	"testing"
)

func achievementRoute(matrixIDs matrixIDs, _ bool) string {
	return fmt.Sprintf("/api/v1/rewards/achievements/%d", matrixIDs.extra["achievement"])
}

// achievementsMatrixRows lists this area's routes for the access matrix.
func achievementsMatrixRows() []matrixRow {
	const list = "/api/v1/rewards/achievements"
	return []matrixRow{
		{pattern: "GET /api/v1/rewards/achievements", access: accessParent, path: fixed(list), parentStatus: 200},
		{pattern: "POST /api/v1/rewards/achievements", access: accessParent, path: fixed(list),
			body: func(matrixIDs) any {
				return map[string]any{"name": "Matrix", "description": "d", "icon": "star", "kind": "parent_awarded"}
			}, parentStatus: 201},
		{pattern: "POST /api/v1/rewards/achievements/{id}/grants", access: accessParent,
			path: func(ids matrixIDs, _ bool) string { return achievementRoute(ids, false) + "/grants" },
			body: func(ids matrixIDs) any { return map[string]any{"kid_id": ids.kidA} }, parentStatus: 201},
		{pattern: "PATCH /api/v1/rewards/achievements/{id}", access: accessParent, path: achievementRoute,
			body: func(matrixIDs) any { return map[string]any{"name": "Renamed"} }, parentStatus: 200},
		{pattern: "DELETE /api/v1/rewards/achievements/{id}", access: accessParent, path: achievementRoute, parentStatus: 204},
		{pattern: "GET /api/v1/rewards/icons", access: accessParent, path: fixed("/api/v1/rewards/icons"), parentStatus: 200},
	}
}

// seedAchievementsMatrix creates the achievement the PATCH and DELETE rows act on.
func seedAchievementsMatrix(t *testing.T, w *matrixWorld) {
	t.Helper()
	created := createAchievement(t, w.dad, achievementBody("parent_awarded", nil))
	w.ids.extra["achievement"] = int64(created["id"].(float64))
}
