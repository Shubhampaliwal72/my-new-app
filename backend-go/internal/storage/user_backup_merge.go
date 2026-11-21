package storage

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strconv"
)

func mergeBackupMessages(current, incoming *historySnapshot) error {
	for conversation, list := range incoming.Messages {
		seen := map[string]string{}
		for _, old := range current.Messages[conversation] {
			if old != nil {
				seen[old.ID] = messageFingerprint(backupMessage(old))
			}
		}
		for _, m := range list {
			if current.DeletedMessages[conversation][m.ID] > 0 {
				continue
			}
			if hasSharedDelete(current.SharedDeletes, conversation, m.ID) {
				continue
			}
			fingerprint := messageFingerprint(m)
			if old, ok := seen[m.ID]; ok {
				if old != fingerprint {
					return fmt.Errorf("message ID %s conflicts in conversation %s", m.ID, conversation)
				}
				continue
			}
			if current.Clear != nil && current.Clear.Cleared[conversation] > 0 {
				return fmt.Errorf("cannot safely restore older messages into conversation %s after a local clear", conversation)
			}
			if current.Clear == nil || current.Clear.Next == ^uint64(0) {
				return errors.New("local message-instance state is unavailable")
			}
			if current.Clear.Instances[conversation] == nil {
				current.Clear.Instances[conversation] = map[string]string{}
			}
			current.Clear.Next++
			current.Clear.Instances[conversation][m.ID] = current.Clear.Epoch + "-" + strconv.FormatUint(current.Clear.Next, 10)
			current.Messages[conversation] = append(current.Messages[conversation], m)
			seen[m.ID] = fingerprint
		}
	}
	currentGroups := map[string]int{}
	for i, g := range current.Groups {
		currentGroups[g.Group.ID] = i
	}
	for _, archived := range incoming.Groups {
		if index, ok := currentGroups[archived.Group.ID]; ok {
			currentGroup := &current.Groups[index]
			seen := map[string]string{}
			for _, m := range currentGroup.Messages {
				clean, _ := backupGroupMessage(m)
				seen[m.ID] = groupMessageFingerprint(clean)
			}
			for _, m := range archived.Messages {
				conversation := "group:" + archived.Group.ID
				if current.DeletedMessages[conversation][m.ID] > 0 || hasSharedDelete(current.SharedDeletes, conversation, m.ID) {
					continue
				}
				if old, ok := seen[m.ID]; ok {
					if old != groupMessageFingerprint(m) {
						return fmt.Errorf("group message ID %s conflicts", m.ID)
					}
					continue
				}
				if current.Clear != nil && current.Clear.Cleared[conversation] > 0 {
					return fmt.Errorf("cannot safely restore older messages into group %s after a local clear", archived.Group.ID)
				}
				currentGroup.Messages = append(currentGroup.Messages, m)
				seen[m.ID] = groupMessageFingerprint(m)
			}
		} else {
			conversation := "group:" + archived.Group.ID
			for _, m := range archived.Messages {
				if current.DeletedMessages[conversation][m.ID] > 0 || hasSharedDelete(current.SharedDeletes, conversation, m.ID) {
					continue
				}
				if current.Clear != nil && current.Clear.Cleared[conversation] > 0 {
					return fmt.Errorf("cannot safely restore older messages into group %s after a local clear", archived.Group.ID)
				}
			}
			current.Groups = append(current.Groups, domain.CopyGroupRecord(archived))
			currentGroups[archived.Group.ID] = len(current.Groups) - 1
		}
	}
	return nil
}
func hasSharedDelete(state *domain.SharedDeleteState, conversation, id string) bool {
	if state == nil {
		return false
	}
	for _, record := range state.Records {
		if record.Peer == conversation && record.Proof.ID == id {
			return true
		}
	}
	return false
}
func countNewBackupMessages(current, incoming *historySnapshot) int {
	count := 0
	for key, list := range incoming.Messages {
		ids := map[string]bool{}
		for _, m := range current.Messages[key] {
			if m != nil {
				ids[m.ID] = true
			}
		}
		for _, m := range list {
			if !ids[m.ID] && current.DeletedMessages[key][m.ID] == 0 && !hasSharedDelete(current.SharedDeletes, key, m.ID) {
				count++
				ids[m.ID] = true
			}
		}
	}
	groups := map[string]map[string]bool{}
	for _, g := range current.Groups {
		ids := map[string]bool{}
		for _, m := range g.Messages {
			ids[m.ID] = true
		}
		groups[g.Group.ID] = ids
	}
	for _, g := range incoming.Groups {
		ids, ok := groups[g.Group.ID]
		if !ok {
			ids = map[string]bool{}
			groups[g.Group.ID] = ids
		}
		for _, m := range g.Messages {
			conversation := "group:" + g.Group.ID
			if !ids[m.ID] && current.DeletedMessages[conversation][m.ID] == 0 && !hasSharedDelete(current.SharedDeletes, conversation, m.ID) {
				count++
				ids[m.ID] = true
			}
		}
	}
	return count
}
func messageFingerprint(m *domain.MessagePayload) string {
	if m == nil {
		return ""
	}
	data, _ := json.Marshal(m)
	return digestHex(data)
}
func groupMessageFingerprint(m domain.GroupMessage) string {
	data, _ := json.Marshal(m)
	return digestHex(data)
}
func digestHex(data []byte) string { sum := sha256.Sum256(data); return hex.EncodeToString(sum[:]) }
