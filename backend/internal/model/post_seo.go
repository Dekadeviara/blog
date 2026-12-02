package model

import "time"

type PostSEO struct {
	FocusKeyphrase    string   `json:"focusKeyphrase"`
	SEOTitle          string   `json:"seoTitle"`
	MetaDescription   string   `json:"metaDescription"`
	CanonicalURL      string   `json:"canonicalUrl"`
	NoIndex           bool     `json:"noIndex"`
	SchemaType        string   `json:"schemaType"` // "BlogPosting" | "Article"
	OGTitle           string   `json:"ogTitle"`
	OGDescription     string   `json:"ogDescription"`
	OGImage           string   `json:"ogImage"`
	SEOStatus         string   `json:"seoStatus"`         // "good" | "ok" | "problem" | "unrated"
	ReadabilityStatus string   `json:"readabilityStatus"` // "good" | "ok" | "problem" | "unrated"
	SEOIssues         []string `json:"seoIssues,omitempty"`
	ReadabilityIssues []string `json:"readabilityIssues,omitempty"`
}

type Tag struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description"`
	Count       int    `json:"count"`
}

type MediaAsset struct {
	ID          string    `json:"id"`
	URL         string    `json:"url"`
	Title       string    `json:"title"`
	AltText     string    `json:"altText"`
	Caption     string    `json:"caption"`
	ContentType string    `json:"contentType"`
	Width       int       `json:"width"`
	Height      int       `json:"height"`
	SizeBytes   int       `json:"sizeBytes"`
	UploadedBy  string    `json:"uploadedBy"`
	CreatedAt   time.Time `json:"createdAt"`
}

type PostRevision struct {
	ID           string    `json:"id"`
	ArticleID    string    `json:"articleId"`
	Version      int       `json:"version"`
	Title        string    `json:"title"`
	Slug         string    `json:"slug"`
	Summary      string    `json:"summary"`
	Content      string    `json:"content"`
	Category     string    `json:"category"`
	Tags         []string  `json:"tags"`
	SEO          PostSEO   `json:"seo"`
	EditedBy     string    `json:"editedBy"`
	EditedByName string    `json:"editedByName"`
	Note         string    `json:"note,omitempty"`
	CreatedAt    time.Time `json:"createdAt"`
}

type SlugRedirect struct {
	OldSlug   string    `json:"oldSlug"`
	NewSlug   string    `json:"newSlug"`
	ArticleID string    `json:"articleId,omitempty"`
	TargetURL string    `json:"targetUrl,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
}

type PreviewToken struct {
	Token     string    `json:"token"`
	ArticleID string    `json:"articleId"`
	ExpiresAt time.Time `json:"expiresAt"`
	CreatedAt time.Time `json:"createdAt"`
}
