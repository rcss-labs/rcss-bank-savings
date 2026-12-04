package httpapi_test

import (
	"context"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
)

func TestServe_FinishesInFlightRequestOnShutdown(t *testing.T) {
	handlerStarted := make(chan struct{})
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(handlerStarted)
		time.Sleep(200 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
	})
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	srv := httpapi.NewServer(ln.Addr().String(), handler)
	ctx, cancel := context.WithCancel(context.Background())
	serveErr := make(chan error, 1)
	go func() { serveErr <- httpapi.Serve(ctx, srv, ln, 5*time.Second) }()

	responseStatus := make(chan int, 1)
	go func() {
		resp, err := http.Get("http://" + ln.Addr().String() + "/")
		if err != nil {
			responseStatus <- -1
			return
		}
		resp.Body.Close()
		responseStatus <- resp.StatusCode
	}()

	<-handlerStarted
	cancel()

	if status := <-responseStatus; status != http.StatusOK {
		t.Fatalf("in-flight request: got status %d, want 200", status)
	}
	if err := <-serveErr; err != nil {
		t.Fatalf("Serve returned %v, want nil", err)
	}
}

func TestServe_RefusesNewConnectionsAfterShutdown(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := ln.Addr().String()
	srv := httpapi.NewServer(addr, handler)
	ctx, cancel := context.WithCancel(context.Background())
	serveErr := make(chan error, 1)
	go func() { serveErr <- httpapi.Serve(ctx, srv, ln, 5*time.Second) }()

	cancel()
	if err := <-serveErr; err != nil {
		t.Fatalf("Serve returned %v, want nil", err)
	}

	client := &http.Client{Timeout: 2 * time.Second}
	resp, err := client.Get("http://" + addr + "/")
	if err == nil {
		resp.Body.Close()
		t.Fatalf("request after shutdown succeeded with status %d, want connection failure", resp.StatusCode)
	}
}

func TestNewServer_SetsTimeouts(t *testing.T) {
	srv := httpapi.NewServer(":0", http.NotFoundHandler())
	if srv.ReadHeaderTimeout != 5*time.Second {
		t.Errorf("ReadHeaderTimeout = %v, want 5s", srv.ReadHeaderTimeout)
	}
	if srv.ReadTimeout != 15*time.Second {
		t.Errorf("ReadTimeout = %v, want 15s", srv.ReadTimeout)
	}
	if srv.WriteTimeout != 30*time.Second {
		t.Errorf("WriteTimeout = %v, want 30s", srv.WriteTimeout)
	}
	if srv.IdleTimeout != 120*time.Second {
		t.Errorf("IdleTimeout = %v, want 120s", srv.IdleTimeout)
	}
}
