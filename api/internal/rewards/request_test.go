package rewards_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
)

// req builds a request; depositedOn is empty for one that is not deposited.
func req(t *testing.T, createdOn, depositedOn string) rewards.Request {
	r := rewards.Request{CreatedOn: day(t, createdOn)}
	if depositedOn != "" {
		r.Deposited = true
		r.DepositedOn = day(t, depositedOn)
	}
	return r
}

func TestRequestsDeposited(t *testing.T) {
	requests := []rewards.Request{
		{CreatedOn: day(t, "2026-07-01")},
		{CreatedOn: day(t, "2026-07-02"), DepositedOn: day(t, "2026-07-03")},
		req(t, "2026-07-04", "2026-07-05"),
	}
	if got := rewards.RequestsDeposited(requests); got != 1 {
		t.Fatalf("got %d, want 1", got)
	}
}

func TestOnTimeMonths(t *testing.T) {
	tests := []struct {
		name     string
		requests []rewards.Request
		want     int
	}{
		{"created on the 20th counts", []rewards.Request{req(t, "2026-07-20", "2026-07-20")}, 1},
		{"created on the 21st does not", []rewards.Request{req(t, "2026-07-21", "2026-07-21")}, 0},
		{"two in one month count once", []rewards.Request{req(t, "2026-07-05", "2026-07-06"), req(t, "2026-07-10", "2026-07-11")}, 1},
		{"three months", []rewards.Request{req(t, "2026-07-05", "2026-07-06"), req(t, "2026-08-05", "2026-08-06"), req(t, "2026-09-05", "2026-09-06")}, 3},
		{"deposited later in the month", []rewards.Request{req(t, "2026-07-10", "2026-07-25")}, 1},
		{"deposited in a later month counts for the creation month", []rewards.Request{req(t, "2026-11-10", "2026-12-02")}, 1},
		{"not deposited does not count", []rewards.Request{req(t, "2026-07-05", "")}, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := rewards.OnTimeMonths(tt.requests, 20); got != tt.want {
				t.Fatalf("got %d, want %d", got, tt.want)
			}
		})
	}
}

func TestFullMonths(t *testing.T) {
	tests := []struct {
		starts, ends string
		want         []string
	}{
		{"2026-07-01", "2026-08-31", []string{"2026-07-01", "2026-08-01"}},
		{"2026-07-15", "2026-09-10", []string{"2026-08-01"}},
		{"2026-07-02", "2026-07-31", nil},
		{"2026-07-01", "2026-07-31", []string{"2026-07-01"}},
		{"2027-02-01", "2027-02-28", []string{"2027-02-01"}},
		{"2028-02-01", "2028-02-28", nil},
		{"2028-02-01", "2028-02-29", []string{"2028-02-01"}},
		{"2026-12-01", "2027-01-31", []string{"2026-12-01", "2027-01-01"}},
	}
	for _, tt := range tests {
		t.Run(tt.starts+".."+tt.ends, func(t *testing.T) {
			got := rewards.FullMonths(day(t, tt.starts), day(t, tt.ends))
			if len(got) != len(tt.want) {
				t.Fatalf("got %v, want %v", got, tt.want)
			}
			for i := range got {
				if got[i] != day(t, tt.want[i]) {
					t.Fatalf("got %v, want %v", got, tt.want)
				}
			}
		})
	}
}

func TestEvaluateRequestChallenge(t *testing.T) {
	challenge := rewards.Challenge{
		Kind:       rewards.ChallengeRequestsEveryMonth,
		StartsOn:   day(t, "2026-07-01"),
		EndsOn:     day(t, "2026-08-31"),
		DayOfMonth: 20,
	}
	july := req(t, "2026-07-05", "2026-07-06")
	august := req(t, "2026-08-05", "2026-08-06")
	tests := []struct {
		name         string
		requests     []rewards.Request
		today        string
		outcome      rewards.Outcome
		current, tgt int64
	}{
		{"before the start", nil, "2026-06-15", rewards.OutcomeOpen, 0, 2},
		{"July satisfied mid-challenge", []rewards.Request{july}, "2026-07-25", rewards.OutcomeOpen, 1, 2},
		{"nothing in July on its last day", nil, "2026-07-31", rewards.OutcomeOpen, 0, 2},
		{"nothing in July once it ended", nil, "2026-08-01", rewards.OutcomeFailed, 0, 2},
		{"deposited after the month", []rewards.Request{req(t, "2026-07-10", "2026-08-02")}, "2026-08-02", rewards.OutcomeFailed, 0, 2},
		{"created after the day", []rewards.Request{req(t, "2026-07-21", "2026-07-22")}, "2026-08-01", rewards.OutcomeFailed, 0, 2},
		{"both satisfied on the last day", []rewards.Request{july, august}, "2026-08-31", rewards.OutcomeOpen, 2, 2},
		{"both satisfied after the end", []rewards.Request{july, august}, "2026-09-01", rewards.OutcomeCompleted, 2, 2},
		{"no longer deposited", []rewards.Request{req(t, "2026-07-05", "")}, "2026-08-01", rewards.OutcomeFailed, 0, 2},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := rewards.EvaluateRequestChallenge(challenge, tt.requests, day(t, tt.today))
			if got.Outcome != tt.outcome || int64(got.Current) != tt.current || int64(got.Target) != tt.tgt {
				t.Fatalf("got %+v, want %s %d of %d", got, tt.outcome, tt.current, tt.tgt)
			}
		})
	}
}

func TestEvaluateRequestChallenge_NoFullMonthIsOpen(t *testing.T) {
	challenge := rewards.Challenge{Kind: rewards.ChallengeRequestsEveryMonth, StartsOn: day(t, "2026-07-02"), EndsOn: day(t, "2026-07-31"), DayOfMonth: 20}
	got := rewards.EvaluateRequestChallenge(challenge, nil, day(t, "2026-09-01"))
	if got.Outcome != rewards.OutcomeOpen || got.Current != 0 || got.Target != 0 {
		t.Fatalf("got %+v", got)
	}
}
