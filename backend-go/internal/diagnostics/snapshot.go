package diagnostics

import (
	_ "embed"
	"encoding/json"
	"net"
)

func (d *Log) Snapshot() []json.RawMessage {
	d.Mu.Lock()
	traces := append([]*Trace{}, d.Traces...)
	d.Mu.Unlock()
	result := make([]json.RawMessage, 0, len(traces))
	for _, t := range traces {
		t.Mu.Lock()
		b, _ := json.Marshal(t)
		t.Mu.Unlock()
		result = append(result, b)
	}
	return result
}

func (d *Log) ClientSnapshot() []ClientObservation {
	d.Mu.Lock()
	defer d.Mu.Unlock()
	return append([]ClientObservation{}, d.Observations...)
}

func (d *Log) SnapshotWithInterfaces(adapters []map[string]interface{}) []json.RawMessage {
	rows := d.Snapshot()
	for i, row := range rows {
		var data map[string]interface{}
		_ = json.Unmarshal(row, &data)
		local, _ := data["localAddress"].(string)
		ip, _, _ := net.SplitHostPort(local)
		if ip != "" {
			data["socketInterface"] = "unknown"
			for _, adapter := range adapters {
				if adapter["ip"] == ip {
					data["socketInterface"] = adapter["name"]
					break
				}
			}
		}
		rows[i], _ = json.Marshal(data)
	}
	return rows
}
