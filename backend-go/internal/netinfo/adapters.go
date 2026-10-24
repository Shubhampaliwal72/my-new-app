package netinfo

import (
	"net"
	"strings"
)

func GetAllAdapters() []map[string]interface{} {
	result := make([]map[string]interface{}, 0)
	ifaces, err := net.Interfaces()
	if err != nil {
		return result
	}

	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addrs {
			if ipnet, ok := a.(*net.IPNet); ok && ipnet.IP.To4() != nil && !ipnet.IP.IsLoopback() {
				ip := ipnet.IP.String()
				if !strings.HasPrefix(ip, "169.254.") {
					name := iface.Name
					isPreferred := strings.Contains(strings.ToLower(name), "wi-fi") || strings.Contains(strings.ToLower(name), "wifi") || strings.Contains(strings.ToLower(name), "ethernet")
					result = append(result, map[string]interface{}{
						"name":        name,
						"ip":          ip,
						"hasGateway":  true,
						"isPreferred": isPreferred,
					})
				}
			}
		}
	}
	return result
}
