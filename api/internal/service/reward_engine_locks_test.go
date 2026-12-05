package service_test

import (
	"context"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// R-P33: a challenge award names its bonus plan, and the foreign key takes FOR KEY SHARE on that plan row
// while the engine holds the kid lock. A parent operation that holds the plan row and then wants the kid
// lock must not deadlock with it, so PlanForUpdate may not conflict with KEY SHARE.
func TestEngine_PlanLockHolderWaitingForKidLockDoesNotDeadlockWithChallengeAward(t *testing.T) {
	w := newEngineWorld(t)
	challengeID := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30",
		amount: 5000, bonus: 500, bonusPlan: w.planID})
	w.today("2027-06-10")
	w.pocket(w.planID, "2027-06-10", 5000)

	planLocked := make(chan struct{})
	engineStarted := make(chan struct{})
	holder := make(chan error, 1)
	go func() {
		holder <- w.api.Store.InTx(context.Background(), func(tx *store.Store) error {
			if _, err := tx.PlanForUpdate(context.Background(), w.planID); err != nil {
				return err
			}
			close(planLocked)
			<-engineStarted
			time.Sleep(time.Second) // let the engine take the kid lock and insert its award
			return store.LockKid(context.Background(), tx.DB(), w.kidID)
		})
	}()
	<-planLocked
	engine := make(chan error, 1)
	go func() {
		close(engineStarted)
		engine <- w.api.Engine.EvaluateKid(context.Background(), w.kidID)
	}()
	for name, ch := range map[string]chan error{"plan holder": holder, "engine": engine} {
		select {
		case err := <-ch:
			if err != nil {
				t.Fatalf("%s: %v", name, err)
			}
		case <-time.After(20 * time.Second):
			t.Fatalf("%s did not finish: lock wait", name)
		}
	}
	w.wantAwardCount(challengeID, 1)
}
