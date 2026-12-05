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
	BlogAPIToken              string                 `json:"blogApiToken"`
	BlogTokenCreatedAt        string                 `json:"blogTokenCreatedAt,omitempty"`
	BlogTokenLastUsedAt       string                 `json:"blogTokenLastUsedAt,omitempty"`
	TextProvider              string                 `json:"textProvider,omitempty"` // "dagangbot" | "openai" | "claude" | "deepseek"
	OpenAIAPIKey              string                 `json:"openAiApiKey,omitempty"`
	OpenAIModel               string                 `json:"openAiModel,omitempty"`
	ClaudeAPIKey              string                 `json:"claudeApiKey,omitempty"`
	ClaudeModel               string                 `json:"claudeModel,omitempty"`
	DeepSeekAPIKey            string                 `json:"deepSeekApiKey,omitempty"`
	DeepSeekModel             string                 `json:"deepSeekModel,omitempty"`
	DagangBotAPIKey           string                 `json:"dagangBotApiKey"`
	DagangBotAllInOneKey      string                 `json:"dagangBotAllInOneKey,omitempty"`
	DagangBotEndpointURL      string                 `json:"dagangBotEndpointUrl,omitempty"`
	DagangBotModel            string                 `json:"dagangBotModel,omitempty"`
	DagangBotBalance          string                 `json:"dagangBotBalance,omitempty"`
	ShowSaldo                 bool                   `json:"showSaldo"`
	MinWordsTOFU              int                    `json:"minWordsTofu,omitempty"`
	MinWordsMOFU              int                    `json:"minWordsMofu,omitempty"`
	MinWordsBOFU              int                    `json:"minWordsBofu,omitempty"`
	DefaultTone               string                 `json:"defaultTone,omitempty"`
	BatchSize                 int                    `json:"batchSize,omitempty"`
	DefaultFileFormat         string                 `json:"defaultFileFormat,omitempty"`
	DefaultCategory           string                 `json:"defaultCategory,omitempty"`
	DefaultAuthorName         string                 `json:"defaultAuthorName"`
	DefaultStatus             string                 `json:"defaultStatus"`
	AutoPublishAllowed        bool                   `json:"autoPublishAllowed"`
	AutoGenerateInlineImages  bool                   `json:"autoGenerateInlineImages"`
	AutoGenerateThumbnail     bool                   `json:"autoGenerateThumbnail"`
	ArticleImageSource        string                 `json:"articleImageSource,omitempty"`   // "ai" | "gallery"
	ThumbnailImageSource      string                 `json:"thumbnailImageSource,omitempty"` // "ai" | "gallery"
	GalleryMatchMode          string                 `json:"galleryMatchMode,omitempty"`     // "smart" | "random"
	ImageRatio                string                 `json:"imageRatio,omitempty"`           // "16:9" | "1:1" | "9:16"
	IllustrationsPerArticle   string                 `json:"illustrationsPerArticle,omitempty"`
	ImageModel                string                 `json:"imageModel,omitempty"`   // "dagangbot" | "dall-e-3" | "dall-e-2" | "manual"
	ImageQuality              string                 `json:"imageQuality,omitempty"` // "low" | "medium" | "high"
	ImageStyle                string                 `json:"imageStyle,omitempty"`
	PromptTemplate            string                 `json:"promptTemplate,omitempty"`
	SiteProfile               DagangBotSiteProfile   `json:"siteProfile"`
	Keywords                  []DagangBotKeywordItem `json:"keywords"`
	UpdatedAt                 string                 `json:"updatedAt,omitempty"`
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
