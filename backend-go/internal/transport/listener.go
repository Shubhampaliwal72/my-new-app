package transport

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	log "github.com/yourname/messenger-backend/internal/logging"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"net"
	"time"
)

func (t *Service) Start() error {
	l, err := netinfo.ListenTCP("0.0.0.0", t.Cfg.TCPPort)
	if err != nil {
		return fmt.Errorf("failed to bind TCP port %d: %w", t.Cfg.TCPPort, err)
	}
	t.Listener = l
	t.Cfg.TCPPort = l.Addr().(*net.TCPAddr).Port
	t.Store.View().ProfileMu.Lock()
	t.Store.View().Profile.TCPPort = t.Cfg.TCPPort
	t.Store.View().ProfileMu.Unlock()
	log.Printf("[MessagingService] TCP ServerSocket bound on 0.0.0.0:%d", t.Cfg.TCPPort)

	go t.AcceptLoop()
	return nil
}

// KNOWN-DEFECT: Stop does not join accepted handlers or dispatcher workers (fix in Step 3)
func (t *Service) Stop() {
	if t.Security != nil {
		t.Security.Close()
	}
	close(t.StopChan)
	if t.Outbox != nil {
		t.Outbox.Stop()
	}
	if t.Listener != nil {
		_ = t.Listener.Close()
	}
	if t.Pool != nil {
		close(t.Pool.StopCh)
		t.Pool.ResetAll()
	}
}

func (t *Service) AcceptLoop() {
	for {
		conn, err := t.Listener.Accept()
		if err != nil {
			select {
			case <-t.StopChan:
				return
			default:
				time.Sleep(config.AcceptRetryPause)
				continue
			}
		}
		go t.HandleIncomingConnection(conn)
	}
}
