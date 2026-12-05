package httpapi_test

import (
	"fmt"
	"testing"
)

// remindersMatrixRows lists the reminder routes for the access matrix: a parent or that kid reads.
func remindersMatrixRows() []matrixRow {
	return []matrixRow{
		{pattern: "GET /api/v1/kids/{id}/reminder", access: accessAnyone, scoped: true,
			path: func(ids matrixIDs, other bool) string {
				id := ids.kidA
				if other {
					id = ids.kidB
				}
				return fmt.Sprintf("/api/v1/kids/%d/reminder", id)
			}, parentStatus: 200, kidStatus: 200},
	}
}

// seedRemindersMatrix needs no data: the reminder is computed on read.
func seedRemindersMatrix(t *testing.T, w *matrixWorld) {}
