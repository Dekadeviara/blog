package model

// DagangBotConfig stores integration credentials and automation defaults for Dagang Bot.
type DagangBotConfig struct {
	BlogAPIToken         string `json:"blogApiToken"`
	BlogTokenCreatedAt   string `json:"blogTokenCreatedAt,omitempty"`
	BlogTokenLastUsedAt  string `json:"blogTokenLastUsedAt,omitempty"`
	DagangBotAPIKey      string `json:"dagangBotApiKey"`
	DagangBotEndpointURL string `json:"dagangBotEndpointUrl,omitempty"`
	DefaultAuthorName    string `json:"defaultAuthorName"`
	DefaultStatus        string `json:"defaultStatus"`
	AutoPublishAllowed   bool   `json:"autoPublishAllowed"`
	UpdatedAt            string `json:"updatedAt,omitempty"`
}

// DagangBotRequestLog captures compact request/audit history for Dagang Bot integration.
type DagangBotRequestLog struct {
	ID            string `json:"id"`
	Timestamp     string `json:"timestamp"`
	Source        string `json:"source"`
	StatusCode    int    `json:"statusCode"`
	Success       bool   `json:"success"`
	ArticleID     string `json:"articleId,omitempty"`
	ArticleTitle  string `json:"articleTitle,omitempty"`
	ArticleStatus string `json:"articleStatus,omitempty"`
	Message       string `json:"message"`
}
