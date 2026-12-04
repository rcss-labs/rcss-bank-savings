package db_test

import (
	"database/sql"
	"strconv"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// starterKinds are the achievement kinds the starter set may use (spec §8: behaviour and earnings only).
// parent_awarded is excluded: it is a manual award a parent gives by hand, not a starter measure.
var starterKinds = map[string]bool{
	"interest_total":       true,
	"balance_multiple":     true,
	"plans_held_to_end":    true,
	"goals_reached":        true,
	"streak_completed":     true,
	"challenges_completed": true,
}

type expectedRule struct {
	amount, bonus int64
	months        int
}

var expectedRules = map[string]expectedRule{
	"חוסך מתמיד": {amount: 3000, bonus: 1000, months: 3},
	"חוסך גדול":  {amount: 5000, bonus: 4000, months: 6},
}

// expectedAchievement holds the parameter column the spec's "Parameter" maps to; zero means NULL.
type expectedAchievement struct {
	icon, kind                  string
	threshold, multiple, target int64
	streakRuleName              string
}

var expectedAchievements = map[string]expectedAchievement{
	"ריבית ראשונה": {icon: "sprout", kind: "interest_total", threshold: 100},
	"100 ₪ מריבית": {icon: "coins", kind: "interest_total", threshold: 10000},
	"הכסף הוכפל":   {icon: "rocket", kind: "balance_multiple", multiple: 200},
	"עד הסוף":      {icon: "flag", kind: "plans_held_to_end", target: 1},
	"יעד הושג":     {icon: "target", kind: "goals_reached", target: 1},
	"שלושה רצפים":  {icon: "flame", kind: "streak_completed", target: 3, streakRuleName: "חוסך מתמיד"},
	"שלושה אתגרים": {icon: "trophy", kind: "challenges_completed", target: 3},
}

func TestStarter_TwoStreakRulesAndSevenAchievements(t *testing.T) {
	d := testutil.NewDB(t)

	ruleRows, err := d.Query(`SELECT name, amount_agorot, months, bonus_agorot, repeats, applies_to_all, active,
		counts_from = date_trunc('month', now() AT TIME ZONE 'Asia/Jerusalem')::date, created_by IS NULL
		FROM streak_rules WHERE deleted_at IS NULL`)
	if err != nil {
		t.Fatal(err)
	}
	defer ruleRows.Close()
	seenRules := 0
	for ruleRows.Next() {
		var name string
		var amount, bonus int64
		var months int
		var repeats, appliesToAll, active, countsFromThisMonth, noAuthor bool
		if err := ruleRows.Scan(&name, &amount, &months, &bonus, &repeats, &appliesToAll, &active, &countsFromThisMonth, &noAuthor); err != nil {
			t.Fatal(err)
		}
		want, ok := expectedRules[name]
		if !ok {
			t.Fatalf("unexpected streak rule %q", name)
		}
		seenRules++
		if amount != want.amount || bonus != want.bonus || months != want.months {
			t.Errorf("%s: amount %d bonus %d months %d, want %d %d %d", name, amount, bonus, months, want.amount, want.bonus, want.months)
		}
		if !repeats || !appliesToAll || !active || !countsFromThisMonth || !noAuthor {
			t.Errorf("%s: repeats %v applies_to_all %v active %v counts_from this month %v no author %v",
				name, repeats, appliesToAll, active, countsFromThisMonth, noAuthor)
		}
	}
	if err := ruleRows.Err(); err != nil {
		t.Fatal(err)
	}
	if seenRules != len(expectedRules) {
		t.Fatalf("streak rules = %d, want %d", seenRules, len(expectedRules))
	}

	achievementRows, err := d.Query(`SELECT a.name, a.icon, a.kind, a.threshold_agorot, a.multiple_percent, a.target_count,
		COALESCE(sr.name, ''), a.bonus_agorot, a.hidden, a.active, a.created_by IS NULL, a.description <> ''
		FROM achievements a LEFT JOIN streak_rules sr ON sr.id = a.streak_rule_id WHERE a.deleted_at IS NULL`)
	if err != nil {
		t.Fatal(err)
	}
	defer achievementRows.Close()
	seenAchievements := 0
	for achievementRows.Next() {
		var name, icon, kind, streakRuleName string
		var threshold, multiple, target sql.NullInt64
		var bonus int64
		var hidden, active, noAuthor, hasDescription bool
		if err := achievementRows.Scan(&name, &icon, &kind, &threshold, &multiple, &target, &streakRuleName, &bonus,
			&hidden, &active, &noAuthor, &hasDescription); err != nil {
			t.Fatal(err)
		}
		want, ok := expectedAchievements[name]
		if !ok {
			t.Fatalf("unexpected achievement %q", name)
		}
		seenAchievements++
		if icon != want.icon || kind != want.kind || streakRuleName != want.streakRuleName {
			t.Errorf("%s: icon %q kind %q streak rule %q, want %q %q %q",
				name, icon, kind, streakRuleName, want.icon, want.kind, want.streakRuleName)
		}
		if threshold.Int64 != want.threshold || multiple.Int64 != want.multiple || target.Int64 != want.target {
			t.Errorf("%s: threshold %d multiple %d target %d, want %d %d %d",
				name, threshold.Int64, multiple.Int64, target.Int64, want.threshold, want.multiple, want.target)
		}
		if bonus != 0 || hidden || !active || !noAuthor || !hasDescription {
			t.Errorf("%s: bonus %d hidden %v active %v no author %v description %v",
				name, bonus, hidden, active, noAuthor, hasDescription)
		}
	}
	if err := achievementRows.Err(); err != nil {
		t.Fatal(err)
	}
	if seenAchievements != len(expectedAchievements) {
		t.Fatalf("achievements = %d, want %d", seenAchievements, len(expectedAchievements))
	}
}

// defaultMinimumAgorot reads the default monthly minimum saving from the users column default (0001_core.sql).
func defaultMinimumAgorot(t *testing.T, d *sql.DB) int64 {
	t.Helper()
	var defaultExpr string
	if err := d.QueryRow(`SELECT column_default FROM information_schema.columns
		WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'min_saving_agorot'`).Scan(&defaultExpr); err != nil {
		t.Fatalf("read min_saving_agorot default: %v", err)
	}
	minimum, err := strconv.ParseInt(defaultExpr, 10, 64)
	if err != nil {
		t.Fatalf("min_saving_agorot default %q is not a plain integer: %v", defaultExpr, err)
	}
	return minimum
}

func TestStarter_StreakAmountsExceedTheDefaultMinimum(t *testing.T) {
	d := testutil.NewDB(t)
	minimum := defaultMinimumAgorot(t, d)
	rows, err := d.Query(`SELECT name, amount_agorot FROM streak_rules WHERE deleted_at IS NULL`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		var name string
		var amount int64
		if err := rows.Scan(&name, &amount); err != nil {
			t.Fatal(err)
		}
		count++
		if amount <= minimum {
			t.Errorf("%s amount %d does not exceed the default minimum %d", name, amount, minimum)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if count != len(expectedRules) {
		t.Fatalf("streak rules = %d, want %d", count, len(expectedRules))
	}
}

func TestStarter_IconsAreBuiltIn(t *testing.T) {
	d := testutil.NewDB(t)
	rows, err := d.Query(`SELECT name, icon FROM achievements WHERE deleted_at IS NULL`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		var name, icon string
		if err := rows.Scan(&name, &icon); err != nil {
			t.Fatal(err)
		}
		count++
		if !rewards.ValidIcon(icon) {
			t.Errorf("%s uses icon %q, which is not built in", name, icon)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if count != len(expectedAchievements) {
		t.Fatalf("achievements = %d, want %d", count, len(expectedAchievements))
	}
}

func TestStarter_NoAchievementMeasuresBalanceSize(t *testing.T) {
	d := testutil.NewDB(t)
	rows, err := d.Query(`SELECT name, kind, threshold_agorot FROM achievements WHERE deleted_at IS NULL`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		var name, kind string
		var threshold sql.NullInt64
		if err := rows.Scan(&name, &kind, &threshold); err != nil {
			t.Fatal(err)
		}
		count++
		if !starterKinds[kind] {
			t.Errorf("%s has kind %q, which is not a starter kind (parent_awarded is excluded)", name, kind)
		}
		// Only interest_total carries an amount, and that is interest earned, not a balance.
		if threshold.Valid && kind != "interest_total" {
			t.Errorf("%s compares a fixed amount (%d) on kind %q", name, threshold.Int64, kind)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if count != len(expectedAchievements) {
		t.Fatalf("achievements = %d, want %d", count, len(expectedAchievements))
	}
}

func TestStarter_RowsAreEditableAndDeletable(t *testing.T) {
	d := testutil.NewDB(t)
	ctx := t.Context()
	st := store.New(d)
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatal(err)
	}
	rules := service.NewStreakRules(st, clock.Fixed(time.Date(2026, 6, 15, 9, 0, 0, 0, loc)), loc, nil)
	parentID, err := st.InsertUser(ctx, store.NewUser{Role: store.RoleParent, Username: "dad", DisplayName: "dad", PasswordHash: "x", PasswordSetAt: time.Now()})
	if err != nil {
		t.Fatal(err)
	}
	ruleID := func(name string) int64 {
		var id int64
		if err := d.QueryRow(`SELECT id FROM streak_rules WHERE name = $1`, name).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}

	// Streak rules go through the service: an edit and a soft delete, as a parent would do them.
	newAmount := money.Agorot(4000)
	if _, err := rules.Update(ctx, parentID, ruleID("חוסך מתמיד"), service.StreakRulePatch{AmountAgorot: &newAmount}); err != nil {
		t.Fatalf("edit streak rule: %v", err)
	}
	var amount int64
	if err := d.QueryRow(`SELECT amount_agorot FROM streak_rules WHERE name = $1`, "חוסך מתמיד").Scan(&amount); err != nil {
		t.Fatal(err)
	}
	if amount != 4000 {
		t.Fatalf("edited amount = %d, want 4000", amount)
	}
	if err := rules.Delete(ctx, parentID, ruleID("חוסך גדול")); err != nil {
		t.Fatalf("delete streak rule: %v", err)
	}
	var visibleRules int
	if err := d.QueryRow(`SELECT count(*) FROM streak_rules WHERE deleted_at IS NULL`).Scan(&visibleRules); err != nil {
		t.Fatal(err)
	}
	if visibleRules != len(expectedRules)-1 {
		t.Fatalf("visible streak rules after delete = %d, want %d", visibleRules, len(expectedRules)-1)
	}

	if _, err := d.Exec(`UPDATE achievements SET name = 'renamed' WHERE name = $1`, "ריבית ראשונה"); err != nil {
		t.Fatalf("rename achievement: %v", err)
	}

	if _, err := d.Exec(`UPDATE achievements SET deleted_at = now() WHERE name = 'renamed'`); err != nil {
		t.Fatalf("soft-delete achievement: %v", err)
	}
	var visible int
	if err := d.QueryRow(`SELECT count(*) FROM achievements WHERE deleted_at IS NULL`).Scan(&visible); err != nil {
		t.Fatal(err)
	}
	if visible != len(expectedAchievements)-1 {
		t.Fatalf("visible achievements after soft delete = %d, want %d", visible, len(expectedAchievements)-1)
	}
}
