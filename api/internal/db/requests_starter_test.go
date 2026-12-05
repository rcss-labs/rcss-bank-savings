package db_test

import (
	"database/sql"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// requestStarterNames are the two starter achievements migration 0007 adds for deposit requests.
const (
	firstRequestName = "בקשה ראשונה"
	onTimeName       = "בזמן ×3"
)

func TestRequestStarter_TwoAchievements(t *testing.T) {
	d := testutil.NewDB(t)

	type starter struct {
		kind       string
		target     int64
		dayOfMonth sql.NullInt64
		bonus      int64
		hidden     bool
		active     bool
	}
	want := map[string]starter{
		firstRequestName: {kind: "requests_deposited", target: 1},
		onTimeName:       {kind: "requests_on_time", target: 3, dayOfMonth: sql.NullInt64{Int64: 20, Valid: true}},
	}
	for name, expected := range want {
		var got starter
		var target sql.NullInt64
		if err := d.QueryRow(`SELECT kind, target_count, day_of_month, bonus_agorot, hidden, active
			FROM achievements WHERE name = $1 AND deleted_at IS NULL`, name).
			Scan(&got.kind, &target, &got.dayOfMonth, &got.bonus, &got.hidden, &got.active); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		got.target = target.Int64
		if got.kind != expected.kind || got.target != expected.target || got.dayOfMonth != expected.dayOfMonth {
			t.Errorf("%s: kind %q target %d day %v, want %q %d %v",
				name, got.kind, got.target, got.dayOfMonth, expected.kind, expected.target, expected.dayOfMonth)
		}
		if got.bonus != 0 || got.hidden || !got.active {
			t.Errorf("%s: bonus %d hidden %v active %v, want 0 false true", name, got.bonus, got.hidden, got.active)
		}
	}
}

func TestRequestStarter_IconsAreBuiltIn(t *testing.T) {
	d := testutil.NewDB(t)
	for _, name := range []string{firstRequestName, onTimeName} {
		var icon string
		if err := d.QueryRow(`SELECT icon FROM achievements WHERE name = $1`, name).Scan(&icon); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if !rewards.ValidIcon(icon) {
			t.Errorf("%s uses icon %q, which is not built in", name, icon)
		}
	}
}

func TestRequestStarter_OnTimeDayIsAfterTheDefaultStartDay(t *testing.T) {
	d := testutil.NewDB(t)
	var startDay int
	if err := d.QueryRow(`SELECT reminder_start_day FROM reward_settings WHERE kid_id IS NULL`).Scan(&startDay); err != nil {
		t.Fatal(err)
	}
	var dayOfMonth int
	if err := d.QueryRow(`SELECT day_of_month FROM achievements WHERE name = $1`, onTimeName).Scan(&dayOfMonth); err != nil {
		t.Fatal(err)
	}
	if dayOfMonth <= startDay {
		t.Fatalf("on-time day %d is not after the default reminder start day %d", dayOfMonth, startDay)
	}
}

func TestRequestStarter_RowsAreEditableAndDeletable(t *testing.T) {
	d := testutil.NewDB(t)

	if _, err := d.Exec(`UPDATE achievements SET target_count = 2 WHERE name = $1`, onTimeName); err != nil {
		t.Fatalf("edit on-time achievement: %v", err)
	}
	var target int64
	if err := d.QueryRow(`SELECT target_count FROM achievements WHERE name = $1`, onTimeName).Scan(&target); err != nil {
		t.Fatal(err)
	}
	if target != 2 {
		t.Fatalf("edited target = %d, want 2", target)
	}

	if _, err := d.Exec(`UPDATE achievements SET deleted_at = now() WHERE name = $1`, firstRequestName); err != nil {
		t.Fatalf("delete first-request achievement: %v", err)
	}
	var visible int
	if err := d.QueryRow(`SELECT count(*) FROM achievements WHERE name = $1 AND deleted_at IS NULL`, firstRequestName).
		Scan(&visible); err != nil {
		t.Fatal(err)
	}
	if visible != 0 {
		t.Fatalf("deleted achievement is still visible")
	}
}
