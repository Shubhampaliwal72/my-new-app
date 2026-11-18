package messaging

import "github.com/yourname/messenger-backend/internal/domain"

func directEditProvenance(m *domain.MessagePayload, author, recipient string) {
	m.EditProvenance = nil
	if domain.ValidEditOrigin(m.EditOrigin) && domain.ClearDevice(author) && domain.ClearDevice(recipient) && m.Type == "text" && m.FileAttachment == nil && m.Timestamp > 0 && m.ID != "" && len(m.ID) <= 200 && domain.ValidEditText(m.Body) {
		m.EditProvenance = &domain.EditOriginal{Scope: "direct", ID: m.ID, Nonce: m.EditOrigin.Nonce, Author: author, Recipient: recipient, Body: m.Body, Timestamp: m.Timestamp, Reply: m.ReplyToMessageID}
	}
}
func groupEditProvenance(m *domain.GroupMessage, g domain.Group, author string) {
	m.EditProvenance = nil
	if domain.ValidEditOrigin(m.EditOrigin) && domain.ClearDevice(author) && m.FileAttachment == nil && g.SecurityVersion == 1 && g.Revision > 0 {
		group := domain.CopyGroup(g)
		m.EditProvenance = &domain.EditOriginal{Scope: "group", ID: m.ID, Nonce: m.EditOrigin.Nonce, Author: author, Group: &group, GroupEvidence: domain.GroupEvidenceKey(group), Body: m.Body, Timestamp: m.Timestamp, Reply: m.ReplyToMessageID}
	}
}
