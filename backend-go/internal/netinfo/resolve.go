package netinfo

import (
	"net"
	"strings"
	"time"
)

func ResolveLocalIPv4() string {
	// 1. Try OS kernel routing table probe (0 packets sent, queries default gateway interface)
	for _, target := range []string{"8.8.8.8:80", "1.1.1.1:80", "224.0.0.1:80"} {
		if conn, err := net.DialTimeout("udp4", target, routeProbeTimeout); err == nil {
			localAddr, ok := conn.LocalAddr().(*net.UDPAddr)
			_ = conn.Close()
			if ok && localAddr != nil && localAddr.IP.To4() != nil && !localAddr.IP.IsLoopback() {
				ipStr := localAddr.IP.String()
				if !strings.HasPrefix(ipStr, "169.254.") && !strings.HasPrefix(ipStr, "127.") {
					return ipStr
				}
			}
		}
	}

	// 2. Query local network interfaces in-memory
	ifaces, err := net.Interfaces()
	if err != nil {
		return "127.0.0.1"
	}

	type candidate struct {
		Ip       string `json:"-"`
		Priority int    `json:"-"`
	}
	var candidates []candidate

	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		name := strings.ToLower(iface.Name)
		// Exclude virtual bridges
		if strings.Contains(name, "docker") || strings.Contains(name, "veth") ||
			strings.Contains(name, "vbox") || strings.Contains(name, "vmware") ||
			strings.Contains(name, "wsl") || strings.Contains(name, "hyper-v") {
			continue
		}

		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}

		for _, addr := range addrs {
			var ip net.IP
			switch v := addr.(type) {
			case *net.IPNet:
				ip = v.IP
			case *net.IPAddr:
				ip = v.IP
			}
			if ip == nil || ip.IsLoopback() || ip.To4() == nil {
				continue
			}
			ipStr := ip.String()
			if strings.HasPrefix(ipStr, "169.254.") || ipStr == "0.0.0.0" {
				continue
			}

			priority := 10
			isWifiOrHotspot := strings.Contains(name, "wi-fi") || strings.Contains(name, "wifi") ||
				strings.Contains(name, "wlan") || strings.Contains(name, "hotspot") || strings.Contains(name, "rndis")
			isEthernet := strings.Contains(name, "eth") || strings.Contains(name, "en") ||
				strings.Contains(name, "ethernet")

			is192 := strings.HasPrefix(ipStr, "192.168.")
			is10 := strings.HasPrefix(ipStr, "10.")
			is172 := strings.HasPrefix(ipStr, "172.")

			if isWifiOrHotspot && (is192 || is10 || is172) {
				priority = 1
			} else if isEthernet && (is192 || is10 || is172) {
				priority = 2
			} else if is192 || is10 || is172 {
				priority = 3
			} else if isWifiOrHotspot || isEthernet {
				priority = 4
			}

			candidates = append(candidates, candidate{Ip: ipStr, Priority: priority})
		}
	}

	if len(candidates) > 0 {
		best := candidates[0]
		for _, c := range candidates[1:] {
			if c.Priority < best.Priority {
				best = c
			}
		}
		return best.Ip
	}

	return "127.0.0.1"
}

// A private OS-selection constant stays here to keep netinfo independent of config.
const routeProbeTimeout = 100 * time.Millisecond
