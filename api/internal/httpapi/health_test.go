package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

type fakePinger struct{ err error }

func (f fakePinger) Ping(context.Context) error { return f.err }

func get(p Pinger) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	NewRouter(p, Deps{}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))
	return rec
}

func TestHealth_OKWhenDBUp(t *testing.T) {
	rec := get(fakePinger{})
	if rec.Code != 200 || rec.Body.String() != "{\"status\":\"ok\"}\n" {
		t.Fatalf("got %d %q", rec.Code, rec.Body.String())
	}
}

func TestHealth_503WhenDBDown(t *testing.T) {
	rec := get(fakePinger{errors.New("down")})
	if rec.Code != 503 {
		t.Fatalf("got %d", rec.Code)
	}
}
