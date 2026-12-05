package httpapi_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

type reminderOut struct {
	Show     bool   `json:"show"`
	State    string `json:"state"`
	Amount   int64  `json:"amount_agorot"`
	Urgency  string `json:"urgency"`
	DaysLeft int    `json:"days_left"`
	PlanID   *int64 `json:"plan_id"`
	Source   string `json:"source"`
}

func (w *recapWorld) reminder(c *testutil.Client, kidID int64) reminderOut {
	w.t.Helper()
	res := c.Do("GET", fmt.Sprintf("/api/v1/kids/%d/reminder", kidID), nil)
	if res.Status != 200 {
		w.t.Fatalf("GET reminder: %d %s", res.Status, res.Body)
	}
	var out reminderOut
	res.JSON(&out)
	return out
}

func (w *recapWorld) pendingRequest(planID int64, amount int64, source string) {
	w.t.Helper()
	w.exec(`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source) VALUES ($1, $2, $3, $4)`, w.kidID, planID, amount, source)
}

// planOfType opens a second plan for the kid on a plan type with the given overrides.
func (w *recapWorld) planOfType(name string, overrides map[string]any) int64 {
	w.t.Helper()
	body := validPlanType()
	body["withdrawal_rule"], body["penalty_months"] = "free", 0
	body["name"] = name
	for k, v := range overrides {
		body[k] = v
	}
	dad := w.dadClient()
	pt := createPlanType(w.t, dad, body)
	return planID(openPlan(w.t, dad, map[string]any{"kid_id": w.kidID, "plan_type_id": pt["id"], "name": name}))
}

func TestReminder_ForKid_AskThenWaitingThenHidden(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`UPDATE users SET min_saving_agorot = 2000 WHERE id = $1`, w.kidID)
	kid := w.kidClient()

	got := w.reminder(kid, w.kidID)
	if !got.Show || got.State != "ask" || got.Amount != 2000 || got.Urgency != "early" || got.DaysLeft != 16 ||
		got.PlanID == nil || *got.PlanID != w.planID || got.Source != "pocket_money" {
		t.Fatalf("reminder = %+v, want ask 2000 early 16 days on plan %d", got, w.planID)
	}
	w.pendingRequest(w.planID, 2000, "pocket_money")
	if got := w.reminder(kid, w.kidID); !got.Show || got.State != "waiting" || got.Amount != 2000 {
		t.Fatalf("with a pending request: %+v, want waiting 2000", got)
	}
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-15", 2000)
	got = w.reminder(kid, w.kidID)
	if got.Show || got.State != "" || got.Amount != 0 || got.Urgency != "" || got.DaysLeft != 0 || got.PlanID != nil || got.Source != "" {
		t.Fatalf("after the deposit: %+v, want everything empty", got)
	}
}

func TestReminder_ExternalRequestsAndDepositsDoNotCount(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`UPDATE users SET min_saving_agorot = 2000 WHERE id = $1`, w.kidID)
	w.pendingRequest(w.planID, 1500, "external")
	w.entry(w.planID, "deposit", "external", "2026-06-10", 1500)
	got := w.reminder(w.kidClient(), w.kidID)
	if !got.Show || got.State != "ask" || got.Amount != 2000 {
		t.Fatalf("reminder = %+v, want ask 2000", got)
	}
}

func TestReminder_StartDayFromSettings(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`UPDATE reward_settings SET reminder_start_day = 20 WHERE kid_id IS NULL`)
	kid := w.kidClient()
	if got := w.reminder(kid, w.kidID); got.Show {
		t.Fatalf("on the 15th with start day 20: %+v, want hidden", got)
	}
	setToday(t, w.api, 2026, 6, 20)
	if got := w.reminder(kid, w.kidID); !got.Show || got.State != "ask" {
		t.Fatalf("on the 20th: %+v, want shown", got)
	}
}

func TestReminder_PendingOnEndedPlanDoesNotCount(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`UPDATE users SET min_saving_agorot = 2000 WHERE id = $1`, w.kidID)
	ended := w.planOfType("Old", nil)
	w.exec(`UPDATE plans SET matures_on = '2026-06-10' WHERE id = $1`, ended)
	w.pendingRequest(ended, 2000, "pocket_money")
	got := w.reminder(w.kidClient(), w.kidID)
	if !got.Show || got.State != "ask" || got.Amount != 2000 {
		t.Fatalf("reminder = %+v, want ask 2000", got)
	}
}

func TestReminder_SuggestsThePlanWithMostRecentPocketMoney(t *testing.T) {
	w := newRecapWorld(t)
	second := w.planOfType("Second", nil)
	external := w.planOfType("Ext", map[string]any{"accepts_pocket_money": false})

	// No deposits yet: the lowest-id plan that accepts pocket money.
	if got := w.reminder(w.kidClient(), w.kidID); got.PlanID == nil || *got.PlanID != w.planID {
		t.Fatalf("no deposits: plan_id = %v, want %d", got.PlanID, w.planID)
	}
	w.entry(w.planID, "deposit", "pocket_money", "2026-04-20", 500)
	w.entry(second, "deposit", "pocket_money", "2026-05-20", 900)
	w.entry(external, "deposit", "external", "2026-05-21", 9000)
	if got := w.reminder(w.kidClient(), w.kidID); got.PlanID == nil || *got.PlanID != second {
		t.Fatalf("with deposits: plan_id = %v, want %d", got.PlanID, second)
	}
}

func TestReminder_NoPocketMoneyPlan_Hidden(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`UPDATE plans SET accepts_pocket_money = false`)
	if got := w.reminder(w.kidClient(), w.kidID); got.Show {
		t.Fatalf("reminder = %+v, want hidden", got)
	}
}

func TestReminder_OffForTheKid_Hidden(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`INSERT INTO reward_settings (kid_id, requests_enabled) VALUES ($1, false)`, w.kidID)
	if got := w.reminder(w.kidClient(), w.kidID); got.Show {
		t.Fatalf("feature off for the kid: %+v, want hidden", got)
	}
}

func TestReminder_KidOwnOnly(t *testing.T) {
	w := newRecapWorld(t)
	other := w.api.SeedKid("ben", kidPassword)
	kid, dad := w.kidClient(), w.dadClient()
	path := func(id int64) string { return fmt.Sprintf("/api/v1/kids/%d/reminder", id) }
	for _, id := range []int64{other.UserID, w.parentID()} {
		res := kid.Do("GET", path(id), nil)
		if res.Status != 404 || !strings.Contains(string(res.Body), `"not_found"`) {
			t.Fatalf("kid on %d: %d %s, want 404 not_found", id, res.Status, res.Body)
		}
	}
	if res := dad.Do("GET", path(w.kidID), nil); res.Status != 200 {
		t.Fatalf("parent: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("GET", path(w.parentID()), nil); res.Status != 404 {
		t.Fatalf("parent on a parent id: %d, want 404", res.Status)
	}
}

func TestReminder_SkipsAPlanWithNoRoom(t *testing.T) {
	w := newRecapWorld(t)
	second := w.planOfType("Second", nil)
	// The first plan is where bonuses would go, but its total cap is used up.
	w.entry(w.planID, "deposit", "pocket_money", "2026-05-20", 500)
	w.exec(`UPDATE plans SET total_cap_agorot = 500 WHERE id = $1`, w.planID)
	got := w.reminder(w.kidClient(), w.kidID)
	if !got.Show || got.PlanID == nil || *got.PlanID != second || got.Amount != 1000 {
		t.Fatalf("reminder = %+v, want plan %d with amount 1000", got, second)
	}
}

func TestReminder_ClampsAmountToRoom(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`UPDATE plans SET total_cap_agorot = 700 WHERE id = $1`, w.planID)
	got := w.reminder(w.kidClient(), w.kidID)
	if !got.Show || got.State != "ask" || got.Amount != 700 || got.PlanID == nil || *got.PlanID != w.planID {
		t.Fatalf("reminder = %+v, want ask 700 on plan %d", got, w.planID)
	}
}

func TestReminder_HiddenWhenNoPlanHasRoom(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`UPDATE plans SET total_cap_agorot = 0 WHERE id = $1`, w.planID)
	if got := w.reminder(w.kidClient(), w.kidID); got.Show {
		t.Fatalf("reminder = %+v, want hidden", got)
	}
}
