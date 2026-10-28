package netinfo

import (
	"fmt"
	"net"
)

// Bind the real listener, rather than probing and releasing a port first.
func ListenTCP(host string, preferred int) (net.Listener, error) {
	listener, err := net.Listen("tcp4", net.JoinHostPort(host, fmt.Sprint(preferred)))
	if err == nil || preferred == 0 {
		return listener, err
	}
	return net.Listen("tcp4", net.JoinHostPort(host, "0"))
}

// Keep a small common rendezvous set so two devices can discover each other
// even when their primary UDP ports are both occupied. Custom ports are retained.
func DiscoveryPorts(preferred int) []int {
	ports := []int{preferred}
	for _, port := range []int{8888, 18888, 28888} {
		if port != preferred {
			ports = append(ports, port)
		}
	}
	return ports
}

func ListenDiscovery(preferred int) (*net.UDPConn, error) {
	for _, port := range DiscoveryPorts(preferred) {
		conn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: port})
		if err == nil {
			return conn, nil
		}
	}
	return net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: 0})
}
