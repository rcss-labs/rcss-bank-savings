package password

import (
	"testing"
	"time"
)

// With every slot taken, Hash and Verify must wait instead of allocating more argon2 memory.
func TestArgonWork_WaitsWhenAllSlotsBusy(t *testing.T) {
	stored, err := Hash("some-password")
	if err != nil {
		t.Fatal(err)
	}
	for range cap(argonSlots) {
		argonSlots <- struct{}{}
	}
	released := false
	release := func() {
		if !released {
			released = true
			for range cap(argonSlots) {
				<-argonSlots
			}
		}
	}
	defer release()

	done := make(chan string, 2)
	go func() { _, _ = Hash("another"); done <- "hash" }()
	go func() { Verify(stored, "some-password"); done <- "verify" }()

	select {
	case who := <-done:
		t.Fatalf("%s ran while every argon2 slot was busy", who)
	case <-time.After(200 * time.Millisecond):
	}
	release()
	for range 2 {
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Fatal("argon2 work did not resume after the slots were released")
		}
	}
}
