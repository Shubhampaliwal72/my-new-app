package messaging

import (
	"fmt"
	"reflect"

	"github.com/yourname/messenger-backend/internal/domain"
)

func transitionPresent(group, candidate domain.Group) bool {
	if len(candidate.OwnershipTransitions) == 0 {
		return false
	}
	needle := candidate.OwnershipTransitions[len(candidate.OwnershipTransitions)-1]
	for _, transition := range group.OwnershipTransitions {
		if reflect.DeepEqual(transition, needle) {
			return true
		}
	}
	return false
}

func (t *Service) receiveOwnershipEnvelope(wire domain.MessagePayload, group domain.GroupRecord, exists bool) error {
	e := wire.GroupEnvelope
	if t.Security == nil || !exists || group.Group.SecurityVersion != 1 || e.RecipientID != group.SelfID || e.Definition == nil {
		return fmt.Errorf("authenticated group ownership control required")
	}
	if err := t.Security.GroupActor(group.Group, *e, wire.AuthenticatedDeviceID); err != nil {
		return err
	}
	proposal := *e.Definition
	if err := validateGroupDefinition(proposal); err != nil {
		return err
	}
	switch e.Kind {
	case "transfer-offer":
		if len(proposal.OwnershipTransitions) == 0 {
			return fmt.Errorf("ownership offer has no transition evidence")
		}
		offerTransition := proposal.OwnershipTransitions[len(proposal.OwnershipTransitions)-1]
		if ownershipOfferCanceled(group, offerTransition.OperationID) {
			return nil // canceled offers remain rejected after delayed/replayed delivery
		}
		if transitionPresent(group.Group, proposal) {
			return nil
		}
		if group.Hidden || group.PendingApproval || domain.GroupState(group) != "active" || e.ActorID != group.Group.OwnerID || wire.AuthenticatedDeviceID != group.Group.OwnerDeviceID {
			return fmt.Errorf("ownership offer is not from the current group owner")
		}
		if err := t.Security.ValidateGroup(group.Group); err != nil {
			return err
		}
		if e.Revision != proposal.Revision {
			return fmt.Errorf("ownership offer revision does not match its definition")
		}
		if err := domain.VerifyOwnershipOffer(group.Group, proposal); err != nil {
			return err
		}
		transition := offerTransition
		if transition.SuccessorID != group.SelfID || transition.SuccessorDeviceID != t.Security.Identity.ID {
			return fmt.Errorf("ownership offer is addressed to another member")
		}
		if group.PendingTransfer != nil && !reflect.DeepEqual(*group.PendingTransfer, proposal) {
			return fmt.Errorf("another ownership offer is already pending")
		}
		group.PendingTransfer = &proposal
		return t.commitGroupState(group, nil)

	case "transfer-accept":
		if len(proposal.OwnershipTransitions) == 0 {
			return fmt.Errorf("ownership acceptance has no transition evidence")
		}
		transition := proposal.OwnershipTransitions[len(proposal.OwnershipTransitions)-1]
		if ownershipOfferCanceled(group, transition.OperationID) {
			return fmt.Errorf("ownership offer was canceled")
		}
		if transitionPresent(group.Group, proposal) {
			return nil // replay of an already committed acceptance
		}
		if group.Hidden || domain.GroupState(group) != "active" || group.SelfID != group.Group.OwnerID || group.Group.OwnerDeviceID != t.Security.Identity.ID || group.PendingTransfer == nil {
			return fmt.Errorf("there is no matching pending ownership transfer")
		}
		if e.ActorID != transition.SuccessorID || wire.AuthenticatedDeviceID != transition.SuccessorDeviceID || e.Revision != transition.Revision || !sameOwnershipOffer(*group.PendingTransfer, proposal) {
			return fmt.Errorf("ownership acceptance does not match the pending offer")
		}
		if err := domain.VerifyOwnershipUpdate(group.Group, proposal); err != nil {
			return err
		}
		if err := t.Security.ValidateGroup(proposal); err != nil {
			return err
		}
		if err := validateGroupDefinition(proposal); err != nil {
			return err
		}
		if err := t.Security.GroupActor(group.Group, *e, wire.AuthenticatedDeviceID); err != nil {
			return err
		}
		oldMembers := append([]domain.GroupMember(nil), group.Group.Members...)
		group.Group = domain.CopyGroup(proposal)
		group.PendingTransfer = nil
		controls := make([]*domain.MessagePayload, 0, len(oldMembers))
		for _, member := range oldMembers {
			if member.ID == group.SelfID {
				continue
			}
			wire, err := t.groupControl(group, member, "update")
			if err != nil {
				return err
			}
			controls = append(controls, wire)
		}
		return t.commitGroupState(group, controls)

	case "transfer-cancel":
		if transitionPresent(group.Group, proposal) {
			return nil // a delayed cancel cannot reverse a completed transfer
		}
		if e.ActorID != group.Group.OwnerID || wire.AuthenticatedDeviceID != group.Group.OwnerDeviceID || domain.VerifyOwnershipOffer(group.Group, proposal) != nil {
			return fmt.Errorf("ownership cancellation does not match the saved offer")
		}
		transition := proposal.OwnershipTransitions[len(proposal.OwnershipTransitions)-1]
		if group.PendingTransfer != nil && !sameOwnershipOffer(*group.PendingTransfer, proposal) {
			return fmt.Errorf("ownership cancellation does not match the saved offer")
		}
		group.PendingTransfer = nil
		if ownershipOfferCanceled(group, transition.OperationID) {
			return nil
		}
		if err := recordCanceledOwnershipOffer(&group, transition.OperationID); err != nil {
			return err
		}
		delete(group.Outbox, transferControlID(group.Group.ID, "transfer-accept", transition.Revision, transition.PreviousOwnerID)+":"+transition.OperationID)
		return t.commitGroupState(group, nil)

	case "transfer-decline":
		if transitionPresent(group.Group, proposal) {
			return nil
		}
		if len(proposal.OwnershipTransitions) == 0 {
			return fmt.Errorf("ownership decline has no transfer evidence")
		}
		transition := proposal.OwnershipTransitions[len(proposal.OwnershipTransitions)-1]
		if e.ActorID != transition.SuccessorID || wire.AuthenticatedDeviceID != transition.SuccessorDeviceID || e.RecipientID != transition.PreviousOwnerID || domain.VerifyOwnershipOffer(group.Group, proposal) != nil {
			return fmt.Errorf("ownership decline is not from the proposed successor")
		}
		if group.PendingTransfer != nil && !sameOwnershipOffer(*group.PendingTransfer, proposal) {
			return fmt.Errorf("ownership decline does not match the pending offer")
		}
		if ownershipOfferCanceled(group, transition.OperationID) {
			return nil
		}
		group.PendingTransfer = nil
		if err := recordCanceledOwnershipOffer(&group, transition.OperationID); err != nil {
			return err
		}
		delete(group.Outbox, transferControlID(group.Group.ID, "transfer-offer", transition.Revision, transition.SuccessorID)+":"+transition.OperationID)
		return t.commitGroupState(group, nil)
	default:
		return fmt.Errorf("unsupported ownership control")
	}
}
