package model

import "time"

type Author struct {
	Name   string `json:"name"`
	Role   string `json:"role"`
	Avatar string `json:"avatar"`
	Bio    string `json:"bio"`
}

type Article struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Slug        string    `json:"slug"`
	Summary     string    `json:"summary"`
	Content     string    `json:"content"`
	Category    string    `json:"category"`
	Author      Author    `json:"author"`
	CoverImage   string    `json:"coverImage"`
	ReadTime     string    `json:"readTime"`
	Views        int       `json:"views"`
	Likes        int       `json:"likes"`
	LikedByMe    bool      `json:"likedByMe,omitempty"`
	KeyPoints    []string  `json:"keyPoints"`
	Tags        []string  `json:"tags"`
	Featured    bool      `json:"featured"`
	Status      string    `json:"status"` // "published" | "pending" | "rejected"
	SubmittedBy  string    `json:"submittedBy,omitempty"`
	ReviewNote   string    `json:"reviewNote,omitempty"`
	SeriesSlug   string    `json:"seriesSlug,omitempty"`
	SeriesTitle  string    `json:"seriesTitle,omitempty"`
	SeriesOrder  int       `json:"seriesOrder,omitempty"`
	IsPaid       bool      `json:"isPaid"`
	IsLocked     bool      `json:"isLocked,omitempty"`
	LockedReason string    `json:"lockedReason,omitempty"`
	PublishedAt  time.Time `json:"publishedAt"`
}

type SeriesPartSummary struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Slug        string    `json:"slug"`
	SeriesOrder int       `json:"seriesOrder"`
	IsPaid      bool      `json:"isPaid"`
	ReadTime    string    `json:"readTime"`
	Views       int       `json:"views"`
	PublishedAt time.Time `json:"publishedAt"`
}

type BulkSeriesPartInput struct {
	ID          string `json:"id"`
	SeriesOrder int    `json:"seriesOrder"`
	IsPaid      bool   `json:"isPaid"`
}

type BulkSeriesUpdate struct {
	SeriesSlug   string                `json:"seriesSlug"`
	SeriesTitle  string                `json:"seriesTitle"`
	FreeUpToPart *int                  `json:"freeUpToPart,omitempty"`
	Parts        []BulkSeriesPartInput `json:"parts,omitempty"`
}

type Category struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description"`
	Count       int    `json:"count"`
}

type User struct {
	ID                    string     `json:"id"`
	Name                  string     `json:"name"`
	Email                 string     `json:"email"`
	PasswordHash          string     `json:"-"`
	HasPassword           bool       `json:"hasPassword"`
	Role                  string     `json:"role"`             // "super_admin" | "admin" | "penulis" | "pembaca"
	Status                string     `json:"status"`           // "active" | "suspended"
	SubscriptionTier      string     `json:"subscriptionTier"` // "free" | "premium"
	SubscriptionExpiresAt *time.Time `json:"subscriptionExpiresAt,omitempty"`
	Avatar                string     `json:"avatar"`
	CreatedAt             time.Time  `json:"createdAt"`
	LastLoginAt           *time.Time `json:"lastLoginAt,omitempty"`
	Permissions           []string   `json:"permissions,omitempty"`
}

type PermissionDefinition struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	Description string `json:"description"`
}

type RolePermissionsMap map[string][]string

type UserUpdate struct {
	Name                  *string    `json:"name,omitempty"`
	Email                 *string    `json:"email,omitempty"`
	Role                  *string    `json:"role,omitempty"`
	Status                *string    `json:"status,omitempty"`
	SubscriptionTier      *string    `json:"subscriptionTier,omitempty"`
	SubscriptionExpiresAt *time.Time `json:"subscriptionExpiresAt,omitempty"`
	ClearSubscriptionExp  bool       `json:"-"`
	Avatar                *string    `json:"avatar,omitempty"`
	PasswordHash          *string    `json:"-"`
}

type Subscriber struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	Source    string    `json:"source"`
	CreatedAt time.Time `json:"createdAt"`
}

type AdPlacementStat struct {
	Impressions int `json:"impressions"`
	Clicks      int `json:"clicks"`
	Closes      int `json:"closes"`
}

type AdBanner struct {
	ID                   string                     `json:"id"`
	SponsorName          string                     `json:"sponsorName"`
	Title                string                     `json:"title"`
	Description          string                     `json:"description"`
	ImageURL             string                     `json:"imageUrl"`
	MobileImageURL       string                     `json:"mobileImageUrl,omitempty"`
	TargetURL            string                     `json:"targetUrl"`
	OpenNewTab           bool                       `json:"openNewTab"`
	OpenOnClose          bool                       `json:"openOnClose"`
	CtaText              string                     `json:"ctaText"`
	Placements           []string                   `json:"placements"`
	SizePreset           string                     `json:"sizePreset"`
	DesktopWidth         string                     `json:"desktopWidth"`
	DesktopHeight        string                     `json:"desktopHeight"`
	UseCustomPosition    bool                       `json:"useCustomPosition"`
	CanvasX              float64                    `json:"canvasX"`
	CanvasY              float64                    `json:"canvasY"`
	AspectRatio          string                     `json:"aspectRatio"`
	PopupBackdrop        bool                       `json:"popupBackdrop"`
	Alignment            string                     `json:"alignment"`
	ObjectFit            string                     `json:"objectFit"`
	Frequency            string                     `json:"frequency"`
	MiddleAfterParagraph int                        `json:"middleAfterParagraph"`
	TargetCategory       string                     `json:"targetCategory"`
	TargetArticleSlugs   []string                   `json:"targetArticleSlugs"`
	Priority             int                        `json:"priority"`
	Weight               int                        `json:"weight"`
	MaxImpressions       int                        `json:"maxImpressions"`
	IsActive             bool                       `json:"isActive"`
	Impressions          int                        `json:"impressions"`
	Clicks               int                        `json:"clicks"`
	Closes               int                        `json:"closes"`
	PlacementStats       map[string]AdPlacementStat `json:"placementStats,omitempty"`
	StartDate            *time.Time                 `json:"startDate,omitempty"`
	EndDate              *time.Time                 `json:"endDate,omitempty"`
	CreatedAt            time.Time                  `json:"createdAt"`
	UpdatedAt            time.Time                  `json:"updatedAt"`
}

type AdRotationSettings struct {
	RotationMode string `json:"rotationMode"`
}

type AdTrackRequest struct {
	EventType   string `json:"eventType"` // "impression" | "click" | "close"
	Placement   string `json:"placement"`
	ArticleSlug string `json:"articleSlug,omitempty"`
	PagePath    string `json:"pagePath,omitempty"`
}

type HeroBannerSettings struct {
	MaxSlides     int      `json:"maxSlides"`
	SortBy        string   `json:"sortBy"`
	SelectionMode string   `json:"selectionMode"`
	SelectedSlugs []string `json:"selectedSlugs"`
}

type PaywallSettings struct {
	Enabled   bool `json:"enabled"`
	FreeLimit int  `json:"freeLimit"`
}

type SponsorAd struct {
	ID             string     `json:"id"`
	SponsorName    string     `json:"sponsorName"`
	PicName        string     `json:"picName"`
	Email          string     `json:"email"`
	Whatsapp       string     `json:"whatsapp"`
	Title          string     `json:"title"`
	Description    string     `json:"description"`
	ImageURL       string     `json:"imageUrl"`
	TargetURL      string     `json:"targetUrl"`
	Placement      string     `json:"placement"` // "in-article" | "sidebar"
	PackageName    string     `json:"packageName"`
	Price          int64      `json:"price"`
	Weight         int        `json:"weight"`
	MaxImpressions int        `json:"maxImpressions"`
	Impressions    int        `json:"impressions"`
	Clicks         int        `json:"clicks"`
	Status         string     `json:"status"`        // "pending" | "active" | "completed" | "rejected"
	PaymentStatus  string     `json:"paymentStatus"` // "unpaid" | "paid"
	OrderID        string     `json:"orderId"`
	SnapToken      string     `json:"snapToken"`
	SecretToken    string     `json:"secretToken"`
	SubmittedBy    string     `json:"submittedBy,omitempty"`
	StartDate      time.Time  `json:"startDate"`
	EndDate        *time.Time `json:"endDate,omitempty"`
	CreatedAt      time.Time  `json:"createdAt"`
}

type SponsorAdApplyRequest struct {
	SponsorName string `json:"sponsorName"`
	PicName     string `json:"picName"`
	Email       string `json:"email"`
	Whatsapp    string `json:"whatsapp"`
	Title       string `json:"title"`
	Description string `json:"description"`
	ImageURL    string `json:"imageUrl"`
	TargetURL   string `json:"targetUrl"`
	Placement   string `json:"placement"`
	PackageName string `json:"packageName"`
}

type SponsorAdStatusUpdate struct {
	Status         *string `json:"status,omitempty"`
	PaymentStatus  *string `json:"paymentStatus,omitempty"`
	Weight         *int    `json:"weight,omitempty"`
	MaxImpressions *int    `json:"maxImpressions,omitempty"`
}

type MidtransSettings struct {
	MerchantID         string `json:"midtransMerchantId"`
	ClientKey          string `json:"midtransClientKey"`
	ServerKey          string `json:"midtransServerKey"`
	IsProduction       bool   `json:"midtransIsProduction"`
	AdRotationMode     string `json:"adRotationMode"`
	GoogleClientID     string `json:"googleClientId"`
	GoogleLoginEnabled bool   `json:"googleLoginEnabled"`
}

type MembershipPlan struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Price        int64  `json:"price"`
	DurationDays int    `json:"durationDays"` // 0 = seumur hidup (lifetime)
	Description  string `json:"description"`
	Badge        string `json:"badge,omitempty"`
	Popular      bool   `json:"popular,omitempty"`
	Enabled      bool   `json:"enabled"`
}

type MembershipOrder struct {
	ID            string     `json:"id"`
	UserID        string     `json:"userId"`
	UserName      string     `json:"userName"`
	UserEmail     string     `json:"userEmail"`
	PlanID        string     `json:"planId"`
	PlanName      string     `json:"planName"`
	DurationDays  int        `json:"durationDays"`
	Amount        int64      `json:"amount"`
	PaymentStatus string     `json:"paymentStatus"` // "unpaid" | "paid" | "failed"
	OrderID       string     `json:"orderId"`
	SnapToken     string     `json:"snapToken"`
	PaidAt        *time.Time `json:"paidAt,omitempty"`
	ExpiresAt     *time.Time `json:"expiresAt,omitempty"`
	CreatedAt     time.Time  `json:"createdAt"`
}

type SponsorAdPackage struct {
	ID               string   `json:"id"`
	Name             string   `json:"name"`
	Badge            string   `json:"badge"`
	Price            int64    `json:"price"`
	Weight           int      `json:"weight"`
	MaxImpressions   int      `json:"maxImpressions"`
	PlacementLabel   string   `json:"placementLabel"`
	DefaultPlacement string   `json:"defaultPlacement"`
	Features         []string `json:"features"`
	Recommended      bool     `json:"recommended,omitempty"`
	Enabled          bool     `json:"enabled"`
}
