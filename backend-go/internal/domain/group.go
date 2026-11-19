package domain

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
	Revision        uint64        `json:"revision,omitempty"`
	ClosedAt        int64         `json:"closedAt,omitempty"`
	SecurityVersion int           `json:"securityVersion,omitempty"`
	OwnerDeviceID   string        `json:"ownerDeviceId,omitempty"`
	OwnerPublicKey  string        `json:"ownerPublicKey,omitempty"`
	Signature       string        `json:"signature,omitempty"`
	ID              string        `json:"id"`
	Name            string        `json:"name"`
	OwnerID         string        `json:"ownerId"`
	CreatedAt       int64         `json:"createdAt"`
	Members         []GroupMember `json:"members"`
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
type GroupRecord struct {
	LeftAt          int64                      `json:"leftAt,omitempty"`
	Hidden          bool                       `json:"hidden,omitempty"`
	PendingApproval bool                       `json:"pendingApproval,omitempty"`
	Group           Group                      `json:"group"`
	SelfID          string                     `json:"selfId"`
	Messages        []GroupMessage             `json:"messages"`
	Outbox          map[string]*MessagePayload `json:"outbox"`
}
type GroupView struct {
	State           string            `json:"state"`
	Updates         map[string]string `json:"updates"`
	PendingApproval bool              `json:"pendingApproval,omitempty"`
	Group
	SelfID      string            `json:"selfId"`
	Unread      int               `json:"unread"`
	Invitations map[string]string `json:"invitations"`
}

type ManageGroupRequest struct {
	Action   string   `json:"action"`
	Revision uint64   `json:"revision"`
	Name     string   `json:"name,omitempty"`
	MemberID string   `json:"memberId,omitempty"`
	Members  []string `json:"members,omitempty"`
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
		return "invited"
	}
	return "active"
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
	return m != nil && m.GroupEnvelope != nil && (m.GroupEnvelope.Kind == "update" || m.GroupEnvelope.Kind == "leave")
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

func CopyGroup(g Group) Group { g.Members = append([]GroupMember(nil), g.Members...); return g }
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
	view := GroupView{State: GroupState(record), Updates: make(map[string]string), PendingApproval: record.PendingApproval, Group: CopyGroup(record.Group), SelfID: record.SelfID, Invitations: make(map[string]string)}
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
