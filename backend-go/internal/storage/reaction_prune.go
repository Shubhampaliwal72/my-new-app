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
	if d.SharedPins != nil {
		delete(d.SharedPins.Targets, original)
		for key, outbox := range d.SharedPins.Outbox {
			if outbox.Request.Original == original {
				delete(d.SharedPins.Outbox, key)
			}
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
	if d.SharedPins != nil {
		for original, target := range d.SharedPins.Targets {
			if target.Scope == "group" && target.Conversation == groupID {
				delete(d.SharedPins.Targets, original)
				for key, row := range d.SharedPins.Outbox {
					if row.Request.Original == original {
						delete(d.SharedPins.Outbox, key)
					}
				}
			}
		}
	}
}
