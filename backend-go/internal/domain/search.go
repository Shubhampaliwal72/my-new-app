package domain

type SearchQuery struct {
	Text         string
	Sender       string
	Conversation string
	Kind         string
	After        int64
	Before       int64
	Offset       int
	Limit        int
}
type SearchResult struct {
	ConversationID string           `json:"conversationId"`
	Group          bool             `json:"group"`
	Title          string           `json:"title"`
	Message        LocalMessageView `json:"message"`
}
type SearchResponse struct {
	Results []SearchResult `json:"results"`
	Total   int            `json:"total"`
	Offset  int            `json:"offset"`
}
