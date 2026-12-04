package store

import (
	"context"
	"database/sql"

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

// SavePolicyTx replaces the stored policy for a role.
func SavePolicyTx(ctx context.Context, tx *sql.Tx, role string, p password.Policy) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE password_policies SET min_length = $2, require_lower = $3, require_upper = $4,
		        require_digit = $5, require_symbol = $6, allow_username = $7, expiry_days = $8,
		        max_failed_attempts = $9, lock_minutes = $10 WHERE role = $1`,
		role, p.MinLength, p.RequireLower, p.RequireUpper, p.RequireDigit, p.RequireSymbol,
		p.AllowUsername, p.ExpiryDays, p.MaxFailedAttempts, p.LockMinutes)
	return err
}
