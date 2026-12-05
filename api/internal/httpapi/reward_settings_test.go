package httpapi_test

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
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
	Requests     bool `json:"requests"`
}

type rewardBankJSON struct {
	rewardFeaturesJSON
	DefaultMonthlyBonusLimitAgorot int64 `json:"default_monthly_bonus_limit_agorot"`
	ForecastWindowMonths           int   `json:"forecast_window_months"`
	ForecastExtraAgorot            int64 `json:"forecast_extra_agorot"`
	ReminderStartDay               *int  `json:"reminder_start_day,omitempty"`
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
		Simulator: true, Earnings: true, Recap: true, Requests: true}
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

// featuresWith returns every switch on, with the given ones turned off.
func featuresWith(switchesOff ...func(*rewardFeaturesJSON)) rewardFeaturesJSON {
	features := allRewardFeaturesOn()
	for _, off := range switchesOff {
		off(&features)
	}
	return features
}

func offStreaks(f *rewardFeaturesJSON)      { f.Streaks = false }
func offChallenges(f *rewardFeaturesJSON)   { f.Challenges = false }
func offAchievements(f *rewardFeaturesJSON) { f.Achievements = false }
func offForecast(f *rewardFeaturesJSON)     { f.Forecast = false }
func offSimulator(f *rewardFeaturesJSON)    { f.Simulator = false }
func offEarnings(f *rewardFeaturesJSON)     { f.Earnings = false }
func offRecap(f *rewardFeaturesJSON)        { f.Recap = false }

func TestRewardSettings_EffectiveIsBankAndKid(t *testing.T) {
	cases := []struct {
		name       string
		bank, kid  rewardFeaturesJSON
		wantEffect rewardFeaturesJSON
	}{
		{name: "all on at both levels", bank: featuresWith(), kid: featuresWith(), wantEffect: featuresWith()},
		{name: "streaks off at the bank only", bank: featuresWith(offStreaks), kid: featuresWith(), wantEffect: featuresWith(offStreaks)},
		{name: "streaks off at the kid only", bank: featuresWith(), kid: featuresWith(offStreaks), wantEffect: featuresWith(offStreaks)},
		{name: "different switches off at bank and kid", bank: featuresWith(offChallenges), kid: featuresWith(offRecap),
			wantEffect: featuresWith(offChallenges, offRecap)},
		{name: "overlapping switches off at bank and kid", bank: featuresWith(offForecast, offEarnings), kid: featuresWith(offEarnings),
			wantEffect: featuresWith(offForecast, offEarnings)},
		{name: "one kid switch off, others on", bank: featuresWith(), kid: featuresWith(offSimulator),
			wantEffect: featuresWith(offSimulator)},
		{name: "achievements off at the bank, kid off elsewhere", bank: featuresWith(offAchievements), kid: featuresWith(offStreaks),
			wantEffect: featuresWith(offAchievements, offStreaks)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			api := testutil.NewAPI(t)
			dad := api.SeedParent("dad", parentPassword)
			api.SeedKid("ann", kidPassword)
			kidID := userIDByUsername(t, api, "ann")

			bank := validRewardBank()
			bank.rewardFeaturesJSON = tc.bank
			if res := dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
				t.Fatalf("PUT bank: %d %s", res.Status, res.Body)
			}
			kid := rewardKidJSON{KidID: kidID, rewardFeaturesJSON: tc.kid}
			if res := dad.Do("PUT", rewardKidPath(kidID), kid); res.Status != http.StatusOK {
				t.Fatalf("PUT kid: %d %s", res.Status, res.Body)
			}

			settings := service.NewRewardSettings(api.Store, api.Clock, time.UTC)
			effective, err := settings.Effective(context.Background(), api.Store.DB(), kidID)
			if err != nil {
				t.Fatal(err)
			}
			if got := rewardFeaturesJSON(effective.Features); got != tc.wantEffect {
				t.Errorf("effective features = %+v, want %+v", got, tc.wantEffect)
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
		{name: "bank default limit above the maximum amount", path: rewardSettingsPath,
			body: badBank(func(b *rewardBankJSON) { b.DefaultMonthlyBonusLimitAgorot = int64(money.MaxAmount) + 1 })},
		{name: "forecast extra above the maximum amount", path: rewardSettingsPath,
			body: badBank(func(b *rewardBankJSON) { b.ForecastExtraAgorot = int64(money.MaxAmount) + 1 })},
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

	for _, tc := range []struct {
		name  string
		kidID int64
	}{
		{name: "a parent's id in the kid path is not found", kidID: dadID},
		{name: "a nonexistent kid id is not found", kidID: 999999},
	} {
		t.Run(tc.name, func(t *testing.T) {
			res := dad.Do("PUT", rewardKidPath(tc.kidID), rewardKidJSON{KidID: tc.kidID, rewardFeaturesJSON: allRewardFeaturesOn()})
			if res.Status != http.StatusNotFound || res.ErrorCode() != "not_found" {
				t.Fatalf("status %d body %s, want 404 not_found", res.Status, res.Body)
			}
		})
	}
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
	var bankAction, bankSubjectType, bankEarnings string
	var bankSubjectID int64
	if err := api.DB.QueryRow(`SELECT action, subject_type, coalesce(subject_id, 0), detail->'features'->>'earnings'
		FROM audit_log WHERE actor_id = $1 ORDER BY id DESC LIMIT 1`, dadID).Scan(&bankAction, &bankSubjectType, &bankSubjectID, &bankEarnings); err != nil {
		t.Fatal(err)
	}
	if bankAction != "reward_settings.update_bank" || bankSubjectType != "reward_settings" || bankSubjectID != 0 || bankEarnings != "false" {
		t.Errorf("bank audit row = (%q, %q, %d, earnings %q), want (reward_settings.update_bank, reward_settings, 0, false)",
			bankAction, bankSubjectType, bankSubjectID, bankEarnings)
	}

	if res := dad.Do("PUT", rewardKidPath(annID), rewardKidJSON{KidID: annID, MonthlyBonusLimitAgorot: 100, rewardFeaturesJSON: allRewardFeaturesOn()}); res.Status != http.StatusOK {
		t.Fatalf("PUT kid: %d %s", res.Status, res.Body)
	}
	if afterKid := auditRowCount(t, api, dadID); afterKid != afterBank+1 {
		t.Errorf("kid save wrote %d audit rows for the parent, want 1", afterKid-afterBank)
	}
	var kidAction, kidSubjectType, kidLimit string
	var kidSubjectID int64
	if err := api.DB.QueryRow(`SELECT action, subject_type, coalesce(subject_id, 0), detail->>'monthly_bonus_limit_agorot'
		FROM audit_log WHERE actor_id = $1 ORDER BY id DESC LIMIT 1`, dadID).Scan(&kidAction, &kidSubjectType, &kidSubjectID, &kidLimit); err != nil {
		t.Fatal(err)
	}
	if kidAction != "reward_settings.update_kid" || kidSubjectType != "user" || kidSubjectID != annID || kidLimit != "100" {
		t.Errorf("kid audit row = (%q, %q, %d, limit %q), want (reward_settings.update_kid, user, %d, 100)",
			kidAction, kidSubjectType, kidSubjectID, kidLimit, annID)
	}
}

func offRequests(f *rewardFeaturesJSON) { f.Requests = false }

func TestRewardSettings_RequestsSwitchDefaultsOn_StartDay15(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	api.SeedKid("ben", kidPassword)

	got := getRewardSettings(t, dad)
	if !got.Bank.Requests || intValue(got.Bank.ReminderStartDay) != 15 {
		t.Errorf("bank requests = %v, start day = %d, want true and 15", got.Bank.Requests, got.Bank.ReminderStartDay)
	}
	if len(got.Kids) != 2 {
		t.Fatalf("kids = %d, want 2", len(got.Kids))
	}
	for _, kid := range got.Kids {
		if !kid.Requests {
			t.Errorf("kid %d requests = false, want true", kid.KidID)
		}
	}
}

func TestRewardSettings_RequestsIsBankAndKid(t *testing.T) {
	for _, tc := range []struct {
		name                string
		bankOn, kidOn, want bool
	}{
		{"both on", true, true, true},
		{"bank off", false, true, false},
		{"kid off", true, false, false},
		{"both off", false, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			api := testutil.NewAPI(t)
			dad := api.SeedParent("dad", parentPassword)
			api.SeedKid("ann", kidPassword)
			kidID := userIDByUsername(t, api, "ann")
			bank := validRewardBank()
			bank.Requests = tc.bankOn
			if res := dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
				t.Fatalf("PUT bank: %d %s", res.Status, res.Body)
			}
			kid := rewardKidJSON{KidID: kidID, rewardFeaturesJSON: allRewardFeaturesOn()}
			kid.Requests = tc.kidOn
			if res := dad.Do("PUT", rewardKidPath(kidID), kid); res.Status != http.StatusOK {
				t.Fatalf("PUT kid: %d %s", res.Status, res.Body)
			}
			settings := service.NewRewardSettings(api.Store, api.Clock, time.UTC)
			effective, err := settings.Effective(context.Background(), api.Store.DB(), kidID)
			if err != nil {
				t.Fatal(err)
			}
			if effective.Features.Requests != tc.want {
				t.Errorf("effective requests = %v, want %v", effective.Features.Requests, tc.want)
			}
		})
	}
}

func TestRewardSettings_StartDayValidation(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	kidID := userIDByUsername(t, api, "ann")

	for _, day := range []int{0, 29} {
		bank := validRewardBank()
		bank.ReminderStartDay = &day
		res := dad.Do("PUT", rewardSettingsPath, bank)
		if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
			t.Errorf("start day %d: %d %s, want 400 invalid_input", day, res.Status, res.Body)
		}
	}
	for _, day := range []int{1, 28} {
		bank := validRewardBank()
		bank.ReminderStartDay = &day
		if res := dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
			t.Fatalf("start day %d: %d %s, want 200", day, res.Status, res.Body)
		}
		if got := intValue(getRewardSettings(t, dad).Bank.ReminderStartDay); got != day {
			t.Errorf("stored start day = %d, want %d", got, day)
		}
	}

	body := map[string]any{"kid_id": kidID, "reminder_start_day": 3, "requests": true}
	if res := dad.Do("PUT", rewardKidPath(kidID), body); res.Status != http.StatusOK {
		t.Fatalf("PUT kid: %d %s", res.Status, res.Body)
	}
	if got := intValue(getRewardSettings(t, dad).Bank.ReminderStartDay); got != 28 {
		t.Errorf("bank start day = %d after a kid body carried one, want it ignored (28)", got)
	}
	var kidRows int
	if err := api.DB.QueryRow(`SELECT count(*) FROM reward_settings WHERE kid_id IS NOT NULL AND reminder_start_day IS NOT NULL`).Scan(&kidRows); err != nil || kidRows != 0 {
		t.Errorf("kid rows with a start day = %d (err %v), want 0", kidRows, err)
	}
}

func TestRewardSettings_SaveWithoutTheNewFieldsKeepsThem(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	kidID := userIDByUsername(t, api, "ann")

	bank := validRewardBank()
	twenty := 20
	bank.Requests, bank.ReminderStartDay = false, &twenty
	if res := dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
		t.Fatalf("PUT bank: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PUT", rewardKidPath(kidID), map[string]any{"streaks": true, "requests": false}); res.Status != http.StatusOK {
		t.Fatalf("PUT kid: %d %s", res.Status, res.Body)
	}

	// A plan 3 shaped bank body has neither requests nor reminder_start_day.
	planThreeBank := map[string]any{"streaks": true, "challenges": true, "achievements": true, "forecast": true,
		"simulator": true, "earnings": true, "recap": true, "default_monthly_bonus_limit_agorot": 0,
		"forecast_window_months": 3, "forecast_extra_agorot": 2000}
	if res := dad.Do("PUT", rewardSettingsPath, planThreeBank); res.Status != http.StatusOK {
		t.Fatalf("PUT plan 3 bank: %d %s", res.Status, res.Body)
	}
	planThreeKid := map[string]any{"kid_id": kidID, "monthly_bonus_limit_agorot": 0, "streaks": true, "challenges": true,
		"achievements": true, "forecast": true, "simulator": true, "earnings": true, "recap": true}
	if res := dad.Do("PUT", rewardKidPath(kidID), planThreeKid); res.Status != http.StatusOK {
		t.Fatalf("PUT plan 3 kid: %d %s", res.Status, res.Body)
	}

	got := getRewardSettings(t, dad)
	if got.Bank.Requests || intValue(got.Bank.ReminderStartDay) != 20 {
		t.Errorf("bank requests = %v, start day = %d, want false and 20 kept", got.Bank.Requests, got.Bank.ReminderStartDay)
	}
	if len(got.Kids) != 1 || got.Kids[0].Requests {
		t.Errorf("kids = %+v, want the kid's requests switch kept off", got.Kids)
	}
}

func intValue(p *int) int {
	if p == nil {
		return -1
	}
	return *p
}
