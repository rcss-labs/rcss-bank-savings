package store_test

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

func TestChallengesForKid(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", "Parent-pass-123!")
	ann := api.SeedKid("ann", "kidpass123").UserID
	ben := api.SeedKid("ben", "kidpass123").UserID
	create := func(name string, overrides map[string]any) int64 {
		body := map[string]any{"name": name, "description": "", "applies_to_all": false, "kid_ids": []int64{ann},
			"starts_on": "2026-06-15", "ends_on": "2026-06-30", "kind": "parent_decides", "bonus_agorot": 0}
		for k, v := range overrides {
			body[k] = v
		}
		res := dad.Do("POST", "/api/v1/rewards/challenges", body)
		if res.Status != http.StatusCreated {
			t.Fatalf("create %s: %d %s", name, res.Status, res.Body)
		}
		var out struct{ ID int64 }
		res.JSON(&out)
		return out.ID
	}
	create("for all", map[string]any{"applies_to_all": true, "kid_ids": []int64{}})
	create("for ann", nil)
	create("for ben", map[string]any{"kid_ids": []int64{ben}})
	create("inactive", map[string]any{"active": false})
	deleted := create("deleted", nil)
	if res := dad.Do("DELETE", fmt.Sprintf("/api/v1/rewards/challenges/%d", deleted), nil); res.Status != http.StatusNoContent {
		t.Fatalf("delete: %d", res.Status)
	}
	got, err := store.ChallengesForKid(t.Context(), api.DB, ann)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, c := range got {
		names = append(names, c.Name)
	}
	if len(names) != 2 || names[0] != "for all" || names[1] != "for ann" {
		t.Errorf("challenges for ann = %v, want [for all, for ann]", names)
	}
}
