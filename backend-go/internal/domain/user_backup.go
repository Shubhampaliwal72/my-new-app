package domain

type UserBackupRestoreResult struct {
	Messages    int  `json:"messages"`
	Attachments int  `json:"attachments"`
	Changed     bool `json:"changed"`
}
