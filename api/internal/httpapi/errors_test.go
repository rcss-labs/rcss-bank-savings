package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestWriteError_Shape(t *testing.T) {
	rec := httptest.NewRecorder()
	WriteError(rec, http.StatusNotFound, CodeNotFound, "x")
	if rec.Code != 404 {
		t.Fatalf("status %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("content-type %q", ct)
	}
	want := `{"error":{"code":"not_found","message":"x"}}`
	if got := rec.Body.String(); got != want && got != want+"\n" {
		t.Fatalf("body %q", got)
	}
}
