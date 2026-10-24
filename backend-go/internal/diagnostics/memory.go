package diagnostics

import (
	"runtime"
	"time"
)

func Memory() map[string]interface{} {
	var m runtime.MemStats
	runtime.ReadMemStats(&m)

	return map[string]interface{}{
		"allocMB":      float64(m.Alloc) / (1024 * 1024),
		"totalAllocMB": float64(m.TotalAlloc) / (1024 * 1024),
		"sysMB":        float64(m.Sys) / (1024 * 1024),
		"numGC":        m.NumGC,
		"goroutines":   runtime.NumGoroutine(),
		"timestamp":    time.Now().UnixMilli(),
	}
}
