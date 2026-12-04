// Package calendar holds calendar-date arithmetic. Dates are plain calendar dates with no
// time of day or zone; "today" is derived from an injected clock and a location.
package calendar

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
)

const isoLayout = "2006-01-02"

// Date is a calendar date (year, month, day) with no time or zone.
type Date struct {
	Year  int
	Month time.Month
	Day   int
}

// Parse reads a date in ISO 8601 form (YYYY-MM-DD).
func Parse(s string) (Date, error) {
	t, err := time.Parse(isoLayout, s)
	if err != nil {
		return Date{}, fmt.Errorf("invalid date %q: expected YYYY-MM-DD", s)
	}
	return fromTime(t), nil
}

// Today returns the calendar date of the clock's current instant in the given location.
func Today(c clock.Clock, loc *time.Location) Date {
	return fromTime(c.Now().In(loc))
}

// MonthStart returns the first day of the month containing d.
func MonthStart(d Date) Date {
	return Date{Year: d.Year, Month: d.Month, Day: 1}
}

// NextMonthStart returns the first day of the month after the month containing d.
func NextMonthStart(d Date) Date {
	return MonthStart(AddMonthsClamped(d, 1))
}

// DaysInMonth returns the number of days in the month containing d.
func DaysInMonth(d Date) int {
	return time.Date(d.Year, d.Month+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

// AddMonthsClamped adds whole months, keeping the day of month. When the target month is
// shorter, the result is its last day (31 January plus one month is 28 or 29 February).
func AddMonthsClamped(d Date, months int) Date {
	monthIndex := d.Year*12 + int(d.Month-1) + months
	year := floorDiv(monthIndex, 12)
	month := time.Month(monthIndex - year*12 + 1)
	target := Date{Year: year, Month: month, Day: 1}
	target.Day = min(d.Day, DaysInMonth(target))
	return target
}

// AddDays returns the date n days after d (n may be negative).
func (d Date) AddDays(n int) Date {
	return fromTime(d.toTime().AddDate(0, 0, n))
}

// Before reports whether d is earlier than other.
func (d Date) Before(other Date) bool {
	return d.toTime().Before(other.toTime())
}

// After reports whether d is later than other.
func (d Date) After(other Date) bool {
	return d.toTime().After(other.toTime())
}

// Equal reports whether d and other are the same calendar date.
func (d Date) Equal(other Date) bool {
	return d == other
}

// String formats the date as YYYY-MM-DD.
func (d Date) String() string {
	return fmt.Sprintf("%04d-%02d-%02d", d.Year, d.Month, d.Day)
}

// MarshalJSON encodes the date as a quoted YYYY-MM-DD string.
func (d Date) MarshalJSON() ([]byte, error) {
	return json.Marshal(d.String())
}

// UnmarshalJSON decodes a quoted YYYY-MM-DD string.
func (d *Date) UnmarshalJSON(data []byte) error {
	var s string
	if err := json.Unmarshal(data, &s); err != nil {
		return err
	}
	parsed, err := Parse(s)
	if err != nil {
		return err
	}
	*d = parsed
	return nil
}

// Value stores the date in a SQL date column as YYYY-MM-DD.
func (d Date) Value() (driver.Value, error) {
	return d.String(), nil
}

// Scan reads a date from a SQL driver value (time.Time, string or []byte).
func (d *Date) Scan(src any) error {
	switch v := src.(type) {
	case time.Time:
		*d = fromTime(v)
		return nil
	case string:
		return d.scanText(v)
	case []byte:
		return d.scanText(string(v))
	default:
		return fmt.Errorf("cannot scan %T into calendar.Date", src)
	}
}

func (d *Date) scanText(s string) error {
	parsed, err := Parse(s)
	if err != nil {
		return err
	}
	*d = parsed
	return nil
}

func (d Date) toTime() time.Time {
	return time.Date(d.Year, d.Month, d.Day, 0, 0, 0, 0, time.UTC)
}

func fromTime(t time.Time) Date {
	year, month, day := t.Date()
	return Date{Year: year, Month: month, Day: day}
}

func floorDiv(a, b int) int {
	quotient := a / b
	if (a%b != 0) && ((a < 0) != (b < 0)) {
		quotient--
	}
	return quotient
}
