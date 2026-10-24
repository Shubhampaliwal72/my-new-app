package messaging

func (t *Service) NextSequence(peerID string) uint64 {
	t.Store.View().SeqMu.Lock()
	defer t.Store.View().SeqMu.Unlock()
	if t.Store.View().SeqNums == nil {
		t.Store.View().SeqNums = make(map[string]uint64)
	}
	t.Store.View().SeqNums[peerID]++
	return t.Store.View().SeqNums[peerID]
}
