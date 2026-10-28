package discovery

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	log "github.com/yourname/messenger-backend/internal/logging"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"time"
)

func (u *Manager) SetAppearOffline(val bool) {
	u.AppearOffline.Store(val)
	if val {
		u.BroadcastPresence("BYE")
		log.Println("[DiscoveryService] Appear Offline enabled. Presence broadcasts paused.")
	} else {
		u.BroadcastPresence("HELLO")
		log.Println("[DiscoveryService] Appear Offline disabled. Presence broadcasts resumed.")
	}
}

func (u *Manager) IsAppearOffline() bool {
	return u.AppearOffline.Load()
}

func (u *Manager) Start() error {
	conn, err := netinfo.ListenDiscovery(u.Cfg.DiscoveryPort)
	if err != nil {
		u.BindFailed.Store(true)
		return fmt.Errorf("failed to bind UDP discovery port %d: %w", u.Cfg.DiscoveryPort, err)
	}
	u.Conn = conn
	u.BindFailed.Store(false)
	log.Printf("[DiscoveryService] UDP DatagramSocket bound on %s", conn.LocalAddr())

	// 1. Launch listener goroutine
	go u.ListenLoop()

	// 2. Launch continuous periodic broadcast (announcements continue for as long as app runs)
	go func() {
		ticker := time.NewTicker(u.Cfg.BroadcastInterval)
		defer ticker.Stop()
		u.BroadcastPresence("HELLO")

		for {
			select {
			case <-u.StopChan:
				return
			case <-ticker.C:
				u.BroadcastPresence("HELLO")
			}
		}
	}()

	// 3. Launch periodic subnet sweep with backoff (frequent in first minute, then every 30-45s)
	go func() {
		time.Sleep(config.InitialSweepDelay)
		u.TriggerSubnetSweep()

		for {
			elapsed := time.Since(time.UnixMilli(u.StartTimeMs))
			var waitInterval time.Duration
			if elapsed < config.InitialSweepWindow {
				waitInterval = config.InitialSweepPeriod
			} else {
				waitInterval = config.SteadySweepPeriod
			}

			select {
			case <-u.StopChan:
				return
			case <-time.After(waitInterval):
				u.TriggerSubnetSweep()
			}
		}
	}()

	// 4. Launch periodic stale peer pruning
	go func() {
		ticker := time.NewTicker(u.Cfg.PeerTimeout / 2)
		defer ticker.Stop()
		for {
			select {
			case <-u.StopChan:
				return
			case <-ticker.C:
				u.Store.PruneStalePeers(u.Cfg.PeerTimeout)
			}
		}
	}()

	return nil
}

func (u *Manager) Stop() {
	select {
	case <-u.StopChan:
		return
	default:
		close(u.StopChan)
	}

	// Immediate departure announcement
	u.BroadcastPresence("BYE")

	// Direct BYE to all known online peers
	u.Store.View().PeerMu.RLock()
	peersToNotify := make([]string, 0, len(u.Store.View().Peers))
	for _, p := range u.Store.View().Peers {
		if domain.IsOnline(p.Status) && p.IPAddress != "" {
			peersToNotify = append(peersToNotify, p.IPAddress)
		}
	}
	u.Store.View().PeerMu.RUnlock()

	for _, ip := range peersToNotify {
		u.SendDirectPresence(ip, "BYE")
	}

	if u.Conn != nil {
		_ = u.Conn.Close()
	}
}

func (u *Manager) ListenLoop() {
	buf := make([]byte, config.UDPBuffer)
	for {
		n, remoteAddr, err := u.Conn.ReadFromUDP(buf)
		if err != nil {
			select {
			case <-u.StopChan:
				return
			default:
				time.Sleep(config.UDPRetryPause)
				continue
			}
		}

		senderIP := remoteAddr.IP.String()
		u.HandleIncomingPacket(buf[:n], senderIP, remoteAddr.Port)
	}
}
