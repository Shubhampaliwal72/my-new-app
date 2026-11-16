package security

// Retained only to identify and reject old automatic-trust clients/tests.
const AutoProtocol = "lymora-direct/1"

func (m *Manager) learnExpectedDevice(target, expected string) (string, error) {
	c, ok := m.contact(target)
	if !ok || c.DeviceID != expected {
		return "", m.pairingRequired(target)
	}
	return c.DeviceID, nil
}
func (m *Manager) blockedTarget(target string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, c := range m.contacts {
		if c.Revoked && (c.DeviceID == target || c.Conversation != "" && c.Conversation == target) {
			return true
		}
	}
	return false
}
