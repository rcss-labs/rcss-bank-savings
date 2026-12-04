package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
)

const (
	// MaxBodyBytes caps every JSON request body.
	MaxBodyBytes = 1 << 20
	// MaxPasswordBytes caps a plaintext password so hashing cost stays bounded.
	MaxPasswordBytes = 1024
)

// DecodeJSON reads a size-capped JSON body into dst, rejecting unknown fields and
// trailing data. On failure it writes a 400 invalid_input response and returns false.
func DecodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "request body must be valid JSON")
		return false
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "request body must contain a single JSON value")
		return false
	}
	return true
}
