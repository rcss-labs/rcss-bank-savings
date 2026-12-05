package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Award statuses and waiting reasons (the values stored in awards.status and awards.waiting_reason).
const (
	AwardNoBonus  = "no_bonus"
	AwardDue      = "due"
	AwardWaiting  = "waiting"
	AwardPaid     = "paid"
	AwardDeclined = "declined"

	WaitingMonthlyLimit = "monthly_limit"
	WaitingNoPlan       = "no_plan"
)

// Award is a row of awards. SuggestedPlanID and BonusReversed are filled only by ListAwards.
type Award struct {
	ID              int64          `json:"id"`
	KidID           int64          `json:"kid_id"`
	SourceKind      string         `json:"source_kind"`
	StreakRuleID    *int64         `json:"streak_rule_id"`
	ChallengeID     *int64         `json:"challenge_id"`
	AchievementID   *int64         `json:"achievement_id"`
	Title           string         `json:"title"`
	PeriodMonth     *calendar.Date `json:"period_month"`
	RecapMonth      calendar.Date  `json:"recap_month"`
	EarnedOn        calendar.Date  `json:"earned_on"`
	Bonus           money.Agorot   `json:"bonus_agorot"`
	Status          string         `json:"status"`
	WaitingReason   *string        `json:"waiting_reason"`
	TargetPlanID    *int64         `json:"target_plan_id"`
	PlacementFrom   *calendar.Date `json:"-"`
	PlacementTo     *calendar.Date `json:"-"`
	SuggestedPlanID *int64         `json:"suggested_plan_id"`
	LedgerEntryID   *int64         `json:"ledger_entry_id"`
	BonusReversed   bool           `json:"bonus_reversed"`
	DecidedBy       *int64         `json:"decided_by"`
	DecidedAt       *time.Time     `json:"decided_at"`
	CreatedBy       *int64         `json:"-"` // only used when inserting
}

const awardColumns = `a.id, a.kid_id, a.source_kind, a.streak_rule_id, a.challenge_id, a.achievement_id, a.title,
	a.period_month, a.recap_month, a.earned_on, a.bonus_agorot, a.status, a.waiting_reason, a.target_plan_id,
	a.placement_from, a.placement_to, a.ledger_entry_id,
	EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_entry_id = a.ledger_entry_id),
	a.decided_by, a.decided_at`

func scanAward(row rowScanner) (Award, error) {
	var a Award
	err := row.Scan(&a.ID, &a.KidID, &a.SourceKind, &a.StreakRuleID, &a.ChallengeID, &a.AchievementID, &a.Title,
		&a.PeriodMonth, &a.RecapMonth, &a.EarnedOn, &a.Bonus, &a.Status, &a.WaitingReason, &a.TargetPlanID,
		&a.PlacementFrom, &a.PlacementTo, &a.LedgerEntryID, &a.BonusReversed, &a.DecidedBy, &a.DecidedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return Award{}, ErrNotFound
	}
	return a, err
}

// InsertAward adds an award unless one already exists for the same rule, challenge or achievement
// (and kid and period). It reports whether it inserted; when it did not, the existing award is returned.
func InsertAward(ctx context.Context, q Querier, a Award) (Award, bool, error) {
	var id int64
	err := q.QueryRowContext(ctx,
		`INSERT INTO awards (kid_id, source_kind, streak_rule_id, challenge_id, achievement_id, title, period_month,
			recap_month, earned_on, bonus_agorot, status, target_plan_id, placement_from, placement_to, created_by)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
		 ON CONFLICT DO NOTHING RETURNING id`,
		a.KidID, a.SourceKind, nullableInt64(a.StreakRuleID), nullableInt64(a.ChallengeID), nullableInt64(a.AchievementID),
		a.Title, a.PeriodMonth, a.RecapMonth, a.EarnedOn, int64(a.Bonus), a.Status, nullableInt64(a.TargetPlanID),
		a.PlacementFrom, a.PlacementTo, nullableInt64(a.CreatedBy)).Scan(&id)
	if err == nil {
		inserted, err := AwardByID(ctx, q, id)
		return inserted, true, err
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return Award{}, false, err
	}
	existing, err := scanAward(q.QueryRowContext(ctx,
		`SELECT `+awardColumns+` FROM awards a WHERE a.kid_id = $1 AND a.source_kind = $2
		   AND a.streak_rule_id IS NOT DISTINCT FROM $3 AND a.challenge_id IS NOT DISTINCT FROM $4
		   AND a.achievement_id IS NOT DISTINCT FROM $5 AND a.period_month IS NOT DISTINCT FROM $6`,
		a.KidID, a.SourceKind, nullableInt64(a.StreakRuleID), nullableInt64(a.ChallengeID), nullableInt64(a.AchievementID),
		a.PeriodMonth))
	return existing, false, err
}

// AwardByID returns one award, or ErrNotFound.
func AwardByID(ctx context.Context, q Querier, id int64) (Award, error) {
	return scanAward(q.QueryRowContext(ctx, `SELECT `+awardColumns+` FROM awards a WHERE a.id = $1`, id))
}

// AwardForUpdate is AwardByID with the row locked for the rest of the transaction.
func AwardForUpdate(ctx context.Context, q Querier, id int64) (Award, error) {
	return scanAward(q.QueryRowContext(ctx, `SELECT `+awardColumns+` FROM awards a WHERE a.id = $1 FOR UPDATE OF a`, id))
}

// DueAwardIDs returns the ids of due awards (one kid's, or everyone's), oldest first.
func DueAwardIDs(ctx context.Context, q Querier, kidID *int64) ([]int64, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT id FROM awards WHERE status = 'due' AND ($1::bigint IS NULL OR kid_id = $1) ORDER BY id`, nullableInt64(kidID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// ListAwards returns awards newest first, optionally of one kid and/or one status.
func ListAwards(ctx context.Context, q Querier, kidID *int64, status string) ([]Award, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT `+awardColumns+` FROM awards a WHERE ($1::bigint IS NULL OR a.kid_id = $1) AND ($2 = '' OR a.status = $2)
		 ORDER BY a.id DESC`, nullableInt64(kidID), status)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Award{}
	for rows.Next() {
		a, err := scanAward(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// WaitAward moves a due award to waiting; it reports false when the award was no longer due.
// targetPlanID replaces the award's target (nil clears it).
func WaitAward(ctx context.Context, q Querier, id int64, reason string, targetPlanID *int64) (bool, error) {
	res, err := q.ExecContext(ctx,
		`UPDATE awards SET status = 'waiting', waiting_reason = $2, target_plan_id = $3
		 WHERE id = $1 AND status = 'due'`, id, reason, nullableInt64(targetPlanID))
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// PayAward marks an award paid by a ledger entry. decidedBy is set when a parent approved it.
func PayAward(ctx context.Context, q Querier, id, entryID, planID int64, decidedBy *int64, decidedAt time.Time) error {
	_, err := q.ExecContext(ctx,
		`UPDATE awards SET status = 'paid', waiting_reason = NULL, ledger_entry_id = $2, target_plan_id = $3,
			decided_by = $4, decided_at = CASE WHEN $4::bigint IS NULL THEN NULL ELSE $5::timestamptz END
		 WHERE id = $1`, id, entryID, planID, nullableInt64(decidedBy), decidedAt)
	return err
}

// DeclineAward marks a waiting award declined.
func DeclineAward(ctx context.Context, q Querier, id, decidedBy int64, decidedAt time.Time) error {
	_, err := q.ExecContext(ctx,
		`UPDATE awards SET status = 'declined', waiting_reason = NULL, decided_by = $2, decided_at = $3 WHERE id = $1`,
		id, decidedBy, decidedAt)
	return err
}

// InsertPaidManualAward records a manual bonus that was paid at once.
func InsertPaidManualAward(ctx context.Context, q Querier, a Award, createdBy int64) (Award, error) {
	var id int64
	err := q.QueryRowContext(ctx,
		`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status, target_plan_id,
			ledger_entry_id, created_by)
		 VALUES ($1, 'manual', $2, $3, $4, $5, 'paid', $6, $7, $8) RETURNING id`,
		a.KidID, a.Title, a.RecapMonth, a.EarnedOn, int64(a.Bonus), nullableInt64(a.TargetPlanID),
		nullableInt64(a.LedgerEntryID), createdBy).Scan(&id)
	if err != nil {
		return Award{}, err
	}
	return AwardByID(ctx, q, id)
}

// kidAdvisoryLockClass is the first key of the per-kid advisory lock; the reward engine takes the
// same lock through LockKid, so payers and the engine never interleave for one kid.
const kidAdvisoryLockClass = 7301

// LockKid takes the transaction-scoped advisory lock for one kid (two-key space: class, kid id).
// Callers lock the plan row first, then the kid.
func LockKid(ctx context.Context, q Querier, kidID int64) error {
	_, err := q.ExecContext(ctx, `SELECT pg_advisory_xact_lock($1::int, $2::int)`, kidAdvisoryLockClass, kidID)
	return err
}

// liveBonusEntry selects the bonus entries on a kid's plans (alias e, plans p) that have not been reversed.
const liveBonusEntry = `FROM ledger_entries e JOIN plans p ON p.id = e.plan_id
	WHERE p.kid_id = $1 AND e.kind = 'bonus'
	  AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_entry_id = e.id)`

// BonusesPaidInMonth is the sum of the live bonus entries on the kid's plans dated in the calendar
// month of month; reversed bonuses do not count.
func BonusesPaidInMonth(ctx context.Context, q Querier, kidID int64, month calendar.Date) (money.Agorot, error) {
	start := calendar.MonthStart(month)
	var total int64
	err := q.QueryRowContext(ctx,
		`SELECT coalesce(sum(e.amount_agorot), 0) `+liveBonusEntry+` AND e.effective_date >= $2 AND e.effective_date < $3`,
		kidID, start, calendar.NextMonthStart(start)).Scan(&total)
	return money.Agorot(total), err
}

// BonusesPaidTotal is the sum of the live bonus entries on all of the kid's plans, closed ones included.
func BonusesPaidTotal(ctx context.Context, q Querier, kidID int64) (money.Agorot, error) {
	var total int64
	err := q.QueryRowContext(ctx, `SELECT coalesce(sum(e.amount_agorot), 0) `+liveBonusEntry, kidID).Scan(&total)
	return money.Agorot(total), err
}
