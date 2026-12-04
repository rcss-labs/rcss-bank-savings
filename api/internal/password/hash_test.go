package password_test

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"strings"
	"testing"

	"golang.org/x/crypto/argon2"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
)

func TestHashVerify_RoundTrip(t *testing.T) {
	hash, err := password.Hash("Correct-Horse-1")
	if err != nil {
		t.Fatalf("Hash returned error: %v", err)
	}

	if !password.Verify(hash, "Correct-Horse-1") {
		t.Error("Verify rejected the password it was hashed from")
	}
	if password.Verify(hash, "Correct-Horse-2") {
		t.Error("Verify accepted a different password")
	}
}

func TestHash_SaltedDifferentEachTime(t *testing.T) {
	first, err := password.Hash("same-password")
	if err != nil {
		t.Fatalf("Hash returned error: %v", err)
	}
	second, err := password.Hash("same-password")
	if err != nil {
		t.Fatalf("Hash returned error: %v", err)
	}

	if first == second {
		t.Error("hashing the same password twice produced identical output; salt is not random")
	}
}

func TestVerify_RejectsWrongAndMalformed(t *testing.T) {
	validHash, err := password.Hash("secret-value")
	if err != nil {
		t.Fatalf("Hash returned error: %v", err)
	}
	parts := strings.Split(validHash, "$")
	saltAndHashOnly := parts[4] + "$" + parts[5]
	oversizedKey := base64.RawStdEncoding.EncodeToString(make([]byte, 65))

	// Absurd memory and time values are just above the accepted bounds, so a
	// failing Verify stays cheap instead of allocating or computing for minutes.
	malformed := map[string]string{
		"empty":            "",
		"plain text":       "secret-value",
		"wrong algorithm":  "$argon2i$v=19$m=65536,t=3,p=2$" + saltAndHashOnly,
		"wrong version":    "$argon2id$v=18$m=65536,t=3,p=2$" + saltAndHashOnly,
		"missing hash":     "$argon2id$v=19$m=65536,t=3,p=2$" + parts[4] + "$",
		"bad base64":       "$argon2id$v=19$m=65536,t=3,p=2$!!!$!!!",
		"bad parameters":   "$argon2id$v=19$memory=big$" + saltAndHashOnly,
		"zero parallelism": "$argon2id$v=19$m=65536,t=3,p=0$" + saltAndHashOnly,
		"trailing junk":    strings.Replace(validHash, "p=2$", "p=2junk$", 1),
		"absurd memory":    "$argon2id$v=19$m=1048577,t=3,p=2$" + saltAndHashOnly,
		"absurd time cost": "$argon2id$v=19$m=65536,t=11,p=2$" + saltAndHashOnly,
		"oversized key":    "$argon2id$v=19$m=65536,t=3,p=2$" + parts[4] + "$" + oversizedKey,
	}

	for name, hash := range malformed {
		t.Run(name, func(t *testing.T) {
			if password.Verify(hash, "secret-value") {
				t.Errorf("Verify accepted malformed hash %q", hash)
			}
		})
	}

	if password.Verify(validHash, "wrong-value") {
		t.Error("Verify accepted a wrong password against a valid hash")
	}
}

func TestVerify_UsesParametersFromHash(t *testing.T) {
	// Built with cheaper parameters than Hash uses, as an older hash would be.
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		t.Fatalf("reading random salt: %v", err)
	}
	key := argon2.IDKey([]byte("legacy-password"), salt, 1, 8, 1, 32)
	hash := fmt.Sprintf("$argon2id$v=19$m=8,t=1,p=1$%s$%s",
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(key))

	if !password.Verify(hash, "legacy-password") {
		t.Error("Verify rejected a valid hash with non-default parameters")
	}
}
