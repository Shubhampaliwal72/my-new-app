package netinfo

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
)

func IsSelfPeer(profile domain.Profile, ip string, port int, localIPs map[string]struct{}) bool {
	if port != 0 && port != profile.TCPPort {
		return false
	}
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return false
	}
	if _, ok := localIPs[ip]; ok {
		return true
	}
	activeIP := profile.ActiveIP()
	if strings.EqualFold(ip, activeIP) || strings.EqualFold(ip, profile.AutoDetectedIP) {
		return true
	}
	return false
}
