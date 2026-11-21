package domain

import "time"

const GroupOffer = "LYMORA_GROUP_V1"
const MaxGroupMembers = 32

type GroupMember struct {
	JoinedRevision uint64 `json:"joinedRevision,omitempty"`
	DeviceID       string `json:"deviceId,omitempty"`
	ID             string `json:"id"`
	DisplayName    string `json:"displayName"`
	Hostname       string `json:"hostname,omitempty"`
}
type Group struct {
	Revision               uint64                     `json:"revision,omitempty"`
	ClosedAt               int64                      `json:"closedAt,omitempty"`
	SecurityVersion        int                        `json:"securityVersion,omitempty"`
	OwnershipVersion       int                        `json:"ownershipVersion,omitempty"`
	OwnerDeviceID          string                     `json:"ownerDeviceId,omitempty"`
	OwnerPublicKey         string                     `json:"ownerPublicKey,omitempty"`
	OriginalOwnerID        string                     `json:"originalOwnerId,omitempty"`
	OriginalOwnerDeviceID  string                     `json:"originalOwnerDeviceId,omitempty"`
	OriginalOwnerPublicKey string                     `json:"originalOwnerPublicKey,omitempty"`
	OwnershipTransitions   []GroupOwnershipTransition `json:"ownershipTransitions,omitempty"`
	Signature              string                     `json:"signature,omitempty"`
	ID                     string                     `json:"id"`
	Name                   string                     `json:"name"`
	OwnerID                string                     `json:"ownerId"`
	CreatedAt              int64                      `json:"createdAt"`
	Members                []GroupMember              `json:"members"`
}

// GroupOwnershipSnapshot freezes the group state reviewed and jointly
// authorized at the ownership-transfer revision.
type GroupOwnershipSnapshot struct {
	Revision        uint64        `json:"revision"`
	ClosedAt        int64         `json:"closedAt,omitempty"`
	SecurityVersion int           `json:"securityVersion"`
	OwnerDeviceID   string        `json:"ownerDeviceId"`
	OwnerPublicKey  string        `json:"ownerPublicKey"`
	ID              string        `json:"id"`
	Name            string        `json:"name"`
	OwnerID         string        `json:"ownerId"`
	CreatedAt       int64         `json:"createdAt"`
	Members         []GroupMember `json:"members"`
}

// GroupOwnershipTransition requires both the current owner and the successor
// to authorize the exact group definition at the handoff revision.
type GroupOwnershipTransition struct {
	OperationID            string                 `json:"operationId"`
	GroupID                string                 `json:"groupId"`
	PreviousOwnerID        string                 `json:"previousOwnerId"`
	PreviousOwnerDeviceID  string                 `json:"previousOwnerDeviceId"`
	PreviousOwnerPublicKey string                 `json:"previousOwnerPublicKey"`
	SuccessorID            string                 `json:"successorId"`
	SuccessorDeviceID      string                 `json:"successorDeviceId"`
	SuccessorPublicKey     string                 `json:"successorPublicKey"`
	FromRevision           uint64                 `json:"fromRevision"`
	Revision               uint64                 `json:"revision"`
	Snapshot               GroupOwnershipSnapshot `json:"snapshot"`
	AuthorizationSignature string                 `json:"authorizationSignature,omitempty"`
	AcceptanceSignature    string                 `json:"acceptanceSignature,omitempty"`
}
type GroupMessage struct {
	DeleteOrigin     *EditOrigin       `json:"deleteOrigin,omitempty"`
	DeleteProvenance *DeleteOriginal   `json:"deleteProvenance,omitempty"`
	WithdrawalKey    string            `json:"withdrawalKey,omitempty"`
	EditOrigin       *EditOrigin       `json:"editOrigin,omitempty"`
	EditProvenance   *EditOriginal     `json:"editProvenance,omitempty"`
	FileAttachment   *FileAttachment   `json:"fileAttachment,omitempty"`
	ReplyToMessageID string            `json:"replyToMessageId,omitempty"`
	EditedAt         int64             `json:"editedAt,omitempty"`
	ID               string            `json:"id"`
	GroupID          string            `json:"groupId"`
	SenderID         string            `json:"senderId"`
	SenderName       string            `json:"senderName"`
	Body             string            `json:"body"`
	Timestamp        int64             `json:"timestamp"`
	Outgoing         bool              `json:"outgoing"`
	Read             bool              `json:"read"`
	Status           string            `json:"status"`
	Deliveries       map[string]string `json:"deliveries,omitempty"`
}
type GroupEnvelope struct {
	Revision    uint64        `json:"revision,omitempty"`
	GroupID     string        `json:"groupId"`
	ActorID     string        `json:"actorId"`
	RecipientID string        `json:"recipientId"`
	Kind        string        `json:"kind"`
	Definition  *Group        `json:"definition,omitempty"`
	Message     *GroupMessage `json:"message,omitempty"`
}
type PendingGroupTransfer struct {
	PreviousOwnerID string `json:"previousOwnerId"`
	SuccessorID     string `json:"successorId"`
	Revision        uint64 `json:"revision"`
}
type GroupRecord struct {
	InvitationIssuedAt      int64                      `json:"invitationIssuedAt,omitempty"`
	InvitationExpiresAt     int64                      `json:"invitationExpiresAt,omitempty"`
	PendingTransfer         *Group                     `json:"pendingTransfer,omitempty"`
	CanceledOwnershipOffers []string                   `json:"canceledOwnershipOffers,omitempty"`
	LeftAt                  int64                      `json:"leftAt,omitempty"`
	Hidden                  bool                       `json:"hidden,omitempty"`
	PendingApproval         bool                       `json:"pendingApproval,omitempty"`
	Group                   Group                      `json:"group"`
	SelfID                  string                     `json:"selfId"`
	Messages                []GroupMessage             `json:"messages"`
	Outbox                  map[string]*MessagePayload `json:"outbox"`
}
type GroupView struct {
	State                     string                `json:"state"`
	Updates                   map[string]string     `json:"updates"`
	PendingApproval           bool                  `json:"pendingApproval,omitempty"`
	InvitationExpiresAt       int64                 `json:"invitationExpiresAt,omitempty"`
	PendingTransfer           *PendingGroupTransfer `json:"pendingTransfer,omitempty"`
	TransferAcceptancePending bool                  `json:"transferAcceptancePending,omitempty"`
	Group
	SelfID      string            `json:"selfId"`
	Unread      int               `json:"unread"`
	Invitations map[string]string `json:"invitations"`
}

type ManageGroupRequest struct {
	Action      string   `json:"action"`
	Revision    uint64   `json:"revision"`
	Name        string   `json:"name,omitempty"`
	MemberID    string   `json:"memberId,omitempty"`
	Members     []string `json:"members,omitempty"`
	SuccessorID string   `json:"successorId,omitempty"`
}

type GroupManagementRepository interface {
	CommitGroupState(GroupRecord, []*MessagePayload) error
}

func GroupState(record GroupRecord) string {
	if record.Group.ClosedAt > 0 {
		return "closed"
	}
	if record.LeftAt > 0 {
		return "left"
	}
	if !GroupHasMember(record.Group, record.SelfID) {
		return "removed"
	}
	if record.PendingApproval {
		if InvitationExpired(record, time.Now().UnixMilli()) {
			return "expired"
		}
		return "invited"
	}
	return "active"
}

// InvitationExpired treats zero-expiry legacy records as non-expiring so an
// upgrade never silently invalidates an invitation that predates this field.
func InvitationExpired(record GroupRecord, now int64) bool {
	return record.PendingApproval && record.InvitationExpiresAt > 0 && now >= record.InvitationExpiresAt
}
func GroupHasMember(g Group, id string) bool {
	for _, member := range g.Members {
		if member.ID == id {
			return true
		}
	}
	return false
}
func DurableGroupControl(m *MessagePayload) bool {
	return m != nil && m.GroupEnvelope != nil && (m.GroupEnvelope.Kind == "update" || m.GroupEnvelope.Kind == "leave" || m.GroupEnvelope.Kind == "transfer-offer" || m.GroupEnvelope.Kind == "transfer-accept" || m.GroupEnvelope.Kind == "transfer-cancel" || m.GroupEnvelope.Kind == "transfer-decline")
}

type CreateGroupRequest struct {
	Name    string   `json:"name"`
	Members []string `json:"members"`
}
type GroupSendRequest struct {
	FileAttachment   *FileAttachment `json:"-"`
	ReplyToMessageID string          `json:"replyToMessageId,omitempty"`
	ID               string          `json:"id"`
	Body             string          `json:"body"`
}
type GroupRepository interface {
	ListGroupRecords() []GroupRecord
	GetGroupRecord(string) (GroupRecord, bool)
	PutGroupRecord(GroupRecord) bool
	InsertGroupMessage(string, GroupMessage, []*MessagePayload) bool
	GroupDelivery(string, string) (*MessagePayload, bool)
	UpdateGroupDelivery(*MessagePayload)
	QueueGroupEnvelopes(string, []*MessagePayload)
	PendingGroupEnvelopes() []*MessagePayload
	ReadGroup(string)
}
type GroupActions interface {
	CreateGroup(CreateGroupRequest) (GroupView, error)
	SendGroupMessage(string, GroupSendRequest) (GroupMessage, error)
	RetryGroupInvitations(string) error
}
type GroupReceiver interface {
	ReceiveGroupEnvelope(MessagePayload, string, string) error
}

func CopyGroup(g Group) Group {
	g.Members = append([]GroupMember(nil), g.Members...)
	transitions := make([]GroupOwnershipTransition, len(g.OwnershipTransitions))
	for i, transition := range g.OwnershipTransitions {
		transition.Snapshot.Members = append([]GroupMember(nil), transition.Snapshot.Members...)
		transitions[i] = transition
	}
	g.OwnershipTransitions = transitions
	return g
}
func CopyGroupMessage(m GroupMessage) GroupMessage {
	m.DeleteProvenance = CopyDeleteOriginal(m.DeleteProvenance)
	if m.DeleteOrigin != nil {
		o := *m.DeleteOrigin
		m.DeleteOrigin = &o
	}
	m.EditProvenance = CopyEditOriginal(m.EditProvenance)
	if m.EditOrigin != nil {
		o := *m.EditOrigin
		m.EditOrigin = &o
	}
	if m.FileAttachment != nil {
		file := *m.FileAttachment
		m.FileAttachment = &file
	}
	deliveries := make(map[string]string, len(m.Deliveries))
	for id, status := range m.Deliveries {
		deliveries[id] = status
	}
	m.Deliveries = deliveries
	return m
}
func CopyGroupPayload(m *MessagePayload) *MessagePayload {
	if m == nil {
		return nil
	}
	copy := *m
	if m.GroupEnvelope != nil {
		e := *m.GroupEnvelope
		if e.Definition != nil {
			g := CopyGroup(*e.Definition)
			e.Definition = &g
		}
		if e.Message != nil {
			message := CopyGroupMessage(*e.Message)
			e.Message = &message
		}
		copy.GroupEnvelope = &e
	}
	return &copy
}
func CopyGroupRecord(record GroupRecord) GroupRecord {
	record.Group = CopyGroup(record.Group)
	record.CanceledOwnershipOffers = append([]string(nil), record.CanceledOwnershipOffers...)
	if record.PendingTransfer != nil {
		transfer := CopyGroup(*record.PendingTransfer)
		record.PendingTransfer = &transfer
	}
	list := make([]GroupMessage, len(record.Messages))
	for i, message := range record.Messages {
		list[i] = CopyGroupMessage(message)
	}
	outbox := make(map[string]*MessagePayload, len(record.Outbox))
	for id, message := range record.Outbox {
		outbox[id] = CopyGroupPayload(message)
	}
	record.Messages, record.Outbox = list, outbox
	return record
}
func GroupSummary(record GroupRecord) GroupView {
	view := GroupView{State: GroupState(record), Updates: make(map[string]string), PendingApproval: record.PendingApproval, InvitationExpiresAt: record.InvitationExpiresAt, Group: CopyGroup(record.Group), SelfID: record.SelfID, Invitations: make(map[string]string)}
	if record.PendingTransfer != nil && len(record.PendingTransfer.OwnershipTransitions) > 0 {
		transition := record.PendingTransfer.OwnershipTransitions[len(record.PendingTransfer.OwnershipTransitions)-1]
		view.PendingTransfer = &PendingGroupTransfer{PreviousOwnerID: transition.PreviousOwnerID, SuccessorID: transition.SuccessorID, Revision: transition.Revision}
	}
	for _, envelope := range record.Outbox {
		if record.PendingTransfer != nil && envelope.GroupEnvelope != nil && envelope.GroupEnvelope.Kind == "transfer-accept" && envelope.GroupEnvelope.Revision == record.PendingTransfer.Revision && envelope.Status != "FAILED" {
			view.TransferAcceptancePending = true
			break
		}
	}
	for _, message := range record.Messages {
		if !message.Outgoing && !message.Read {
			view.Unread++
		}
	}
	for _, envelope := range record.Outbox {
		if envelope.GroupEnvelope != nil && envelope.GroupEnvelope.Kind == "invite" && envelope.GroupEnvelope.Revision == record.Group.Revision {
			view.Invitations[envelope.GroupEnvelope.RecipientID] = envelope.Status
		}
		if DurableGroupControl(envelope) {
			view.Updates[envelope.GroupEnvelope.RecipientID] = envelope.Status
		}
	}
	return view
}
