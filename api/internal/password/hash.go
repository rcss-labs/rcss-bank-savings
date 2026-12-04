package password

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strconv"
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

// Limits on parameters read from a stored hash. A hash outside them is treated
// as invalid before any argon2 work, so a corrupted or hostile row cannot force
// a multi-GiB allocation or minutes of CPU.
const (
	maxVerifyMemoryKiB   = 1024 * 1024 // 1 GiB
	maxVerifyTimeCost    = 10
	maxVerifyParallelism = 16
	minVerifySaltLength  = 8
	minVerifyKeyLength   = 16
	maxVerifyKeyLength   = 64
)

// argonSlots bounds concurrent argon2 work. Each run allocates up to 64 MiB and sign-in is
// unauthenticated, so unbounded parallel attempts could exhaust the container's memory.
var argonSlots = make(chan struct{}, 2)

// Hash returns a PHC-format argon2id string with a fresh random salt:
// $argon2id$v=19$m=<mem>,t=<time>,p=<threads>$<salt>$<hash>, unpadded base64.
func Hash(plain string) (string, error) {
	salt := make([]byte, argonSaltLength)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generating password salt: %w", err)
	}

	argonSlots <- struct{}{}
	defer func() { <-argonSlots }()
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

	memoryKiB, timeCost, parallelism, ok := parseArgonParams(parts[3])
	if !ok {
		return false
	}
	if memoryKiB < 1 || memoryKiB > maxVerifyMemoryKiB ||
		timeCost < 1 || timeCost > maxVerifyTimeCost ||
		parallelism < 1 || parallelism > maxVerifyParallelism {
		return false
	}

	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil || len(salt) < minVerifySaltLength {
		return false
	}
	storedKey, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil || len(storedKey) < minVerifyKeyLength || len(storedKey) > maxVerifyKeyLength {
		return false
	}

	argonSlots <- struct{}{}
	defer func() { <-argonSlots }()
	candidateKey := argon2.IDKey([]byte(plain), salt, timeCost, memoryKiB, uint8(parallelism), uint32(len(storedKey)))
	return subtle.ConstantTimeCompare(candidateKey, storedKey) == 1
}

// parseArgonParams reads exactly "m=<n>,t=<n>,p=<n>" in that order. Anything
// else, including trailing characters after a number, is rejected.
func parseArgonParams(params string) (memoryKiB, timeCost, parallelism uint32, ok bool) {
	fields := strings.Split(params, ",")
	if len(fields) != 3 {
		return 0, 0, 0, false
	}
	values := make([]uint32, 3)
	for index, prefix := range []string{"m=", "t=", "p="} {
		digits, found := strings.CutPrefix(fields[index], prefix)
		if !found {
			return 0, 0, 0, false
		}
		number, err := strconv.ParseUint(digits, 10, 32)
		if err != nil {
			return 0, 0, 0, false
		}
		values[index] = uint32(number)
	}
	return values[0], values[1], values[2], true
}
