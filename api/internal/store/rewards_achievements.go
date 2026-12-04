package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Achievement is a row of achievements. Exactly the parameter its kind needs is set.
type Achievement struct {
	ID              int64         `json:"id"`
	Name            string        `json:"name"`
	Description     string        `json:"description"`
	Icon            string        `json:"icon"`
	Kind            string        `json:"kind"`
	Threshold       *money.Agorot `json:"threshold_agorot"`
	MultiplePercent *int          `json:"multiple_percent"`
	TargetCount     *int          `json:"target_count"`
	StreakRuleID    *int64        `json:"streak_rule_id"`
	Bonus           money.Agorot  `json:"bonus_agorot"`
	Hidden          bool          `json:"hidden"`
	Active          bool          `json:"active"`
}

const achievementColumns = `id, name, description, icon, kind, threshold_agorot, multiple_percent, target_count,
	streak_rule_id, bonus_agorot, hidden, active`

func scanAchievement(row rowScanner) (Achievement, error) {
	var a Achievement
	var threshold, streakRule sql.NullInt64
	var multiple, target sql.NullInt32
	err := row.Scan(&a.ID, &a.Name, &a.Description, &a.Icon, &a.Kind, &threshold, &multiple, &target,
		&streakRule, &a.Bonus, &a.Hidden, &a.Active)
	if errors.Is(err, sql.ErrNoRows) {
		return Achievement{}, ErrNotFound
	}
	if err != nil {
		return Achievement{}, err
	}
	if threshold.Valid {
		v := money.Agorot(threshold.Int64)
		a.Threshold = &v
	}
	if multiple.Valid {
		v := int(multiple.Int32)
		a.MultiplePercent = &v
	}
	if target.Valid {
		v := int(target.Int32)
		a.TargetCount = &v
	}
	if streakRule.Valid {
		a.StreakRuleID = &streakRule.Int64
	}
	return a, nil
}

func achievementNullInt(v *int) sql.NullInt64 {
	if v == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: int64(*v), Valid: true}
}

func achievementNullInt64(v *int64) sql.NullInt64 {
	if v == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: *v, Valid: true}
}

func selectAchievements(ctx context.Context, q Querier, where string) ([]Achievement, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+achievementColumns+` FROM achievements WHERE deleted_at IS NULL`+where+` ORDER BY id`)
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

// ActiveAchievements returns the achievements the reward engine evaluates: not deleted and switched on.
func ActiveAchievements(ctx context.Context, q Querier) ([]Achievement, error) {
	return selectAchievements(ctx, q, ` AND active`)
}

// ListAchievements returns every achievement that is not deleted, including switched-off ones.
func (s *Store) ListAchievements(ctx context.Context) ([]Achievement, error) {
	return selectAchievements(ctx, s.db, ``)
}

// AchievementForUpdate locks a not-deleted achievement for the rest of the transaction.
func (s *Store) AchievementForUpdate(ctx context.Context, id int64) (Achievement, error) {
	return scanAchievement(s.db.QueryRowContext(ctx,
		`SELECT `+achievementColumns+` FROM achievements WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, id))
}

func (s *Store) InsertAchievement(ctx context.Context, actorID int64, a Achievement) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO achievements (name, description, icon, kind, threshold_agorot, multiple_percent, target_count,
			streak_rule_id, bonus_agorot, hidden, active, created_by)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
		a.Name, a.Description, a.Icon, a.Kind, nullableAgorot(a.Threshold), achievementNullInt(a.MultiplePercent),
		achievementNullInt(a.TargetCount), achievementNullInt64(a.StreakRuleID), int64(a.Bonus), a.Hidden, a.Active, actorID).Scan(&id)
	return id, err
}

func (s *Store) UpdateAchievement(ctx context.Context, a Achievement) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE achievements SET name=$2, description=$3, icon=$4, kind=$5, threshold_agorot=$6, multiple_percent=$7,
			target_count=$8, streak_rule_id=$9, bonus_agorot=$10, hidden=$11, active=$12 WHERE id=$1`,
		a.ID, a.Name, a.Description, a.Icon, a.Kind, nullableAgorot(a.Threshold), achievementNullInt(a.MultiplePercent),
		achievementNullInt(a.TargetCount), achievementNullInt64(a.StreakRuleID), int64(a.Bonus), a.Hidden, a.Active)
	return err
}

// SoftDeleteAchievement hides the achievement; kids keep awards already earned.
func (s *Store) SoftDeleteAchievement(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `UPDATE achievements SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL`, id)
	return err
}

// AchievementHasAwards reports whether any kid has earned the achievement (an award of any status).
func (s *Store) AchievementHasAwards(ctx context.Context, id int64) (bool, error) {
	var exists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM awards WHERE achievement_id = $1)`, id).Scan(&exists)
	return exists, err
}

// AchievementStreakRuleExists reports whether the streak rule exists and is not deleted.
func (s *Store) AchievementStreakRuleExists(ctx context.Context, id int64) (bool, error) {
	var exists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM streak_rules WHERE id = $1 AND deleted_at IS NULL)`, id).Scan(&exists)
	return exists, err
}
