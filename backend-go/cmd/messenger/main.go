package main

import (
	"context"
	"errors"
	appconfig "github.com/yourname/messenger-backend"
	"github.com/yourname/messenger-backend/internal/config"
	log "github.com/yourname/messenger-backend/internal/logging"
	"github.com/yourname/messenger-backend/internal/storage"
	"io"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	log.Printf("[Go-Backend] Initializing %s Go Backend Engine...", appconfig.Name())
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cfg := config.Load(appconfig.Name())
	if os.Getenv("LYMORA_MANAGED") != "1" {
		log.Println("[Security] Start the protected messaging service through Electron; standalone startup has no protected device-key channel.")
		return
	}
	lock, err := storage.LockDataDirectory(cfg.DataDir)
	if err != nil {
		fmtError := "LYMORA_START_ERROR DATA_IN_USE"
		_, _ = os.Stdout.WriteString(fmtError + "\n")
		log.Println("[Go-Backend] Chat storage is already in use; startup cancelled.")
		return
	}
	defer lock.Close()
	identity, parentInput, identityErr := readIdentity(os.Stdin)
	if identityErr != nil {
		log.Println("[Security] Protected device identity required. Start the service through Electron.")
		return
	}
	if err := backupBeforeSecurity(cfg.DataDir); err != nil {
		_, _ = os.Stdout.WriteString("LYMORA_START_ERROR HISTORY_UNREADABLE\n")
		log.Println("[Security] History backup failed; startup cancelled.")
		return
	}
	e, err := wire(ctx, cfg)
	if err != nil {
		code := "HISTORY_UNREADABLE"
		var schemaErr *storage.UnsupportedHistorySchemaError
		if errors.As(err, &schemaErr) {
			code = "HISTORY_SCHEMA_UNSUPPORTED"
		}
		_, _ = os.Stdout.WriteString("LYMORA_START_ERROR " + code + "\n")
		log.Println("[Storage] History could not be opened; original history preserved. See docs/history-recovery.md.")
		return
	}
	if err := e.secure(identity); err != nil {
		_, _ = os.Stdout.WriteString("LYMORA_START_ERROR DEVICE_TRUST_UNREADABLE\n")
		log.Println("[Security] Identity/trust state could not be opened; restore the original security files.")
		close(e.store.PersistenceWriter.StopCh)
		<-e.store.PersistenceWriter.DoneCh
		return
	}
	defer e.security.Close()
	localIP := e.initializeProfile()
	e.wireMessaging()
	if err := e.network.Start(); err != nil {
		log.Fatalf("[Go-Backend] Failed to start TCP Messaging: %v", err)
	}
	e.cfg.TCPPort = e.store.GetSelfPeer().TCPPort
	if err := e.discovery.Start(); err != nil {
		log.Printf("[Go-Backend] WARNING: UDP Discovery unavailable: %v. TCP messaging and manual connections remain available.", err)
	}
	go e.watchInterfaces(ctx, localIP)
	server := e.startHTTP(ctx)
	e.announceReady()
	parentClosed := make(chan struct{})
	if os.Getenv("LYMORA_MANAGED") == "1" {
		go func() { _, _ = io.Copy(io.Discard, parentInput); close(parentClosed) }()
	}
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(sig)
	select {
	case <-sig:
	case <-parentClosed:
	}
	log.Println("[Go-Backend] Shutting down gracefully...")
	cancel()
	if e.scheduleDone != nil {
		<-e.scheduleDone
	}
	e.discovery.Stop()
	e.network.Stop()
	if e.stopClear != nil {
		e.stopClear()
	}
	shutdown, stop := context.WithTimeout(context.Background(), 2*time.Second)
	defer stop()
	_ = server.Shutdown(shutdown)
	cancel()
	close(e.store.PersistenceWriter.StopCh)
	<-e.store.PersistenceWriter.DoneCh
	log.Println("[Go-Backend] Engine stopped cleanly.")
}
