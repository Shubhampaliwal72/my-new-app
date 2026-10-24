package transport

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	log "github.com/yourname/messenger-backend/internal/logging"
	"net"
	"time"
)

func (t *Service) Start() error {
	l, err := net.Listen("tcp", fmt.Sprintf("0.0.0.0:%d", t.Cfg.TCPPort))
	if err != nil {
		return fmt.Errorf("failed to bind TCP port %d: %w", t.Cfg.TCPPort, err)
	}
	t.Listener = l
	log.Printf("[MessagingService] TCP ServerSocket bound on 0.0.0.0:%d", t.Cfg.TCPPort)

	go t.AcceptLoop()
	return nil
}

// KNOWN-DEFECT: Stop does not join accepted handlers or dispatcher workers (fix in Step 3)
func (t *Service) Stop() {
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
