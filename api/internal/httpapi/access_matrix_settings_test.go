package httpapi_test

import "testing"

// settingsMatrixRows lists this area's routes for the access matrix.
func settingsMatrixRows() []matrixRow {
	bank := func(matrixIDs) any { return validRewardBank() }
	kid := func(ids matrixIDs) any {
		return rewardKidJSON{KidID: ids.kidA, MonthlyBonusLimitAgorot: 100, rewardFeaturesJSON: allRewardFeaturesOn()}
	}
	return []matrixRow{
		{pattern: "GET /api/v1/rewards/settings", access: accessParent, path: fixed(rewardSettingsPath), parentStatus: 200},
		{pattern: "PUT /api/v1/rewards/settings", access: accessParent, path: fixed(rewardSettingsPath), body: bank, parentStatus: 200},
		{pattern: "PUT /api/v1/rewards/settings/kids/{id}", access: accessParent,
			path:         func(ids matrixIDs, _ bool) string { return rewardKidPath(ids.kidA) },
			body:         kid,
			parentStatus: 200},
	}
}

// seedSettingsMatrix creates this area's data in the shared matrix world; the area's task fills it in.
func seedSettingsMatrix(t *testing.T, w *matrixWorld) {}
