package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"time"
	_ "time/tzdata"
	"unicode/utf8"
)

func (s *Service) Schedules() ([]domain.ScheduledMessage, error) {
	repo, ok := s.Store.(domain.ScheduleRepository)
	if !ok {
		return nil, fmt.Errorf("scheduling unavailable")
	}
	return repo.ListScheduled(), nil
}
func (s *Service) SaveSchedule(job domain.ScheduledMessage) (domain.ScheduledMessage, error) {
	s.JobMu.Lock()
	defer s.JobMu.Unlock()
	repo, ok := s.Store.(domain.ScheduleRepository)
	if !ok {
		return job, fmt.Errorf("scheduling unavailable")
	}
	now := time.Now().UnixMilli()
	if !utf8.ValidString(job.Body) || strings.TrimSpace(job.Body) == "" || utf8.RuneCountInString(job.Body) > 20000 || job.DueAt < now+1000 || job.DueAt > now+366*24*60*60*1000 || len(job.Timezone) > 80 {
		return job, fmt.Errorf("choose a message and a time within the next year")
	}
	if _, err := time.LoadLocation(job.Timezone); err != nil {
		return job, fmt.Errorf("choose a valid timezone")
	}
	if strings.HasPrefix(job.Target, "group:") {
		groups, ok := s.Store.(domain.GroupRepository)
		if !ok {
			return job, fmt.Errorf("group unavailable")
		}
		record, exists := groups.GetGroupRecord(strings.TrimPrefix(job.Target, "group:"))
		if !exists {
			return job, fmt.Errorf("group not found")
		}
		if record.Hidden || domain.GroupState(record) != "active" {
			return job, fmt.Errorf("choose an active group for this schedule")
		}
		if s.Security != nil && record.PendingApproval {
			return job, fmt.Errorf("accept this group invitation first")
		}
		binding, err := s.groupBinding(record.Group)
		if err != nil {
			return job, err
		}
		job.TargetDeviceID = binding
	} else {
		peer, exists := s.Store.View().PeerRegistry.Lookup(job.Target)
		if !exists || peer.ID == s.Store.GetSelfPeer().ID {
			return job, fmt.Errorf("choose a known remote device")
		}
		job.Target = peer.ID
		identity, err := s.securityTarget(job.Target)
		if err != nil {
			return job, err
		}
		job.TargetDeviceID = identity
		if policy, ok := s.Security.(interface{ ApprovalToken(string) (string, error) }); ok {
			job.PairingID, err = policy.ApprovalToken(job.Target)
			if err != nil {
				return job, err
			}
		}
	}
	if job.ID == "" {
		b := make([]byte, 16)
		if _, err := rand.Read(b); err != nil {
			return job, err
		}
		job.ID = "scheduled-" + hex.EncodeToString(b)
		job.CreatedAt = now
	} else {
		found := false
		for _, old := range repo.ListScheduled() {
			if old.ID == job.ID {
				if old.Status != "pending" {
					return job, fmt.Errorf("this job has already left the schedule")
				}
				job.CreatedAt = old.CreatedAt
				found = true
			}
		}
		if !found {
			bytes, err := hex.DecodeString(strings.TrimPrefix(job.ID, "scheduled-"))
			if err != nil || len(bytes) != 16 || !strings.HasPrefix(job.ID, "scheduled-") || len(job.ID) != 42 {
				return job, fmt.Errorf("invalid schedule ID")
			}
			job.CreatedAt = now
		}
	}
	job.Body = strings.TrimSpace(job.Body)
	job.Status = "pending"
	job.UpdatedAt = now
	job.LastError = ""
	job.NextAttempt = 0
	return job, repo.PutScheduled(job)
}
func (s *Service) CancelSchedule(id string) error {
	s.JobMu.Lock()
	defer s.JobMu.Unlock()
	repo, ok := s.Store.(domain.ScheduleRepository)
	if !ok {
		return fmt.Errorf("scheduling unavailable")
	}
	for _, job := range repo.ListScheduled() {
		if job.ID == id {
			if job.Status != "pending" {
				return fmt.Errorf("already queued messages cannot be recalled")
			}
			job.Status = "cancelled"
			job.UpdatedAt = time.Now().UnixMilli()
			return repo.PutScheduled(job)
		}
	}
	return fmt.Errorf("schedule not found")
}
func (s *Service) ScheduleTick(now time.Time) { s.scheduleTick(context.Background(), now) }
func (s *Service) scheduleTick(ctx context.Context, now time.Time) {
	s.JobMu.Lock()
	defer s.JobMu.Unlock()
	repo, ok := s.Store.(domain.ScheduleRepository)
	if !ok {
		return
	}
	for _, job := range repo.ListScheduled() {
		if ctx.Err() != nil {
			return
		}
		if job.Status != "pending" || job.DueAt > now.UnixMilli() || job.NextAttempt > now.UnixMilli() {
			continue
		}
		var err error
		if strings.HasPrefix(job.Target, "group:") {
			groups, ok := s.Store.(domain.GroupRepository)
			sender, canSend := s.Sender.(domain.GroupActions)
			if !ok || !canSend {
				continue
			}
			record, exists := groups.GetGroupRecord(strings.TrimPrefix(job.Target, "group:"))
			if !exists {
				continue
			}
			if record.Hidden || domain.GroupState(record) != "active" {
				job.Status, job.LastError = "cancelled", "The group is no longer active on this device."
				_ = repo.PutScheduled(job)
				continue
			}
			if s.Security != nil {
				binding, denied := s.groupBinding(record.Group)
				if denied != nil || record.PendingApproval || job.TargetDeviceID == "" || binding != job.TargetDeviceID {
					if job.LastError != "Paused: review group pairing and membership, then edit and save this schedule." {
						job.LastError = "Paused: review group pairing and membership, then edit and save this schedule."
						_ = repo.PutScheduled(job)
					}
					continue
				}
			}
			ready := true
			for _, member := range record.Group.Members {
				if member.ID != record.SelfID {
					peer, known := s.Store.View().PeerRegistry.Lookup(member.ID)
					ready = ready && known && domain.IsOnline(peer.Status)
				}
			}
			if !ready {
				continue
			}
			_, err = sender.SendGroupMessage(record.Group.ID, domain.GroupSendRequest{ID: job.ID, Body: job.Body})
		} else {
			if s.Security != nil {
				identity, denied := s.securityTarget(job.Target)
				reviewed := true
				if policy, ok := s.Security.(interface{ ScheduleReviewed(string, string) bool }); ok {
					reviewed = policy.ScheduleReviewed(job.Target, job.PairingID)
				}
				if denied != nil || !reviewed || job.TargetDeviceID == "" || identity != job.TargetDeviceID {
					if job.LastError != "Paused: pair this device, then edit and save this schedule to confirm its recipient." {
						job.LastError = "Paused: pair this device, then edit and save this schedule to confirm its recipient."
						_ = repo.PutScheduled(job)
					}
					continue
				}
			}
			peer, known := s.Store.View().PeerRegistry.Lookup(job.Target)
			if !known || !domain.IsOnline(peer.Status) {
				continue
			}
			_, err = s.Sender.SendMessage(job.ID, peer.ID, job.Body, "text")
		}
		job.UpdatedAt = now.UnixMilli()
		if err != nil {
			job.LastError = "Could not queue this message; retrying when available."
			job.NextAttempt = now.Add(5 * time.Second).UnixMilli()
		} else {
			job.Status = "queued"
			job.LastError = ""
		}
		_ = repo.PutScheduled(job)
	}
}
func (s *Service) RunSchedules(ctx context.Context) <-chan struct{} {
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case now := <-ticker.C:
				s.scheduleTick(ctx, now)
			}
		}
	}()
	return done
}

func (s *Service) RemoveSchedule(id string) error {
	s.JobMu.Lock()
	defer s.JobMu.Unlock()
	store, ok := s.Store.(interface{ RemoveScheduled(string) error })
	if !ok {
		return fmt.Errorf("scheduling unavailable")
	}
	return store.RemoveScheduled(id)
}
