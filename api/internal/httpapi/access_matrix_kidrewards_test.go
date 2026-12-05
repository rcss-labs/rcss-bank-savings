package httpapi_test

import (
	"fmt"
	"testing"
)

func kidrewardsMatrixRows() []matrixRow {
	return []matrixRow{
		{pattern: "GET /api/v1/kids/{id}/rewards", access: accessAnyone, scoped: true, parentStatus: 200, kidStatus: 200,
			path: func(ids matrixIDs, other bool) string {
				id := ids.kidA
				if other {
					id = ids.kidB
				}
				return fmt.Sprintf("/api/v1/kids/%d/rewards", id)
			}},
	}
}

// seedKidrewardsMatrix needs no data: the view reads the world the other areas seed.
func seedKidrewardsMatrix(t *testing.T, w *matrixWorld) {}
