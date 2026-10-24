package integration

import (
	"bufio"
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
	"time"
)

// These goldens record real handlers and loopback sockets, never demo telemetry.
func contractGolden(t *testing.T, name string, data []byte) {
	t.Helper()
	path := filepath.Join("testdata", "contracts", name+".golden")
	if os.Getenv("UPDATE_CONTRACT_GOLDENS") == "1" {
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, data, 0644); err != nil {
			t.Fatal(err)
		}
	}
	expected, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(expected, data) {
		t.Fatalf("contract %s changed\nwant: %s\n got: %s", name, expected, data)
	}
}

func normalizeContract(value interface{}, key string) interface{} {
	switch v := value.(type) {
	case map[string]interface{}:
		result := map[string]interface{}{}
		for k, item := range v {
			result[k] = normalizeContract(item, k)
		}
		return result
	case []interface{}:
		// OS adapter order/count and map iteration order are not an API guarantee.
		unique := map[string]interface{}{}
		for _, item := range v {
			normalized := normalizeContract(item, key)
			b, _ := json.Marshal(normalized)
			unique[string(b)] = normalized
		}
		keys := make([]string, 0, len(unique))
		for k := range unique {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		result := []interface{}{}
		for _, k := range keys {
			result = append(result, unique[k])
		}
		return result
	case float64:
		return "number"
	case string:
		switch key {
		case "id", "diagnosticId", "ip", "ipAddress", "activeIp", "autoDetectedIp", "advertisedIp", "hostname", "name", "interfaceName", "broadcastInterface", "broadcastIP", "resolvedViaNetworkUtils", "lastSentTarget", "targetAddr", "peerId", "to", "from", "senderPeerId", "targetPeerId", "lastRecvIP", "localAddress", "remoteAddress":
			return "string:<volatile>"
		}
		return "string:" + regexp.MustCompile(`127\.0\.0\.1:\d+`).ReplaceAllString(v, "127.0.0.1:<port>")
	default:
		return value
	}
}

func TestContractHTTP(t *testing.T) {
	cases := []struct {
		Name, Method, Path, Body string `json:"-"`
	}{
		{"health", "GET", "/api/health", ""}, {"health-post", "POST", "/api/health", ""},
		{"memory", "GET", "/api/metrics/memory", ""},
		{"peers", "GET", "/api/peers", ""}, {"peers-all", "GET", "/api/peers/all", ""}, {"peers-online", "GET", "/api/peers/online", ""},
		{"manual-method", "GET", "/api/peers/manual", ""}, {"manual-json", "POST", "/api/peers/manual", "{"},
		{"manual", "POST", "/api/peers/manual", `{"ipAddress":"127.0.0.1","tcpPort":1,"displayName":"Contract Station"}`},
		{"ping-method", "GET", "/api/peers/ping", ""}, {"ping-json", "POST", "/api/peers/ping", "{"},
		{"ping-missing", "POST", "/api/peers/ping", "{}"}, {"ping-failure", "POST", "/api/peers/ping", `{"ipAddress":"127.0.0.1","tcpPort":1}`},
		{"scan", "POST", "/api/peers/scan", ""}, {"rescan", "POST", "/api/peers/rescan", ""},
		{"profile", "GET", "/api/profile", ""}, {"profile-update", "PUT", "/api/profile", `{"displayName":"Updated Station","manualIpOverride":""}`},
		{"profile-invalid-json", "PUT", "/api/profile", "{"}, {"profile-refresh", "GET", "/api/profile/refresh", ""},
		{"network", "GET", "/api/network/refresh", ""}, {"adapters", "GET", "/api/network/adapters", ""}, {"status", "GET", "/api/status", ""},
		{"messages-method", "GET", "/api/messages", ""}, {"messages-json", "POST", "/api/messages", "{"},
		{"send-message", "POST", "/api/messages", ""}, {"ping-success", "POST", "/api/peers/ping", ""},
		{"history", "GET", "/api/messages/contract-peer", ""}, {"read", "POST", "/api/messages/contract-peer/read", `{}`},
		{"clear-me", "DELETE", "/api/messages/contract-peer?scope=me", ""},
		{"typing-method", "GET", "/api/messages/typing", ""}, {"typing-json", "POST", "/api/messages/typing", "{"},
		{"typing", "POST", "/api/messages/typing", `{"targetPeerId":"self-station","isTyping":true,"diagnosticId":"contract-typing"}`},
		{"offline-get", "GET", "/api/settings/appear-offline", ""}, {"offline-post", "POST", "/api/settings/appear-offline", `{"appearOffline":true}`},
		{"offline-json", "POST", "/api/settings/appear-offline", "{"},
		{"prewarm-get", "GET", "/api/peers/prewarm", ""}, {"prewarm-post", "POST", "/api/peers/prewarm", `{"peerId":"unknown"}`},
		{"reset", "POST", "/api/connections/reset", ""},
		{"diagnostics", "GET", "/api/diagnostics", ""}, {"timings", "GET", "/api/diagnostics/timings", ""},
		{"observation-method", "GET", "/api/diagnostics/events", ""}, {"observation-json", "POST", "/api/diagnostics/events", "{"},
		{"observation", "POST", "/api/diagnostics/events", `{"eventId":"contract-event","source":"renderer","stage":"received","durationMs":1}`},
		{"ws", "GET", "/ws", ""}, {"ws-messenger", "GET", "/ws-messenger", ""},
		{"options", "OPTIONS", "/api/messages", ""}, {"unknown", "GET", "/not-found", ""},
	}
	for _, tc := range cases {
		t.Run(tc.Name, func(t *testing.T) {
			store, tm, udp, hub, _ := setupTestInstance(t)
			defer tm.Stop()
			store.Mu.Lock()
			store.Profile.DisplayName = "Contract Station"
			store.Profile.Hostname = "Contract Host"
			store.Mu.Unlock()
			udp.IsSweeping.Store(true) // Avoid a real LAN scan; no discovery socket is started.
			store.UpsertPeer(&Peer{ID: "contract-peer", IPAddress: "192.0.2.7", TCPPort: 8889, DisplayName: "Contract Peer", Status: "ONLINE", LastSeenEpochMs: 1})
			store.AddMessage("contract-peer", &MessagePayload{ID: "contract-history", Type: "text", From: "Contract Peer", To: "local", Body: "contract history", Timestamp: 1, Status: "DELIVERED"})
			cfg := tm.Cfg
			if tc.Name == "send-message" || tc.Name == "ping-success" {
				_, remote, _, _, port := setupTestInstance(t)
				defer remote.Stop()
				if tc.Name == "send-message" {
					tc.Body = fmt.Sprintf(`{"id":"contract-http-message","targetPeerId":"127.0.0.1:%d","body":"HTTP contract","type":"text"}`, port)
				} else {
					tc.Body = fmt.Sprintf(`{"ipAddress":"127.0.0.1","tcpPort":%d}`, port)
				}
			}
			request := httptest.NewRequest(tc.Method, tc.Path, strings.NewReader(tc.Body))
			request.Header.Set("Origin", "http://contract.invalid")
			response := httptest.NewRecorder()
			newHTTPHandler(cfg, store, udp, tm, hub).ServeHTTP(response, request)
			var body interface{}
			if strings.Contains(response.Header().Get("Content-Type"), "application/json") {
				if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
					t.Fatal(err)
				}
				body = normalizeContract(body, "")
			} else {
				body = response.Body.String()
			}
			output := map[string]interface{}{"status": response.Code, "contentType": response.Header().Get("Content-Type"), "origin": response.Header().Get("Access-Control-Allow-Origin"), "credentials": response.Header().Get("Access-Control-Allow-Credentials"), "body": body}
			data, _ := json.MarshalIndent(output, "", "  ")
			contractGolden(t, "http-"+tc.Name, append(data, '\n'))
		})
	}
}

func TestContractUDP(t *testing.T) {
	sender, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	defer sender.Close()
	receiver, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	defer receiver.Close()
	store := newStore(t.TempDir(), newWSHub())
	t.Cleanup(func() { stopTestPersistence(store.PersistenceWriter) })
	store.InstanceID = "contract-instance"
	store.Profile = Profile{DisplayName: "Contract Station", Hostname: "Contract Host", IPAddress: "127.0.0.1", AutoDetectedIP: "127.0.0.1", TCPPort: 32101}
	udp := newUDPDiscovery(Config{DiscoveryPort: receiver.LocalAddr().(*net.UDPAddr).Port, TCPPort: 32101}, store)
	udp.Conn = sender
	capture := func(name string) {
		t.Helper()
		buffer := make([]byte, 4096)
		receiver.SetReadDeadline(time.Now().Add(time.Second))
		n, _, err := receiver.ReadFromUDP(buffer)
		if err != nil {
			t.Fatal(err)
		}
		contractGolden(t, name, buffer[:n])
	}
	for _, kind := range []string{"", "HELLO", "REPLY", "BYE", "LEAVING", "PING", "ONLINE"} {
		udp.SendDirectPresence("127.0.0.1", kind)
		name := kind
		if name == "" {
			name = "presence"
		}
		capture("udp-" + name)
	}
	for _, typing := range []bool{true, false} {
		trace := diagnosticForStore(store).Begin("contract-typing", "typing", "sender", "UDP", "peer")
		udp.SendDirectTyping("127.0.0.1", typing, "peer", trace)
		capture(fmt.Sprintf("udp-typing-%t", typing))
	}
}

func TestContractTCP(t *testing.T) {
	store, tm, _, _, port := setupTestInstance(t)
	defer tm.Stop()
	store.Mu.Lock()
	store.Profile.DisplayName = "Contract Station"
	store.Profile.Hostname = "Contract Host"
	store.Mu.Unlock()
	conn, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(3 * time.Second))
	reader := bufio.NewReader(conn)
	for _, kind := range []string{"PING", "PROBE", "TYPING", "READ_RECEIPT", "CLEAR_CHAT", "text"} {
		message := MessagePayload{ID: "contract-" + kind, Type: kind, From: "Contract Peer", To: "station", Body: "true", Timestamp: 1}
		data, _ := json.Marshal(message)
		contractGolden(t, "tcp-send-"+kind, append(data, '\n'))
		if _, err = conn.Write(append(data, '\n')); err != nil {
			t.Fatal(err)
		}
		reply, err := reader.ReadBytes('\n')
		if err != nil {
			t.Fatal(err)
		}
		if kind == "PING" || kind == "PROBE" {
			reply = []byte(regexp.MustCompile(`127\.0\.0\.1:\d+`).ReplaceAllString(string(reply), "127.0.0.1:<port>"))
			reply = []byte(regexp.MustCompile(`"tcpPort":\d+`).ReplaceAllString(string(reply), `"tcpPort":0`))
		}
		contractGolden(t, "tcp-reply-"+kind, reply)
	}
}

func TestContractWebSocketFrames(t *testing.T) {
	for _, payload := range []string{"CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n\x00", "\n", "MESSAGE\ndestination:/topic/messages\n\n{}\x00"} {
		var output bytes.Buffer
		if err := writeWSFrame(&output, []byte(payload)); err != nil {
			t.Fatal(err)
		}
		name := "message"
		if strings.HasPrefix(payload, "CONNECTED") {
			name = "connected"
		}
		if payload == "\n" {
			name = "heartbeat"
		}
		contractGolden(t, "websocket-"+name, []byte(hex.EncodeToString(output.Bytes())+"\n"))
		decoded, err := readWSFrame(bufio.NewReader(&output))
		if err != nil || string(decoded) != payload {
			t.Fatalf("frame roundtrip changed: %q %v", decoded, err)
		}
	}
	for _, topic := range []string{"/topic/messages", "/topic/typing", "/topic/peers", "/topic/profile", "/topic/messages/cleared"} {
		hub := newWSHub()
		client := subscribeTestHub(t, hub, topic)
		hub.BroadcastTopic(topic, map[string]interface{}{"contract": true})
		select {
		case frame := <-client.SendCh:
			contractGolden(t, "stomp-"+strings.ReplaceAll(strings.TrimPrefix(topic, "/topic/"), "/", "-"), frame.Data)
		case <-time.After(time.Second):
			t.Fatal("missing topic frame")
		}
	}
}
