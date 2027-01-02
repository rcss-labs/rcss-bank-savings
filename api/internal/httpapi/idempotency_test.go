package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/db"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const testKey = "retry-key-0001"

// doWithKey sends a JSON request with an Idempotency-Key header ("" sends none) as the given client.
func doWithKey(api *testutil.API, c *testutil.Client, method, path, key string, body any) *httptest.ResponseRecorder {
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set("Idempotency-Key", key)
	}
	req.AddCookie(&http.Cookie{Name: "bank_session", Value: c.Cookie("bank_session")})
	rec := httptest.NewRecorder()
	api.Handler.ServeHTTP(rec, req)
	return rec
}

func errorCodeOf(rec *httptest.ResponseRecorder) string {
	var e struct {
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &e)
	return e.Error.Code
}

func depositBody(amount int) map[string]any {
	return map[string]any{"amount_agorot": amount, "source": "pocket_money"}
}

func TestIdempotency_ReplayReturnsStoredResponse(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	first := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(4000))
	second := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(4000))
	if first.Code != http.StatusCreated || second.Code != http.StatusCreated {
		t.Fatalf("statuses %d, %d: %s / %s", first.Code, second.Code, first.Body, second.Body)
	}
	if ct := second.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("replayed Content-Type = %q, want application/json", ct)
	}
	if first.Body.String() != second.Body.String() {
		t.Fatalf("bodies differ:\n%s\n%s", first.Body, second.Body)
	}
	if first.Header().Get("Idempotency-Replayed") != "" || second.Header().Get("Idempotency-Replayed") != "true" {
		t.Fatalf("replayed headers: first %q second %q", first.Header().Get("Idempotency-Replayed"), second.Header().Get("Idempotency-Replayed"))
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 1 {
		t.Fatalf("ledger entries = %d, want 1", entries)
	}
}

func TestIdempotency_ConcurrentSameKeyRecordsOnce(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	const n = 10
	recs := make([]*httptest.ResponseRecorder, n)
	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := range recs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			recs[i] = doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(1000))
		}()
	}
	close(start)
	wg.Wait()
	created, replays, inProgress := 0, 0, 0
	for _, rec := range recs {
		switch {
		case rec.Code == http.StatusCreated && rec.Header().Get("Idempotency-Replayed") == "true":
			replays++
		case rec.Code == http.StatusCreated:
			created++
		case rec.Code == http.StatusConflict && errorCodeOf(rec) == "request_in_progress":
			inProgress++
		default:
			t.Fatalf("unexpected reply %d %s", rec.Code, rec.Body)
		}
	}
	if created != 1 {
		t.Fatalf("created=%d replays=%d inProgress=%d, want exactly one created", created, replays, inProgress)
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 1 {
		t.Fatalf("ledger entries = %d, want 1", entries)
	}
}

func TestIdempotency_DifferentBodySameKeyRejected(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(1000))
	rec := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(2000))
	if rec.Code != http.StatusConflict || errorCodeOf(rec) != "idempotency_key_reused" {
		t.Fatalf("got %d %s", rec.Code, rec.Body)
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 1 {
		t.Fatalf("ledger entries = %d, want 1", entries)
	}
}

func TestIdempotency_FailedRequestFreesTheKey(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	refused := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(12000))
	if errorCodeOf(refused) != "cap_exceeded" {
		t.Fatalf("expected cap_exceeded, got %d %s", refused.Code, refused.Body)
	}
	ok := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(5000))
	if ok.Code != http.StatusCreated || ok.Header().Get("Idempotency-Replayed") != "" {
		t.Fatalf("retry with smaller amount: %d %s", ok.Code, ok.Body)
	}
}

func TestIdempotency_DryRunIgnoresKey(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	dry := doWithKey(w.api, w.dad, "POST", path+"?dry_run=true", testKey, depositBody(4000))
	real := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(4000))
	if dry.Code != http.StatusOK && dry.Code != http.StatusCreated {
		t.Fatalf("dry run: %d %s", dry.Code, dry.Body)
	}
	if real.Code != http.StatusCreated || real.Header().Get("Idempotency-Replayed") != "" {
		t.Fatalf("real after dry run: %d %s", real.Code, real.Body)
	}
	var stored int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM idempotency_keys`).Scan(&stored); err != nil || stored != 1 {
		t.Fatalf("stored keys = %d (%v), want 1 (the real call only)", stored, err)
	}
}

func TestIdempotency_NoHeaderBehavesAsBefore(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	for i := 0; i < 2; i++ {
		rec := doWithKey(w.api, w.dad, "POST", path, "", depositBody(1000))
		if rec.Code != http.StatusCreated || rec.Header().Get("Idempotency-Replayed") != "" {
			t.Fatalf("call %d: %d %s", i, rec.Code, rec.Body)
		}
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 2 {
		t.Fatalf("ledger entries = %d, want 2", entries)
	}
}

func TestIdempotency_MalformedKeyRejected(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	for _, key := range []string{"short", strings.Repeat("a", 65), "has space here", "bad/char/key!"} {
		rec := doWithKey(w.api, w.dad, "POST", path, key, depositBody(1000))
		if rec.Code != http.StatusBadRequest || errorCodeOf(rec) != "invalid_input" {
			t.Fatalf("key %q: %d %s", key, rec.Code, rec.Body)
		}
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 0 {
		t.Fatalf("ledger entries = %d, want 0", entries)
	}
}

func TestIdempotency_KeysAreScopedToUser(t *testing.T) {
	w := newDepositWorld(t, nil)
	mom := w.api.SeedParent("mom", parentPassword)
	path := planPath(w.plan) + "/deposits"
	a := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(1000))
	b := doWithKey(w.api, mom, "POST", path, testKey, depositBody(1000))
	if a.Code != http.StatusCreated || b.Code != http.StatusCreated || b.Header().Get("Idempotency-Replayed") != "" {
		t.Fatalf("dad %d %s; mom %d %s", a.Code, a.Body, b.Code, b.Body)
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 2 {
		t.Fatalf("ledger entries = %d, want 2", entries)
	}
}

func TestIdempotency_OldRowsAreCleaned(t *testing.T) {
	w := newDepositWorld(t, nil)
	now := w.api.Clock.Now()
	for key, age := range map[string]time.Duration{"old-key-0001": 25 * time.Hour, "new-key-0001": 23 * time.Hour} {
		if _, err := w.api.DB.Exec(`INSERT INTO idempotency_keys (user_id, key, request_hash, status_code, response_body, created_at)
			VALUES ($1, $2, '\x00', 201, '{}', $3)`, w.dad.UserID, key, now.Add(-age)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := w.api.Job.Run(t.Context()); err != nil {
		t.Fatal(err)
	}
	var old, fresh int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM idempotency_keys WHERE key = 'old-key-0001'`).Scan(&old); err != nil {
		t.Fatal(err)
	}
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM idempotency_keys WHERE key = 'new-key-0001'`).Scan(&fresh); err != nil {
		t.Fatal(err)
	}
	if old != 0 || fresh != 1 {
		t.Fatalf("old rows left = %d (want 0), recent rows left = %d (want 1)", old, fresh)
	}
}

func TestIdempotency_UnfinishedRowAnswersRequestInProgress(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	if first := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(1000)); first.Code != http.StatusCreated {
		t.Fatalf("first: %d %s", first.Code, first.Body)
	}
	// Make the stored row look like one whose request never finished (same hash, no answer).
	if _, err := w.api.DB.Exec(`UPDATE idempotency_keys SET status_code = NULL, response_body = NULL`); err != nil {
		t.Fatal(err)
	}
	rec := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(1000))
	if rec.Code != http.StatusConflict || errorCodeOf(rec) != "request_in_progress" {
		t.Fatalf("got %d %s", rec.Code, rec.Body)
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 1 {
		t.Fatalf("ledger entries = %d, want 1", entries)
	}
}

// assertRepeatSafeCreate posts body twice with one key, then other with the same key: one row,
// the same answer, and a 409 for the different body.
func assertRepeatSafeCreate(t *testing.T, api *testutil.API, c *testutil.Client, path string, body, other any, table string) {
	t.Helper()
	countRows := func() (rows int) {
		t.Helper()
		if err := api.DB.QueryRow(`SELECT count(*) FROM ` + table).Scan(&rows); err != nil {
			t.Fatal(err)
		}
		return rows
	}
	before := countRows() // migrations seed some tables
	first := doWithKey(api, c, "POST", path, testKey, body)
	second := doWithKey(api, c, "POST", path, testKey, body)
	if first.Code != http.StatusCreated || second.Code != http.StatusCreated {
		t.Fatalf("statuses %d, %d: %s / %s", first.Code, second.Code, first.Body, second.Body)
	}
	if first.Body.String() != second.Body.String() || second.Header().Get("Idempotency-Replayed") != "true" {
		t.Fatalf("second request was not a replay:\n%s\n%s", first.Body, second.Body)
	}
	reused := doWithKey(api, c, "POST", path, testKey, other)
	if reused.Code != http.StatusConflict || errorCodeOf(reused) != "idempotency_key_reused" {
		t.Fatalf("same key, different body: %d %s", reused.Code, reused.Body)
	}
	if created := countRows() - before; created != 1 {
		t.Fatalf("%s rows created = %d, want 1", table, created)
	}
}

func TestIdempotency_ClientDisconnectDoesNotCancelHandler(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var calls int
	var hookErr error
	w.api.Ledger.AfterChange = func(hookCtx context.Context, _ int64) {
		calls++
		cancel() // the client goes away right after the money has moved
		hookErr = hookCtx.Err()
	}
	var buf bytes.Buffer
	_ = json.NewEncoder(&buf).Encode(depositBody(4000))
	req := httptest.NewRequest("POST", path, &buf).WithContext(ctx)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Idempotency-Key", testKey)
	req.AddCookie(&http.Cookie{Name: "bank_session", Value: w.dad.Cookie("bank_session")})
	first := httptest.NewRecorder()
	w.api.Handler.ServeHTTP(first, req)
	w.api.Ledger.AfterChange = nil

	if hookErr != nil || calls != 1 || first.Code != http.StatusCreated {
		t.Fatalf("hook ctx err %v, calls %d, status %d: %s; want nil, 1, 201", hookErr, calls, first.Code, first.Body)
	}
	second := doWithKey(w.api, w.dad, "POST", path, testKey, depositBody(4000))
	if second.Code != http.StatusCreated || second.Header().Get("Idempotency-Replayed") != "true" {
		t.Fatalf("retry status %d replayed %q: %s; want 201 replayed", second.Code, second.Header().Get("Idempotency-Replayed"), second.Body)
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 1 {
		t.Fatalf("ledger entries = %d, want 1", entries)
	}
}

func TestIdempotency_StatementTimeoutRollsBackAndFreesTheKey(t *testing.T) {
	w := newDepositWorld(t, nil)
	path := planPath(w.plan) + "/deposits"

	// The serving pool as main opens it, with a short limit, on this test's schema.
	var schema string
	if err := w.api.DB.QueryRow(`SELECT current_schema()`).Scan(&schema); err != nil {
		t.Fatal(err)
	}
	dsn, err := url.Parse(os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	query := dsn.Query()
	query.Set("search_path", schema)
	dsn.RawQuery = query.Encode()
	pool, err := db.OpenLimited(context.Background(), dsn.String(), 300*time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { pool.Close() })
	limited := testutil.NewAPIOn(t, pool)

	lock, err := w.api.DB.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer lock.Rollback()
	if _, err := lock.Exec(`SELECT 1 FROM plans WHERE id = $1 FOR UPDATE`, int64(w.plan["id"].(float64))); err != nil {
		t.Fatal(err)
	}

	answered := make(chan *httptest.ResponseRecorder, 1)
	go func() { answered <- doWithKey(limited, w.dad, "POST", path, testKey, depositBody(4000)) }()
	var blocked *httptest.ResponseRecorder
	select {
	case blocked = <-answered:
	case <-time.After(3 * time.Second):
		lock.Rollback()
		<-answered
		t.Fatal("request was still waiting for the locked row long after the statement limit")
	}
	if blocked.Code != http.StatusInternalServerError {
		t.Fatalf("blocked request: %d %s, want 500", blocked.Code, blocked.Body)
	}
	if entries, audits := w.countEntriesAndAudits(); entries != 0 || audits != 0 {
		t.Fatalf("entries %d, audits %d after the timeout, want nothing written", entries, audits)
	}
	if err := lock.Rollback(); err != nil {
		t.Fatal(err)
	}

	retry := doWithKey(limited, w.dad, "POST", path, testKey, depositBody(4000))
	if retry.Code != http.StatusCreated || retry.Header().Get("Idempotency-Replayed") != "" {
		t.Fatalf("retry: %d %s, want a fresh 201", retry.Code, retry.Body)
	}
	if entries, _ := w.countEntriesAndAudits(); entries != 1 {
		t.Fatalf("ledger entries = %d, want 1", entries)
	}
}
