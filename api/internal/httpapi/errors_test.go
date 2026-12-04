package httpapi

import (
	"encoding/json"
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
	if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("X-Content-Type-Options %q", got)
	}
	decoder := json.NewDecoder(rec.Body)
	decoder.DisallowUnknownFields()
	var body struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := decoder.Decode(&body); err != nil {
		t.Fatalf("body is not the error JSON: %v", err)
	}
	if body.Error.Code != "not_found" || body.Error.Message != "not found" {
		t.Fatalf("body %+v", body)
	}
	if decoder.More() {
		t.Fatalf("trailing data after the error JSON: %q", rec.Body.String())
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
