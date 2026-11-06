package main

import (
	"context"
	"github.com/yourname/messenger-backend/internal/config"
	log "github.com/yourname/messenger-backend/internal/logging"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"net"
	"net/http"
)

func (e *engine) initializeProfile() string {
	e.store.Profile.TCPPort = e.cfg.TCPPort
	if e.cfg.DisplayName != "" {
		e.store.Profile.DisplayName = e.cfg.DisplayName
	}
	if e.cfg.DeviceName != "" {
		usingHostname := e.store.Profile.DisplayName == "" || e.store.Profile.DisplayName == e.store.Profile.Hostname
		e.store.Profile.Hostname = e.cfg.DeviceName
		if e.cfg.DisplayName == "" && usingHostname {
			e.store.Profile.DisplayName = e.cfg.DeviceName
		}
	}
	localIP := netinfo.ResolveLocalIPv4()
	e.store.UpdateActiveIP(localIP)
	log.Printf("[Go-Backend] Detected active network IP: %s (hostname: %s)", localIP, e.store.Profile.Hostname)
	return localIP
}
func (e *engine) watchInterfaces(ctx context.Context, initial string) {
	previous := initial
	w := netinfo.Watcher{Interval: config.InterfacePollPeriod, Resolve: netinfo.ResolveLocalIPv4}
	w.Run(ctx, initial, func(ip string) {
		log.Printf("[Go-Backend] Network change detected: IP shifted from %s -> %s", previous, ip)
		previous = ip
		e.store.UpdateActiveIP(ip)
		e.discovery.BroadcastPresence("HELLO")
		go e.discovery.TriggerSubnetSweep()
	})
}
func (e *engine) startHTTP(ctx context.Context) *http.Server {
	// LocalAccess wraps REST and both WebSocket routes before they reach the router.
	listener, err := netinfo.ListenTCP("127.0.0.1", e.cfg.HTTPPort)
	if err != nil {
		log.Fatalf("[Go-Backend] Failed to bind HTTP server port %d: %v. Another process is already occupying this port.", e.cfg.HTTPPort, err)
	}
	e.cfg.HTTPPort = listener.Addr().(*net.TCPAddr).Port
	handler := e.handler(ctx)
	server := &http.Server{Handler: handler, ReadHeaderTimeout: config.HTTPHeaderTimeout, IdleTimeout: config.HTTPIdleTimeout}
	server.SetKeepAlivesEnabled(true)
	go func() {
		log.Printf("[Go-Backend] HTTP REST API listening on 127.0.0.1:%d", e.cfg.HTTPPort)
		if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
			log.Fatalf("[Go-Backend] HTTP server error: %v", err)
		}
	}()
	return server
}
