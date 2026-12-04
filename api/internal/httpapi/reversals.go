package httpapi

import (
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type reversalHandlers struct {
	ledger *service.Ledger
}

// reverse cancels an entry (and the rest of its group) with reversal entries: 201 when recorded,
// 200 for a dry run.
func (h reversalHandlers) reverse(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		Note string `json:"note"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	dryRun := r.URL.Query().Get("dry_run") == "true"
	entries, err := h.ledger.Reverse(r.Context(), PrincipalFrom(r.Context()), service.ReverseInput{
		EntryID: id, Note: req.Note, DryRun: dryRun,
	})
	if err != nil {
		writeLedgerError(w, r, err)
		return
	}
	status := http.StatusCreated
	if dryRun {
		status = http.StatusOK
	}
	WriteJSON(w, status, entries)
}
