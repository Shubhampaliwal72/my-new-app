package integration

import (
	"bufio"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"testing"
	"time"
)

func Test3ADirectLeavingIsOffline(t *testing.T) {
	packet := protocol.DirectPresence(&Peer{}, "instance", "LEAVING")
	if packet.Status != "OFFLINE" {
		t.Fatalf("i: direct LEAVING has status %s", packet.Status)
	}
}
func Test3AInboundTCPUsesAdvertisedListenPort(t *testing.T) {
	store, receiver, _, _, port := setupTestInstance(t)
	defer receiver.Stop()
	remotePort := 12345
	if port == remotePort {
		remotePort++
	}
	c, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	fmt.Fprintf(c, "{\"protocolVersion\":2,\"id\":\"identity\",\"type\":\"PING\",\"from\":\"Remote\",\"displayName\":\"Remote\",\"tcpPort\":%d,\"senderPeerId\":\"127.0.0.1:%d\"}\n", remotePort, remotePort)
	c.SetReadDeadline(time.Now().Add(time.Second))
	bufio.NewReader(c).ReadBytes('\n')
	deadline := time.Now().Add(200 * time.Millisecond)
	for time.Now().Before(deadline) {
		for _, peer := range store.GetAllPeers() {
			if peer.TCPPort == remotePort {
				return
			}
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("i: incoming TCP did not register the remote advertised listen port")
}
func Test3AUnknownUDPReplyTriggersHelloBack(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	t.Cleanup(func() { stopTestPersistence(store.PersistenceWriter) })
	local, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	defer local.Close()
	remote, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	defer remote.Close()
	discovery := newUDPDiscovery(Config{TCPPort: 8889, DiscoveryPort: remote.LocalAddr().(*net.UDPAddr).Port}, store)
	discovery.Conn = local
	discovery.HandleIncomingPacket([]byte("{\"id\":\"remote\",\"tcpPort\":12345,\"type\":\"REPLY\",\"advertisedIp\":\"127.0.0.1\",\"displayName\":\"Remote\"}"), "127.0.0.1")
	remote.SetReadDeadline(time.Now().Add(100 * time.Millisecond))
	data := make([]byte, 4096)
	n, _, err := remote.ReadFromUDP(data)
	if err != nil {
		t.Fatal("i: an unknown REPLY registered without HELLO back")
	}
	var packet PresencePacket
	json.Unmarshal(data[:n], &packet)
	if packet.Type != "HELLO" {
		t.Fatalf("i: reply to unknown peer=%s, want HELLO", packet.Type)
	}
}
