package storage

import (
	"os"
	"strings"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestAttachmentInventoryReportsReferencedCandidatesAndIncompleteEntriesReadOnly(t *testing.T) {
	s := resourceStore(t, domain.FileDiskReserve+1024*1024)
	keepID, candidateID := strings.Repeat("a", 32), strings.Repeat("b", 32)
	keep, err := s.SaveAttachment(domain.FileAttachment{ID: keepID, Name: "keep.txt", Size: 4}, strings.NewReader("keep"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.SaveAttachment(domain.FileAttachment{ID: candidateID, Name: "candidate.txt", Size: 7}, strings.NewReader("candidate")); err != nil {
		t.Fatal(err)
	}
	brokenID := strings.Repeat("c", 32)
	brokenPath, _ := s.attachmentPath(brokenID)
	if err = os.WriteFile(brokenPath, []byte("partial"), 0600); err != nil {
		t.Fatal(err)
	}

	if !s.InsertMemory("peer", &domain.MessagePayload{ID: "message", Type: "FILE", Status: "DELIVERED", FileAttachment: &keep}) {
		t.Fatal("could not create referenced message fixture")
	}

	before, err := os.ReadFile(brokenPath)
	if err != nil {
		t.Fatal(err)
	}
	inventory, err := s.AttachmentInventory()
	if err != nil {
		t.Fatal(err)
	}
	if inventory.Files != 2 || inventory.Bytes != 11 || inventory.ReferencedFiles != 1 || inventory.ReviewCandidates != 1 || inventory.ReviewCandidateBytes != 7 || inventory.UnreadableEntries != 1 {
		t.Fatalf("unexpected inventory: %+v", inventory)
	}
	if _, err = s.SaveAttachment(domain.FileAttachment{ID: strings.Repeat("d", 32), Name: "review.txt", Size: 3}, strings.NewReader("new")); err != nil {
		t.Fatal(err)
	}
	inventory, err = s.AttachmentInventory()
	if err != nil {
		t.Fatal(err)
	}
	if inventory.Files != 3 || inventory.ReviewCandidates != 2 || inventory.ReviewCandidateBytes != 10 || inventory.UnreadableEntries != 1 {
		t.Fatalf("candidate summary mismatch: %+v", inventory)
	}
	after, err := os.ReadFile(brokenPath)
	if err != nil || string(before) != string(after) {
		t.Fatalf("inventory changed incomplete file: %q %v", after, err)
	}
}

func TestAttachmentInventoryEmptyDirectory(t *testing.T) {
	s := resourceStore(t, domain.FileDiskReserve+1024*1024)
	got, err := s.AttachmentInventory()
	if err != nil {
		t.Fatal(err)
	}
	if got != (domain.AttachmentInventory{}) {
		t.Fatalf("expected empty inventory, got %+v", got)
	}
}
