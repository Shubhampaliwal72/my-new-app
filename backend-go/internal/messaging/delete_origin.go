package messaging

import "github.com/yourname/messenger-backend/internal/domain"

func directDeleteProvenance(m *domain.MessagePayload, author, recipient string) {
	m.DeleteProvenance = nil
	if m.FileAttachment == nil || m.FileAttachment.Validate() != nil || !domain.ValidEditOrigin(m.DeleteOrigin) || !domain.ClearDevice(author) || !domain.ClearDevice(recipient) || m.ID == "" || len(m.ID) > 200 || m.Timestamp <= 0 {
		return
	}
	m.DeleteProvenance = &domain.DeleteOriginal{Original: domain.EditOriginal{Scope: "direct", ID: m.ID, Nonce: m.DeleteOrigin.Nonce, Author: author, Recipient: recipient, Body: m.Body, Timestamp: m.Timestamp, Reply: m.ReplyToMessageID}, Attachment: *m.FileAttachment}
}
func groupDeleteProvenance(m *domain.GroupMessage, g domain.Group, author string) {
	m.DeleteProvenance = nil
	if m.FileAttachment == nil || m.FileAttachment.Validate() != nil || !domain.ValidEditOrigin(m.DeleteOrigin) || !domain.ClearDevice(author) || g.SecurityVersion != 1 || g.Revision < 1 {
		return
	}
	copy := domain.CopyGroup(g)
	m.DeleteProvenance = &domain.DeleteOriginal{Original: domain.EditOriginal{Scope: "group", ID: m.ID, Nonce: m.DeleteOrigin.Nonce, Author: author, Group: &copy, GroupEvidence: domain.GroupEvidenceKey(copy), Body: m.Body, Timestamp: m.Timestamp, Reply: m.ReplyToMessageID}, Attachment: *m.FileAttachment}
}
