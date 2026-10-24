package transport

func (t *Service) Bound() bool    { return t.Listener != nil }
func (p *Pool) RetryCount() int64 { return p.RetriesPerformed.Load() }
