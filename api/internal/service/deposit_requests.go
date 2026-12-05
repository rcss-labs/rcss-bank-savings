package service

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

var (
	// ErrRequestNotPending means the deposit request was already decided, cancelled or expired.
	ErrRequestNotPending = errors.New("this request is no longer pending")
	// ErrRequestExceedsCap means the requested amount no longer fits the plan's caps.
	ErrRequestExceedsCap = errors.New("this request is more than the plan's caps allow")
	// ErrRequestForbidden means the caller may not do this to a request: only an active kid asks or cancels.
	ErrRequestForbidden = errors.New("only the kid can ask for a deposit")
)

const maxRequestNoteRunes = 200

// Why a kid cannot ask for a deposit into a plan right now.
const (
	reasonFeatureDisabled = "feature_disabled"
	reasonPlanNotActive   = "plan_not_active"
	reasonNoSource        = "no_source"
)

// DepositRequest is a request as the API shows it.
type DepositRequest struct {
	ID              int64         `json:"id"`
	KidID           int64         `json:"kid_id"`
	KidName         string        `json:"kid_name"`
	PlanID          int64         `json:"plan_id"`
	PlanName        string        `json:"plan_name"`
	AmountAgorot    money.Agorot  `json:"amount_agorot"`
	Source          string        `json:"source"`
	Note            string        `json:"note"`
	Status          string        `json:"status"`
	CreatedAt       time.Time     `json:"created_at"`
	CreatedOn       calendar.Date `json:"created_on"`
	AgeDays         int           `json:"age_days"`
	DecidedAt       *time.Time    `json:"decided_at"`
	DecidedBy       *int64        `json:"decided_by"`
	DeclineReason   string        `json:"decline_reason"`
	LedgerEntryID   *int64        `json:"ledger_entry_id"`
	DepositReversed bool          `json:"deposit_reversed"`
	// ApproveBy is the last day of this month on a pending request (approved by then, it counts for this month).
	ApproveBy *calendar.Date `json:"approve_by"`
}

// CreateRequestInput is what a kid asks for.
type CreateRequestInput struct {
	PlanID       int64
	Amount       money.Agorot
	Source, Note string
}

// RequestFilter narrows a kid's list of requests.
type RequestFilter = store.DepositRequestFilter

// RequestOptions says whether a kid can ask for a deposit into a plan, and how much and from where.
type RequestOptions struct {
	CanAsk  bool          `json:"can_ask"`
	Reason  string        `json:"reason"`
	Sources []string      `json:"sources"`
	Max     *money.Agorot `json:"max_agorot"`
	Pending money.Agorot  `json:"pending_agorot"`
}

// DepositRequests lets a kid ask a parent to deposit into a plan. A request never moves money.
type DepositRequests struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	plans    *Plans
	ledger   *Ledger
	settings *RewardSettings
}

func NewDepositRequests(s *store.Store, clk clock.Clock, loc *time.Location, plans *Plans, ledger *Ledger, settings *RewardSettings) *DepositRequests {
	return &DepositRequests{store: s, clock: clk, loc: loc, plans: plans, ledger: ledger, settings: settings}
}

func (d *DepositRequests) today() calendar.Date { return calendar.Today(d.clock, d.loc) }

// ExpirePending expires every pending request whose plan has ended. It runs outside any transaction, before
// a request is read or acted on.
func (d *DepositRequests) ExpirePending(ctx context.Context) error {
	_, err := store.ExpireDepositRequests(ctx, d.store.DB(), d.today(), d.clock.Now())
	return err
}

func daysBetween(from, to calendar.Date) int {
	day := func(d calendar.Date) time.Time { return time.Date(d.Year, d.Month, d.Day, 0, 0, 0, 0, time.UTC) }
	return int(day(to).Sub(day(from)) / (24 * time.Hour))
}

// view turns a stored request into the API shape as of today.
func requestView(r store.DepositRequest, today calendar.Date) DepositRequest {
	out := DepositRequest{
		ID: r.ID, KidID: r.KidID, KidName: r.KidName, PlanID: r.PlanID, PlanName: r.PlanName,
		AmountAgorot: r.AmountAgorot, Source: r.Source, Note: r.Note, Status: r.Status,
		CreatedAt: r.CreatedAt, CreatedOn: r.CreatedOn, AgeDays: daysBetween(r.CreatedOn, today),
		DecidedAt: r.DecidedAt, DecidedBy: r.DecidedBy, DeclineReason: r.DeclineReason,
		LedgerEntryID: r.LedgerEntryID, DepositReversed: r.DepositReversed,
	}
	if r.Status == "pending" {
		last := calendar.Date{Year: today.Year, Month: today.Month, Day: calendar.DaysInMonth(today)}
		out.ApproveBy = &last
	}
	return out
}

// requestRoom is the most a kid may still ask for: the smaller of the monthly and total room, each net of the
// live deposits and of the pending requests, never below 0. Nil when the plan has no cap.
func requestRoom(plan Plan, entries []Entry, pending money.Agorot, today calendar.Date) *money.Agorot {
	var room *money.Agorot
	tighten := func(limit *money.Agorot, used money.Agorot) {
		if limit == nil {
			return
		}
		left := max(*limit-used-pending, 0)
		if room == nil || left < *room {
			room = &left
		}
	}
	tighten(plan.MonthlyCapAgorot, liveDepositsInMonth(entries, today))
	tighten(plan.TotalCapAgorot, stateOf(plan, entries).DepositsTotal)
	return room
}

func validRequestSource(source string) bool {
	return source == SourcePocketMoney || source == SourceExternal
}

// Create records a pending request for the kid's own plan. It locks the plan row first, so two requests
// cannot together pass the cap, then the kid. It writes no ledger or audit row and does not settle the plan.
func (d *DepositRequests) Create(ctx context.Context, actor Principal, in CreateRequestInput) (DepositRequest, error) {
	if actor.Role != RoleKid {
		return DepositRequest{}, ErrRequestForbidden
	}
	if in.Amount <= 0 || in.Amount > money.MaxAmount {
		return DepositRequest{}, ErrInvalidInput{"amount_agorot must be a whole number from 1 up to the maximum amount"}
	}
	if !validRequestSource(in.Source) {
		return DepositRequest{}, ErrInvalidInput{"source must be pocket_money or external"}
	}
	note := strings.TrimSpace(in.Note)
	if utf8.RuneCountInString(note) > maxRequestNoteRunes {
		return DepositRequest{}, ErrInvalidInput{"note must be at most 200 characters"}
	}
	if err := d.ExpirePending(ctx); err != nil {
		return DepositRequest{}, err
	}
	var created DepositRequest
	err := d.store.InTx(ctx, func(tx *store.Store) error {
		plan, err := tx.PlanForUpdate(ctx, in.PlanID)
		if err != nil {
			return err
		}
		if plan.KidID != actor.UserID {
			return ErrNotFound
		}
		if err := store.LockKid(ctx, tx.DB(), actor.UserID); err != nil {
			return err
		}
		kid, err := tx.UserByID(ctx, actor.UserID)
		if err != nil {
			return err
		}
		if !kid.Active {
			return ErrRequestForbidden
		}
		effective, err := d.settings.Effective(ctx, tx.DB(), actor.UserID)
		if err != nil {
			return err
		}
		if !effective.Features.Requests {
			return ErrFeatureDisabled
		}
		today := d.today()
		if EffectiveStatus(plan, today) != statusActive {
			return ErrPlanNotActive
		}
		if !sourceAccepted(plan, in.Source) {
			return ErrSourceNotAccepted
		}
		entries, err := store.Ledger{}.Entries(ctx, tx.DB(), plan.ID)
		if err != nil {
			return err
		}
		pending, err := store.PendingRequestTotal(ctx, tx.DB(), plan.ID, today)
		if err != nil {
			return err
		}
		if room := requestRoom(plan, entries, pending, today); room != nil && in.Amount > *room {
			return ErrRequestExceedsCap
		}
		id, err := store.InsertDepositRequest(ctx, tx.DB(), store.NewDepositRequest{
			KidID: actor.UserID, PlanID: plan.ID, Amount: in.Amount, Source: in.Source, Note: note, CreatedAt: d.clock.Now(),
		})
		if err != nil {
			return err
		}
		row, err := store.DepositRequestByID(ctx, tx.DB(), id, d.loc.String())
		if err != nil {
			return err
		}
		created = requestView(row, today)
		return nil
	})
	return created, err
}

// Cancel moves the kid's own pending request to cancelled. It works with the feature off and takes only the
// request row. Another kid's or an unknown request is ErrNotFound; one already decided is ErrRequestNotPending.
func (d *DepositRequests) Cancel(ctx context.Context, actor Principal, requestID int64) (DepositRequest, error) {
	if actor.Role != RoleKid {
		return DepositRequest{}, ErrRequestForbidden
	}
	if err := d.ExpirePending(ctx); err != nil {
		return DepositRequest{}, err
	}
	cancelled, err := store.CancelDepositRequest(ctx, d.store.DB(), requestID, actor.UserID, d.clock.Now())
	if err != nil {
		return DepositRequest{}, err
	}
	row, err := store.DepositRequestByID(ctx, d.store.DB(), requestID, d.loc.String())
	if err != nil {
		return DepositRequest{}, err
	}
	if row.KidID != actor.UserID {
		return DepositRequest{}, ErrNotFound
	}
	if !cancelled {
		return DepositRequest{}, ErrRequestNotPending
	}
	return requestView(row, d.today()), nil
}

var requestStatuses = []string{"pending", "deposited", "declined", "cancelled", "expired"}

func validRequestStatus(status string) bool {
	for _, s := range requestStatuses {
		if s == status {
			return true
		}
	}
	return false
}

// ListForKid lists a kid's requests, newest first. A kid sees only their own list; a parent any kid's.
// An id that is not a kid, or is another kid's, is ErrNotFound.
func (d *DepositRequests) ListForKid(ctx context.Context, actor Principal, kidID int64, filter RequestFilter) ([]DepositRequest, error) {
	if actor.Role == RoleKid && actor.UserID != kidID {
		return nil, ErrNotFound
	}
	if filter.Status != "" && !validRequestStatus(filter.Status) {
		return nil, ErrInvalidInput{"status must be pending, deposited, declined, cancelled or expired"}
	}
	kid, err := d.store.UserByID(ctx, kidID)
	if err != nil {
		return nil, err
	}
	if kid.Role != RoleKid {
		return nil, ErrNotFound
	}
	if err := d.ExpirePending(ctx); err != nil {
		return nil, err
	}
	filter.KidID = &kidID
	rows, err := store.ListDepositRequests(ctx, d.store.DB(), filter, d.loc.String())
	if err != nil {
		return nil, err
	}
	today := d.today()
	out := make([]DepositRequest, 0, len(rows))
	for _, row := range rows {
		out = append(out, requestView(row, today))
	}
	return out, nil
}

// Options says whether the kid can ask for a deposit into the plan, from which sources, and for how much.
// A parent may read any plan's options, a kid only their own.
func (d *DepositRequests) Options(ctx context.Context, actor Principal, planID int64) (RequestOptions, error) {
	plan, err := d.store.PlanByID(ctx, planID)
	if err != nil {
		return RequestOptions{}, err
	}
	if actor.Role == RoleKid && plan.KidID != actor.UserID {
		return RequestOptions{}, ErrNotFound
	}
	if err := d.ExpirePending(ctx); err != nil {
		return RequestOptions{}, err
	}
	effective, err := d.settings.Effective(ctx, d.store.DB(), plan.KidID)
	if err != nil {
		return RequestOptions{}, err
	}
	entries, err := store.Ledger{}.Entries(ctx, d.store.DB(), plan.ID)
	if err != nil {
		return RequestOptions{}, err
	}
	pending, err := store.PendingRequestTotal(ctx, d.store.DB(), plan.ID, d.today())
	if err != nil {
		return RequestOptions{}, err
	}
	today := d.today()
	options := RequestOptions{Sources: []string{}, Max: requestRoom(plan, entries, pending, today), Pending: pending}
	if plan.AcceptsPocketMoney {
		options.Sources = append(options.Sources, SourcePocketMoney)
	}
	if plan.AcceptsExternal {
		options.Sources = append(options.Sources, SourceExternal)
	}
	switch {
	case !effective.Features.Requests:
		options.Reason = reasonFeatureDisabled
	case EffectiveStatus(plan, today) != statusActive:
		options.Reason = reasonPlanNotActive
	case len(options.Sources) == 0:
		options.Reason = reasonNoSource
	default:
		options.CanAsk = true
	}
	return options, nil
}
