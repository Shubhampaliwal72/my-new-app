package domain

type ClearRepository interface {
	ClearCurrent(ClearContext, string) (ClearView, error)
	PrepareClear(ClearContext, string, string, string) (ClearOperation, error)
	ClearOperation(ClearContext, string, string) (ClearOperation, error)
	UpdateClear(ClearContext, string, string, func(*ClearOperation) error) (ClearView, error)
	CommitLocalClear(ClearContext, string, string) (ClearView, error)
}

type ClearSecurity interface {
	ClearContext(string) (ClearContext, error)
	LocalClearContext(string) ClearContext
	AuthorizeClear(ClearContext, func() error) error
	ExchangeClear(ClearContext, ClearRequest) (ClearReply, error)
}
