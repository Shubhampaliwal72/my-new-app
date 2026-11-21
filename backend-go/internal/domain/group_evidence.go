package domain

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"reflect"
)

// The existing v1 signed membership encoding. Ownership-enabled definitions
// use a separate domain so older clients fail closed on their signatures.
func GroupSigningBytes(g Group) []byte {
	g = CopyGroup(g)
	g.Signature = ""
	if g.OwnershipVersion == 1 {
		for i := range g.OwnershipTransitions {
			g.OwnershipTransitions[i].AuthorizationSignature = ""
			g.OwnershipTransitions[i].AcceptanceSignature = ""
		}
		raw, _ := json.Marshal(g)
		return append([]byte("lymora-group-ownership-v1\x00"), raw...)
	}
	raw, _ := json.Marshal(g)
	return append([]byte("lymora-group-membership-v1\x00"), raw...)
}

func OwnershipTransitionSigningBytes(transition GroupOwnershipTransition) []byte {
	transition.AuthorizationSignature = ""
	transition.AcceptanceSignature = ""
	raw, _ := json.Marshal(transition)
	return append([]byte("lymora-group-ownership-transition-v1\x00"), raw...)
}

func OwnershipSnapshot(g Group) GroupOwnershipSnapshot {
	return GroupOwnershipSnapshot{Revision: g.Revision, ClosedAt: g.ClosedAt, SecurityVersion: g.SecurityVersion, OwnerDeviceID: g.OwnerDeviceID, OwnerPublicKey: g.OwnerPublicKey, ID: g.ID, Name: g.Name, OwnerID: g.OwnerID, CreatedAt: g.CreatedAt, Members: append([]GroupMember(nil), g.Members...)}
}

func ownershipDeviceID(encoded string) (string, ed25519.PublicKey, error) {
	key, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(key) != ed25519.PublicKeySize {
		return "", nil, fmt.Errorf("invalid ownership signing key")
	}
	hash := sha256.Sum256(append([]byte("lymora-device-v1\x00"), key...))
	return "device-v1-" + hex.EncodeToString(hash[:]), ed25519.PublicKey(key), nil
}

func verifyOwnershipTransition(transition GroupOwnershipTransition, requireAcceptance bool) error {
	if !ClearHex(transition.OperationID, 16) || transition.GroupID == "" || transition.Snapshot.ID != transition.GroupID || transition.Revision == 0 || transition.FromRevision+1 != transition.Revision || transition.Snapshot.Revision != transition.Revision || transition.Snapshot.SecurityVersion != 1 || transition.Snapshot.OwnerID != transition.SuccessorID || transition.Snapshot.OwnerDeviceID != transition.SuccessorDeviceID || transition.Snapshot.OwnerPublicKey != transition.SuccessorPublicKey {
		return fmt.Errorf("invalid ownership transition fields")
	}
	previousID, previousKey, err := ownershipDeviceID(transition.PreviousOwnerPublicKey)
	if err != nil || previousID != transition.PreviousOwnerDeviceID {
		return fmt.Errorf("invalid previous owner identity")
	}
	successorID, successorKey, err := ownershipDeviceID(transition.SuccessorPublicKey)
	if err != nil || successorID != transition.SuccessorDeviceID {
		return fmt.Errorf("invalid successor identity")
	}
	if transition.PreviousOwnerID == transition.SuccessorID || transition.PreviousOwnerDeviceID == transition.SuccessorDeviceID || len(transition.Snapshot.Members) == 0 || len(transition.Snapshot.Members) > MaxGroupMembers {
		return fmt.Errorf("invalid ownership transition membership")
	}
	previousMember, successorMember := false, false
	seen := make(map[string]bool)
	for _, member := range transition.Snapshot.Members {
		if member.ID == "" || member.DeviceID == "" || seen[member.ID] {
			return fmt.Errorf("invalid ownership snapshot members")
		}
		seen[member.ID] = true
		if member.ID == transition.PreviousOwnerID && member.DeviceID == transition.PreviousOwnerDeviceID {
			previousMember = true
		}
		if member.ID == transition.SuccessorID && member.DeviceID == transition.SuccessorDeviceID {
			successorMember = true
		}
	}
	if !previousMember || !successorMember {
		return fmt.Errorf("ownership transfer must retain the previous owner and select an existing member")
	}
	data := OwnershipTransitionSigningBytes(transition)
	authorization, err := base64.StdEncoding.DecodeString(transition.AuthorizationSignature)
	if err != nil || !ed25519.Verify(previousKey, data, authorization) {
		return fmt.Errorf("ownership authorization is invalid")
	}
	if requireAcceptance {
		acceptance, err := base64.StdEncoding.DecodeString(transition.AcceptanceSignature)
		if err != nil || !ed25519.Verify(successorKey, data, acceptance) {
			return fmt.Errorf("successor acceptance is invalid")
		}
	} else if transition.AcceptanceSignature != "" {
		return fmt.Errorf("ownership offer is already accepted")
	}
	return nil
}

func verifyOwnershipChain(g Group) error {
	if g.OwnershipVersion != 1 || len(g.OwnershipTransitions) == 0 || len(g.OwnershipTransitions) > 64 || g.OriginalOwnerID == "" || g.OriginalOwnerDeviceID == "" || g.OriginalOwnerPublicKey == "" {
		return fmt.Errorf("invalid ownership history")
	}
	currentOwnerID, currentDeviceID, currentKey := g.OriginalOwnerID, g.OriginalOwnerDeviceID, g.OriginalOwnerPublicKey
	var lastRevision uint64
	for _, transition := range g.OwnershipTransitions {
		if transition.GroupID != g.ID || transition.PreviousOwnerID != currentOwnerID || transition.PreviousOwnerDeviceID != currentDeviceID || transition.PreviousOwnerPublicKey != currentKey || transition.FromRevision < lastRevision {
			return fmt.Errorf("ownership history is discontinuous")
		}
		if err := verifyOwnershipTransition(transition, true); err != nil {
			return err
		}
		currentOwnerID, currentDeviceID, currentKey = transition.SuccessorID, transition.SuccessorDeviceID, transition.SuccessorPublicKey
		lastRevision = transition.Revision
	}
	if g.Revision < lastRevision || g.OwnerID != currentOwnerID || g.OwnerDeviceID != currentDeviceID || g.OwnerPublicKey != currentKey {
		return fmt.Errorf("current group owner does not match its transition history")
	}
	return nil
}

// VerifyOwnershipOffer validates an unsigned-by-successor transfer proposal
// against the exact group revision currently held by the receiver.
func VerifyOwnershipOffer(previous, proposed Group) error {
	if err := VerifyGroupEvidence(previous); err != nil {
		return err
	}
	if previous.ID != proposed.ID || previous.Revision == ^uint64(0) || proposed.Revision != previous.Revision+1 || proposed.SecurityVersion != 1 || proposed.OwnershipVersion != 1 || len(proposed.OwnershipTransitions) != len(previous.OwnershipTransitions)+1 {
		return fmt.Errorf("ownership offer does not follow the current group revision")
	}
	for i := range previous.OwnershipTransitions {
		if !reflect.DeepEqual(previous.OwnershipTransitions[i], proposed.OwnershipTransitions[i]) {
			return fmt.Errorf("ownership offer rewrites accepted history")
		}
	}
	transition := proposed.OwnershipTransitions[len(proposed.OwnershipTransitions)-1]
	if transition.PreviousOwnerID != previous.OwnerID || transition.PreviousOwnerDeviceID != previous.OwnerDeviceID || transition.PreviousOwnerPublicKey != previous.OwnerPublicKey || transition.FromRevision != previous.Revision || !reflect.DeepEqual(transition.Snapshot, OwnershipSnapshot(proposed)) {
		return fmt.Errorf("ownership offer is not bound to the current owner and definition")
	}
	if err := verifyOwnershipTransition(transition, false); err != nil {
		return err
	}
	if proposed.Signature != "" {
		return fmt.Errorf("ownership offer must be accepted by its successor")
	}
	return nil
}

// VerifyOwnershipUpdate verifies a later signed definition against the local
// owner and requires every transition since that owner to be present.
func VerifyOwnershipUpdate(previous, next Group) error {
	if err := VerifyGroupEvidence(previous); err != nil {
		return err
	}
	if err := VerifyGroupEvidence(next); err != nil {
		return err
	}
	if previous.ID != next.ID || next.Revision <= previous.Revision || len(next.OwnershipTransitions) <= len(previous.OwnershipTransitions) {
		return fmt.Errorf("ownership update is stale or incomplete")
	}
	for i := range previous.OwnershipTransitions {
		if !reflect.DeepEqual(previous.OwnershipTransitions[i], next.OwnershipTransitions[i]) {
			return fmt.Errorf("ownership update rewrites accepted history")
		}
	}
	first := next.OwnershipTransitions[len(previous.OwnershipTransitions)]
	if first.PreviousOwnerID != previous.OwnerID || first.PreviousOwnerDeviceID != previous.OwnerDeviceID || first.PreviousOwnerPublicKey != previous.OwnerPublicKey || first.FromRevision < previous.Revision {
		return fmt.Errorf("ownership update is not authorized by the saved owner")
	}
	return nil
}

func VerifyGroupEvidence(g Group) error {
	key, e := base64.StdEncoding.DecodeString(g.OwnerPublicKey)
	signature, _ := base64.StdEncoding.DecodeString(g.Signature)
	hash := sha256.Sum256(append([]byte("lymora-device-v1\x00"), key...))
	if e != nil || len(key) != ed25519.PublicKeySize || g.SecurityVersion != 1 || g.OwnerDeviceID != "device-v1-"+hex.EncodeToString(hash[:]) {
		return fmt.Errorf("group membership is not signed by its owner")
	}
	if g.OwnershipVersion == 0 {
		if len(g.OwnershipTransitions) != 0 || g.OriginalOwnerID != "" || g.OriginalOwnerDeviceID != "" || g.OriginalOwnerPublicKey != "" || !ed25519.Verify(key, GroupSigningBytes(g), signature) {
			return fmt.Errorf("group membership is not signed by its owner")
		}
		return nil
	}
	if g.OwnershipVersion != 1 {
		return fmt.Errorf("unsupported ownership evidence version")
	}
	if err := verifyOwnershipChain(g); err != nil {
		return fmt.Errorf("group ownership history is invalid: %w", err)
	}
	if !ed25519.Verify(key, GroupSigningBytes(g), signature) {
		return fmt.Errorf("group ownership definition signature is invalid")
	}
	return nil
}

func GroupEvidenceKey(g Group) string {
	raw, _ := json.Marshal(g)
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}
