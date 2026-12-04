package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type ledgerHandlers struct {
	ledger *service.Ledger
}

func writeLedgerError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	var notReversible service.ErrNotReversible
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	case errors.Is(err, service.ErrPlanNotActive):
		WriteError(w, http.StatusConflict, CodePlanNotActive, "this plan is not active")
	case errors.Is(err, service.ErrPlanLocked):
		WriteError(w, http.StatusConflict, CodePlanLocked, "this plan is locked until it matures")
	case errors.Is(err, service.ErrSourceNotAccepted):
		WriteError(w, http.StatusConflict, CodeSourceNotAccepted, "this plan does not accept that deposit source")
	case errors.Is(err, service.ErrCapExceeded):
		WriteError(w, http.StatusConflict, CodeCapExceeded, "this deposit would exceed the plan's deposit cap")
	case errors.Is(err, service.ErrDateOutOfWindow):
		WriteError(w, http.StatusConflict, CodeDateOutOfWindow, "the effective date is outside the allowed window")
	case errors.As(err, &notReversible):
		WriteError(w, http.StatusConflict, CodeNotReversible, notReversible.Message)
	case errors.Is(err, service.ErrAlreadyReversed):
		WriteError(w, http.StatusConflict, CodeAlreadyReversed, "this entry has already been reversed")
	case errors.Is(err, service.ErrNothingToRollOver):
		WriteError(w, http.StatusConflict, CodeNothingToRollOver, "nothing would be left to roll over after penalty and tax")
	case errors.Is(err, service.ErrNegativeBalance):
		WriteError(w, http.StatusConflict, CodeNegativeBalance, "this would make the balance negative")
	default:
		writeInternal(w, r, err)
	}
}

func (h ledgerHandlers) entries(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	entries, err := h.ledger.Entries(r.Context(), PrincipalFrom(r.Context()), id)
	if err != nil {
		writeLedgerError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, entries)
}

// parseWholeAgorot accepts only a bare JSON integer: not a string, a fraction or an exponent.
func parseWholeAgorot(raw json.RawMessage) (money.Agorot, bool) {
	v, err := strconv.ParseInt(string(raw), 10, 64)
	return money.Agorot(v), err == nil
}

func (h ledgerHandlers) deposit(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		Amount        json.RawMessage `json:"amount_agorot"`
		Source        string          `json:"source"`
		EffectiveDate *calendar.Date  `json:"effective_date"`
		Note          string          `json:"note"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	amount, ok := parseWholeAgorot(req.Amount)
	if !ok {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "amount_agorot must be a whole number of agorot")
		return
	}
	dryRun := r.URL.Query().Get("dry_run") == "true"
	result, err := h.ledger.Deposit(r.Context(), PrincipalFrom(r.Context()), service.DepositInput{
		PlanID: id, Amount: amount, Source: req.Source, EffectiveDate: req.EffectiveDate, Note: req.Note, DryRun: dryRun,
	})
	if err != nil {
		writeLedgerError(w, r, err)
		return
	}
	status := http.StatusCreated
	if dryRun {
		status = http.StatusOK
	}
	WriteJSON(w, status, result)
}
