package domain

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
)

// The existing v1 signed membership encoding. Policy (current pairing and
// allowed owners) remains in security.Manager; this verifies retained evidence.
func GroupSigningBytes(g Group) []byte {
	g.Signature = ""
	raw, _ := json.Marshal(g)
	return append([]byte("lymora-group-membership-v1\x00"), raw...)
}
func VerifyGroupEvidence(g Group) error {
	key, e := base64.StdEncoding.DecodeString(g.OwnerPublicKey)
	signature, _ := base64.StdEncoding.DecodeString(g.Signature)
	hash := sha256.Sum256(append([]byte("lymora-device-v1\x00"), key...))
	if e != nil || len(key) != ed25519.PublicKeySize || g.SecurityVersion != 1 || g.OwnerDeviceID != "device-v1-"+hex.EncodeToString(hash[:]) || !ed25519.Verify(key, GroupSigningBytes(g), signature) {
		return fmt.Errorf("group membership is not signed by its owner")
	}
	return nil
}

func GroupEvidenceKey(g Group) string {
	raw, _ := json.Marshal(g)
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}
