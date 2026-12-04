package httpapi

import (
	"encoding/json"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type takeOutHandlers struct {
	ledger *service.Ledger
}

// respond writes a take-out result: 201 when recorded, 200 for a dry run.
func respond(w http.ResponseWriter, r *http.Request, result service.TakeOutResult, err error) {
	if err != nil {
		writeLedgerError(w, r, err)
		return
	}
	status := http.StatusCreated
	if r.URL.Query().Get("dry_run") == "true" {
		status = http.StatusOK
	}
	WriteJSON(w, status, result)
}

// amountOf parses a bare JSON integer amount, writing a 400 when it is anything else.
func amountOf(w http.ResponseWriter, raw json.RawMessage) (money.Agorot, bool) {
	amount, ok := parseWholeAgorot(raw)
	if !ok {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "amount_agorot must be a whole number of agorot")
	}
	return amount, ok
}

func (h takeOutHandlers) withdraw(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		Amount json.RawMessage `json:"amount_agorot"`
		Note   string          `json:"note"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	amount, ok := amountOf(w, req.Amount)
	if !ok {
		return
	}
	result, err := h.ledger.Withdraw(r.Context(), PrincipalFrom(r.Context()), service.WithdrawInput{
		PlanID: id, Amount: amount, Note: req.Note, DryRun: r.URL.Query().Get("dry_run") == "true",
	})
	respond(w, r, result, err)
}

func (h takeOutHandlers) payOut(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		Amount json.RawMessage `json:"amount_agorot"`
		Note   string          `json:"note"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	amount, ok := amountOf(w, req.Amount)
	if !ok {
		return
	}
	result, err := h.ledger.PayOut(r.Context(), PrincipalFrom(r.Context()), service.PayOutInput{
		PlanID: id, Amount: amount, Note: req.Note, DryRun: r.URL.Query().Get("dry_run") == "true",
	})
	respond(w, r, result, err)
}

func (h takeOutHandlers) rollOver(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		TargetPlanID int64           `json:"target_plan_id"`
		Amount       json.RawMessage `json:"amount_agorot"`
		ChargeTax    *bool           `json:"charge_tax"`
		Note         string          `json:"note"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	if req.TargetPlanID <= 0 || req.ChargeTax == nil {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "target_plan_id and charge_tax are required")
		return
	}
	amount, ok := amountOf(w, req.Amount)
	if !ok {
		return
	}
	result, err := h.ledger.RollOver(r.Context(), PrincipalFrom(r.Context()), service.RollOverInput{
		PlanID: id, TargetPlanID: req.TargetPlanID, Amount: amount, ChargeTax: *req.ChargeTax,
		Note: req.Note, DryRun: r.URL.Query().Get("dry_run") == "true",
	})
	respond(w, r, result, err)
}
