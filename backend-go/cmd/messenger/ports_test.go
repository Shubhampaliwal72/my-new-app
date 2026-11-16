package main

import (
	"context"
	"github.com/yourname/messenger-backend/internal/config"
	"net"
	"net/http"
	"strconv"
	"testing"
)

func TestOccupiedHTTPAndMessagingPortsStartWithActualAdvertisedAddress(t *testing.T) {
	httpOwner, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer httpOwner.Close()
	tcpOwner, err := net.Listen("tcp4", "0.0.0.0:0")
	if err != nil {
		t.Fatal(err)
	}
	defer tcpOwner.Close()
	cfg := config.New("port recovery", config.WithDataDir(t.TempDir()), config.WithPorts(httpOwner.Addr().(*net.TCPAddr).Port, 0, tcpOwner.Addr().(*net.TCPAddr).Port))
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	e, err := wire(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	e.wireMessaging()
	defer func() { e.network.Stop(); close(e.store.PersistenceWriter.StopCh); <-e.store.PersistenceWriter.DoneCh }()
	if err := e.network.Start(); err != nil {
		t.Fatal(err)
	}
	if e.store.GetSelfPeer().TCPPort == cfg.TCPPort || e.store.GetSelfPeer().TCPPort != e.network.Listener.Addr().(*net.TCPAddr).Port {
		t.Fatal("stale advertised messaging port")
	}
	server := e.startHTTP(ctx)
	defer server.Close()
	if e.cfg.HTTPPort == cfg.HTTPPort {
		t.Fatal("occupied HTTP port reused")
	}
	request, _ := http.NewRequest("GET", "http://"+net.JoinHostPort("127.0.0.1", strconv.Itoa(e.cfg.HTTPPort))+"/api/health", nil)
	request.Header.Set("Authorization", "Bearer "+cfg.LocalToken)
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != 200 {
		t.Fatal(response.Status)
	}
}
