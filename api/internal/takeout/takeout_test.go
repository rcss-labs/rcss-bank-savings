package takeout_test

import (
	"errors"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/takeout"
)

func mustSplit(t *testing.T, in takeout.Input) takeout.Result {
	t.Helper()
	result, err := takeout.Split(in)
	if err != nil {
		t.Fatalf("Split(%+v) returned error %v", in, err)
	}
	return result
}

func checkResult(t *testing.T, got takeout.Result, wantProfitPart, wantPenalty, wantTax, wantCash money.Agorot) {
	t.Helper()
	if got.ProfitPart != wantProfitPart || got.Penalty != wantPenalty || got.Tax != wantTax || got.Cash != wantCash {
		t.Errorf("got profit %d penalty %d tax %d cash %d; want profit %d penalty %d tax %d cash %d",
			got.ProfitPart, got.Penalty, got.Tax, got.Cash, wantProfitPart, wantPenalty, wantTax, wantCash)
	}
}

func TestSplit_TaxOnly(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 50000, Balance: 100000, Profit: 20000, TaxRateBP: 2500, ChargeTax: true})
	checkResult(t, got, 10000, 0, 2500, 47500)
}

func TestSplit_PenaltyThenTax(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 50000, Balance: 100000, Profit: 20000, RecentInterestNet: 10000, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true})
	checkResult(t, got, 10000, 5000, 1250, 43750)
}

func TestSplit_SecondWithdrawalNeverDoubleCharges(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 50000, Balance: 50000, Profit: 10000, RecentInterestNet: 5000, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true})
	checkResult(t, got, 10000, 5000, 1250, 43750)
}

func TestSplit_TaxWaived(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 50000, Balance: 100000, Profit: 20000, RecentInterestNet: 10000, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: false})
	checkResult(t, got, 10000, 5000, 0, 45000)
}

func TestSplit_ZeroTaxRate(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 50000, Balance: 100000, Profit: 20000, TaxRateBP: 0, ChargeTax: true})
	checkResult(t, got, 10000, 0, 0, 50000)
}

func TestSplit_NoProfit(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 50000, Balance: 100000, Profit: 0, RecentInterestNet: 0, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true})
	checkResult(t, got, 0, 0, 0, 50000)
}

func TestSplit_Rounding(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 333, Balance: 1000, Profit: 100, TaxRateBP: 2500, ChargeTax: true})
	checkResult(t, got, 33, 0, 8, 325)
}

func TestSplit_PenaltyClampedToProfitPart(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 1000, Balance: 1000, Profit: 50, RecentInterestNet: 100, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true})
	checkResult(t, got, 50, 50, 0, 950)
}

func TestSplit_NegativeProfitAndInterestTreatedAsZero(t *testing.T) {
	got := mustSplit(t, takeout.Input{Amount: 50000, Balance: 100000, Profit: -20000, RecentInterestNet: -10000, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true})
	checkResult(t, got, 0, 0, 0, 50000)
}

func TestSplit_PartsAlwaysSumToAmount(t *testing.T) {
	cases := []takeout.Input{
		{Amount: 1, Balance: 1, Profit: 1, RecentInterestNet: 1, ApplyPenalty: true, TaxRateBP: 10000, ChargeTax: true},
		{Amount: 1, Balance: 3, Profit: 1, RecentInterestNet: 1, ApplyPenalty: true, TaxRateBP: 3333, ChargeTax: true},
		{Amount: 7, Balance: 10, Profit: 5, RecentInterestNet: 2, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true},
		{Amount: 9999, Balance: 10000, Profit: 1234, RecentInterestNet: 1000, ApplyPenalty: true, TaxRateBP: 1, ChargeTax: true},
		{Amount: 5000, Balance: 10000, Profit: 0, RecentInterestNet: 800, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true},
		{Amount: 5000, Balance: 10000, Profit: 800, RecentInterestNet: 0, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true},
		{Amount: 5000, Balance: 10000, Profit: 800, RecentInterestNet: 900, ApplyPenalty: false, TaxRateBP: 2500, ChargeTax: true},
		{Amount: 5000, Balance: 10000, Profit: 800, RecentInterestNet: 900, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: false},
		{Amount: 10000, Balance: 10000, Profit: 10000, RecentInterestNet: 10000, ApplyPenalty: true, TaxRateBP: 10000, ChargeTax: true},
		{Amount: 10000, Balance: 10000, Profit: 3000, RecentInterestNet: 7000, ApplyPenalty: true, TaxRateBP: 5000, ChargeTax: true},
		{Amount: 123, Balance: 456, Profit: 78, RecentInterestNet: 90, ApplyPenalty: true, TaxRateBP: 1234, ChargeTax: true},
		{Amount: 456, Balance: 456, Profit: 78, RecentInterestNet: 90, ApplyPenalty: true, TaxRateBP: 1234, ChargeTax: true},
		{Amount: 2, Balance: 1000000, Profit: 999999, RecentInterestNet: 999999, ApplyPenalty: true, TaxRateBP: 9999, ChargeTax: true},
		{Amount: 1000000, Balance: 1000000, Profit: 1, RecentInterestNet: 1, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true},
		{Amount: 350, Balance: 1000, Profit: 100, RecentInterestNet: 40, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true},
		{Amount: 77777, Balance: 88888, Profit: 11111, RecentInterestNet: 2222, ApplyPenalty: true, TaxRateBP: 2000, ChargeTax: true},
		{Amount: 1, Balance: 100, Profit: 50, RecentInterestNet: 50, ApplyPenalty: true, TaxRateBP: 5000, ChargeTax: true},
		{Amount: 99, Balance: 100, Profit: 50, RecentInterestNet: 50, ApplyPenalty: true, TaxRateBP: 5000, ChargeTax: true},
		{Amount: 50, Balance: 100, Profit: 50, RecentInterestNet: 500, ApplyPenalty: true, TaxRateBP: 5000, ChargeTax: true},
		{Amount: 500, Balance: 1000, Profit: 0, RecentInterestNet: 0, ApplyPenalty: false, TaxRateBP: 0, ChargeTax: false},
		{Amount: 100000000_00, Balance: 100000000_00, Profit: 50000000_00, RecentInterestNet: 20000000_00, ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true},
	}
	for index, in := range cases {
		got := mustSplit(t, in)
		if got.ProfitPart < 0 || got.Penalty < 0 || got.Tax < 0 || got.Cash < 0 {
			t.Errorf("case %d: negative part in %+v: %+v", index, in, got)
		}
		if got.Cash+got.Penalty+got.Tax != in.Amount {
			t.Errorf("case %d: cash %d + penalty %d + tax %d != amount %d", index, got.Cash, got.Penalty, got.Tax, in.Amount)
		}
	}
}

func TestSplit_Errors(t *testing.T) {
	cases := []struct {
		name    string
		in      takeout.Input
		wantErr error
	}{
		{"zero amount", takeout.Input{Amount: 0, Balance: 1000, Profit: 100}, takeout.ErrAmountNotPositive},
		{"negative amount", takeout.Input{Amount: -1, Balance: 1000, Profit: 100}, takeout.ErrAmountNotPositive},
		{"amount above balance", takeout.Input{Amount: 1001, Balance: 1000, Profit: 100}, takeout.ErrAmountExceedsBalance},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := takeout.Split(tc.in)
			if !errors.Is(err, tc.wantErr) {
				t.Errorf("Split error = %v, want %v", err, tc.wantErr)
			}
		})
	}
}
