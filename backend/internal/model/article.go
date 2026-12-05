package model

import (
	"strings"
	"time"
)

type Author struct {
	Name     string `json:"name"`
	Role     string `json:"role"`
	Avatar   string `json:"avatar"`
	Bio      string `json:"bio"`
	Verified bool   `json:"verified,omitempty"`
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
	IsPaid       bool       `json:"isPaid"`
	IsLocked     bool       `json:"isLocked,omitempty"`
	LockedReason string     `json:"lockedReason,omitempty"`
	PublishedAt  time.Time  `json:"publishedAt"`
	UpdatedAt    *time.Time `json:"updatedAt,omitempty"`
	ScheduledAt  *time.Time `json:"scheduledAt,omitempty"`
	Version      int        `json:"version,omitempty"`
	CoverAlt        string     `json:"coverAlt,omitempty"`
	CoverCaption    string     `json:"coverCaption,omitempty"`
	ProductVideoURL string     `json:"productVideoUrl,omitempty"`
	SEO             *PostSEO   `json:"seo,omitempty"`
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
	ParentID    string `json:"parentId,omitempty"`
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
	CoverImage            string     `json:"coverImage,omitempty"`
	Username              string     `json:"username,omitempty"`
	Bio                   string     `json:"bio,omitempty"`
	Location              string     `json:"location,omitempty"`
	Website               string     `json:"website,omitempty"`
	Verified              bool       `json:"verified"`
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
	CoverImage            *string    `json:"coverImage,omitempty"`
	Username              *string    `json:"username,omitempty"`
	Bio                   *string    `json:"bio,omitempty"`
	Location              *string    `json:"location,omitempty"`
	Website               *string    `json:"website,omitempty"`
	Verified              *bool      `json:"verified,omitempty"`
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
	Enabled            bool    `json:"enabled"`
	FreeLimit          int     `json:"freeLimit"`
	VideoFolderEnabled *bool   `json:"videoFolderEnabled,omitempty"`
	VideoMaxSizeMB     float64 `json:"videoMaxSizeMB,omitempty"`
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

type RevenueShareSettings struct {
	Enabled              bool  `json:"enabled"`
	CreatorSharePct      int   `json:"creatorSharePct"` // 0..95 (e.g. 60 = 60% penulis, 40% platform; bisa diubah ke 40%, 70%, dll)
	MinWithdraw          int64 `json:"minWithdraw"`
	WithdrawFee          int64 `json:"withdrawFee"`          // Potongan biaya admin per penarikan (default Rp 2.500)
	PayoutStartDay       int   `json:"payoutStartDay"`       // Tanggal awal pencairan bulanan (default 1)
	PayoutEndDay         int   `json:"payoutEndDay"`         // Tanggal akhir pencairan bulanan (default 5)
	ExcludeAdminFromPool bool  `json:"excludeAdminFromPool"`
}

type AuthorShareEntry struct {
	UserID     string  `json:"userId"`
	UserName   string  `json:"userName"`
	UserEmail  string  `json:"userEmail"`
	ValidViews int64   `json:"validViews"`
	SharePct   float64 `json:"sharePct"`
	Amount     int64   `json:"amount"`
}

type MonthlySettlement struct {
	Month           string             `json:"month"` // YYYY-MM
	TotalRevenue    int64              `json:"totalRevenue"`
	CreatorSharePct int                `json:"creatorSharePct"`
	CreatorPool     int64              `json:"creatorPool"`
	PlatformShare   int64              `json:"platformShare"`
	TotalValidViews int64              `json:"totalValidViews"`
	Entries         []AuthorShareEntry `json:"entries"`
	FinalizedAt     time.Time          `json:"finalizedAt"`
	FinalizedBy     string             `json:"finalizedBy"`
}

type CreatorPayout struct {
	ID           string     `json:"id"`
	UserID       string     `json:"userId"`
	UserName     string     `json:"userName"`
	UserEmail    string     `json:"userEmail"`
	Amount       int64      `json:"amount"`
	AdminFee     int64      `json:"adminFee"`
	NetAmount    int64      `json:"netAmount"`
	ScheduledFor string     `json:"scheduledFor,omitempty"`
	BankName     string     `json:"bankName"`
	AccountNo    string     `json:"accountNo"`
	AccountName  string     `json:"accountName"`
	Status       string     `json:"status"` // "pending" | "paid" | "rejected"
	Note         string     `json:"note,omitempty"`
	CreatedAt    time.Time  `json:"createdAt"`
	ProcessedAt  *time.Time `json:"processedAt,omitempty"`
}

type RevenueShareState struct {
	Settings    RevenueShareSettings        `json:"settings"`
	MonthlyRead map[string]map[string]int64 `json:"monthlyRead"` // month -> authorID -> validViews
	SeenKeys    map[string]string           `json:"seenKeys"`    // "month|articleId|viewerId|YYYY-MM-DD" -> YYYY-MM-DD
	Settlements []MonthlySettlement         `json:"settlements"`
	Payouts     []CreatorPayout             `json:"payouts"`
}

type RevenueShareMonthPreview struct {
	Month           string             `json:"month"`
	TotalRevenue    int64              `json:"totalRevenue"`
	CreatorSharePct int                `json:"creatorSharePct"`
	CreatorPool     int64              `json:"creatorPool"`
	PlatformShare   int64              `json:"platformShare"`
	TotalValidViews int64              `json:"totalValidViews"`
	IsFinalized     bool               `json:"isFinalized"`
	Entries         []AuthorShareEntry `json:"entries"`
}

type CreatorRevenueSummary struct {
	Settings         RevenueShareSettings `json:"settings"`
	CurrentMonth     string               `json:"currentMonth"`
	MonthValidViews  int64                `json:"monthValidViews"`
	MonthPool        int64                `json:"monthPool"`
	TotalMonthViews  int64                `json:"totalMonthViews"`
	EstimatedAmount  int64                `json:"estimatedAmount"`
	TotalFinalized   int64                `json:"totalFinalized"`
	TotalWithdrawn   int64                `json:"totalWithdrawn"`
	PendingWithdraw  int64                `json:"pendingWithdraw"`
	AvailableBalance int64                `json:"availableBalance"`
	Payouts          []CreatorPayout      `json:"payouts"`
}

type SiteCMSBrand struct {
	SiteName         string `json:"siteName"`
	SiteTagline      string `json:"siteTagline"`
	LogoURL          string `json:"logoUrl"`
	LogoMode         string `json:"logoMode"`
	FaviconURL       string `json:"faviconUrl"`
	SidebarTitle     string `json:"sidebarTitle"`
	TitleSuffix      string `json:"titleSuffix"`
	CopyrightText    string `json:"copyrightText"`
	AccentColor      string `json:"accentColor"`
	AccentHoverColor string `json:"accentHoverColor"`
}

type SiteCMSNavbar struct {
	HomeLabel      string `json:"homeLabel"`
	CategoryLabel  string `json:"categoryLabel"`
	PopularLabel   string `json:"popularLabel"`
	CompanyLabel   string `json:"companyLabel"`
	DashboardLabel string `json:"dashboardLabel"`
	WriteLabel     string `json:"writeLabel"`
	LoginLabel     string `json:"loginLabel"`
	RegisterLabel  string `json:"registerLabel"`
}

type SiteCMSLanding struct {
	ViewAllLabel          string `json:"viewAllLabel"`
	EmptyTitle            string `json:"emptyTitle"`
	EmptySubtitle         string `json:"emptySubtitle"`
	EmptyResetLabel       string `json:"emptyResetLabel"`
	NewsletterTitle       string `json:"newsletterTitle"`
	NewsletterSubtitle    string `json:"newsletterSubtitle"`
	NewsletterPlaceholder string `json:"newsletterPlaceholder"`
	NewsletterButton      string `json:"newsletterButton"`
}

type SiteCMSAuth struct {
	ShowcaseImageURL            string `json:"showcaseImageUrl"`
	LoginTitle                  string `json:"loginTitle"`
	LoginSubtitle               string `json:"loginSubtitle"`
	LoginEmailPlaceholder       string `json:"loginEmailPlaceholder"`
	LoginPasswordPlaceholder    string `json:"loginPasswordPlaceholder"`
	RegisterTitle               string `json:"registerTitle"`
	RegisterSubtitle            string `json:"registerSubtitle"`
	RegisterNamePlaceholder     string `json:"registerNamePlaceholder"`
	RegisterEmailPlaceholder    string `json:"registerEmailPlaceholder"`
	RegisterPasswordPlaceholder string `json:"registerPasswordPlaceholder"`
	TermsNotice                 string `json:"termsNotice"`
	PrivacyNotice               string `json:"privacyNotice"`
	FooterCopyright             string `json:"footerCopyright"`
}

type SiteCMSFooter struct {
	Description   string `json:"description"`
	CtaLabel      string `json:"ctaLabel"`
	Col1Title     string `json:"col1Title"`
	Col2Title     string `json:"col2Title"`
	Col3Title     string `json:"col3Title"`
	Col4Title     string `json:"col4Title"`
	CopyrightText string `json:"copyrightText"`
	TwitterURL    string `json:"twitterUrl"`
	GithubURL     string `json:"githubUrl"`
	LinkedinURL   string `json:"linkedinUrl"`
}

type CMSInfoPageSection struct {
	Heading    string   `json:"heading"`
	Paragraphs []string `json:"paragraphs"`
	Bullets    []string `json:"bullets,omitempty"`
}

type CMSInfoPageData struct {
	Slug          string               `json:"slug"`
	Title         string               `json:"title"`
	Subtitle      string               `json:"subtitle"`
	CategoryLabel string               `json:"categoryLabel"` // "Perusahaan" | "Kebijakan"
	Sections      []CMSInfoPageSection `json:"sections"`
}

type SiteCMSConfig struct {
	Brand     SiteCMSBrand               `json:"brand"`
	Navbar    SiteCMSNavbar              `json:"navbar"`
	Landing   SiteCMSLanding             `json:"landing"`
	Auth      SiteCMSAuth                `json:"auth"`
	Footer    SiteCMSFooter              `json:"footer"`
	InfoPages map[string]CMSInfoPageData `json:"infoPages"`
}

type ArticleComment struct {
	ID         string    `json:"id"`
	ArticleID  string    `json:"articleId"`
	Slug       string    `json:"slug"`
	ParentID   string    `json:"parentId,omitempty"`
	UserID     string    `json:"userId"`
	UserName   string    `json:"userName"`
	UserAvatar string    `json:"userAvatar,omitempty"`
	UserRole   string    `json:"userRole,omitempty"`
	IsAuthor   bool      `json:"isAuthor,omitempty"`
	Content    string    `json:"content"`
	CreatedAt  time.Time `json:"createdAt"`
}

type Notification struct {
	ID        string    `json:"id"`
	UserID    string    `json:"userId"`
	Type      string    `json:"type"`
	Title     string    `json:"title"`
	Message   string    `json:"message"`
	Link      string    `json:"link,omitempty"`
	IsRead    bool      `json:"isRead"`
	CreatedAt time.Time `json:"createdAt"`
}

// IsSuppressed returns true for high-volume engagement (likes, follows) and Reels notifications
// that should not flood the user notification bell.
func (n Notification) IsSuppressed() bool {
	t := strings.ToLower(strings.TrimSpace(n.Type))
	switch t {
	case "like", "article_like", "follow", "reel_pending", "reel_approved", "reel_rejected", "reel_comment", "reel_reply":
		return true
	}
	link := strings.ToLower(strings.TrimSpace(n.Link))
	if link == "/reels" || strings.HasPrefix(link, "/reels/") {
		return true
	}
	title := strings.ToLower(strings.TrimSpace(n.Title))
	if strings.Contains(title, "reels baru menunggu moderasi") ||
		strings.Contains(title, "menyukai reels") ||
		strings.Contains(title, "mengomentari reels") {
		return true
	}
	return false
}

type TrafficDayPoint struct {
	Date          string `json:"date"`
	Views         int64  `json:"views"`
	AdImpressions int64  `json:"adImpressions"`
	AdClicks      int64  `json:"adClicks"`
}

type TrafficAnalyticsSummary struct {
	Days            int               `json:"days"`
	TotalViewsAll   int64             `json:"totalViewsAll"`
	Views           int64             `json:"views"`
	PrevViews       int64             `json:"prevViews"`
	AdImpressions   int64             `json:"adImpressions"`
	PrevImpressions int64             `json:"prevImpressions"`
	AdClicks        int64             `json:"adClicks"`
	PrevClicks      int64             `json:"prevClicks"`
	Series          []TrafficDayPoint `json:"series"`
	PrevSeries      []TrafficDayPoint `json:"prevSeries"`
}
