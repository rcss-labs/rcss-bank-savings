package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Challenge is a row of challenges with the kids it applies to.
// KidIDs is empty when AppliesToAll is true.
type Challenge struct {
	ID              int64         `json:"id"`
	Name            string        `json:"name"`
	Description     string        `json:"description"`
	AppliesToAll    bool          `json:"applies_to_all"`
	KidIDs          []int64       `json:"kid_ids"`
	StartsOn        calendar.Date `json:"starts_on"`
	EndsOn          calendar.Date `json:"ends_on"`
	Kind            string        `json:"kind"`
	Amount          *money.Agorot `json:"amount_agorot"`
	Source          *string       `json:"source"`
	ConditionPlanID *int64        `json:"condition_plan_id"`
	DayOfMonth      *int          `json:"day_of_month"`
	Bonus           money.Agorot  `json:"bonus_agorot"`
	BonusPlanID     *int64        `json:"bonus_plan_id"`
	Active          bool          `json:"active"`
}

const challengeColumns = `c.id, c.name, c.description, c.applies_to_all,
	coalesce((SELECT json_agg(k.kid_id ORDER BY k.kid_id) FROM challenge_kids k WHERE k.challenge_id = c.id), '[]'),
	c.starts_on, c.ends_on, c.kind, c.amount_agorot, c.source, c.condition_plan_id, c.bonus_agorot, c.bonus_plan_id, c.active, c.day_of_month`

func scanChallenge(row rowScanner) (Challenge, error) {
	var c Challenge
	var kids []byte
	var amount, conditionPlan, bonusPlan, dayOfMonth sql.NullInt64
	var source sql.NullString
	err := row.Scan(&c.ID, &c.Name, &c.Description, &c.AppliesToAll, &kids, &c.StartsOn, &c.EndsOn, &c.Kind,
		&amount, &source, &conditionPlan, &c.Bonus, &bonusPlan, &c.Active, &dayOfMonth)
	if errors.Is(err, sql.ErrNoRows) {
		return Challenge{}, ErrNotFound
	}
	if err != nil {
		return Challenge{}, err
	}
	if err := json.Unmarshal(kids, &c.KidIDs); err != nil {
		return Challenge{}, err
	}
	if amount.Valid {
		v := money.Agorot(amount.Int64)
		c.Amount = &v
	}
	if source.Valid {
		c.Source = &source.String
	}
	if conditionPlan.Valid {
		c.ConditionPlanID = &conditionPlan.Int64
	}
	if bonusPlan.Valid {
		c.BonusPlanID = &bonusPlan.Int64
	}
	if dayOfMonth.Valid {
		v := int(dayOfMonth.Int64)
		c.DayOfMonth = &v
	}
	return c, nil
}

func queryChallenges(ctx context.Context, q Querier, where string, args ...any) ([]Challenge, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+challengeColumns+` FROM challenges c WHERE c.deleted_at IS NULL`+where+` ORDER BY c.id`, args...)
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

// ListChallenges returns every challenge that is not deleted, oldest first.
func (s *Store) ListChallenges(ctx context.Context) ([]Challenge, error) {
	return queryChallenges(ctx, s.db, "")
}

// ChallengesForKid returns the active, not deleted challenges that apply to the kid.
func ChallengesForKid(ctx context.Context, q Querier, kidID int64) ([]Challenge, error) {
	return queryChallenges(ctx, q, ` AND c.active AND (c.applies_to_all OR EXISTS
		(SELECT 1 FROM challenge_kids k WHERE k.challenge_id = c.id AND k.kid_id = $1))`, kidID)
}

func nullableInt(v *int) sql.NullInt64 {
	if v == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: int64(*v), Valid: true}
}

// ChallengeByID returns a challenge that is not deleted.
func (s *Store) ChallengeByID(ctx context.Context, id int64) (Challenge, error) {
	return scanChallenge(s.db.QueryRowContext(ctx,
		`SELECT `+challengeColumns+` FROM challenges c WHERE c.id = $1 AND c.deleted_at IS NULL`, id))
}

// ChallengeForUpdate is ChallengeByID with the row locked for the rest of the transaction.
func (s *Store) ChallengeForUpdate(ctx context.Context, id int64) (Challenge, error) {
	return scanChallenge(s.db.QueryRowContext(ctx,
		`SELECT `+challengeColumns+` FROM challenges c WHERE c.id = $1 AND c.deleted_at IS NULL FOR UPDATE OF c`, id))
}

func (s *Store) InsertChallenge(ctx context.Context, c Challenge, createdBy int64) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, amount_agorot, source,
			condition_plan_id, bonus_agorot, bonus_plan_id, active, created_by, day_of_month)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
		c.Name, c.Description, c.AppliesToAll, c.StartsOn, c.EndsOn, c.Kind, nullableAgorot(c.Amount), nullableString(c.Source),
		nullableInt64(c.ConditionPlanID), int64(c.Bonus), nullableInt64(c.BonusPlanID), c.Active, createdBy, nullableInt(c.DayOfMonth)).Scan(&id)
	if err != nil {
		return 0, err
	}
	return id, s.setChallengeKids(ctx, id, c.KidIDs)
}

func (s *Store) UpdateChallenge(ctx context.Context, c Challenge) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE challenges SET name=$2, description=$3, applies_to_all=$4, starts_on=$5, ends_on=$6, kind=$7,
			amount_agorot=$8, source=$9, condition_plan_id=$10, bonus_agorot=$11, bonus_plan_id=$12, active=$13, day_of_month=$14
		 WHERE id=$1`,
		c.ID, c.Name, c.Description, c.AppliesToAll, c.StartsOn, c.EndsOn, c.Kind, nullableAgorot(c.Amount), nullableString(c.Source),
		nullableInt64(c.ConditionPlanID), int64(c.Bonus), nullableInt64(c.BonusPlanID), c.Active, nullableInt(c.DayOfMonth))
	if err != nil {
		return err
	}
	return s.setChallengeKids(ctx, c.ID, c.KidIDs)
}

func (s *Store) setChallengeKids(ctx context.Context, challengeID int64, kidIDs []int64) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM challenge_kids WHERE challenge_id = $1`, challengeID); err != nil {
		return err
	}
	for _, kidID := range slices.Compact(slices.Sorted(slices.Values(kidIDs))) {
		if _, err := s.db.ExecContext(ctx, `INSERT INTO challenge_kids (challenge_id, kid_id) VALUES ($1, $2)`, challengeID, kidID); err != nil {
			return err
		}
	}
	return nil
}

// SoftDeleteChallenge marks the challenge deleted; its awards stay.
func (s *Store) SoftDeleteChallenge(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `UPDATE challenges SET deleted_at = now() WHERE id = $1`, id)
	return err
}

// ChallengeHasAwards reports whether any kid has an award for the challenge.
func (s *Store) ChallengeHasAwards(ctx context.Context, id int64) (bool, error) {
	var has bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM awards WHERE challenge_id = $1)`, id).Scan(&has)
	return has, err
}
