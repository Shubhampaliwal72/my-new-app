package main

import (
	"context"
	appconfig "github.com/yourname/messenger-backend"
	"github.com/yourname/messenger-backend/internal/config"
	log "github.com/yourname/messenger-backend/internal/logging"
	"os"
	"os/signal"
	"syscall"
)

func main() {
	log.Printf("[Go-Backend] Initializing %s Go Backend Engine...", appconfig.Name())
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cfg := config.Load(appconfig.Name())
	e := wire(ctx, cfg)
	localIP := e.initializeProfile()
	if err := e.discovery.Start(); err != nil {
		log.Printf("[Go-Backend] WARNING: Failed to start UDP Discovery: %v. Running in degraded mode with TCP sweep and diagnostics.", err)
	}
	go e.watchInterfaces(ctx, localIP)
	e.wireMessaging()
	if err := e.network.Start(); err != nil {
		log.Fatalf("[Go-Backend] Failed to start TCP Messaging: %v", err)
	}
	server := e.startHTTP(ctx)
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(sig)
	<-sig
	log.Println("[Go-Backend] Shutting down gracefully...")
	e.discovery.Stop()
	e.network.Stop()
	_ = server.Close()
	cancel()
	log.Println("[Go-Backend] Engine stopped cleanly.")
}
