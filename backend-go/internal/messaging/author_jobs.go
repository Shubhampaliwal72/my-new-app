package messaging

import (
	"context"
	"sort"
	"sync"
	"time"
)

// Each purpose owns one scheduler. Stable rotation prevents unreachable jobs
// from starving later recipients; each immutable send is joined on shutdown.
func runAuthorJobs[T any](parent context.Context, pending func() []T, key func(T) string, recipient func(T) string, deliver func(T)) func() {
	ctx, cancel := context.WithCancel(parent)
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		var workers sync.WaitGroup
		defer workers.Wait()
		busy := map[string]bool{}
		finished := make(chan string, 4)
		cursor := ""
		for {
			select {
			case <-ctx.Done():
				return
			case id := <-finished:
				delete(busy, id)
			case <-ticker.C:
				list := pending()
				sort.Slice(list, func(i, j int) bool { return key(list[i]) < key(list[j]) })
				start := sort.Search(len(list), func(i int) bool { return key(list[i]) > cursor })
				for n := 0; n < len(list) && len(busy) < 4; n++ {
					item := list[(start+n)%len(list)]
					id := recipient(item)
					if busy[id] {
						continue
					}
					cursor = key(item)
					busy[id] = true
					workers.Add(1)
					go func(item T, id string) {
						defer workers.Done()
						defer func() { finished <- id }()
						if ctx.Err() == nil {
							deliver(item)
						}
					}(item, id)
				}
			}
		}
	}()
	return func() { cancel(); <-done }
}
