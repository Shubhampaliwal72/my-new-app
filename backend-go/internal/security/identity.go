// Package security owns device keys, explicit pairing and pinned TLS sessions.
package security

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"fmt"
	"math/big"
	"time"
)

const ControlProtocol = "lymora-control/1"

const DataProtocol = "lymora-data/4"
const PairProtocol = "lymora-pair/2"
const ProbeProtocol = "lymora-discovery/1"

type Identity struct {
	key         ed25519.PrivateKey
	certificate tls.Certificate
	ID          string
	Fingerprint string
}

func DeviceID(key ed25519.PublicKey) string {
	hash := sha256.Sum256(append([]byte("lymora-device-v1\x00"), key...))
	return "device-v1-" + hex.EncodeToString(hash[:])
}
func Fingerprint(key ed25519.PublicKey) string {
	hash := sha256.Sum256(key)
	return hex.EncodeToString(hash[:])
}
func NewIdentity(seed []byte) (*Identity, error) {
	if len(seed) != ed25519.SeedSize {
		return nil, fmt.Errorf("invalid device identity")
	}
	key := ed25519.NewKeyFromSeed(seed)
	public := key.Public().(ed25519.PublicKey)
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
	if err != nil {
		return nil, err
	}
	template := &x509.Certificate{SerialNumber: serial, NotBefore: time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC), NotAfter: time.Date(2120, 1, 1, 0, 0, 0, 0, time.UTC), KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth, x509.ExtKeyUsageServerAuth}}
	der, err := x509.CreateCertificate(rand.Reader, template, template, public, key)
	if err != nil {
		return nil, err
	}
	return &Identity{key: key, certificate: tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}, ID: DeviceID(public), Fingerprint: Fingerprint(public)}, nil
}

// Certificate chain/hostname/remote clock are not trust sources. TLS proves
// possession; our verifier below requires the pinned Ed25519 device key.
func certificateKey(state tls.ConnectionState) (ed25519.PublicKey, error) {
	if state.Version != tls.VersionTLS13 || len(state.PeerCertificates) != 1 {
		return nil, fmt.Errorf("TLS 1.3 device certificate required")
	}
	certificate := state.PeerCertificates[0]
	key, ok := certificate.PublicKey.(ed25519.PublicKey)
	if !ok || len(key) != ed25519.PublicKeySize {
		return nil, fmt.Errorf("Ed25519 device certificate required")
	}
	if err := certificate.CheckSignature(certificate.SignatureAlgorithm, certificate.RawTBSCertificate, certificate.Signature); err != nil {
		return nil, fmt.Errorf("invalid device certificate")
	}
	return key, nil
}
