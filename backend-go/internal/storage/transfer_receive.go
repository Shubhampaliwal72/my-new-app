package storage

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"hash"
	"io"
	"os"
	"strconv"
	"sync"

	"github.com/yourname/messenger-backend/internal/domain"
)

// ReceiveCheckpoint owns one bounded file job. Closing it preserves partials.
// Every reopened session verifies bytes before returning a trusted offset.
type ReceiveCheckpoint struct {
	mu             sync.Mutex
	store          *Store
	id, path       string
	file           *os.File
	job            *fileJob
	hash           hash.Hash
	checkpoint     transferCheckpoint
	offset         int64
	failed, closed bool
}

func (s *Store) receiveRecord(id string) (domain.TransferRecord, error) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	r, ok := s.Transfers.Records[id]
	if !ok || r.Direction != "receive" || r.Terminal() || r.Paused() || r.State != "active" || r.HistoryEpoch != s.Clear.Epoch || r.HistoryThrough != s.Clear.Cleared[r.Peer] {
		return r, fmt.Errorf("transfer is unavailable, paused, or its history scope changed")
	}
	return r, nil
}

func (s *Store) OpenTransferReceive(id string) (_ domain.TransferCheckpoint, err error) {
	s.transferMu.Lock()
	defer s.transferMu.Unlock()
	s.LocalActionsMu.RLock()
	defer s.LocalActionsMu.RUnlock()
	r, err := s.receiveRecord(id)
	if err != nil {
		return nil, err
	}
	if s.transferFaults[id] != nil {
		return nil, fmt.Errorf("checkpoint replacement uncertain; restart and verify this transfer")
	}
	part, path, err := s.transferPaths(id)
	if err != nil {
		return nil, err
	}
	if err = s.checkTransferQuota(); err != nil {
		return nil, err
	}
	resource, err := s.BeginFileJob(r.Remote())
	if err != nil {
		return nil, err
	}
	j := resource.(*fileJob)
	defer func() {
		if err != nil {
			j.Close()
		}
	}()
	if err = s.CheckAttachmentSize(r.Descriptor.File.Size); err != nil {
		return nil, err
	}
	c, err := readTransferCheckpoint(path)
	if os.IsNotExist(err) {
		// Never claim an existing orphan just because its filename matches.
		f, e := os.OpenFile(part, os.O_CREATE|os.O_EXCL|os.O_RDWR, 0600)
		if e != nil {
			return nil, fmt.Errorf("preserve incomplete transfer for recovery: %w", e)
		}
		if e = f.Sync(); e != nil {
			f.Close()
			return nil, e
		}
		f.Close()
		generation, e := domain.ClearID()
		if e != nil {
			return nil, e
		}
		empty := sha256.Sum256(nil)
		c = transferCheckpoint{Version: 1, Descriptor: r.Descriptor.Digest(), Offset: "0", Prefix: hex.EncodeToString(empty[:]), Generation: generation}
		if err = s.writeTransferCheckpoint(id, path, c); err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}
	if c.Descriptor != r.Descriptor.Digest() {
		return nil, fmt.Errorf("transfer checkpoint identity conflict")
	}
	offset, err := domain.DecimalBytes(c.Offset)
	if err != nil || offset > r.Descriptor.File.Size {
		return nil, fmt.Errorf("invalid checkpoint offset")
	}
	if err = safeTransferPath(part, false); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(part, os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	defer func() {
		if err != nil {
			f.Close()
		}
	}()
	h := sha256.New()
	if _, err = io.CopyN(h, f, offset); err != nil {
		return nil, fmt.Errorf("partial is shorter than its checkpoint; preserve for recovery: %w", err)
	}
	if hex.EncodeToString(h.Sum(nil)) != c.Prefix {
		return nil, fmt.Errorf("partial checksum mismatch; preserve for recovery")
	}
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	// Only the verified owned tail is discarded; the committed prefix survives.
	if info.Size() > offset {
		if err = f.Truncate(offset); err != nil {
			return nil, err
		}
		if err = f.Sync(); err != nil {
			return nil, err
		}
	}
	if err = j.Prepare(r.Descriptor.File.Size - offset); err != nil {
		return nil, err
	}
	return &ReceiveCheckpoint{store: s, id: id, path: path, file: f, job: j, hash: h, checkpoint: c, offset: offset}, nil
}

func (s *Store) checkTransferQuota() error {
	ledger := s.TransferLedger()
	remaining := ledger.Budget
	// Full sizes reserve future writes as well as already retained bytes. This
	// conservative accounting survives restart and never double-books partials.
	for _, r := range ledger.Records {
		if r.Direction != "receive" || r.Terminal() {
			continue
		}
		if r.Descriptor.File.Size > remaining {
			return fmt.Errorf("resume storage budget exceeded; increase the budget or discard a retained transfer")
		}
		remaining -= r.Descriptor.File.Size
	}
	return nil
}

func (r *ReceiveCheckpoint) Progress() (int64, string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.offset, r.checkpoint.Prefix
}

func (r *ReceiveCheckpoint) WriteChunk(offset int64, data []byte, digest string) (err error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	s := r.store
	s.transferMu.Lock()
	defer s.transferMu.Unlock()
	s.LocalActionsMu.RLock()
	defer s.LocalActionsMu.RUnlock()
	record, err := s.receiveRecord(r.id)
	if err != nil {
		return err
	}
	if r.closed || r.failed || s.transferFaults[r.id] != nil {
		return fmt.Errorf("transfer session needs reopening")
	}
	sum := sha256.Sum256(data)
	if len(data) == 0 || len(data) > domain.TransferChunkSize || digest != hex.EncodeToString(sum[:]) || offset < 0 || offset > record.Descriptor.File.Size-int64(len(data)) {
		return fmt.Errorf("invalid transfer chunk")
	}
	end := offset + int64(len(data))
	if end <= r.offset {
		previous := make([]byte, len(data))
		if _, err = r.file.ReadAt(previous, offset); err != nil {
			return err
		}
		saved := sha256.Sum256(previous)
		if saved != sum {
			return fmt.Errorf("conflicting duplicate chunk")
		}
		return nil
	}
	if offset != r.offset {
		return fmt.Errorf("chunk is not the next contiguous range")
	}
	defer func() {
		if err != nil {
			r.failed = true
		}
	}()
	if err = s.transferFault("partial-write"); err != nil {
		return err
	}
	n, err := r.file.WriteAt(data, offset)
	r.job.consume(uint64(n))
	if err != nil {
		return err
	}
	if n != len(data) {
		return io.ErrShortWrite
	}
	if err = s.transferFault("partial-sync"); err == nil {
		err = r.file.Sync()
	}
	if err != nil {
		return err
	}
	r.hash.Write(data)
	c := r.checkpoint
	c.Offset = strconv.FormatInt(end, 10)
	c.Prefix = hex.EncodeToString(r.hash.Sum(nil))
	if err = s.writeTransferCheckpoint(r.id, r.path, c); err != nil {
		return err
	}
	r.checkpoint = c
	r.offset = end
	return nil
}

func (r *ReceiveCheckpoint) Close() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return nil
	}
	r.closed = true
	err := r.file.Close()
	jobErr := r.job.Close()
	if err != nil {
		return err
	}
	return jobErr
}
