// Command server runs the TeamAGI backend: the JSON API and the embedded PWA.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/joho/godotenv"

	"github.com/ADITHYAG73/TeamAGI/server/internal/config"
	"github.com/ADITHYAG73/TeamAGI/server/internal/content"
	"github.com/ADITHYAG73/TeamAGI/server/internal/httpapi"
	"github.com/ADITHYAG73/TeamAGI/server/internal/obs"
	"github.com/ADITHYAG73/TeamAGI/server/internal/provider"
	"github.com/ADITHYAG73/TeamAGI/server/internal/social"
	"github.com/ADITHYAG73/TeamAGI/server/internal/web"
)

// Set via -ldflags "-X main.version=... -X main.commit=...".
var (
	version = "dev"
	commit  = "none"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "fatal:", err)
		os.Exit(1)
	}
}

func run() error {
	// Dev convenience: load .env from the server dir or the repo root if present.
	// Real environment variables always win; production sets env via secrets.
	if os.Getenv("ENV") != "prod" {
		for _, p := range []string{".env", "../.env"} {
			if _, err := os.Stat(p); err == nil {
				_ = godotenv.Load(p)
			}
		}
	}

	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return fmt.Errorf("invalid configuration:\n%w", err)
	}
	// An explicitly empty DATA_DIR selects the in-memory store; config.Load
	// cannot see the difference between unset and empty through os.Getenv.
	if v, ok := os.LookupEnv("DATA_DIR"); ok && strings.TrimSpace(v) == "" {
		cfg.DataDir = ""
	}
	log := obs.NewLogger(os.Stdout, cfg.LogLevel, cfg.LogFormat)
	slog.SetDefault(log)
	log.Info("starting", "version", version, "commit", commit, "config", cfg.String())

	manifest, err := content.Load()
	if err != nil {
		return err
	}
	metrics := obs.NewMetrics()
	engine, err := provider.FromConfig(cfg, manifest, log, metrics)
	if err != nil {
		return err
	}
	socialStore, err := social.StoreFromDir(cfg.DataDir)
	if err != nil {
		return err
	}
	socialSvc, err := social.New(social.Options{Store: socialStore})
	if err != nil {
		return err
	}

	api := httpapi.New(httpapi.Deps{
		Config:       cfg,
		Manifest:     manifest,
		Chain:        engine.Chain,
		CacheLen:     engine.Cache.Len,
		PrimaryModel: engine.PrimaryModel,
		Metrics:      metrics,
		Log:          log,
		Static:       web.Dist(),
		Version:      version,
		Commit:       commit,
		Social:       socialSvc,
	})
	if !api.StaticBuilt() {
		log.Warn("frontend_not_built", "hint", "run `make build`; / will answer 503 until then")
	}

	srv := &http.Server{
		Addr:              net.JoinHostPort("", strconv.Itoa(cfg.Port)),
		Handler:           api.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    32 << 10,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", srv.Addr, "provider", cfg.Provider, "provider_requested", cfg.ProviderRequested, "chain", engine.Chain.Names())
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
	}
	log.Info("shutting_down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("graceful shutdown: %w", err)
	}
	log.Info("stopped")
	return nil
}
