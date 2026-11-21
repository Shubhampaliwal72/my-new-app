package storage

import (
	"fmt"

	"github.com/yourname/messenger-backend/internal/domain"
)

func allocateSnapshotInstance(clear *domain.ClearState, peer, id string) bool {
	if clear == nil || clear.Next == ^uint64(0) {
		return false
	}
	if clear.Instances[peer] == nil {
		clear.Instances[peer] = map[string]string{}
	}
	clear.Next++
	clear.Instances[peer][id] = clear.Epoch + "-" + fmt.Sprint(clear.Next)
	return true
}
