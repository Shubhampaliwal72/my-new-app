package storage

import (
	"bytes"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func resourceStore(t *testing.T, space uint64) *Store {
	t.Helper()
	s, err := New(t.TempDir(), Options{Debounce: time.Hour, FileSpace: func(string) (string, uint64, error) { return "volume", space, nil }})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { stopHistoryWriter(t, s) })
	return s
}
func TestFileJobAdmissionReservationAndRelease(t *testing.T) {
	s := resourceStore(t, domain.FileDiskReserve+1024*1024)
	var jobs []domain.FileJob
	for _, owner := range []string{"a", "b", "c", "d"} {
		j, err := s.BeginFileJob(owner)
		if err != nil {
			t.Fatal(err)
		}
		jobs = append(jobs, j)
	}
	if _, err := s.BeginFileJob("e"); err == nil {
		t.Fatal("global admission not bounded")
	}
	jobs[3].Close()
	jobs[3].Close()
	if _, err := s.BeginFileJob("a"); err == nil {
		t.Fatal("same authenticated sender admitted twice")
	}
	if err := jobs[0].Prepare(700 * 1024); err != nil {
		t.Fatal(err)
	}
	if err := jobs[1].Prepare(400 * 1024); err == nil {
		t.Fatal("concurrent future disk demand ignored")
	}
	jobs[0].Close()
	if err := jobs[2].Prepare(700 * 1024); err != nil {
		t.Fatal("reservation not released", err)
	}
	for _, j := range jobs {
		j.Close()
	}
	if s.fileBudget.active != 0 || s.fileBudget.reserved["volume"] != 0 {
		t.Fatal("job or disk reservation leaked")
	}
}
func TestConcurrentFileBudgetDoesNotOverbook(t *testing.T) {
	s := resourceStore(t, domain.FileDiskReserve+1024*1024)
	var jobs []domain.FileJob
	for i := 0; i < 4; i++ {
		job, err := s.BeginFileJob(string(rune('a' + i)))
		if err != nil {
			t.Fatal(err)
		}
		jobs = append(jobs, job)
	}
	var wg sync.WaitGroup
	var accepted atomic.Int32
	for _, job := range jobs {
		wg.Add(1)
		go func(j domain.FileJob) {
			defer wg.Done()
			if j.Prepare(400*1024) == nil {
				accepted.Add(1)
			}
		}(job)
	}
	wg.Wait()
	if accepted.Load() != 2 {
		t.Fatalf("over/underbooked budget: %d", accepted.Load())
	}
	for _, j := range jobs {
		j.Close()
	}
	if s.fileBudget.reserved["volume"] != 0 {
		t.Fatal("reservation leaked")
	}
}

func TestPerFileAttachmentPolicyPersistsAndBoundsKnownAndStreamingWrites(t *testing.T) {
	dir := t.TempDir()
	options := Options{Debounce: time.Hour, FileSpace: func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve + 1024*1024, nil }}
	s, err := New(dir, options)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SetAttachmentPolicy(4); err != nil {
		t.Fatal(err)
	}
	job, err := s.BeginFileJob("")
	if err != nil {
		t.Fatal(err)
	}
	if err := job.Prepare(5); err == nil {
		t.Fatal("known-size file above limit was admitted")
	} else {
		var resource domain.FileResourceError
		if !errors.As(err, &resource) || resource.Kind != "limit" {
			t.Fatalf("wrong refusal for known-size file: %v", err)
		}
	}
	if err := s.SetAttachmentPolicy(8); err == nil || s.AttachmentPolicy() != 4 {
		t.Fatal("policy changed during an active file job")
	}
	job.Close()

	unknown, err := s.BeginFileJob("")
	if err != nil {
		t.Fatal(err)
	}
	_, err = unknown.Writer(&bytes.Buffer{}).Write([]byte("12345"))
	var resource domain.FileResourceError
	if !errors.As(err, &resource) || resource.Kind != "limit" {
		unknown.Close()
		t.Fatalf("streaming write exceeded configured limit: %v", err)
	}
	unknown.Close()

	if _, err := s.SaveAttachment(domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "within.bin", Size: 4}, bytes.NewReader([]byte("1234"))); err != nil {
		t.Fatal("file at the limit was refused:", err)
	}
	if _, err := s.SaveAttachment(domain.FileAttachment{ID: strings.Repeat("b", 32), Name: "over.bin", Size: 5}, bytes.NewReader([]byte("12345"))); err == nil {
		t.Fatal("local upload above configured limit was admitted")
	}
	stopHistoryWriter(t, s)

	restarted, err := New(dir, options)
	if err != nil {
		t.Fatal(err)
	}
	defer stopHistoryWriter(t, restarted)
	if restarted.AttachmentPolicy() != 4 {
		t.Fatalf("policy did not persist across restart: %d", restarted.AttachmentPolicy())
	}
	if _, err := restarted.SaveAttachment(domain.FileAttachment{ID: strings.Repeat("c", 32), Name: "restart-over.bin", Size: 5}, bytes.NewReader([]byte("12345"))); err == nil {
		t.Fatal("restart failed to enforce saved per-file limit")
	}
}

func TestAggregateAttachmentLimitPersistsAndNeverRemovesExistingFiles(t *testing.T) {
	dir := t.TempDir()
	options := Options{Debounce: time.Hour, FileSpace: func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve + 1024*1024, nil }}
	s, err := New(dir, options)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.SetAttachmentLimits(0, 4); err != nil {
		t.Fatal(err)
	}
	firstID := strings.Repeat("a", 32)
	if _, err = s.SaveAttachment(domain.FileAttachment{ID: firstID, Name: "first.bin", Size: 4}, strings.NewReader("four")); err != nil {
		t.Fatal("exact quota rejected", err)
	}
	secondID := strings.Repeat("b", 32)
	if _, err = s.SaveAttachment(domain.FileAttachment{ID: secondID, Name: "second.bin", Size: 1}, strings.NewReader("x")); err == nil {
		t.Fatal("aggregate limit admitted an over-quota file")
	} else {
		var resource domain.FileResourceError
		if !errors.As(err, &resource) || resource.Kind != "quota" {
			t.Fatalf("wrong quota refusal: %v", err)
		}
	}
	if err = s.SetAttachmentLimits(0, 3); err != nil {
		t.Fatal("lowering below existing usage should remain allowed", err)
	}
	if _, file, openErr := s.OpenAttachment(firstID); openErr != nil {
		t.Fatal("existing attachment was removed", openErr)
	} else {
		file.Close()
	}
	stopHistoryWriter(t, s)
	restarted, err := New(dir, options)
	if err != nil {
		t.Fatal(err)
	}
	defer stopHistoryWriter(t, restarted)
	if perFile, total := restarted.AttachmentLimits(); perFile != 0 || total != 3 {
		t.Fatalf("limits failed to persist: %d %d", perFile, total)
	}
	if _, err = restarted.SaveAttachment(domain.FileAttachment{ID: secondID, Name: "second.bin", Size: 1}, strings.NewReader("x")); err == nil {
		t.Fatal("restart did not account existing bytes")
	}
	if err = restarted.SetAttachmentLimits(0, 0); err != nil {
		t.Fatal(err)
	}
	if _, err = restarted.SaveAttachment(domain.FileAttachment{ID: secondID, Name: "second.bin", Size: 1}, strings.NewReader("x")); err != nil {
		t.Fatal("unlimited policy did not allow a new attachment", err)
	}
}

func TestLegacyPerFilePolicyLoadsWithUnlimitedAggregateDefault(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "attachment-policy.json"), []byte(`{"version":1,"maxAttachmentBytes":8}`), 0600); err != nil {
		t.Fatal(err)
	}
	s, err := New(dir, Options{Debounce: time.Hour, FileSpace: func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve + 1024*1024, nil }})
	if err != nil {
		t.Fatal(err)
	}
	defer stopHistoryWriter(t, s)
	perFile, total := s.AttachmentLimits()
	if perFile != 8 || total != 0 {
		t.Fatalf("legacy v1 policy changed: %d %d", perFile, total)
	}
}

func TestConcurrentFileJobsCannotOverbookAggregateQuota(t *testing.T) {
	s := resourceStore(t, domain.FileDiskReserve+1024*1024)
	if err := s.SetAttachmentLimits(0, 10); err != nil {
		t.Fatal(err)
	}
	jobs := make([]domain.FileJob, 4)
	for i := range jobs {
		job, err := s.BeginFileJob("")
		if err != nil {
			t.Fatal(err)
		}
		jobs[i] = job
	}
	var wg sync.WaitGroup
	var accepted atomic.Int32
	for _, job := range jobs {
		wg.Add(1)
		go func(j domain.FileJob) {
			defer wg.Done()
			if j.Prepare(6) == nil {
				accepted.Add(1)
			}
		}(job)
	}
	wg.Wait()
	if accepted.Load() != 1 {
		t.Fatalf("aggregate quota over/underbooked concurrent reservations: %d", accepted.Load())
	}
	for _, job := range jobs {
		job.Close()
	}
	if s.fileBudget.quotaReserved != 0 {
		t.Fatal("aggregate quota reservation leaked after cancellation")
	}
}

func TestAggregateLimitFailsClosedWhenAttachmentUsageCannotBeMeasured(t *testing.T) {
	dir := t.TempDir()
	attachmentDir := filepath.Join(dir, "attachments")
	if err := os.MkdirAll(filepath.Join(attachmentDir, strings.Repeat("c", 32)), 0700); err != nil {
		t.Fatal(err)
	}
	s, err := New(dir, Options{Debounce: time.Hour, FileSpace: func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve + 1024*1024, nil }})
	if err != nil {
		t.Fatal(err)
	}
	defer stopHistoryWriter(t, s)
	if err = s.SetAttachmentLimits(0, 1024); err != nil {
		t.Fatal(err)
	}
	job, err := s.BeginFileJob("")
	if err != nil {
		t.Fatal(err)
	}
	err = job.Prepare(1)
	job.Close()
	var resource domain.FileResourceError
	if !errors.As(err, &resource) || resource.Kind != "quota" {
		t.Fatalf("uncertain usage did not fail closed: %v", err)
	}
}

func TestMalformedAttachmentPolicyFailsClosedAndPreservesBytes(t *testing.T) {
	dir := t.TempDir()
	filename := filepath.Join(dir, "attachment-policy.json")
	original := []byte(`{"version":99,"maxAttachmentBytes":1}`)
	if err := os.WriteFile(filename, original, 0600); err != nil {
		t.Fatal(err)
	}
	if store, err := New(dir, Options{Debounce: time.Hour}); err == nil || store != nil {
		if store != nil {
			stopHistoryWriter(t, store)
		}
		t.Fatal("unsupported attachment policy started the store")
	}
	after, err := os.ReadFile(filename)
	if err != nil || !bytes.Equal(after, original) {
		t.Fatalf("invalid policy bytes changed: %q (%v)", after, err)
	}
}
func TestFileSpaceFailureAndOwnedCleanup(t *testing.T) {
	s := resourceStore(t, domain.FileDiskReserve-1)
	if _, err := s.BeginFileJob(""); err == nil {
		t.Fatal("low disk admitted")
	}
	s.Options.FileSpace = func(string) (string, uint64, error) { return "", 0, errors.New("unavailable") }
	if _, err := s.BeginFileJob(""); err == nil {
		t.Fatal("unknown disk admitted")
	}
	s.Options.FileSpace = func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve + 65536, nil }
	lease, err := s.BeginFileJob("peer")
	if err != nil {
		t.Fatal(err)
	}
	j := lease.(*fileJob)
	file, err := j.TempFile()
	if err != nil {
		t.Fatal(err)
	}
	sentinel := filepath.Join(j.workspace, "unrelated-preserve")
	os.WriteFile(sentinel, []byte("keep"), 0600)
	if _, err = j.Writer(file).Write(make([]byte, 1024)); err != nil {
		t.Fatal(err)
	}
	if j.outstanding != 0 {
		t.Fatal("written bytes still counted as future demand")
	}
	if err = j.Prepare(1 << 62); err == nil {
		t.Fatal("overflow/huge reservation accepted")
	}
	j.Close()
	if _, err = os.Stat(file.Name()); !os.IsNotExist(err) {
		t.Fatal("own temporary file retained", err)
	}
	if data, err := os.ReadFile(sentinel); err != nil || string(data) != "keep" {
		t.Fatal("unrelated file removed")
	}
	if _, err = j.TempFile(); err == nil {
		t.Fatal("closed job created a file")
	}
}
func TestAttachmentFailureCleanupAndNoOverwrite(t *testing.T) {
	s := resourceStore(t, domain.FileDiskReserve+8*1024*1024)
	meta := domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "keep.txt", Size: 4}
	saved, err := s.SaveAttachment(meta, strings.NewReader("keep"))
	if err != nil {
		t.Fatal(err)
	}
	filePath, _ := s.attachmentPath(meta.ID)
	before, _ := os.ReadFile(filePath + ".json")
	if _, err = s.SaveAttachment(meta, strings.NewReader("evil")); err == nil {
		t.Fatal("existing attachment overwritten")
	}
	if data, _ := os.ReadFile(filePath); string(data) != "keep" {
		t.Fatal("existing file changed")
	}
	if data, _ := os.ReadFile(filePath + ".json"); !bytes.Equal(data, before) {
		t.Fatal("existing metadata changed")
	}
	for _, fault := range []string{"read", "write", "publish"} {
		t.Run(fault, func(t *testing.T) {
			bad := saved
			bad.ID = strings.Repeat("b", 32)
			bad.SHA256 = ""
			s.Options.FileIOFault = func(stage string) error {
				if stage == fault {
					return errors.New("injected " + fault)
				}
				return nil
			}
			var source io.Reader = strings.NewReader("keep")
			if fault == "read" {
				source = strings.NewReader("k")
			}
			if _, err := s.SaveAttachment(bad, source); err == nil {
				t.Fatal("failed transfer accepted")
			}
			dir := filepath.Join(filepath.Dir(s.DataFile), "attachments")
			entries, _ := os.ReadDir(dir)
			for _, entry := range entries {
				if strings.HasPrefix(entry.Name(), ".incoming-") {
					t.Fatal("own incomplete file leaked")
				}
			}
			if s.fileBudget.active != 0 || s.fileBudget.reserved["volume"] != 0 {
				t.Fatal("failed transfer leaked quota")
			}
		})
	}
	s.Options.FileIOFault = nil
	// An incomplete/invalid pre-existing publication is evidence, not permission to replace it.
	partial := strings.Repeat("c", 32)
	path, _ := s.attachmentPath(partial)
	os.WriteFile(path, []byte("original"), 0600)
	meta.ID = partial
	if _, err = s.SaveAttachment(meta, strings.NewReader("keep")); err == nil {
		t.Fatal("ambiguous file silently replaced")
	}
	if data, _ := os.ReadFile(path); string(data) != "original" {
		t.Fatal("partial original lost")
	}
}
func TestRestartPreservesOrphansAndStartsFreshAdmission(t *testing.T) {
	dir := t.TempDir()
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	job, err := s.BeginFileJob("peer")
	if err != nil {
		t.Fatal(err)
	}
	file, err := job.TempFile()
	if err != nil {
		t.Fatal(err)
	}
	file.WriteString("interrupted bytes")
	file.Close()
	stopHistoryWriter(t, s) // Simulate a retained workspace after a process interruption.
	next, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopHistoryWriter(t, next)
	lease, err := next.BeginFileJob("peer")
	if err != nil {
		t.Fatal(err)
	}
	defer lease.Close()
	if data, err := os.ReadFile(file.Name()); err != nil || string(data) != "interrupted bytes" {
		t.Fatal("restart deleted ambiguous retained data")
	}
	job.Close()
}
func TestNativeAvailableSpaceUsesOwnedDirectory(t *testing.T) {
	key, _, err := nativeFileSpace(t.TempDir())
	if err != nil || key == "" {
		t.Fatalf("native volume/free-space query failed: %q %v", key, err)
	}
}

type resourceWriterFunc func([]byte) (int, error)

func (f resourceWriterFunc) Write(p []byte) (int, error) { return f(p) }

func TestUnknownSizeDiskGrowthAndLargeReservations(t *testing.T) {
	s := resourceStore(t, domain.FileDiskReserve+8192)
	available := domain.FileDiskReserve + 8192
	s.Options.FileSpace = func(string) (string, uint64, error) { return "volume", available, nil }
	job, err := s.BeginFileJob("")
	if err != nil {
		t.Fatal(err)
	}
	file, err := job.TempFile()
	if err != nil {
		t.Fatal(err)
	}
	writer := job.Writer(resourceWriterFunc(func(p []byte) (int, error) { n, err := file.Write(p); available -= uint64(n); return n, err }))
	if _, err = writer.Write(make([]byte, 8192)); err != nil {
		t.Fatal(err)
	}
	if _, err = writer.Write([]byte{1}); err == nil {
		t.Fatal("growing archive crossed the disk reserve")
	}
	stat, _ := file.Stat()
	if stat.Size() != 8192 {
		t.Fatal("rejected bytes reached the temporary file")
	}
	job.Close()
	s.Options.FileSpace = func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve + 16*1024*1024*1024, nil }
	job, err = s.BeginFileJob("")
	if err != nil {
		t.Fatal(err)
	}
	defer job.Close()
	if err = job.Prepare(8 * 1024 * 1024 * 1024); err != nil {
		t.Fatal("large file incorrectly capped", err)
	}
}
