// Package messaging owns message lifecycle, deduplication, sequence allocation,
// typing coalescing and outbox retries. It accesses transport only through interfaces.
// Lock order: outbox scan mutex -> repository view mutex; the legacy scan retains
// its mutex during network work. Sequence state stays in the shared repository view.
package messaging
