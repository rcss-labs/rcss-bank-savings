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
	DayOfMonth      *int          `json:"day_of_month"`
	Bonus           money.Agorot  `json:"bonus_agorot"`
	Hidden          bool          `json:"hidden"`
	Active          bool          `json:"active"`
}

const achievementColumns = `id, name, description, icon, kind, threshold_agorot, multiple_percent, target_count,
	streak_rule_id, bonus_agorot, hidden, active, day_of_month`

func scanAchievement(row rowScanner) (Achievement, error) {
	var a Achievement
	var threshold, streakRule sql.NullInt64
	var multiple, target, dayOfMonth sql.NullInt32
	err := row.Scan(&a.ID, &a.Name, &a.Description, &a.Icon, &a.Kind, &threshold, &multiple, &target,
		&streakRule, &a.Bonus, &a.Hidden, &a.Active, &dayOfMonth)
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
	if dayOfMonth.Valid {
		v := int(dayOfMonth.Int32)
		a.DayOfMonth = &v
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

func selectAchievements(ctx context.Context, q Querier, where, lock string) ([]Achievement, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+achievementColumns+` FROM achievements WHERE deleted_at IS NULL`+where+` ORDER BY id`+lock)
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

// ActiveAchievements returns the achievements that are not deleted and switched on, without locking.
func ActiveAchievements(ctx context.Context, q Querier) ([]Achievement, error) {
	return selectAchievements(ctx, q, ` AND active`, ``)
}

// ActiveAchievementsForShare is ActiveAchievements with the rows locked FOR SHARE until the transaction
// ends, so an edit or a delete cannot slip in between reading the condition and writing the award.
func ActiveAchievementsForShare(ctx context.Context, q Querier) ([]Achievement, error) {
	return selectAchievements(ctx, q, ` AND active`, ` FOR SHARE`)
}

// AchievementForShare returns a not-deleted achievement and locks it FOR SHARE for the rest of the transaction.
func AchievementForShare(ctx context.Context, q Querier, id int64) (Achievement, error) {
	return scanAchievement(q.QueryRowContext(ctx,
		`SELECT `+achievementColumns+` FROM achievements WHERE id = $1 AND deleted_at IS NULL FOR SHARE`, id))
}

// EarnedAchievementIDs returns the achievements the kid has an award for (an award of any status).
func EarnedAchievementIDs(ctx context.Context, q Querier, kidID int64) (map[int64]bool, error) {
	rows, err := q.QueryContext(ctx, `SELECT achievement_id FROM awards WHERE kid_id = $1 AND source_kind = 'achievement'`, kidID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	earned := map[int64]bool{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		earned[id] = true
	}
	return earned, rows.Err()
}

// StreakCompletionsByRule counts the kid's streak awards per rule.
func StreakCompletionsByRule(ctx context.Context, q Querier, kidID int64) (map[int64]int, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT streak_rule_id, count(*) FROM awards WHERE kid_id = $1 AND source_kind = 'streak' GROUP BY streak_rule_id`, kidID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	counts := map[int64]int{}
	for rows.Next() {
		var ruleID int64
		var n int
		if err := rows.Scan(&ruleID, &n); err != nil {
			return nil, err
		}
		counts[ruleID] = n
	}
	return counts, rows.Err()
}

// ChallengeAwardCount counts the kid's challenge awards.
func ChallengeAwardCount(ctx context.Context, q Querier, kidID int64) (int, error) {
	var n int
	err := q.QueryRowContext(ctx, `SELECT count(*) FROM awards WHERE kid_id = $1 AND source_kind = 'challenge'`, kidID).Scan(&n)
	return n, err
}

// ListAchievements returns every achievement that is not deleted, including switched-off ones.
func (s *Store) ListAchievements(ctx context.Context) ([]Achievement, error) {
	return selectAchievements(ctx, s.db, ``, ``)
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
			streak_rule_id, bonus_agorot, hidden, active, created_by, day_of_month)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
		a.Name, a.Description, a.Icon, a.Kind, nullableAgorot(a.Threshold), achievementNullInt(a.MultiplePercent),
		achievementNullInt(a.TargetCount), achievementNullInt64(a.StreakRuleID), int64(a.Bonus), a.Hidden, a.Active, actorID,
		achievementNullInt(a.DayOfMonth)).Scan(&id)
	return id, err
}

func (s *Store) UpdateAchievement(ctx context.Context, a Achievement) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE achievements SET name=$2, description=$3, icon=$4, kind=$5, threshold_agorot=$6, multiple_percent=$7,
			target_count=$8, streak_rule_id=$9, bonus_agorot=$10, hidden=$11, active=$12, day_of_month=$13 WHERE id=$1`,
		a.ID, a.Name, a.Description, a.Icon, a.Kind, nullableAgorot(a.Threshold), achievementNullInt(a.MultiplePercent),
		achievementNullInt(a.TargetCount), achievementNullInt64(a.StreakRuleID), int64(a.Bonus), a.Hidden, a.Active,
		achievementNullInt(a.DayOfMonth))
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
