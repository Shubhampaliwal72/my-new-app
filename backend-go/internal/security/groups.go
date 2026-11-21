package security

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"

	"github.com/yourname/messenger-backend/internal/domain"
)

func groupBytes(g domain.Group) []byte {
	return domain.GroupSigningBytes(g)
}

// Only the current owner can sign membership revisions. Existing pinned
// device identities are retained when members are offline.
func (m *Manager) SignGroup(g *domain.Group, self string) error {
	if g.OwnerID != self {
		return fmt.Errorf("only the current local group owner can secure this group")
	}
	for i := range g.Members {
		if g.Members[i].ID == self {
			g.Members[i].DeviceID = m.Identity.ID
			continue
		}
		if g.Members[i].DeviceID != "" {
			if !m.Trusted(g.Members[i].DeviceID) {
				return m.pairingRequired(g.Members[i].ID)
			}
			continue
		}
		id, err := m.DeviceFor(g.Members[i].ID)
		if err != nil {
			return fmt.Errorf("could not establish an encrypted connection with %s: %w", g.Members[i].DisplayName, err)
		}
		g.Members[i].DeviceID = id
	}
	g.SecurityVersion = 1
	g.OwnerDeviceID = m.Identity.ID
	g.OwnerPublicKey = base64.StdEncoding.EncodeToString(m.Identity.key.Public().(ed25519.PublicKey))
	g.Signature = base64.StdEncoding.EncodeToString(ed25519.Sign(m.Identity.key, groupBytes(*g)))
	return m.ValidateGroup(*g)
}

// CreateOwnershipOffer signs a precisely scoped handoff with the current
// owner's key. The successor must be an already paired group member.
func (m *Manager) CreateOwnershipOffer(current domain.Group, next domain.Group, successorID string) (domain.Group, error) {
	if err := m.ValidateGroup(current); err != nil {
		return domain.Group{}, err
	}
	if current.OwnerID == "" || current.OwnerDeviceID != m.Identity.ID || successorID == current.OwnerID || next.Revision != current.Revision+1 || next.ID != current.ID {
		return domain.Group{}, fmt.Errorf("invalid ownership transfer request")
	}
	var successor *domain.GroupMember
	for i := range next.Members {
		if next.Members[i].ID == successorID {
			successor = &next.Members[i]
			break
		}
	}
	if successor == nil || successor.DeviceID == "" {
		return domain.Group{}, fmt.Errorf("choose an existing paired group member as successor")
	}
	contact, ok := m.contact(successor.DeviceID)
	if !ok || contact.DeviceID != successor.DeviceID {
		return domain.Group{}, m.pairingRequired(successorID)
	}
	key, err := base64.StdEncoding.DecodeString(contact.PublicKey)
	if err != nil || len(key) != ed25519.PublicKeySize {
		return domain.Group{}, fmt.Errorf("successor's saved device key is unavailable")
	}
	next.SecurityVersion = 1
	next.OwnershipVersion = 1
	next.Signature = ""
	next.OwnerID = successor.ID
	next.OwnerDeviceID = successor.DeviceID
	next.OwnerPublicKey = contact.PublicKey
	if current.OwnershipVersion == 0 {
		next.OriginalOwnerID = current.OwnerID
		next.OriginalOwnerDeviceID = current.OwnerDeviceID
		next.OriginalOwnerPublicKey = current.OwnerPublicKey
	} else {
		next.OriginalOwnerID = current.OriginalOwnerID
		next.OriginalOwnerDeviceID = current.OriginalOwnerDeviceID
		next.OriginalOwnerPublicKey = current.OriginalOwnerPublicKey
	}
	operationID, err := domain.ClearID()
	if err != nil {
		return domain.Group{}, err
	}
	transition := domain.GroupOwnershipTransition{
		OperationID: operationID,
		GroupID:     current.ID, PreviousOwnerID: current.OwnerID, PreviousOwnerDeviceID: current.OwnerDeviceID,
		PreviousOwnerPublicKey: current.OwnerPublicKey, SuccessorID: successor.ID, SuccessorDeviceID: successor.DeviceID,
		SuccessorPublicKey: contact.PublicKey, FromRevision: current.Revision, Revision: next.Revision,
	}
	next.OwnershipTransitions = append(next.OwnershipTransitions, transition)
	transition.Snapshot = domain.OwnershipSnapshot(next)
	transition.AuthorizationSignature = base64.StdEncoding.EncodeToString(ed25519.Sign(m.Identity.key, domain.OwnershipTransitionSigningBytes(transition)))
	next.OwnershipTransitions[len(next.OwnershipTransitions)-1] = transition
	if err := domain.VerifyOwnershipOffer(current, next); err != nil {
		return domain.Group{}, err
	}
	return next, nil
}

// AcceptOwnershipOffer signs both the successor's explicit acceptance and
// the resulting group definition using the already paired device identity.
func (m *Manager) AcceptOwnershipOffer(current, proposed domain.Group, selfID string) (domain.Group, error) {
	if err := domain.VerifyOwnershipOffer(current, proposed); err != nil {
		return domain.Group{}, err
	}
	transition := proposed.OwnershipTransitions[len(proposed.OwnershipTransitions)-1]
	if transition.SuccessorDeviceID != m.Identity.ID || transition.SuccessorID != selfID {
		return domain.Group{}, fmt.Errorf("ownership offer is addressed to another device")
	}
	accepted := domain.CopyGroup(proposed)
	transition.AcceptanceSignature = base64.StdEncoding.EncodeToString(ed25519.Sign(m.Identity.key, domain.OwnershipTransitionSigningBytes(transition)))
	accepted.OwnershipTransitions[len(accepted.OwnershipTransitions)-1] = transition
	accepted.Signature = base64.StdEncoding.EncodeToString(ed25519.Sign(m.Identity.key, domain.GroupSigningBytes(accepted)))
	if err := m.ValidateGroup(accepted); err != nil {
		return domain.Group{}, err
	}
	return accepted, nil
}
func (m *Manager) ValidateGroup(g domain.Group) error {
	if err := domain.VerifyGroupEvidence(g); err != nil {
		return err
	}
	if g.OwnerDeviceID != m.Identity.ID && !m.Trusted(g.OwnerDeviceID) {
		return fmt.Errorf("the group owner's saved key is unavailable or blocked")
	}
	seen := make(map[string]bool)
	owner := false
	if len(g.Members) < 1 || len(g.Members) > domain.MaxGroupMembers {
		return fmt.Errorf("invalid secure group size")
	}
	for _, member := range g.Members {
		if member.DeviceID == "" || seen[member.DeviceID] || member.JoinedRevision > g.Revision {
			return fmt.Errorf("invalid group device identities")
		}
		seen[member.DeviceID] = true
		if member.ID == g.OwnerID {
			owner = member.DeviceID == g.OwnerDeviceID
		}
	}
	if !owner {
		return fmt.Errorf("group owner identity does not match membership")
	}
	return nil
}
func (m *Manager) GroupReady(g domain.Group) error {
	if g.ClosedAt > 0 {
		return fmt.Errorf("this group is closed")
	}
	if err := m.ValidateGroup(g); err != nil {
		return err
	}
	for _, member := range g.Members {
		if member.DeviceID != m.Identity.ID && !m.Trusted(member.DeviceID) {
			id, err := m.learnExpectedDevice(member.ID, member.DeviceID)
			if err != nil || id != member.DeviceID {
				return fmt.Errorf("could not verify the saved group member key for %s", member.DisplayName)
			}
		}
	}
	return nil
}
func (m *Manager) GroupBinding(g domain.Group) (string, error) {
	if err := m.GroupReady(g); err != nil {
		return "", err
	}
	// A schedule also binds the locally reviewed pairing generations, so old
	// schedules cannot silently resume after a peer is re-paired.
	data := groupBytes(g)
	for _, member := range g.Members {
		if member.DeviceID != m.Identity.ID {
			token, _ := m.ApprovalToken(member.DeviceID)
			data = append(data, []byte(token)...)
		}
	}
	hash := sha256.Sum256(data)
	return "group-v1-" + hex.EncodeToString(hash[:]), nil
}
func (m *Manager) GroupActor(g domain.Group, e domain.GroupEnvelope, actor string) error {
	if err := m.ValidateGroup(g); err != nil {
		return err
	}
	sender, recipient := false, false
	for _, member := range g.Members {
		if member.ID == e.ActorID {
			sender = member.DeviceID == actor
		}
		if member.ID == e.RecipientID {
			recipient = member.DeviceID == m.Identity.ID
		}
	}
	if !sender || !recipient {
		return fmt.Errorf("group actor or recipient is not authenticated")
	}
	return nil
}
