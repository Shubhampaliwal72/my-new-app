package netinfo

import (
	"net"
)

func CollectLocalIPv4() map[string]struct{} {
	set := map[string]struct{}{
		"127.0.0.1": {},
		"localhost": {},
		"0.0.0.0":   {},
		"::1":       {},
	}
	ifaces, err := net.Interfaces()
	if err != nil {
		return set
	}
	for _, iface := range ifaces {
		addrs, _ := iface.Addrs()
		for _, a := range addrs {
			if ipnet, ok := a.(*net.IPNet); ok && ipnet.IP.To4() != nil {
				set[ipnet.IP.To4().String()] = struct{}{}
			}
		}
	}
	return set
}
