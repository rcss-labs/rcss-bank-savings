package password

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strings"

	"golang.org/x/crypto/argon2"
)

// Argon2id settings for new hashes. Verify reads the parameters from each
// stored hash, so these can be raised later without invalidating old hashes.
const (
	argonTimeCost    = 3
	argonMemoryKiB   = 64 * 1024
	argonParallelism = 2
	argonKeyLength   = 32
	argonSaltLength  = 16
)

// Hash returns a PHC-format argon2id string with a fresh random salt:
// $argon2id$v=19$m=<mem>,t=<time>,p=<threads>$<salt>$<hash>, unpadded base64.
func Hash(plain string) (string, error) {
	salt := make([]byte, argonSaltLength)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generating password salt: %w", err)
	}

	key := argon2.IDKey([]byte(plain), salt, argonTimeCost, argonMemoryKiB, argonParallelism, argonKeyLength)

	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version,
		argonMemoryKiB, argonTimeCost, argonParallelism,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(key)), nil
}

// Verify reports whether plain matches the stored hash. Malformed hashes never
// match. The key comparison is constant-time.
func Verify(hash, plain string) bool {
	// Expected layout after splitting on "$": "", "argon2id", "v=19", params, salt, key.
	parts := strings.Split(hash, "$")
	if len(parts) != 6 || parts[0] != "" || parts[1] != "argon2id" {
		return false
	}
	if parts[2] != fmt.Sprintf("v=%d", argon2.Version) {
		return false
	}

	var memoryKiB, timeCost, parallelism uint32
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &memoryKiB, &timeCost, &parallelism); err != nil {
		return false
	}
	if memoryKiB == 0 || timeCost == 0 || parallelism == 0 || parallelism > 255 {
		return false
	}

	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil || len(salt) == 0 {
		return false
	}
	storedKey, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil || len(storedKey) == 0 {
		return false
	}

	candidateKey := argon2.IDKey([]byte(plain), salt, timeCost, memoryKiB, uint8(parallelism), uint32(len(storedKey)))
	return subtle.ConstantTimeCompare(candidateKey, storedKey) == 1
}
