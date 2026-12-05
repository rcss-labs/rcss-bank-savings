package store

import (
	"context"
	"database/sql"
)

// ReadTx runs fn in a read-only REPEATABLE READ transaction, so everything fn reads is one consistent
// snapshot. It never writes and holds no row locks.
func (s *Store) ReadTx(ctx context.Context, fn func(tx *Store) error) error {
	tx, err := s.sql.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		return err
	}
	defer tx.Rollback()
	return fn(&Store{db: tx, tx: tx})
}

// AwardedChallenges returns the challenges the kid has an award for, including ones that were
// switched off or deleted afterwards: earned rewards are never taken away.
func AwardedChallenges(ctx context.Context, q Querier, kidID int64) ([]Challenge, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+challengeColumns+` FROM challenges c WHERE c.id IN
		(SELECT challenge_id FROM awards WHERE kid_id = $1 AND source_kind = 'challenge') ORDER BY c.id`, kidID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Challenge{}
	for rows.Next() {
		c, err := scanChallenge(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// EarnedAchievements returns the achievements the kid has an award for, including ones that were
// switched off or deleted afterwards.
func EarnedAchievements(ctx context.Context, q Querier, kidID int64) ([]Achievement, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+achievementColumns+` FROM achievements WHERE id IN
		(SELECT achievement_id FROM awards WHERE kid_id = $1 AND source_kind = 'achievement') ORDER BY id`, kidID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Achievement{}
	for rows.Next() {
		a, err := scanAchievement(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}
