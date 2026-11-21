package storage

import (
	"archive/zip"
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"strings"
)

func encodeBackupZip(manifest backupManifest, history []byte, attachments map[string][]byte) ([]byte, error) {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	manifestBytes, _ := json.Marshal(manifest)
	for name, data := range map[string][]byte{"manifest.json": manifestBytes, "history.json": history} {
		w, err := zw.Create(name)
		if err != nil {
			return nil, err
		}
		if _, err = w.Write(data); err != nil {
			return nil, err
		}
	}
	for id, data := range attachments {
		if !domain.ValidAttachmentID(id) {
			return nil, errors.New("invalid attachment id")
		}
		w, err := zw.Create("attachments/" + id)
		if err != nil {
			return nil, err
		}
		if _, err = w.Write(data); err != nil {
			return nil, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	if buf.Len() > maxBackupBytes {
		return nil, errors.New("backup exceeds maximum supported size")
	}
	return buf.Bytes(), nil
}
func encryptBackup(plain []byte, password string) ([]byte, error) {
	salt := make([]byte, 16)
	nonce := make([]byte, 12)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	key := pbkdf2SHA256([]byte(password), salt, backupKDFRounds, 32)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	header := append([]byte(backupMagic), byte((backupKDFRounds>>24)&0xff), byte((backupKDFRounds>>16)&0xff), byte((backupKDFRounds>>8)&0xff), byte(backupKDFRounds&0xff))
	header = append(header, salt...)
	header = append(header, nonce...)
	return aead.Seal(header, nonce, plain, header), nil
}
func decryptBackup(data []byte, password string) ([]byte, error) {
	const headerLen = len(backupMagic) + 4 + 16 + 12
	if len(data) < headerLen+16 || len(data) > maxBackupBytes || !bytes.HasPrefix(data, []byte(backupMagic)) {
		return nil, errors.New("backup is invalid or unsupported")
	}
	pos := len(backupMagic)
	rounds := int(data[pos])<<24 | int(data[pos+1])<<16 | int(data[pos+2])<<8 | int(data[pos+3])
	pos += 4
	if rounds != backupKDFRounds {
		return nil, errors.New("backup uses an unsupported encryption format")
	}
	salt := data[pos : pos+16]
	pos += 16
	nonce := data[pos : pos+12]
	pos += 12
	header := data[:pos]
	key := pbkdf2SHA256([]byte(password), salt, rounds, 32)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	plain, err := aead.Open(nil, nonce, data[pos:], header)
	if err != nil {
		return nil, errors.New("backup password is incorrect or archive authentication failed")
	}
	return plain, nil
}
func pbkdf2SHA256(password, salt []byte, iterations, keyLen int) []byte {
	result := make([]byte, 0, keyLen)
	for block := uint32(1); len(result) < keyLen; block++ {
		mac := hmac.New(sha256.New, password)
		_, _ = mac.Write(salt)
		_, _ = mac.Write([]byte{byte(block >> 24), byte(block >> 16), byte(block >> 8), byte(block)})
		u := mac.Sum(nil)
		t := append([]byte(nil), u...)
		for i := 1; i < iterations; i++ {
			mac = hmac.New(sha256.New, password)
			_, _ = mac.Write(u)
			u = mac.Sum(nil)
			for j := range t {
				t[j] ^= u[j]
			}
		}
		result = append(result, t...)
	}
	return result[:keyLen]
}
func decodeBackupZip(plain []byte) (backupContents, error) {
	var out backupContents
	zr, err := zip.NewReader(bytes.NewReader(plain), int64(len(plain)))
	if err != nil {
		return out, errors.New("backup archive is corrupted")
	}
	files := map[string][]byte{}
	total := int64(0)
	for _, f := range zr.File {
		if f.FileInfo().IsDir() || f.UncompressedSize64 > maxBackupBytes {
			return out, errors.New("backup contains an invalid file")
		}
		if _, ok := files[f.Name]; ok {
			return out, errors.New("backup contains duplicate archive paths")
		}
		if f.Name != "manifest.json" && f.Name != "history.json" && !strings.HasPrefix(f.Name, "attachments/") {
			return out, errors.New("backup contains an unsupported archive path")
		}
		total += int64(f.UncompressedSize64)
		if total > maxBackupBytes {
			return out, errors.New("backup expands beyond the supported size")
		}
		r, e := f.Open()
		if e != nil {
			return out, e
		}
		b, e := io.ReadAll(io.LimitReader(r, maxBackupBytes+1))
		ce := r.Close()
		if e != nil {
			return out, e
		}
		if ce != nil {
			return out, ce
		}
		files[f.Name] = b
	}
	if err = json.Unmarshal(files["manifest.json"], &out.Manifest); err != nil || out.Manifest.Format != 1 {
		return out, errors.New("backup manifest is invalid or incompatible")
	}
	out.History = files["history.json"]
	if len(out.History) == 0 || digestHex(out.History) != out.Manifest.HistorySHA256 {
		return out, errors.New("backup history integrity check failed")
	}
	out.Attachments = map[string][]byte{}
	for name, data := range files {
		if strings.HasPrefix(name, "attachments/") {
			id := strings.TrimPrefix(name, "attachments/")
			if !domain.ValidAttachmentID(id) {
				return out, errors.New("backup attachment path is invalid")
			}
			out.Attachments[id] = data
		}
	}
	return out, nil
}
func decodeSafeHistory(data []byte) (*historySnapshot, error) {
	var d historySnapshot
	if err := json.Unmarshal(data, &d); err != nil {
		return nil, errors.New("backup history cannot be decoded")
	}
	if d.SchemaVersion != historySchemaVersion {
		return nil, errors.New("backup schema is incompatible with this Lymora version")
	}
	if d.Clear != nil || d.Transfers != nil || d.SharedDeletes != nil || d.SharedEdits != nil || d.SharedReactions != nil || d.SharedPins != nil || len(d.Peers) > 0 {
		return nil, errors.New("backup contains excluded security or device state")
	}
	if len(d.LocalEdits) > 0 || len(d.DeletedMessages) > 0 || len(d.Scheduled) > 0 {
		return nil, errors.New("backup contains unsupported local or scheduled state")
	}
	for _, list := range d.Messages {
		for _, m := range list {
			if m == nil || m.GroupEnvelope != nil || m.DeleteProvenance != nil || m.DeleteOrigin != nil || m.EditProvenance != nil || m.EditOrigin != nil || m.WithdrawalKey != "" || m.HistoryInstance != "" || m.PairingID != "" || m.DeviceID != "" || m.TargetDeviceID != "" || m.SenderPeerID != "" || m.TargetPeerID != "" || m.TransferID != "" || m.TransferOccurrence != "" || m.ProtocolVersion != 0 || m.TypingCounter != 0 || m.DiagnosticID != "" {
				return nil, errors.New("backup contains excluded message security metadata")
			}
			if !domain.IsConversationMessage(m) || m.ID == "" || len(m.ID) > 256 || len(m.Body) > 1<<20 {
				return nil, errors.New("backup contains an invalid conversation message")
			}
			if m.FileAttachment != nil {
				if err := m.FileAttachment.Validate(); err != nil {
					return nil, errors.New("backup contains invalid attachment metadata")
				}
			}
		}
	}
	for _, g := range d.Groups {
		if !domain.ClearHex(g.Group.ID, 16) || len(g.Group.Name) > 80 {
			return nil, errors.New("backup contains invalid group metadata")
		}
		if g.Group.OwnerPublicKey != "" || g.Group.Signature != "" || g.Group.SecurityVersion != 0 || g.Group.Revision != 0 || g.Group.ClosedAt != 0 || g.Group.OwnerID != "" || len(g.Group.Members) > 0 || len(g.Outbox) > 0 || g.Group.OwnerDeviceID != "" || g.SelfID != "archived-history" || g.LeftAt != 0 || g.Hidden || g.PendingApproval {
			return nil, errors.New("backup contains excluded group security state")
		}
		for _, m := range g.Messages {
			if m.GroupID != g.Group.ID || m.ID == "" || len(m.ID) > 256 || len(m.Body) > 1<<20 {
				return nil, errors.New("backup contains invalid group history")
			}
			if m.DeleteProvenance != nil || m.DeleteOrigin != nil || m.EditProvenance != nil || m.EditOrigin != nil || m.WithdrawalKey != "" || len(m.Deliveries) > 0 {
				return nil, errors.New("backup contains excluded group-message security metadata")
			}
			if m.FileAttachment != nil {
				if err := m.FileAttachment.Validate(); err != nil {
					return nil, errors.New("backup contains invalid attachment metadata")
				}
			}
		}
	}
	for conversation, list := range d.Messages {
		seen := map[string]string{}
		clean := make([]*domain.MessagePayload, 0, len(list))
		for _, m := range list {
			fingerprint := messageFingerprint(m)
			if old, ok := seen[m.ID]; ok {
				if old != fingerprint {
					return nil, errors.New("backup contains conflicting duplicate message IDs")
				}
				continue
			}
			seen[m.ID] = fingerprint
			clean = append(clean, m)
		}
		d.Messages[conversation] = clean
	}
	for i := range d.Groups {
		seen := map[string]string{}
		clean := make([]domain.GroupMessage, 0, len(d.Groups[i].Messages))
		for _, m := range d.Groups[i].Messages {
			fingerprint := groupMessageFingerprint(m)
			if old, ok := seen[m.ID]; ok {
				if old != fingerprint {
					return nil, errors.New("backup contains conflicting duplicate group-message IDs")
				}
				continue
			}
			seen[m.ID] = fingerprint
			clean = append(clean, m)
		}
		d.Groups[i].Messages = clean
	}
	return &d, nil
}
func verifyBackupAttachments(m backupManifest, d *historySnapshot, files map[string][]byte) error {
	if len(m.Attachments) != len(files) {
		return errors.New("backup attachment manifest does not match its contents")
	}
	seen := map[string]bool{}
	for _, a := range m.Attachments {
		if !domain.ValidAttachmentID(a.ID) || seen[a.ID] {
			return errors.New("backup attachment manifest is invalid")
		}
		seen[a.ID] = true
		data, ok := files[a.ID]
		if !ok || int64(len(data)) != a.Size || digestHex(data) != a.SHA256 {
			return errors.New("backup attachment integrity check failed")
		}
		meta := attachmentMetadata(d, a.ID)
		if meta.ID == "" || meta.Size != a.Size || meta.SHA256 != a.SHA256 {
			return errors.New("backup history references incompatible attachment metadata")
		}
	}
	for _, id := range referencedAttachments(d) {
		if !seen[id] {
			return errors.New("backup history references a missing attachment")
		}
	}
	return nil
}
