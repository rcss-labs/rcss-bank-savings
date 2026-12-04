package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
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

func TestRouter_UnknownPathIsJSONNotFound(t *testing.T) {
	router := NewRouter(nil, Deps{})
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/nope", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("content-type %q", ct)
	}
	if got := rec.Body.String(); !strings.Contains(got, `"code":"not_found"`) {
		t.Fatalf("body %q", got)
	}
}

func TestRouter_WrongMethodStaysMethodNotAllowed(t *testing.T) {
	router := NewRouter(nil, Deps{})
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodDelete, "/api/v1/health", nil)
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusMethodNotAllowed || rec.Header().Get("Allow") == "" {
		t.Fatalf("status %d", rec.Code)
	}
}
