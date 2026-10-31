package main

import (
	"encoding/json"
	"fmt"
	"net"
	"os"
)

// Only the owning parent receives this record on its private stdout pipe.
// It contains no API credential and is emitted after real listeners are bound.
func (e *engine) announceReady() {
	udp := 0
	if e.discovery.Conn != nil {
		udp = e.discovery.Conn.LocalAddr().(*net.UDPAddr).Port
	}
	row := map[string]interface{}{"httpPort": e.cfg.HTTPPort, "tcpPort": e.store.GetSelfPeer().TCPPort, "discoveryPort": udp, "pid": os.Getpid()}
	if e.security != nil {
		row["secureProtocol"] = 3
		row["deviceId"] = e.security.Identity.ID
	}
	data, _ := json.Marshal(row)
	fmt.Println("LYMORA_READY " + string(data))
}
