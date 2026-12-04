package httpapi_test

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const rewardSettingsPath = "/api/v1/rewards/settings"

func rewardKidPath(kidID int64) string {
	return rewardSettingsPath + "/kids/" + strconv.FormatInt(kidID, 10)
}

type rewardFeaturesJSON struct {
	Streaks      bool `json:"streaks"`
	Challenges   bool `json:"challenges"`
	Achievements bool `json:"achievements"`
	Forecast     bool `json:"forecast"`
	Simulator    bool `json:"simulator"`
	Earnings     bool `json:"earnings"`
	Recap        bool `json:"recap"`
}

type rewardBankJSON struct {
	rewardFeaturesJSON
	DefaultMonthlyBonusLimitAgorot int64 `json:"default_monthly_bonus_limit_agorot"`
	ForecastWindowMonths           int   `json:"forecast_window_months"`
	ForecastExtraAgorot            int64 `json:"forecast_extra_agorot"`
}

type rewardKidJSON struct {
	KidID                   int64 `json:"kid_id"`
	MonthlyBonusLimitAgorot int64 `json:"monthly_bonus_limit_agorot"`
	rewardFeaturesJSON
}

type rewardSettingsJSON struct {
	Bank rewardBankJSON  `json:"bank"`
	Kids []rewardKidJSON `json:"kids"`
}

func allRewardFeaturesOn() rewardFeaturesJSON {
	return rewardFeaturesJSON{Streaks: true, Challenges: true, Achievements: true, Forecast: true,
		Simulator: true, Earnings: true, Recap: true}
}

// validRewardBank is a bank body that passes validation; tests change one field at a time.
func validRewardBank() rewardBankJSON {
	return rewardBankJSON{rewardFeaturesJSON: allRewardFeaturesOn(), DefaultMonthlyBonusLimitAgorot: 0,
		ForecastWindowMonths: 3, ForecastExtraAgorot: 2000}
}

func getRewardSettings(t *testing.T, c *testutil.Client) rewardSettingsJSON {
	t.Helper()
	res := c.Do("GET", rewardSettingsPath, nil)
	if res.Status != http.StatusOK {
		t.Fatalf("GET settings: %d %s", res.Status, res.Body)
	}
	var out rewardSettingsJSON
	res.JSON(&out)
	return out
}

// userIDByUsername reads a seeded account's id; the matrix helpers do the same.
func userIDByUsername(t *testing.T, api *testutil.API, username string) int64 {
	t.Helper()
	var id int64
	if err := api.DB.QueryRow(`SELECT id FROM users WHERE username = $1`, username).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func auditRowCount(t *testing.T, api *testutil.API, actorID int64) int {
	t.Helper()
	var n int
	if err := api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE actor_id = $1`, actorID).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestRewardSettings_DefaultsAllOnLimitZero(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	api.SeedKid("ben", kidPassword)

	got := getRewardSettings(t, dad)
	if got.Bank.rewardFeaturesJSON != allRewardFeaturesOn() {
		t.Errorf("bank features = %+v, want all on", got.Bank.rewardFeaturesJSON)
	}
	if got.Bank.DefaultMonthlyBonusLimitAgorot != 0 {
		t.Errorf("bank default limit = %d, want 0", got.Bank.DefaultMonthlyBonusLimitAgorot)
	}
	if len(got.Kids) != 2 {
		t.Fatalf("kids = %d, want every kid (2)", len(got.Kids))
	}
	for _, kid := range got.Kids {
		if kid.rewardFeaturesJSON != allRewardFeaturesOn() || kid.MonthlyBonusLimitAgorot != 0 {
			t.Errorf("kid %d defaults = %+v, want all on and limit 0", kid.KidID, kid)
		}
	}
}

func TestRewardSettings_EffectiveIsBankAndKid(t *testing.T) {
	cases := []struct {
		name          string
		bankOn, kidOn bool
	}{
		{name: "bank on, kid on", bankOn: true, kidOn: true},
		{name: "bank on, kid off", bankOn: true, kidOn: false},
		{name: "bank off, kid on", bankOn: false, kidOn: true},
		{name: "bank off, kid off", bankOn: false, kidOn: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			api := testutil.NewAPI(t)
			dad := api.SeedParent("dad", parentPassword)
			api.SeedKid("ann", kidPassword)
			kidID := userIDByUsername(t, api, "ann")

			bank := validRewardBank()
			bank.Streaks = tc.bankOn
			if res := dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
				t.Fatalf("PUT bank: %d %s", res.Status, res.Body)
			}
			kid := rewardKidJSON{KidID: kidID, rewardFeaturesJSON: allRewardFeaturesOn()}
			kid.Streaks = tc.kidOn
			if res := dad.Do("PUT", rewardKidPath(kidID), kid); res.Status != http.StatusOK {
				t.Fatalf("PUT kid: %d %s", res.Status, res.Body)
			}

			settings := service.NewRewardSettings(api.Store, api.Clock, time.UTC)
			effective, err := settings.Effective(context.Background(), api.Store.DB(), kidID)
			if err != nil {
				t.Fatal(err)
			}
			if want := tc.bankOn && tc.kidOn; effective.Features.Streaks != want {
				t.Errorf("effective streaks = %v, want %v", effective.Features.Streaks, want)
			}
		})
	}
}

func TestRewardSettings_KidLimitOverridesBankDefault(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	api.SeedKid("ben", kidPassword)
	annID := userIDByUsername(t, api, "ann")
	benID := userIDByUsername(t, api, "ben")

	bank := validRewardBank()
	bank.DefaultMonthlyBonusLimitAgorot = 5000
	if res := dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
		t.Fatalf("PUT bank: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PUT", rewardKidPath(annID), rewardKidJSON{KidID: annID, MonthlyBonusLimitAgorot: 2000, rewardFeaturesJSON: allRewardFeaturesOn()}); res.Status != http.StatusOK {
		t.Fatalf("PUT kid: %d %s", res.Status, res.Body)
	}

	bank.DefaultMonthlyBonusLimitAgorot = 7000
	if res := dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
		t.Fatalf("PUT bank: %d %s", res.Status, res.Body)
	}

	settings := service.NewRewardSettings(api.Store, api.Clock, time.UTC)
	for _, tc := range []struct {
		name string
		kid  int64
		want int64
	}{
		{name: "kid with its own limit keeps it", kid: annID, want: 2000},
		{name: "kid without a row follows the changed bank default", kid: benID, want: 7000},
	} {
		effective, err := settings.Effective(context.Background(), api.Store.DB(), tc.kid)
		if err != nil {
			t.Fatal(err)
		}
		if int64(effective.MonthlyBonusLimit) != tc.want {
			t.Errorf("%s: effective limit = %d, want %d", tc.name, effective.MonthlyBonusLimit, tc.want)
		}
	}
}

func TestRewardSettings_Validation(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	annID := userIDByUsername(t, api, "ann")
	dadID := userIDByUsername(t, api, "dad")

	badBank := func(mutate func(*rewardBankJSON)) rewardBankJSON {
		bank := validRewardBank()
		mutate(&bank)
		return bank
	}
	for _, tc := range []struct {
		name string
		path string
		body any
	}{
		{name: "negative bank default limit", path: rewardSettingsPath,
			body: badBank(func(b *rewardBankJSON) { b.DefaultMonthlyBonusLimitAgorot = -1 })},
		{name: "forecast window 0", path: rewardSettingsPath,
			body: badBank(func(b *rewardBankJSON) { b.ForecastWindowMonths = 0 })},
		{name: "forecast window 13", path: rewardSettingsPath,
			body: badBank(func(b *rewardBankJSON) { b.ForecastWindowMonths = 13 })},
		{name: "forecast extra 0", path: rewardSettingsPath,
			body: badBank(func(b *rewardBankJSON) { b.ForecastExtraAgorot = 0 })},
		{name: "negative kid limit", path: rewardKidPath(annID),
			body: rewardKidJSON{KidID: annID, MonthlyBonusLimitAgorot: -1, rewardFeaturesJSON: allRewardFeaturesOn()}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			res := dad.Do("PUT", tc.path, tc.body)
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
				t.Fatalf("status %d body %s, want 400 invalid_input", res.Status, res.Body)
			}
		})
	}

	t.Run("a parent's id in the kid path is not found", func(t *testing.T) {
		res := dad.Do("PUT", rewardKidPath(dadID), rewardKidJSON{KidID: dadID, rewardFeaturesJSON: allRewardFeaturesOn()})
		if res.Status != http.StatusNotFound || res.ErrorCode() != "not_found" {
			t.Fatalf("status %d body %s, want 404 not_found", res.Status, res.Body)
		}
	})
}

func TestRewardSettings_KidForbidden(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	annID := userIDByUsername(t, api, "ann")
	ann := api.LoginAs("ann", kidPassword)

	for _, call := range []struct {
		method, path string
		body         any
	}{
		{"GET", rewardSettingsPath, nil},
		{"PUT", rewardSettingsPath, validRewardBank()},
		{"PUT", rewardKidPath(annID), rewardKidJSON{KidID: annID, rewardFeaturesJSON: allRewardFeaturesOn()}},
	} {
		res := ann.Do(call.method, call.path, call.body)
		if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
			t.Errorf("kid %s %s: status %d body %s, want 403 forbidden", call.method, call.path, res.Status, res.Body)
		}
	}
}

func TestRewardSettings_ChangeIsAudited(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	annID := userIDByUsername(t, api, "ann")
	dadID := userIDByUsername(t, api, "dad")

	before := auditRowCount(t, api, dadID)
	bank := validRewardBank()
	bank.Earnings = false
	if res := dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
		t.Fatalf("PUT bank: %d %s", res.Status, res.Body)
	}
	afterBank := auditRowCount(t, api, dadID)
	if afterBank != before+1 {
		t.Errorf("bank save wrote %d audit rows for the parent, want 1", afterBank-before)
	}

	if res := dad.Do("PUT", rewardKidPath(annID), rewardKidJSON{KidID: annID, MonthlyBonusLimitAgorot: 100, rewardFeaturesJSON: allRewardFeaturesOn()}); res.Status != http.StatusOK {
		t.Fatalf("PUT kid: %d %s", res.Status, res.Body)
	}
	if afterKid := auditRowCount(t, api, dadID); afterKid != afterBank+1 {
		t.Errorf("kid save wrote %d audit rows for the parent, want 1", afterKid-afterBank)
	}
}
