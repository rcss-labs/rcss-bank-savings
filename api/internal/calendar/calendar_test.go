package calendar_test

import (
	"encoding/json"
	"testing"
	"time"
	_ "time/tzdata"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
)

func mustParse(t *testing.T, s string) calendar.Date {
	t.Helper()
	d, err := calendar.Parse(s)
	if err != nil {
		t.Fatalf("Parse(%q) returned error: %v", s, err)
	}
	return d
}

func TestAddMonthsClamped(t *testing.T) {
	cases := []struct {
		name   string
		from   string
		months int
		want   string
	}{
		{"clamps to 28 February", "2027-01-31", 1, "2027-02-28"},
		{"clamps to 29 February in leap year", "2028-01-31", 1, "2028-02-29"},
		{"clamps across six months", "2026-08-30", 6, "2027-02-28"},
		{"keeps day across a year", "2026-12-04", 12, "2027-12-04"},
		{"clamps 30 November plus three months", "2026-11-30", 3, "2027-02-28"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := calendar.AddMonthsClamped(mustParse(t, tc.from), tc.months)
			if got.String() != tc.want {
				t.Errorf("AddMonthsClamped(%s, %d) = %s, want %s", tc.from, tc.months, got, tc.want)
			}
		})
	}
}

func TestDaysInMonth(t *testing.T) {
	cases := []struct {
		name string
		date string
		want int
	}{
		{"February 2027", "2027-02-10", 28},
		{"February 2028 is a leap year", "2028-02-10", 29},
		{"December", "2026-12-04", 31},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := calendar.DaysInMonth(mustParse(t, tc.date)); got != tc.want {
				t.Errorf("DaysInMonth(%s) = %d, want %d", tc.date, got, tc.want)
			}
		})
	}
}

func TestToday_UsesJerusalemDate(t *testing.T) {
	jerusalem, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatalf("LoadLocation: %v", err)
	}
	now := clock.Fixed(time.Date(2026, 12, 31, 22, 30, 0, 0, time.UTC))
	got := calendar.Today(now, jerusalem)
	if got.String() != "2027-01-01" {
		t.Errorf("Today = %s, want 2027-01-01", got)
	}
}

func TestDate_JSONRoundTrip(t *testing.T) {
	t.Run("marshals as ISO date string", func(t *testing.T) {
		out, err := json.Marshal(mustParse(t, "2026-12-04"))
		if err != nil {
			t.Fatalf("Marshal: %v", err)
		}
		if string(out) != `"2026-12-04"` {
			t.Errorf("Marshal = %s, want \"2026-12-04\"", out)
		}
	})
	t.Run("unmarshals ISO date string", func(t *testing.T) {
		var d calendar.Date
		if err := json.Unmarshal([]byte(`"2026-12-04"`), &d); err != nil {
			t.Fatalf("Unmarshal: %v", err)
		}
		if d.String() != "2026-12-04" {
			t.Errorf("Unmarshal gave %s, want 2026-12-04", d)
		}
	})
	t.Run("rejects invalid month", func(t *testing.T) {
		var d calendar.Date
		if err := json.Unmarshal([]byte(`"2026-13-01"`), &d); err == nil {
			t.Error("Unmarshal of 2026-13-01 succeeded, want error")
		}
	})
	t.Run("rejects non-ISO format", func(t *testing.T) {
		var d calendar.Date
		if err := json.Unmarshal([]byte(`"04/12/2026"`), &d); err == nil {
			t.Error("Unmarshal of 04/12/2026 succeeded, want error")
		}
	})
}

func TestDate_SQLEncoding(t *testing.T) {
	t.Run("value is ISO date string", func(t *testing.T) {
		value, err := mustParse(t, "2026-12-04").Value()
		if err != nil {
			t.Fatalf("Value: %v", err)
		}
		if value != "2026-12-04" {
			t.Errorf("Value = %v, want 2026-12-04", value)
		}
	})
	t.Run("scans time, string and bytes", func(t *testing.T) {
		sources := map[string]any{
			"time.Time": time.Date(2026, 12, 4, 0, 0, 0, 0, time.UTC),
			"string":    "2026-12-04",
			"bytes":     []byte("2026-12-04"),
		}
		for name, src := range sources {
			var d calendar.Date
			if err := d.Scan(src); err != nil {
				t.Fatalf("Scan(%s): %v", name, err)
			}
			if d.String() != "2026-12-04" {
				t.Errorf("Scan(%s) gave %s, want 2026-12-04", name, d)
			}
		}
	})
}
