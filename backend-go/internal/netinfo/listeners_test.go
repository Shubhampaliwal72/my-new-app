package netinfo

import (
	"net"
	"testing"
)

func TestTCPFallsBackWithoutTakingOccupiedPort(t *testing.T) {
	owner, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer owner.Close()
	preferred := owner.Addr().(*net.TCPAddr).Port
	listener, err := ListenTCP("127.0.0.1", preferred)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	actual := listener.Addr().(*net.TCPAddr)
	if actual.Port == preferred || !actual.IP.IsLoopback() {
		t.Fatal("invalid fallback binding", actual)
	}
	connection, err := net.Dial("tcp4", owner.Addr().String())
	if err != nil {
		t.Fatal("original owner was disturbed", err)
	}
	connection.Close()
}

func TestUDPHasWorkingFallbackAndKnownRendezvousPorts(t *testing.T) {
	owner, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: 0})
	if err != nil {
		t.Fatal(err)
	}
	defer owner.Close()
	preferred := owner.LocalAddr().(*net.UDPAddr).Port
	listener, err := ListenDiscovery(preferred)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	if listener.LocalAddr().(*net.UDPAddr).Port == preferred {
		t.Fatal("occupied port reused")
	}
	ports := DiscoveryPorts(preferred)
	if len(ports) != 4 || ports[0] != preferred {
		t.Fatal(ports)
	}
}
