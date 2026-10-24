package diagnostics

type Limits struct{ Traces, Phases, Errors, Observations, BodyBytes, EventIDBytes, DetailBytes int }

func New(limits Limits) *Log { return &Log{Limits: limits} }
