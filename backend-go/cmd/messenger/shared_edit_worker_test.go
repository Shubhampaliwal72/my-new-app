package main

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"sync/atomic"
	"testing"
)

func TestSharedWorkerBoundsAndIndependentRecipientConfirmations(t *testing.T) {
	author := securityFixture(t)
	release := make(chan struct{})
	defer func() {
		select {
		case <-release:
		default:
			close(release)
		}
	}()
	var active, maximum atomic.Int32
	recipients := []*secureFixture{securityFixture(t), securityFixture(t), securityFixture(t), securityFixture(t)}
	counts := make([]*atomic.Int32, len(recipients))
	for i, receiver := range recipients {
		pairFixtures(t, author, receiver)
		handler := receiver.e.security.EditHandler
		local := &atomic.Int32{}
		counts[i] = local
		receiver.e.security.EditHandler = func(c domain.ClearContext, r domain.EditRequest) (domain.EditReply, error) {
			local.Add(1)
			defer local.Add(-1)
			n := active.Add(1)
			defer active.Add(-1)
			for {
				old := maximum.Load()
				if old >= n || maximum.CompareAndSwap(old, n) {
					break
				}
			}
			<-release
			return handler(c, r)
		}
	}
	for i, receiver := range recipients {
		for j := 0; j < 2; j++ {
			id := fmt.Sprintf("worker-%d-%d", i, j)
			peer := receiver.e.store.GetSelfPeer().ID
			awaitClearMessage(t, author, receiver, id, "original")
			if e := author.e.messages.SaveSharedEdit(domain.SharedEditSave{PeerID: peer, MessageID: id, ExpectedRevision: "0", Body: "author replacement"}); e != nil {
				t.Fatal(e)
			}
		}
	}
	secureWait(t, func() bool { return active.Load() == 4 })
	if maximum.Load() > 4 {
		t.Fatal("more than four edit sends")
	}
	for _, count := range counts {
		if count.Load() != 1 {
			t.Fatal("more than one send to a paired device")
		}
	}
	close(release)
	secureWait(t, func() bool { return len(author.e.store.PendingSharedEdits()) == 0 })
	for _, receiver := range recipients {
		views := author.e.store.LocalMessageHistory(receiver.e.store.GetSelfPeer().ID)
		for _, v := range views {
			if v.SharedEdit.State != "confirmed" || v.SharedEdit.Confirmed != 1 {
				t.Fatal("independent confirmations missing")
			}
		}
	}
}
