package httpapi_test

import "testing"

// insightsMatrixRows lists this area's routes for the access matrix; the area's task fills it in.
func insightsMatrixRows() []matrixRow { return nil }

// seedInsightsMatrix creates this area's data in the shared matrix world; the area's task fills it in.
func seedInsightsMatrix(t *testing.T, w *matrixWorld) {}
