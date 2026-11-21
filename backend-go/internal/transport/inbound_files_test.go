package transport

import (
	"bufio"
	"errors"
	"io"
	"net"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
)

func TestInboundTransferProgressFilteringAndCancellation(t *testing.T) {
	service := NewTestTransportService()
	local, remote := net.Pipe()
	defer remote.Close()
	message := domain.MessagePayload{ID: "message-1", DisplayName: "Studio PC", FileAttachment: &domain.FileAttachment{Name: "notes.txt", Size: 5}}
	active, err := service.registerInboundFile(local, message, "peer:1")
	if err != nil {
		t.Fatal(err)
	}
	reader := inboundProgressReader{reader: bytesReader("abc"), active: active}
	buf := make([]byte, 2)
	if n, err := reader.Read(buf); err != nil || n != 2 {
		t.Fatalf("read = %d, %v", n, err)
	}
	rows := service.InboundFileTransfers("peer:1")
	if len(rows) != 1 || rows[0].ReceivedBytes != 2 || rows[0].TotalBytes != 5 || rows[0].SenderName != "Studio PC" || rows[0].FileName != "notes.txt" {
		t.Fatalf("unexpected progress snapshot: %+v", rows)
	}
	if got := service.InboundFileTransfers("other"); len(got) != 0 {
		t.Fatalf("transfer leaked to another conversation: %+v", got)
	}
	if service.CancelInboundFileTransfer(active.transfer.ID, "other") {
		t.Fatal("cross-conversation cancellation succeeded")
	}
	if !service.CancelInboundFileTransfer(active.transfer.ID, "peer:1") {
		t.Fatal("active transfer was not cancelled")
	}
	if n, err := reader.Read(buf); n != 0 || err == nil {
		t.Fatalf("cancelled stream read = %d, %v", n, err)
	}
	if _, err := remote.Write([]byte("x")); err == nil {
		t.Fatal("cancel did not close the receive socket")
	}
	service.unregisterInboundFile(active)
	if got := service.InboundFileTransfers("peer:1"); len(got) != 0 {
		t.Fatalf("completed transfer remained registered: %+v", got)
	}
}

func TestCompletedInboundTransferCannotBeReportedCancelled(t *testing.T) {
	service := NewTestTransportService()
	local, remote := net.Pipe()
	defer local.Close()
	defer remote.Close()
	active, err := service.registerInboundFile(local, domain.MessagePayload{ID: "m", FileAttachment: &domain.FileAttachment{Size: 1}}, "peer")
	if err != nil {
		t.Fatal(err)
	}
	active.mu.Lock()
	active.received = 1
	active.mu.Unlock()
	if service.CancelInboundFileTransfer(active.transfer.ID, "peer") {
		t.Fatal("completed byte stream was reported as cancelled")
	}
}

func TestCancellingIncomingStreamAbortsStorageBeforeMessagePublication(t *testing.T) {
	local, remote := net.Pipe()
	defer remote.Close()
	store := &inboundFixtureStore{}
	service := NewTestTransportService()
	service.Store, service.Files, service.Receiver = store, inboundFixtureFiles{}, store
	message := domain.MessagePayload{ID: "message-2", Type: "PROBE", ProtocolVersion: protocol.Version, Body: domain.FileOffer, DisplayName: "Studio PC", FileAttachment: &domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "large.bin", Size: 8, Type: "application/octet-stream", SHA256: strings.Repeat("b", 64)}}
	reader := bufio.NewReader(local)
	done := make(chan error, 1)
	go func() { done <- service.receiveAttachment(local, reader, message, "192.0.2.2", &domain.Peer{}, nil) }()
	if frame, err := protocol.ReadFrame(bufio.NewReader(remote)); err != nil || protocol.ValidateACK(frame, message.ID, "READY") != nil {
		t.Fatalf("READY = %q, %v", frame, err)
	}
	if _, err := remote.Write([]byte("part")); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(time.Second)
	var transfer domain.InboundFileTransfer
	for time.Now().Before(deadline) {
		rows := service.InboundFileTransfers("192.0.2.2:0")
		if len(rows) > 0 && rows[0].ReceivedBytes > 0 {
			transfer = rows[0]
			break
		}
		time.Sleep(time.Millisecond)
	}
	if transfer.ID == "" {
		t.Fatal("incoming transfer did not expose byte progress")
	}
	if !service.CancelInboundFileTransfer(transfer.ID, transfer.ConversationID) {
		t.Fatal("active receive was not cancelled")
	}
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("cancelled receive reported success")
		}
	case <-time.After(time.Second):
		t.Fatal("cancel did not unblock the receiver")
	}
	if store.stored != 0 {
		t.Fatalf("cancelled file published as a message: %d", store.stored)
	}
	if !store.jobClosed {
		t.Fatal("file-job cleanup did not run")
	}
}

func TestInboundPerFileLimitRefusesBeforeReady(t *testing.T) {
	local, remote := net.Pipe()
	defer local.Close()
	defer remote.Close()
	store := &inboundFixtureStore{prepareErr: domain.FileResourceError{Kind: "limit", Reason: "file exceeds configured test limit"}}
	service := NewTestTransportService()
	service.Store, service.Files = store, inboundFixtureFiles{}
	message := domain.MessagePayload{ID: "limited", Type: "PROBE", ProtocolVersion: protocol.Version, Body: domain.FileOffer, FileAttachment: &domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "large.bin", Size: 8, Type: "application/octet-stream", SHA256: strings.Repeat("b", 64)}}
	if err := service.receiveAttachment(local, bufio.NewReader(local), message, "192.0.2.2", &domain.Peer{}, nil); err == nil {
		t.Fatal("over-limit incoming file was accepted")
	}
	_ = remote.SetReadDeadline(time.Now().Add(20 * time.Millisecond))
	if frame, err := protocol.ReadFrame(bufio.NewReader(remote)); err == nil {
		t.Fatalf("receiver sent a protocol response before rejecting the file: %q", frame)
	}
	if !store.jobClosed || store.stored != 0 {
		t.Fatalf("refused receive did not clean up before publication: %+v", store)
	}
}

type inboundFixtureStore struct {
	jobClosed  bool
	stored     int
	prepareErr error
}

func (*inboundFixtureStore) View() *domain.State       { return &domain.State{} }
func (*inboundFixtureStore) GetSelfPeer() *domain.Peer { return &domain.Peer{} }
func (s *inboundFixtureStore) BeginFileJob(string) (domain.FileJob, error) {
	return &inboundFixtureJob{store: s, prepareErr: s.prepareErr}, nil
}
func (s *inboundFixtureStore) MarkSeen(string) bool { return true }
func (*inboundFixtureStore) ReceiveMessage(domain.MessagePayload, string, *domain.Peer, *diagnostics.Trace) {
}
func (s *inboundFixtureStore) StoreIncoming(m domain.MessagePayload, _ string, _ *domain.Peer, _ *diagnostics.Trace) (domain.MessagePayload, bool) {
	s.stored++
	return m, true
}
func (*inboundFixtureStore) PublishIncoming(domain.MessagePayload) {}

type inboundFixtureJob struct {
	store      *inboundFixtureStore
	prepareErr error
}

func (j *inboundFixtureJob) Prepare(int64) error        { return j.prepareErr }
func (*inboundFixtureJob) Reader(r io.Reader) io.Reader { return r }
func (*inboundFixtureJob) Writer(w io.Writer) io.Writer { return w }
func (*inboundFixtureJob) TempFile() (*os.File, error)  { return nil, errors.New("not used") }
func (j *inboundFixtureJob) Close() error {
	if j.store != nil {
		j.store.jobClosed = true
	}
	return nil
}

type inboundFixtureFiles struct{}

func (inboundFixtureFiles) SaveAttachment(meta domain.FileAttachment, reader io.Reader) (domain.FileAttachment, error) {
	_, err := io.ReadAll(reader)
	if err != nil {
		return domain.FileAttachment{}, err
	}
	return meta, nil
}
func (inboundFixtureFiles) OpenAttachment(string) (domain.FileAttachment, io.ReadCloser, error) {
	return domain.FileAttachment{}, nil, errors.New("not used")
}

// NewTestTransportService keeps this package-level test independent from
// application profiles and real network listeners.
func NewTestTransportService() *Service {
	return &Service{inboundFiles: make(map[string]*activeInboundFile)}
}

type testByteReader string

func (r *testByteReader) Read(p []byte) (int, error) {
	if len(*r) == 0 {
		return 0, io.EOF
	}
	n := copy(p, string(*r))
	*r = (*r)[n:]
	return n, nil
}
func bytesReader(value string) *testByteReader { r := testByteReader(value); return &r }
