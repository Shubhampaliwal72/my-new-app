package security

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"

	"github.com/yourname/messenger-backend/internal/domain"
)

func groupBytes(g domain.Group) []byte {
	g.Signature = ""
	data, _ := json.Marshal(g)
	return append([]byte("lymora-group-membership-v1\x00"), data...)
}

// Only the original owner can sign membership revisions. Existing pinned
// device identities are retained when members are offline.
func (m *Manager) SignGroup(g *domain.Group, self string) error {
	if g.OwnerID != self {
		return fmt.Errorf("only the original local group creator can secure this group")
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
func (m *Manager) ValidateGroup(g domain.Group) error {
	key, err := base64.StdEncoding.DecodeString(g.OwnerPublicKey)
	signature, _ := base64.StdEncoding.DecodeString(g.Signature)
	if err != nil || len(key) != ed25519.PublicKeySize || g.SecurityVersion != 1 || DeviceID(key) != g.OwnerDeviceID || !ed25519.Verify(key, groupBytes(g), signature) {
		return fmt.Errorf("group membership is not signed by its owner")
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
