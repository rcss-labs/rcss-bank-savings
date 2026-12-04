package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// StreakRule is a row of streak_rules with the kids it names. BelowMinimumKidIDs lists the active
// kids whose minimum monthly saving has caught up with the rule's amount (it is filled on reads).
type StreakRule struct {
	ID                 int64         `json:"id"`
	Name               string        `json:"name"`
	AppliesToAll       bool          `json:"applies_to_all"`
	KidIDs             []int64       `json:"kid_ids"`
	Amount             money.Agorot  `json:"amount_agorot"`
	Months             int           `json:"months"`
	Bonus              money.Agorot  `json:"bonus_agorot"`
	Repeats            bool          `json:"repeats"`
	Active             bool          `json:"active"`
	CountsFrom         calendar.Date `json:"counts_from"`
	BelowMinimumKidIDs []int64       `json:"below_minimum_kid_ids"`
}

// StreakKid is a kid a streak rule may apply to, with the minimum the rule's amount must exceed.
type StreakKid struct {
	ID              int64
	DisplayName     string
	MinSavingAgorot money.Agorot
}

const streakRuleColumns = `id, name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from`

func scanStreakRule(row rowScanner) (StreakRule, error) {
	var r StreakRule
	err := row.Scan(&r.ID, &r.Name, &r.AppliesToAll, &r.Amount, &r.Months, &r.Bonus, &r.Repeats, &r.Active, &r.CountsFrom)
	if errors.Is(err, sql.ErrNoRows) {
		return StreakRule{}, ErrNotFound
	}
	return r, err
}

// queryStreakRules runs a rule query (its columns are streakRuleColumns) and fills each rule's kids.
func queryStreakRules(ctx context.Context, q Querier, withBelowMinimum bool, query string, args ...any) ([]StreakRule, error) {
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	rules := []StreakRule{}
	for rows.Next() {
		r, err := scanStreakRule(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		r.KidIDs, r.BelowMinimumKidIDs = []int64{}, []int64{}
		rules = append(rules, r)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	byID := map[int64]*StreakRule{}
	for i := range rules {
		byID[rules[i].ID] = &rules[i]
	}
	ids := make([]int64, 0, len(rules))
	for _, r := range rules {
		ids = append(ids, r.ID)
	}
	collect := func(query string, add func(*StreakRule, int64)) error {
		pairs, err := q.QueryContext(ctx, query, ids)
		if err != nil {
			return err
		}
		defer pairs.Close()
		for pairs.Next() {
			var ruleID, kidID int64
			if err := pairs.Scan(&ruleID, &kidID); err != nil {
				return err
			}
			if r := byID[ruleID]; r != nil {
				add(r, kidID)
			}
		}
		return pairs.Err()
	}
	if err := collect(`SELECT rule_id, kid_id FROM streak_rule_kids WHERE rule_id = ANY($1) ORDER BY rule_id, kid_id`,
		func(r *StreakRule, kid int64) { r.KidIDs = append(r.KidIDs, kid) }); err != nil {
		return nil, err
	}
	if withBelowMinimum {
		if err := collect(`SELECT r.id, u.id FROM streak_rules r
			JOIN users u ON u.role = 'kid' AND u.active AND u.min_saving_agorot >= r.amount_agorot
				AND (r.applies_to_all OR EXISTS (SELECT 1 FROM streak_rule_kids k WHERE k.rule_id = r.id AND k.kid_id = u.id))
			WHERE r.id = ANY($1) ORDER BY r.id, u.id`,
			func(r *StreakRule, kid int64) { r.BelowMinimumKidIDs = append(r.BelowMinimumKidIDs, kid) }); err != nil {
			return nil, err
		}
	}
	return rules, nil
}

// ListStreakRules returns every rule that is not deleted, with the kids below the minimum flagged.
func ListStreakRules(ctx context.Context, q Querier) ([]StreakRule, error) {
	return queryStreakRules(ctx, q, true,
		`SELECT `+streakRuleColumns+` FROM streak_rules WHERE deleted_at IS NULL ORDER BY id`)
}

func streakRuleByID(ctx context.Context, q Querier, id int64, lock string) (StreakRule, error) {
	rules, err := queryStreakRules(ctx, q, true,
		`SELECT `+streakRuleColumns+` FROM streak_rules WHERE id = $1 AND deleted_at IS NULL`+lock, id)
	if err != nil {
		return StreakRule{}, err
	}
	if len(rules) == 0 {
		return StreakRule{}, ErrNotFound
	}
	return rules[0], nil
}

// StreakRuleByID returns one rule that is not deleted.
func StreakRuleByID(ctx context.Context, q Querier, id int64) (StreakRule, error) {
	return streakRuleByID(ctx, q, id, "")
}

// StreakRuleForUpdate is StreakRuleByID taking the row's update lock, so an edit waits for an
// evaluation in flight (the engine holds the row FOR SHARE).
func StreakRuleForUpdate(ctx context.Context, q Querier, id int64) (StreakRule, error) {
	return streakRuleByID(ctx, q, id, ` FOR UPDATE`)
}

// ActiveStreakRulesForKid returns the active rules that apply to a kid and locks their rows FOR SHARE.
func ActiveStreakRulesForKid(ctx context.Context, q Querier, kidID int64) ([]StreakRule, error) {
	return queryStreakRules(ctx, q, false,
		`SELECT `+streakRuleColumns+` FROM streak_rules
		WHERE active AND deleted_at IS NULL
			AND (applies_to_all OR EXISTS (SELECT 1 FROM streak_rule_kids k WHERE k.rule_id = streak_rules.id AND k.kid_id = $1))
		ORDER BY id FOR SHARE`, kidID)
}

// InsertStreakRule stores a new rule and the kids it names, and returns its id.
func InsertStreakRule(ctx context.Context, q Querier, r StreakRule, createdBy int64) (int64, error) {
	var id int64
	err := q.QueryRowContext(ctx, `INSERT INTO streak_rules
		(name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
		r.Name, r.AppliesToAll, r.Amount, r.Months, r.Bonus, r.Repeats, r.Active, r.CountsFrom, createdBy).Scan(&id)
	if err != nil {
		return 0, err
	}
	return id, ReplaceStreakRuleKids(ctx, q, id, r.KidIDs)
}

// UpdateStreakRule writes the rule's own columns (not its kids).
func UpdateStreakRule(ctx context.Context, q Querier, r StreakRule) error {
	_, err := q.ExecContext(ctx, `UPDATE streak_rules SET name = $2, applies_to_all = $3, amount_agorot = $4, months = $5,
		bonus_agorot = $6, repeats = $7, active = $8, counts_from = $9 WHERE id = $1`,
		r.ID, r.Name, r.AppliesToAll, r.Amount, r.Months, r.Bonus, r.Repeats, r.Active, r.CountsFrom)
	return err
}

// ReplaceStreakRuleKids sets the kids a rule names.
func ReplaceStreakRuleKids(ctx context.Context, q Querier, ruleID int64, kidIDs []int64) error {
	if _, err := q.ExecContext(ctx, `DELETE FROM streak_rule_kids WHERE rule_id = $1`, ruleID); err != nil {
		return err
	}
	for _, kid := range kidIDs {
		if _, err := q.ExecContext(ctx, `INSERT INTO streak_rule_kids (rule_id, kid_id) VALUES ($1, $2)`, ruleID, kid); err != nil {
			return err
		}
	}
	return nil
}

// SoftDeleteStreakRule hides a rule; its awards and progress stay.
func SoftDeleteStreakRule(ctx context.Context, q Querier, id int64) error {
	_, err := q.ExecContext(ctx, `UPDATE streak_rules SET deleted_at = now() WHERE id = $1`, id)
	return err
}

// StreakKidsByID returns the active kids among ids, in id order.
func StreakKidsByID(ctx context.Context, q Querier, ids []int64) ([]StreakKid, error) {
	rows, err := q.QueryContext(ctx, `SELECT id, display_name, min_saving_agorot FROM users
		WHERE id = ANY($1) AND role = 'kid' AND active ORDER BY id`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []StreakKid
	for rows.Next() {
		var k StreakKid
		if err := rows.Scan(&k.ID, &k.DisplayName, &k.MinSavingAgorot); err != nil {
			return nil, err
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

// AllActiveKids returns every active kid with their minimum saving.
func AllActiveKids(ctx context.Context, q Querier) ([]StreakKid, error) {
	rows, err := q.QueryContext(ctx, `SELECT id, display_name, min_saving_agorot FROM users WHERE role = 'kid' AND active ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []StreakKid
	for rows.Next() {
		var k StreakKid
		if err := rows.Scan(&k.ID, &k.DisplayName, &k.MinSavingAgorot); err != nil {
			return nil, err
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

// StreakProgress returns a kid's run and completions on a rule (zeros when there is no row yet).
func StreakProgress(ctx context.Context, q Querier, ruleID, kidID int64) (run, completions int, err error) {
	err = q.QueryRowContext(ctx, `SELECT run_count, completions FROM streak_progress WHERE rule_id = $1 AND kid_id = $2`,
		ruleID, kidID).Scan(&run, &completions)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, 0, nil
	}
	return run, completions, err
}

// SaveStreakProgress writes a kid's run and completions on a rule.
func SaveStreakProgress(ctx context.Context, q Querier, ruleID, kidID int64, run, completions int) error {
	_, err := q.ExecContext(ctx, `INSERT INTO streak_progress (rule_id, kid_id, run_count, completions) VALUES ($1, $2, $3, $4)
		ON CONFLICT (rule_id, kid_id) DO UPDATE SET run_count = EXCLUDED.run_count, completions = EXCLUDED.completions`,
		ruleID, kidID, run, completions)
	return err
}

// ResetStreakProgress sets run_count to 0 for one kid, or for every kid when kidID is nil.
// Completions are never reset.
func ResetStreakProgress(ctx context.Context, q Querier, ruleID int64, kidID *int64) error {
	if kidID == nil {
		_, err := q.ExecContext(ctx, `UPDATE streak_progress SET run_count = 0 WHERE rule_id = $1`, ruleID)
		return err
	}
	_, err := q.ExecContext(ctx, `UPDATE streak_progress SET run_count = 0 WHERE rule_id = $1 AND kid_id = $2`, ruleID, *kidID)
	return err
}
