package httpapi

import (
	"bytes"
	"context"
	"crypto/sha256"
	"io"
	"log"
	"net/http"
	"regexp"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

const (
	idempotencyHeader         = "Idempotency-Key"
	idempotencyReplayedHeader = "Idempotency-Replayed"
	// claimAttempts bounds the claim/look loop: a row can vanish between the two when the
	// request that held it failed and released the key.
	claimAttempts = 3
)

var idempotencyKeyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// IdempotencyStore is the persistence Idempotent needs; *store.Store satisfies it.
type IdempotencyStore interface {
	ClaimIdempotencyKey(ctx context.Context, userID int64, key string, requestHash []byte, now time.Time) (bool, error)
	IdempotencyRecord(ctx context.Context, userID int64, key string) (store.IdempotencyRecord, bool, error)
	CompleteIdempotencyKey(ctx context.Context, userID int64, key string, status int, body []byte) error
	ReleaseIdempotencyKey(ctx context.Context, userID int64, key string) error
}

// Idempotent makes a money POST safe to retry. It must run inside RequireAuth. A request without
// the header, or a dry run, passes through untouched. Otherwise the first request with a key runs
// and its 2xx answer is stored; the same request again gets that answer back and does not run.
func Idempotent(idem IdempotencyStore, clk clock.Clock) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key := r.Header.Get(idempotencyHeader)
			if key == "" || r.URL.Query().Get("dry_run") == "true" {
				next.ServeHTTP(w, r)
				return
			}
			if !idempotencyKeyPattern.MatchString(key) {
				WriteError(w, http.StatusBadRequest, CodeInvalidInput, "Idempotency-Key must be 8 to 64 letters, digits, - or _")
				return
			}
			body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
			if err != nil {
				WriteError(w, http.StatusBadRequest, CodeInvalidInput, "request body must be valid JSON")
				return
			}
			r.Body = io.NopCloser(bytes.NewReader(body))
			hasher := sha256.New()
			for _, part := range [][]byte{[]byte(r.Method), []byte(r.URL.Path), body} {
				hasher.Write(part)
				hasher.Write([]byte{0}) // separator so parts cannot run together
			}
			requestHash := hasher.Sum(nil)
			userID := PrincipalFrom(r.Context()).UserID

			for attempt := 0; attempt < claimAttempts; attempt++ {
				claimed, err := idem.ClaimIdempotencyKey(r.Context(), userID, key, requestHash, clk.Now())
				if err != nil {
					writeInternal(w, r, err)
					return
				}
				if claimed {
					runClaimed(w, r, next, idem, userID, key)
					return
				}
				rec, found, err := idem.IdempotencyRecord(r.Context(), userID, key)
				if err != nil {
					writeInternal(w, r, err)
					return
				}
				if !found {
					continue // released between the claim and the look; try to claim again
				}
				switch {
				case !bytes.Equal(rec.RequestHash, requestHash):
					WriteError(w, http.StatusConflict, CodeIdempotencyKeyReused, "this Idempotency-Key was used for a different request")
				case rec.StatusCode == nil:
					WriteError(w, http.StatusConflict, CodeRequestInProgress, "this request is still being processed; check the entries list before trying again")
				default:
					w.Header().Set("Content-Type", "application/json")
					w.Header().Set(idempotencyReplayedHeader, "true")
					w.WriteHeader(*rec.StatusCode)
					_, _ = w.Write(rec.Body)
				}
				return
			}
			WriteError(w, http.StatusConflict, CodeRequestInProgress, "this request is still being processed; check the entries list before trying again")
		})
	}
}

// runClaimed runs the handler for a key this request claimed, then stores a 2xx answer or frees
// the key. The handler and the bookkeeping both use a context that survives the client
// disconnecting: a cancelled handler could commit money and then report an error, which would
// free the key and let a retry record the same money again.
func runClaimed(w http.ResponseWriter, r *http.Request, next http.Handler, idem IdempotencyStore, userID int64, key string) {
	ctx := context.WithoutCancel(r.Context())
	capture := &captureWriter{ResponseWriter: w, status: http.StatusOK}
	next.ServeHTTP(capture, r.WithContext(ctx))
	if capture.status >= 200 && capture.status < 300 {
		if err := idem.CompleteIdempotencyKey(ctx, userID, key, capture.status, capture.body.Bytes()); err != nil {
			log.Printf("idempotency: store response for %s %s: %v", r.Method, r.URL.Path, err)
		}
		return
	}
	if err := idem.ReleaseIdempotencyKey(ctx, userID, key); err != nil {
		log.Printf("idempotency: release key for %s %s: %v", r.Method, r.URL.Path, err)
	}
}

// captureWriter passes everything through while remembering the status and body.
type captureWriter struct {
	http.ResponseWriter
	status      int
	body        bytes.Buffer
	wroteHeader bool
}

func (c *captureWriter) WriteHeader(status int) {
	if !c.wroteHeader {
		c.status, c.wroteHeader = status, true
	}
	c.ResponseWriter.WriteHeader(status)
}

func (c *captureWriter) Write(p []byte) (int, error) {
	c.wroteHeader = true
	c.body.Write(p)
	return c.ResponseWriter.Write(p)
}
