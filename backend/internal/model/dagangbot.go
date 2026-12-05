package model

// DagangBotSiteProfile stores website context used to build SEO article prompts.
type DagangBotSiteProfile struct {
	SiteName       string `json:"siteName"`
	SiteURL        string `json:"siteUrl"`
	Niche          string `json:"niche"`
	TargetAudience string `json:"targetAudience"`
	ToneOfVoice    string `json:"toneOfVoice"`
	Language       string `json:"language"`
	CallToAction   string `json:"callToAction"`
	CompanyProfile string `json:"companyProfile"`
}

// DagangBotKeywordItem represents a planned SEO keyword / article topic.
type DagangBotKeywordItem struct {
	ID       string `json:"id"`
	Keyword  string `json:"keyword"`
	Title    string `json:"title,omitempty"`
	Category string `json:"category,omitempty"`
	Funnel   string `json:"funnel,omitempty"` // "TOFU" | "MOFU" | "BOFU"
	Status   string `json:"status"`           // "pending" | "queued" | "done"
}

// DagangBotConfig stores integration credentials, studio profile, keywords, and defaults.
type DagangBotConfig struct {
	BlogAPIToken         string                 `json:"blogApiToken"`
	BlogTokenCreatedAt   string                 `json:"blogTokenCreatedAt,omitempty"`
	BlogTokenLastUsedAt  string                 `json:"blogTokenLastUsedAt,omitempty"`
	DagangBotAPIKey      string                 `json:"dagangBotApiKey"`
	DagangBotEndpointURL string                 `json:"dagangBotEndpointUrl,omitempty"`
	DagangBotModel       string                 `json:"dagangBotModel,omitempty"`
	DefaultAuthorName    string                 `json:"defaultAuthorName"`
	DefaultStatus        string                 `json:"defaultStatus"`
	AutoPublishAllowed   bool                   `json:"autoPublishAllowed"`
	SiteProfile          DagangBotSiteProfile   `json:"siteProfile"`
	Keywords             []DagangBotKeywordItem `json:"keywords"`
	UpdatedAt            string                 `json:"updatedAt,omitempty"`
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
