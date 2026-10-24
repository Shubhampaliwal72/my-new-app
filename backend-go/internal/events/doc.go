// Package events owns bounded in-process subscriber queues. Publish is nonblocking;
// a full subscriber queue drops that event, matching the old hub queue policy.
// The bus mutex protects subscriber membership only and is never held during I/O.
package events
