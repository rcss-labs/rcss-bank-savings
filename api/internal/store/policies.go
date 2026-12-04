package store

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
)

// PolicyForRole loads the stored password policy for 'parent' or 'kid'.
func (s *Store) PolicyForRole(ctx context.Context, role string) (password.Policy, error) {
	var p password.Policy
	err := s.db.QueryRowContext(ctx,
		`SELECT min_length, require_lower, require_upper, require_digit, require_symbol,
		        allow_username, expiry_days, max_failed_attempts, lock_minutes
		 FROM password_policies WHERE role = $1`, role).
		Scan(&p.MinLength, &p.RequireLower, &p.RequireUpper, &p.RequireDigit, &p.RequireSymbol,
			&p.AllowUsername, &p.ExpiryDays, &p.MaxFailedAttempts, &p.LockMinutes)
	return p, err
}
