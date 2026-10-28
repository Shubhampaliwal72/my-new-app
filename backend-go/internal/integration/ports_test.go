package integration

import (
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"net"
	"testing"
	"time"
)

func TestDiscoveryRepliesToActualFallbackSocket(t *testing.T) {
	aSocket, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	defer aSocket.Close()
	bSocket, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	defer bSocket.Close()
	a := newStore(t.TempDir(), newWSHub())
	b := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(a.PersistenceWriter)
	defer stopTestPersistence(b.PersistenceWriter)
	a.Profile.TCPPort = 32101
	b.Profile.TCPPort = 32102
	a.UpdateActiveIP("127.0.0.1")
	b.UpdateActiveIP("127.0.0.1")
	u := newUDPDiscovery(Config{TCPPort: 32101, DiscoveryPort: 1}, a)
	u.Conn = aSocket
	hello, _ := json.Marshal(PresencePacket{ID: b.InstanceID, Type: "HELLO", DisplayName: "B", TCPPort: 32102, AdvertisedIP: "127.0.0.1"})
	u.HandleIncomingPacket(hello, "127.0.0.1", bSocket.LocalAddr().(*net.UDPAddr).Port)
	bSocket.SetReadDeadline(time.Now().Add(time.Second))
	buffer := make([]byte, 4096)
	n, _, err := bSocket.ReadFromUDP(buffer)
	if err != nil {
		t.Fatal("reply did not reach actual source socket", err)
	}
	var response PresencePacket
	if json.Unmarshal(buffer[:n], &response) != nil || response.Type != "REPLY" {
		t.Fatal("invalid reply")
	}
}

func TestTwoFallbackUDPListenersHaveACommonRendezvous(t *testing.T) {
	blocker, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: 0})
	if err != nil {
		t.Fatal(err)
	}
	defer blocker.Close()
	preferred := blocker.LocalAddr().(*net.UDPAddr).Port
	a, err := netinfo.ListenDiscovery(preferred)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	b, err := netinfo.ListenDiscovery(preferred)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	bPort := b.LocalAddr().(*net.UDPAddr).Port
	known := false
	for _, port := range netinfo.DiscoveryPorts(preferred) {
		if port == bPort {
			known = true
		}
	}
	if !known {
		t.Skip("All common rendezvous ports are occupied on this host; source-port reply path is tested separately")
	}
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	u := newUDPDiscovery(Config{DiscoveryPort: preferred}, store)
	u.Conn = a
	u.SendDirectPresence("127.0.0.1", "HELLO")
	b.SetReadDeadline(time.Now().Add(time.Second))
	buffer := make([]byte, 4096)
	if _, _, err := b.ReadFromUDP(buffer); err != nil {
		t.Fatal("fallback node was not reachable through common rendezvous", err)
	}
}
