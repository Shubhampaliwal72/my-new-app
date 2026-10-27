package config

import (
	"crypto/rand"
	"encoding/hex"
	"os"
	"strconv"
	"time"
)

const (
	DefaultHTTPPort      = 8085
	DefaultDiscoveryPort = 8888
	DefaultTCPPort       = 8889
)

type Config struct {
	LocalToken        string
	ObservationBytes  int
	HTTPPort          int
	DiscoveryPort     int
	TCPPort           int
	BroadcastInterval time.Duration
	SweepInterval     time.Duration
	PeerTimeout       time.Duration
	DataDir           string
	AppName           string
	DisplayName       string
	DeviceName        string
}

type Option func(*Config)

func WithPorts(http, udp, tcp int) Option {
	return func(c *Config) { c.HTTPPort = http; c.DiscoveryPort = udp; c.TCPPort = tcp }
}
func WithDataDir(directory string) Option { return func(c *Config) { c.DataDir = directory } }

func New(name string, options ...Option) Config {
	var secret [32]byte
	if _, err := rand.Read(secret[:]); err != nil {
		panic("secure local token generation failed")
	}
	c := Config{HTTPPort: DefaultHTTPPort, ObservationBytes: ObservationBodyLimit, DiscoveryPort: DefaultDiscoveryPort, TCPPort: DefaultTCPPort,
		BroadcastInterval: 2 * time.Second, SweepInterval: 25 * time.Second, PeerTimeout: 30 * time.Second, DataDir: "./data", AppName: name}
	c.LocalToken = hex.EncodeToString(secret[:])
	for _, option := range options {
		option(&c)
	}
	return c
}

func Load(name string, options ...Option) Config {
	c := New(name)
	if token := os.Getenv("LYMORA_API_TOKEN"); token != "" {
		decoded, err := hex.DecodeString(token)
		if err != nil || len(decoded) != 32 {
			panic("LYMORA_API_TOKEN must contain 32 random bytes encoded as hex")
		}
		c.LocalToken = token
	}
	// A present but invalid HTTP_PORT blocks BACKEND_PORT, matching the baseline.
	port := os.Getenv("HTTP_PORT")
	if port == "" {
		port = os.Getenv("BACKEND_PORT")
	}
	c.HTTPPort = positivePort(port, c.HTTPPort)
	c.TCPPort = positivePort(os.Getenv("TCP_PORT"), c.TCPPort)
	c.DiscoveryPort = positivePort(os.Getenv("DISCOVERY_PORT"), c.DiscoveryPort)
	if directory := os.Getenv("DATA_DIR"); directory != "" {
		c.DataDir = directory
	}
	c.DisplayName = os.Getenv("DISPLAY_NAME")
	c.DeviceName = os.Getenv("DEVICE_NAME")
	for _, option := range options {
		option(&c)
	}
	return c
}

func positivePort(raw string, fallback int) int {
	if value, err := strconv.Atoi(raw); err == nil && value > 0 {
		return value
	}
	return fallback
}
