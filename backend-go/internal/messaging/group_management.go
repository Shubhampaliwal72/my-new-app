package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"reflect"
	"sort"
	"strconv"
)

func (t *Service) commitGroupState(g domain.GroupRecord, controls []*domain.MessagePayload) error {
	repository, ok := t.Groups.(domain.GroupManagementRepository)
	if !ok {
		return fmt.Errorf("group management storage unavailable")
	}
	if err := repository.CommitGroupState(g, controls); err != nil {
		return err
	}
	t.enqueueGroup(controls)
	t.groupChanged(g.Group.ID)
	return nil
}

func (t *Service) groupControl(g domain.GroupRecord, member domain.GroupMember, kind string) (*domain.MessagePayload, error) {
	wire, err := t.groupEnvelope(g, member, "invite", nil)
	if err != nil {
		return nil, err
	}
	wire.ID = g.Group.ID + ":" + kind + ":" + strconv.FormatUint(g.Group.Revision, 10) + ":" + member.ID
	wire.GroupEnvelope.Kind = kind
	if kind == "leave" {
		wire.GroupEnvelope.Definition = nil
	}
	return wire, nil
}

func transferControlID(groupID, kind string, revision uint64, peerID string) string {
	return groupID + ":" + kind + ":" + strconv.FormatUint(revision, 10) + ":" + peerID
}

func (t *Service) ownershipControl(g domain.GroupRecord, member domain.GroupMember, kind string, definition *domain.Group, revision uint64) (*domain.MessagePayload, error) {
	wire, err := t.groupEnvelope(g, member, "invite", nil)
	if err != nil {
		return nil, err
	}
	wire.ID = transferControlID(g.Group.ID, kind, revision, member.ID)
	wire.GroupEnvelope.Kind = kind
	wire.GroupEnvelope.Revision = revision
	if definition != nil {
		copy := domain.CopyGroup(*definition)
		wire.GroupEnvelope.Definition = &copy
		if len(copy.OwnershipTransitions) > 0 {
			wire.ID += ":" + copy.OwnershipTransitions[len(copy.OwnershipTransitions)-1].OperationID
		}
	}
	return wire, nil
}

func sameOwnershipOffer(offer, accepted domain.Group) bool {
	if len(offer.OwnershipTransitions) == 0 || len(accepted.OwnershipTransitions) == 0 {
		return false
	}
	left, right := offer.OwnershipTransitions[len(offer.OwnershipTransitions)-1], accepted.OwnershipTransitions[len(accepted.OwnershipTransitions)-1]
	left.AcceptanceSignature, right.AcceptanceSignature = "", ""
	leftGroup, rightGroup := domain.CopyGroup(offer), domain.CopyGroup(accepted)
	leftGroup.Signature, rightGroup.Signature = "", ""
	leftGroup.OwnershipTransitions[len(leftGroup.OwnershipTransitions)-1] = left
	rightGroup.OwnershipTransitions[len(rightGroup.OwnershipTransitions)-1] = right
	return reflect.DeepEqual(leftGroup, rightGroup)
}

// An owner serializes revisions, while every device authenticates the owner
// over the existing pinned TLS connection and verifies the signed definition.
func (t *Service) reviseGroup(g domain.GroupRecord, next domain.Group) error {
	if g.Group.Revision == ^uint64(0) {
		return fmt.Errorf("group revision limit reached")
	}
	next.Revision = g.Group.Revision + 1
	if err := t.Security.SignGroup(&next, g.SelfID); err != nil {
		return err
	}
	if err := validateGroupDefinition(next); err != nil {
		return err
	}
	targets := make(map[string]domain.GroupMember)
	for _, member := range g.Group.Members {
		targets[member.ID] = member
	}
	for _, member := range next.Members {
		targets[member.ID] = member
	}
	// Keep unacknowledged removals in later fanout too; an offline removed
	// device must not lose its removal notice when another edit supersedes it.
	for _, wire := range g.Outbox {
		if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "update" && wire.Status != "DELIVERED" {
			id := wire.GroupEnvelope.RecipientID
			if _, found := targets[id]; !found {
				targets[id] = domain.GroupMember{ID: id, DeviceID: wire.TargetDeviceID}
			}
		}
	}
	old := g.Group
	g.Group = next
	ids := make([]string, 0, len(targets))
	for id := range targets {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	var controls []*domain.MessagePayload
	for _, id := range ids {
		if id == g.SelfID {
			continue
		}
		kind := "update"
		if !domain.GroupHasMember(old, id) {
			kind = "invite"
		}
		if !domain.GroupHasMember(next, id) {
			kind = "update"
		}
		for _, wire := range g.Outbox {
			if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "invite" && wire.GroupEnvelope.RecipientID == id && wire.Status != "DELIVERED" && domain.GroupHasMember(next, id) {
				kind = "invite"
			}
		}
		wire, err := t.groupControl(g, targets[id], kind)
		if err != nil {
			return err
		}
		controls = append(controls, wire)
	}
	return t.commitGroupState(g, controls)
}

func ownershipOfferCanceled(record domain.GroupRecord, operationID string) bool {
	for _, canceled := range record.CanceledOwnershipOffers {
		if canceled == operationID {
			return true
		}
	}
	return false
}

func recordCanceledOwnershipOffer(record *domain.GroupRecord, operationID string) error {
	if ownershipOfferCanceled(*record, operationID) {
		return nil
	}
	if len(record.CanceledOwnershipOffers) >= 4096 {
		return fmt.Errorf("ownership cancellation history is full; refusing to discard replay protection")
	}
	record.CanceledOwnershipOffers = append(record.CanceledOwnershipOffers, operationID)
	return nil
}

func sameGroupOwner(a, b domain.Group) bool {
	return a.ID == b.ID && a.OwnerID == b.OwnerID && a.OwnerDeviceID == b.OwnerDeviceID && a.OwnerPublicKey == b.OwnerPublicKey && a.CreatedAt == b.CreatedAt
}

func ownershipHistoryContinues(previous, next domain.Group) bool {
	if previous.OwnershipVersion != next.OwnershipVersion || previous.OriginalOwnerID != next.OriginalOwnerID || previous.OriginalOwnerDeviceID != next.OriginalOwnerDeviceID || previous.OriginalOwnerPublicKey != next.OriginalOwnerPublicKey || len(next.OwnershipTransitions) < len(previous.OwnershipTransitions) {
		return false
	}
	for i := range previous.OwnershipTransitions {
		if !reflect.DeepEqual(previous.OwnershipTransitions[i], next.OwnershipTransitions[i]) {
			return false
		}
	}
	return true
}

func knownGroupAuthority(group domain.Group, actorID, deviceID string) bool {
	if group.OwnerID == actorID && group.OwnerDeviceID == deviceID {
		return true
	}
	for _, transition := range group.OwnershipTransitions {
		if transition.PreviousOwnerID == actorID && transition.PreviousOwnerDeviceID == deviceID || transition.SuccessorID == actorID && transition.SuccessorDeviceID == deviceID {
			return true
		}
	}
	return false
}
