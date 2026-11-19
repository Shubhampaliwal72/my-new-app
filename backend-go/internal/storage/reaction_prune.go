package storage

func pruneReactionTarget(d *historySnapshot, original string) {
	if d.SharedReactions == nil {
		return
	}
	delete(d.SharedReactions.Targets, original)
	for key, outbox := range d.SharedReactions.Outbox {
		if outbox.Request.Original == original {
			delete(d.SharedReactions.Outbox, key)
		}
	}
}

func pruneReactionsForMessage(d *historySnapshot, peer, id string) {
	if target, ok := reactionTargetFromSnapshot(d, peer, id); ok {
		pruneReactionTarget(d, target.Original)
	}
}

func pruneReactionsForGroup(d *historySnapshot, groupID string) {
	if d.SharedReactions == nil {
		return
	}
	for original, target := range d.SharedReactions.Targets {
		if target.Scope == "group" && target.Conversation == groupID {
			pruneReactionTarget(d, original)
		}
	}
}
