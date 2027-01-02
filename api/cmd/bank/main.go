// Command bank runs the Family Bank API, or `bank healthcheck` for container probes.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/config"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/db"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

const usage = `usage: bank [serve]
       bank healthcheck
       bank create-parent --username NAME --display-name NAME   (password is read from standard input)`

func main() {
	command := "serve"
	if len(os.Args) > 1 {
		command = os.Args[1]
	}
	cfg, cfgErr := config.Load(os.Getenv)
	switch command {
	case "healthcheck":
		// Only ListenAddr is needed; healthcheck falls back to :8080 when config failed to load.
		os.Exit(healthcheck(cfg.ListenAddr))
	case "serve":
		if cfgErr != nil {
			log.Fatalf("config: %v", cfgErr)
		}
		serve(cfg)
	case "create-parent":
		if cfgErr != nil {
			log.Fatalf("config: %v", cfgErr)
		}
		os.Exit(createParent(cfg, os.Args[2:], os.Stdin, os.Stderr))
	case "-h", "--help", "help":
		fmt.Println(usage)
	default:
		fmt.Fprintln(os.Stderr, usage)
		os.Exit(2)
	}
}

func serve(cfg config.Config) {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	migrationDB, err := db.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	log.Print("running database migrations")
	if err := db.Migrate(ctx, migrationDB); err != nil {
		log.Fatalf("migrations: %v", err)
	}
	migrationDB.Close()

	// A money request outlives its client (see httpapi.Idempotent), so a locked row must not hold a
	// pooled connection for ever. Migrations above run without the limit.
	database, err := db.OpenLimited(ctx, cfg.DatabaseURL, 15*time.Second)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer database.Close()
	database.SetMaxOpenConns(10)

	auth, err := service.NewAuth(store.New(database), clock.Real{})
	if err != nil {
		log.Fatalf("auth: %v", err)
	}
	clk := clock.Real{}
	people := service.NewPeople(store.New(database), clk)
	loc, err := time.LoadLocation(cfg.Timezone)
	if err != nil {
		log.Fatalf("timezone %q: %v", cfg.Timezone, err)
	}
	plans := service.NewPlans(store.New(database), clk, loc)
	ledger := service.NewLedger(store.New(database), plans, clk, loc)
	interestJob := service.NewInterestJob(store.New(database), clk, loc)
	ledger.Settler = interestJob
	rewardSettings := service.NewRewardSettings(store.New(database), clk, loc)
	awards := service.NewAwards(store.New(database), clk, loc, plans, rewardSettings)
	engine := service.NewRewardEngine(store.New(database), clk, loc, rewardSettings, awards)
	interestJob.AfterMonthClosed = engine.AfterMonthClosed
	interestJob.AfterRun = engine.AfterRun
	ledger.AfterChange = engine.AfterLedgerChange
	awards.AfterChange = engine.AfterLedgerChange
	interestDone := make(chan struct{})
	go func() {
		defer close(interestDone)
		interestJob.Start(ctx)
	}()
	handler := httpapi.NewRouter(httpapi.SQLPinger(database), httpapi.Deps{Auth: auth, People: people, PlanTypes: service.NewPlanTypes(store.New(database)), Plans: plans, Ledger: ledger, Reports: service.NewReports(store.New(database), plans, clk, loc), Idempotency: store.New(database), Clock: clk, CookieSecure: cfg.CookieSecure,
		RewardSettings: rewardSettings, StreakRules: service.NewStreakRules(store.New(database), clk, loc, rewardSettings),
		Challenges: service.NewChallenges(store.New(database), clk, loc), Achievements: service.NewAchievements(store.New(database), clk, loc),
		Awards: awards, Recaps: service.NewRecaps(store.New(database), clk, loc),
		RewardViews:     service.NewRewardViews(store.New(database), clk, loc, rewardSettings),
		Insights:        service.NewInsights(store.New(database), clk, loc, plans, rewardSettings),
		DepositRequests: service.NewDepositRequests(store.New(database), clk, loc, plans, ledger, rewardSettings),
		Reminders:       service.NewReminders(store.New(database), clk, loc, rewardSettings)})
	ln, err := net.Listen("tcp", cfg.ListenAddr)
	if err != nil {
		log.Fatalf("listen %s: %v", cfg.ListenAddr, err)
	}
	log.Printf("listening on %s", cfg.ListenAddr)
	if err := httpapi.Serve(ctx, httpapi.NewServer(cfg.ListenAddr, handler), ln, 20*time.Second); err != nil {
		log.Fatalf("serve: %v", err)
	}
	log.Print("shutting down")
	<-interestDone
}

// createParent creates the first parent account and returns the process exit code.
// The password comes from stdin so it never appears in the process list or shell history.
func createParent(cfg config.Config, args []string, stdin io.Reader, stderr io.Writer) int {
	fs := flag.NewFlagSet("create-parent", flag.ContinueOnError)
	fs.SetOutput(stderr)
	username := fs.String("username", "", "username for the new parent (required)")
	displayName := fs.String("display-name", "", "display name for the new parent (required)")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	if *username == "" || *displayName == "" {
		fmt.Fprintln(stderr, "create-parent: --username and --display-name are required")
		fs.Usage()
		return 2
	}
	plain, err := bufio.NewReader(stdin).ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		fmt.Fprintf(stderr, "create-parent: reading password: %v\n", err)
		return 1
	}
	plain = strings.TrimRight(plain, "\r\n")

	ctx := context.Background()
	database, err := db.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintf(stderr, "create-parent: database: %v\n", err)
		return 1
	}
	defer database.Close()
	if err := db.Migrate(ctx, database); err != nil {
		fmt.Fprintf(stderr, "create-parent: migrations: %v\n", err)
		return 1
	}
	auth, err := service.NewAuth(store.New(database), clock.Real{})
	if err != nil {
		fmt.Fprintf(stderr, "create-parent: %v\n", err)
		return 1
	}
	err = auth.CreateFirstParent(ctx, *username, *displayName, plain)
	var policyErr service.ErrPolicy
	switch {
	case errors.As(err, &policyErr):
		fmt.Fprintf(stderr, "create-parent: %v\n", err)
		return 3
	case errors.Is(err, service.ErrParentExists):
		fmt.Fprintf(stderr, "create-parent: %v\n", err)
		return 4
	case err != nil:
		fmt.Fprintf(stderr, "create-parent: %v\n", err)
		return 1
	}
	fmt.Fprintf(stderr, "created parent %q\n", *username)
	return 0
}

// healthcheck returns the process exit code: 0 when the local health endpoint answers 200.
// ListenAddr falls back to the default when config is incomplete (e.g. no DATABASE_URL).
func healthcheck(listenAddr string) int {
	if listenAddr == "" {
		listenAddr = ":8080"
	}
	_, port, err := net.SplitHostPort(listenAddr)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get("http://" + net.JoinHostPort("127.0.0.1", port) + "/api/v1/health")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 1
	}
	return 0
}
