package messaging

import (
	"github.com/yourname/messenger-backend/internal/config"
	"sync"
	"time"
)

type Deduplicator struct {
	Mu      sync.Mutex       `json:"-"`
	SeenIDs map[string]int64 `json:"-"`
	Ring    []string         `json:"-"`
	Head    int              `json:"-"`
	MaxSize int              `json:"-"`
}

func NewDeduplicator(maxSize int) *Deduplicator {
	if maxSize <= 0 {
		maxSize = config.DedupCapacity
	}
	return &Deduplicator{
		SeenIDs: make(map[string]int64, maxSize),
		Ring:    make([]string, maxSize),
		MaxSize: maxSize,
	}
}

func (d *Deduplicator) MarkSeen(id string) bool {
	if id == "" {
		return false
	}
	d.Mu.Lock()
	defer d.Mu.Unlock()
	if _, exists := d.SeenIDs[id]; exists {
		return true // duplicate
	}
	oldID := d.Ring[d.Head]
	if oldID != "" {
		delete(d.SeenIDs, oldID)
	}
	d.Ring[d.Head] = id
	d.SeenIDs[id] = time.Now().UnixMilli()
	d.Head = (d.Head + 1) % d.MaxSize
	return false
}
