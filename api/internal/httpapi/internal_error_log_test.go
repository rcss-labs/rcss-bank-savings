package httpapi_test

import (
	"bytes"
	"log"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// An unexpected failure answers 500 and leaves the method, path and cause in the log, never the request body.
func TestInternalError_IsLoggedWithoutRequestBody(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	var logged bytes.Buffer
	log.SetOutput(&logged)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })

	// Break the database so the call fails inside the handler, not on validation.
	anon := api.NewClient()
	if err := api.DB.Close(); err != nil {
		t.Fatal(err)
	}
	res := anon.Do("POST", "/api/v1/auth/login", map[string]string{"username": "dad", "password": "Secret-body-marker-1!"})
	if res.Status != http.StatusInternalServerError || res.ErrorCode() != "internal" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	out := logged.String()
	if !strings.Contains(out, "POST /api/v1/auth/login") || !strings.Contains(out, "database is closed") {
		t.Fatalf("log %q lacks method, path or cause", out)
	}
	if strings.Contains(out, "Secret-body-marker-1!") {
		t.Fatalf("log leaks the request body: %q", out)
	}
}
