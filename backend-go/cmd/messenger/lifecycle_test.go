package main

import (
	"context"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"net"
	"net/http"
	"testing"
	"time"
)

func Test3AHTTPAcceptsOnlyLoopback(t *testing.T) {
	reserved, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := reserved.Addr().(*net.TCPAddr).Port
	reserved.Close()
	cfg := config.New("binding test")
	cfg.DataDir = t.TempDir()
	cfg.HTTPPort = port
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	e, err := wire(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	e.wireMessaging()
	defer e.network.Stop()
	defer func() { close(e.store.PersistenceWriter.StopCh); <-e.store.PersistenceWriter.DoneCh }()
	server := e.startHTTP(ctx)
	defer server.Close()
	client := &http.Client{Timeout: time.Second, Transport: &http.Transport{Proxy: nil}}
	request, _ := http.NewRequest("GET", fmt.Sprintf("http://127.0.0.1:%d/api/health", port), nil)
	request.Header.Set("Authorization", "Bearer "+cfg.LocalToken)
	response, err := client.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != 200 {
		t.Fatal(response.Status)
	}
	addresses, err := net.InterfaceAddrs()
	if err != nil {
		t.Fatal(err)
	}
	checked := false
	for _, address := range addresses {
		ip, _, err := net.ParseCIDR(address.String())
		if err != nil || ip.To4() == nil || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
			continue
		}
		checked = true
		conn, err := net.DialTimeout("tcp", net.JoinHostPort(ip.String(), fmt.Sprint(port)), 200*time.Millisecond)
		if err == nil {
			conn.Close()
			t.Fatalf("HTTP/WS listener accepted a non-loopback address: %s", ip)
		}
	}
	if !checked {
		t.Log("NOT VERIFIED: no non-loopback IPv4 interface for refusal probe")
	}
	t.Log("MEASURED: loopback health request succeeds; local non-loopback TCP probes are refused")
}
