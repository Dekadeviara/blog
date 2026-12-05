package store

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"blog-backend/internal/auth"
	"blog-backend/internal/model"
)

type Store interface {
	ListArticles(query, category string) ([]model.Article, error)
	ListAllArticles(statusFilter string) ([]model.Article, error)
	ListUserArticles(userID string) ([]model.Article, error)
	GetArticleBySlug(slug string) (*model.Article, error)
	CreateArticle(article model.Article) (*model.Article, error)
	UpdateArticle(id string, article model.Article) (*model.Article, error)
	ReviewArticle(id, status, reviewNote string) (*model.Article, error)
	DeleteArticle(id string) error
	IncrementViews(slug string) error
	ToggleArticleLike(slug, actorKey string) (int, bool, error)
	GetLikedArticleIDs(actorKey string) (map[string]bool, error)
	ListCategories() ([]model.Category, error)
	CreateCategory(name, description string) (*model.Category, error)
	DeleteCategory(id string) error
	GetStats() (map[string]interface{}, error)

	ListUsers() ([]model.User, error)
	GetUserByEmail(email string) (*model.User, error)
	GetUserByID(id string) (*model.User, error)
	CreateUser(user model.User) (*model.User, error)
	UpdateUser(id string, updates model.UserUpdate) (*model.User, error)
	DeleteUser(id string) error
	TouchUserLogin(id string) error

	ListSubscribers() ([]model.Subscriber, error)
	CreateSubscriber(email, source string) (*model.Subscriber, error)
	DeleteSubscriber(id string) error

	GetRBACMatrix() (model.RolePermissionsMap, error)
	UpdateRolePermissions(matrix model.RolePermissionsMap) (model.RolePermissionsMap, error)

	ListAds(activeOnly bool) ([]model.AdBanner, error)
	CreateAd(ad model.AdBanner) (*model.AdBanner, error)
	UpdateAd(id string, ad model.AdBanner) (*model.AdBanner, error)
	DeleteAd(id string) error
	TrackAdEvent(id, eventType, placement, articleSlug, pagePath string) (*model.AdBanner, error)
	ResetAdStats(id string) (*model.AdBanner, error)

	GetHeroSettings() (*model.HeroBannerSettings, error)
	UpdateHeroSettings(settings model.HeroBannerSettings) (*model.HeroBannerSettings, error)

	GetPaywallSettings() (*model.PaywallSettings, error)
	UpdatePaywallSettings(settings model.PaywallSettings) (*model.PaywallSettings, error)

	GetAdRotationMode() (string, error)
	UpdateAdRotationMode(mode string) (string, error)

	GetMidtransSettings() (*model.MidtransSettings, error)
	UpdateMidtransSettings(cfg model.MidtransSettings) (*model.MidtransSettings, error)
	CreateSponsorAd(ad model.SponsorAd) (*model.SponsorAd, error)
	ListSponsorAds(activeOnly bool) ([]model.SponsorAd, error)
	ListSponsorAdsByUser(userID string) ([]model.SponsorAd, error)
	GetSponsorAdByID(id string) (*model.SponsorAd, error)
	GetSponsorAdByOrderID(orderID string) (*model.SponsorAd, error)
	GetSponsorAdBySecretToken(token string) (*model.SponsorAd, error)
	RecoverSponsorAds(email, whatsapp string) ([]model.SponsorAd, error)
	UpdateSponsorAdPayment(orderIDOrID, paymentStatus, status string) (*model.SponsorAd, error)
	UpdateSponsorAdStatus(id string, req model.SponsorAdStatusUpdate) (*model.SponsorAd, error)
	IncrementSponsorAdImpression(id string) error
	IncrementSponsorAdClick(id string) (*model.SponsorAd, error)

	ListSeriesArticles(seriesSlug string) ([]model.Article, error)
	BulkUpdateSeries(req model.BulkSeriesUpdate) ([]model.Article, error)

	GetMembershipPlans() ([]model.MembershipPlan, error)
	UpdateMembershipPlans(plans []model.MembershipPlan) ([]model.MembershipPlan, error)
	GetSponsorAdPackages() ([]model.SponsorAdPackage, error)
	UpdateSponsorAdPackages(pkgs []model.SponsorAdPackage) ([]model.SponsorAdPackage, error)
	CreateMembershipOrder(order model.MembershipOrder) (*model.MembershipOrder, error)
	ListMembershipOrders() ([]model.MembershipOrder, error)
	ListMembershipOrdersByUser(userID string) ([]model.MembershipOrder, error)
	GetMembershipOrderByID(id string) (*model.MembershipOrder, error)
	UpdateMembershipOrderPayment(orderIDOrID, paymentStatus string) (*model.MembershipOrder, *model.User, error)

	GetRevenueShareSettings() (*model.RevenueShareSettings, error)
	UpdateRevenueShareSettings(cfg model.RevenueShareSettings) (*model.RevenueShareSettings, error)
	RecordPaidArticleValidView(slug, viewerID string) (bool, error)
	GetAdminRevenueShareOverview(month string) (*model.RevenueShareMonthPreview, []model.MonthlySettlement, []model.CreatorPayout, error)
	FinalizeMonthlyRevenueShare(month, adminID string) (*model.MonthlySettlement, error)
	GetCreatorRevenueSummary(userID string) (*model.CreatorRevenueSummary, error)
	CreateCreatorPayout(user model.User, amount int64, bankName, accountNo, accountName string) (*model.CreatorPayout, error)
	ProcessCreatorPayout(id, status, note string) (*model.CreatorPayout, error)

	GetSiteCMS() (*model.SiteCMSConfig, error)
	UpdateSiteCMS(cfg model.SiteCMSConfig) (*model.SiteCMSConfig, error)
	ResetSiteCMS(section string) (*model.SiteCMSConfig, error)

	ListArticleComments(slug string) ([]model.ArticleComment, error)
	CreateArticleComment(comment model.ArticleComment) (*model.ArticleComment, error)
	DeleteArticleComment(id, requesterID string, isAdmin bool) error

	CreateNotification(n model.Notification) error
	ListUserNotifications(userID string, limit int) ([]model.Notification, int, error)
	MarkNotificationRead(userID, notifID string) error
	MarkAllNotificationsRead(userID string) error

	RecordTrafficHit(metric string, delta int64) error
	GetTrafficAnalytics(days int) (*model.TrafficAnalyticsSummary, error)

	CheckRateLimit(key string, limit int, window time.Duration) (bool, int, error)
	ResetRateLimit(key string) error
	RevokeToken(tokenKey string, expiresAt time.Time) error
	IsTokenRevoked(tokenKey string) (bool, error)

	GetAdCatalog(includeDisabled bool) (*model.AdCatalogResponse, error)
	UpdateAdCatalog(slots []model.AdCatalogSlot, packages []model.AdCatalogPackage) (*model.AdCatalogResponse, error)
	CreateAdCampaignDraft(c model.AdCampaign) (*model.AdCampaign, error)
	UpdateAdCampaignDraft(id string, c model.AdCampaign) (*model.AdCampaign, error)
	GetAdCampaignByID(id string) (*model.AdCampaign, error)
	GetAdCampaignByOrderID(orderID string) (*model.AdCampaign, error)
	GetAdCampaignDetail(id string) (*model.AdCampaignDetail, error)
	ListAdCampaignsByUser(userID string) ([]model.AdCampaign, error)
	ListAllAdCampaigns() ([]model.AdCampaign, []model.AdAuditLog, []model.AdReservation, error)
	AddAdMaterialVersion(m model.AdMaterialVersion, updateCampaign bool) (*model.AdMaterialVersion, error)
	GetAdMaterialByID(id string) (*model.AdMaterialVersion, error)
	SubmitAdCampaignForReview(id, actorID, actorName, actorRole string) (*model.AdCampaign, error)
	ReviewAdCampaign(id, decision, note, adminID, adminName, adminRole string) (*model.AdCampaign, error)
	CreateAdCampaignCheckout(id, orderID, snapToken string, scheduleStart, scheduleEnd, payExpires time.Time, actorID, actorName, actorRole string) (*model.AdCampaign, error)
	ApplyAdCampaignPayment(orderID, paymentStatus string) (*model.AdCampaign, error)
	AdminUpdateAdCampaign(id string, req model.AdCampaignAdminActionRequest, adminID, adminName, adminRole string) (*model.AdCampaign, error)
	ExtendAdCampaignOnce(id, userID, userName, userRole string) (*model.AdCampaign, error)
	ListServableAdCampaigns(placementKey string) ([]model.AdCampaign, error)
	IssueAdValidToken(token model.AdValidToken) error
	ConsumeAdValidImpression(token, campaignID string) (*model.AdCampaign, bool, error)
	RecordAdValidClick(campaignID string) (*model.AdCampaign, error)

	GetArticleByID(id string) (*model.Article, error)
	PublishDueScheduledArticles() (int, error)
	UpdateCategoryWithParent(id, name, description, parentID string) (*model.Category, error)
	DeleteCategoryWithReplacement(id, replacementID string) error
	ListTags() ([]model.Tag, error)
	UpsertTag(name, description string) (*model.Tag, error)
	DeleteTag(id string) error
	ListMediaAssets() ([]model.MediaAsset, error)
	CreateMediaAsset(m model.MediaAsset) (*model.MediaAsset, error)
	UpdateMediaAsset(id, title, altText, caption string) (*model.MediaAsset, error)
	ListPostRevisions(articleID string) ([]model.PostRevision, error)
	SavePostRevision(rev model.PostRevision) error
	RecordSlugRedirect(r model.SlugRedirect) error
	ResolveSlugRedirect(oldSlug string) (*model.SlugRedirect, error)
	ListSlugRedirects() ([]model.SlugRedirect, error)
	CreatePreviewToken(pt model.PreviewToken) error
	GetPreviewToken(token string) (*model.PreviewToken, error)

	ListReels(statusFilter, authorID, category string) ([]model.Reel, error)
	GetReelByID(id string) (*model.Reel, error)
	CreateReel(r model.Reel) (*model.Reel, error)
	UpdateReelStatus(id, status, reviewNote string) (*model.Reel, error)
	DeleteReel(id string) error
	IncrementReelViews(id string) error
	ToggleReelLike(reelID, userID string) (int, bool, error)
	GetLikedReelIDs(userID string) (map[string]bool, error)
	ToggleReelSave(reelID, userID string) (bool, error)
	GetSavedReelIDs(userID string) (map[string]bool, error)
	ListSavedReels(userID string) ([]model.Reel, error)
	ListReelComments(reelID string) ([]model.ReelComment, error)
	CreateReelComment(c model.ReelComment) (*model.ReelComment, error)
	DeleteReelComment(reelID, commentID, requesterID string, isAdmin bool) error
	ToggleReelCommentLike(reelID, commentID, userID string) (int, bool, error)
	GetLikedReelCommentIDs(reelID, userID string) (map[string]bool, error)

	GetUserByUsernameOrID(identifier string) (*model.User, error)
	FollowUser(followerID, followingID string) error
	UnfollowUser(followerID, followingID string) error
	IsFollowing(followerID, followingID string) bool
	GetFollowCounts(userID string) (int, int)
	ListFollowers(userID, viewerID string) ([]model.FollowUserSummary, error)
	ListFollowing(userID, viewerID string) ([]model.FollowUserSummary, error)

	GetGSCStateJSON() ([]byte, error)
	SaveGSCStateJSON(payload []byte) error

	RecordCategoryInterest(actorKey, category string, delta int) error
	GetTopCategoryInterests(actorKey string, limit int) ([]string, error)

	GetDagangBotConfig() (*model.DagangBotConfig, error)
	UpdateDagangBotConfig(cfg model.DagangBotConfig) (*model.DagangBotConfig, error)
	ListDagangBotLogs(limit int) ([]model.DagangBotRequestLog, error)
	AppendDagangBotLog(entry model.DagangBotRequestLog) error
}

type userRecord struct {
	ID                    string     `json:"id"`
	Name                  string     `json:"name"`
	Email                 string     `json:"email"`
	PasswordHash          string     `json:"passwordHash"`
	Role                  string     `json:"role"`
	Status                string     `json:"status"`
	SubscriptionTier      string     `json:"subscriptionTier"`
	SubscriptionExpiresAt *time.Time `json:"subscriptionExpiresAt,omitempty"`
	Avatar                string     `json:"avatar"`
	CoverImage            string     `json:"coverImage,omitempty"`
	Username              string     `json:"username,omitempty"`
	Bio                   string     `json:"bio,omitempty"`
	Location              string     `json:"location,omitempty"`
	Website               string     `json:"website,omitempty"`
	CreatedAt             time.Time  `json:"createdAt"`
	LastLoginAt           *time.Time `json:"lastLoginAt,omitempty"`
}

func NormalizeSubscriptionTier(tier string) string {
	switch strings.ToLower(strings.TrimSpace(tier)) {
	case "premium", "paid", "pro":
		return "premium"
	default:
		return "free"
	}
}

func toUserRecord(u model.User) userRecord {
	return userRecord{
		ID:                    u.ID,
		Name:                  u.Name,
		Email:                 u.Email,
		PasswordHash:          u.PasswordHash,
		Role:                  u.Role,
		Status:                u.Status,
		SubscriptionTier:      NormalizeSubscriptionTier(u.SubscriptionTier),
		SubscriptionExpiresAt: u.SubscriptionExpiresAt,
		Avatar:                u.Avatar,
		CoverImage:            u.CoverImage,
		Username:              u.Username,
		Bio:                   u.Bio,
		Location:              u.Location,
		Website:               u.Website,
		CreatedAt:             u.CreatedAt,
		LastLoginAt:           u.LastLoginAt,
	}
}

func (r userRecord) toModel() model.User {
	tier := NormalizeSubscriptionTier(r.SubscriptionTier)
	if tier == "premium" && r.SubscriptionExpiresAt != nil && r.SubscriptionExpiresAt.Before(time.Now().UTC()) {
		tier = "free"
	}
	return model.User{
		ID:                    r.ID,
		Name:                  r.Name,
		Email:                 r.Email,
		PasswordHash:          r.PasswordHash,
		Role:                  r.Role,
		Status:                r.Status,
		SubscriptionTier:      tier,
		SubscriptionExpiresAt: r.SubscriptionExpiresAt,
		Avatar:                r.Avatar,
		CoverImage:            r.CoverImage,
		Username:              r.Username,
		Bio:                   r.Bio,
		Location:              r.Location,
		Website:               r.Website,
		CreatedAt:             r.CreatedAt,
		LastLoginAt:           r.LastLoginAt,
	}
}

type FileStore struct {
	mu                    sync.RWMutex
	filePath              string
	usersPath             string
	subscribersPath       string
	categoriesPath        string
	rbacPath              string
	adsPath               string
	heroSettingsPath      string
	paywallSettingsPath   string
	adSettingsPath        string
	midtransSettingsPath  string
	sponsorAdsPath        string
	sponsorAdPackagesPath string
	membershipPlansPath   string
	membershipOrdersPath  string
	articleLikesPath      string
	revenueSharePath      string
	siteCMSPath           string
	commentsPath          string
	notificationsPath     string
	trafficDailyPath      string
	articles              []model.Article
	users                 []model.User
	subscribers           []model.Subscriber
	categories            []model.Category
	rbac                  model.RolePermissionsMap
	ads                   []model.AdBanner
	sponsorAds            []model.SponsorAd
	sponsorAdPackages     []model.SponsorAdPackage
	membershipPlans       []model.MembershipPlan
	membershipOrders      []model.MembershipOrder
	articleLikes          map[string]map[string]bool
	comments              []model.ArticleComment
	notifications         []model.Notification
	trafficDaily          map[string]*model.TrafficDayPoint
	rateLimits            map[string]*rateLimitEntry
	revokedTokens         map[string]time.Time
	heroSettings          model.HeroBannerSettings
	paywallSettings       model.PaywallSettings
	midtransSettings      model.MidtransSettings
	adRotationMode        string
	revenueShareState     model.RevenueShareState
	siteCMS               model.SiteCMSConfig
	reelsPath             string
	reels                 []model.Reel
	reelLikes             map[string]map[string]bool
	reelSaves             map[string]map[string]bool
	reelComments          map[string][]model.ReelComment
	reelCommentLikes      map[string]map[string]bool
}

func NormalizeAdRotationMode(mode string) string {
	switch strings.ToLower(strings.TrimSpace(mode)) {
	case "random", "a":
		return "random"
	case "capped", "c":
		return "capped"
	case "smart_interest", "smart", "d":
		return "smart_interest"
	default:
		return "weighted"
	}
}

func boolPtr(v bool) *bool {
	return &v
}

func defaultPaywallSettings() model.PaywallSettings {
	return model.PaywallSettings{
		Enabled:            true,
		FreeLimit:          10,
		VideoFolderEnabled: boolPtr(true),
		VideoMaxSizeMB:     1.3,
	}
}

func normalizePaywallSettings(input model.PaywallSettings) model.PaywallSettings {
	out := input
	if out.FreeLimit < 0 {
		out.FreeLimit = 0
	}
	if out.FreeLimit > 1000 {
		out.FreeLimit = 1000
	}
	if out.VideoFolderEnabled == nil {
		out.VideoFolderEnabled = boolPtr(true)
	} else {
		v := *out.VideoFolderEnabled
		out.VideoFolderEnabled = &v
	}
	if out.VideoMaxSizeMB <= 0 {
		out.VideoMaxSizeMB = 1.3
	}
	if out.VideoMaxSizeMB < 0.1 {
		out.VideoMaxSizeMB = 0.1
	}
	if out.VideoMaxSizeMB > 20 {
		out.VideoMaxSizeMB = 20
	}
	out.VideoMaxSizeMB = math.Round(out.VideoMaxSizeMB*10) / 10
	return out
}

func defaultHeroSettings() model.HeroBannerSettings {
	return model.HeroBannerSettings{
		MaxSlides:     5,
		SortBy:        "latest",
		SelectionMode: "auto_category",
		SelectedSlugs: []string{},
	}
}

func normalizeHeroSettings(input model.HeroBannerSettings) model.HeroBannerSettings {
	out := input
	if out.MaxSlides < 1 {
		out.MaxSlides = 5
	}
	if out.MaxSlides > 15 {
		out.MaxSlides = 15
	}
	switch out.SortBy {
	case "latest", "most_viewed":
	default:
		out.SortBy = "latest"
	}
	switch out.SelectionMode {
	case "auto_category", "auto_all", "manual":
	default:
		out.SelectionMode = "auto_category"
	}
	seen := make(map[string]bool)
	cleanSlugs := make([]string, 0, len(out.SelectedSlugs))
	for _, s := range out.SelectedSlugs {
		s = strings.TrimSpace(s)
		if s != "" && !seen[s] {
			seen[s] = true
			cleanSlugs = append(cleanSlugs, s)
		}
	}
	out.SelectedSlugs = cleanSlugs
	return out
}

func NewFileStore(storagePath string) (*FileStore, error) {
	dir := filepath.Dir(storagePath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create directory: %w", err)
	}

	fs := &FileStore{
		filePath:              storagePath,
		usersPath:             filepath.Join(dir, "users.json"),
		subscribersPath:       filepath.Join(dir, "subscribers.json"),
		categoriesPath:        filepath.Join(dir, "categories.json"),
		rbacPath:              filepath.Join(dir, "rbac.json"),
		adsPath:               filepath.Join(dir, "ads.json"),
		heroSettingsPath:      filepath.Join(dir, "hero_settings.json"),
		paywallSettingsPath:   filepath.Join(dir, "paywall_settings.json"),
		adSettingsPath:        filepath.Join(dir, "ad_settings.json"),
		midtransSettingsPath:  filepath.Join(dir, "midtrans_settings.json"),
		sponsorAdsPath:        filepath.Join(dir, "sponsor_ads.json"),
		sponsorAdPackagesPath: filepath.Join(dir, "sponsor_ad_packages.json"),
		membershipPlansPath:   filepath.Join(dir, "membership_plans.json"),
		membershipOrdersPath:  filepath.Join(dir, "membership_orders.json"),
		articleLikesPath:      filepath.Join(dir, "article_likes.json"),
		revenueSharePath:      filepath.Join(dir, "revenue_share.json"),
		siteCMSPath:           filepath.Join(dir, "site_cms.json"),
		commentsPath:          filepath.Join(dir, "article_comments.json"),
		notificationsPath:     filepath.Join(dir, "notifications.json"),
		trafficDailyPath:      filepath.Join(dir, "traffic_daily.json"),
		articles:              []model.Article{},
		users:                 []model.User{},
		subscribers:           []model.Subscriber{},
		categories:            []model.Category{},
		rbac:                  DefaultRBACMatrix(),
		ads:                   []model.AdBanner{},
		sponsorAds:            []model.SponsorAd{},
		sponsorAdPackages:     DefaultSponsorAdPackages(),
		membershipPlans:       DefaultMembershipPlans(),
		membershipOrders:      []model.MembershipOrder{},
		articleLikes:          make(map[string]map[string]bool),
		comments:              []model.ArticleComment{},
		notifications:         []model.Notification{},
		trafficDaily:          make(map[string]*model.TrafficDayPoint),
		rateLimits:            make(map[string]*rateLimitEntry),
		revokedTokens:         make(map[string]time.Time),
		heroSettings:          defaultHeroSettings(),
		paywallSettings:       defaultPaywallSettings(),
		midtransSettings:      defaultMidtransSettings(),
		adRotationMode:        "weighted",
		revenueShareState:     defaultRevenueShareState(),
		siteCMS:               DefaultSiteCMSConfig(),
		reelsPath:             filepath.Join(filepath.Dir(storagePath), "reels.json"),
		reels:                 []model.Reel{},
		reelLikes:             make(map[string]map[string]bool),
		reelSaves:             make(map[string]map[string]bool),
		reelComments:          make(map[string][]model.ReelComment),
		reelCommentLikes:      make(map[string]map[string]bool),
	}

	if _, err := os.Stat(storagePath); os.IsNotExist(err) {
		fs.articles = seedArticles()
		if err := fs.persist(); err != nil {
			return nil, fmt.Errorf("failed to write initial seed data: %w", err)
		}
	} else {
		data, err := os.ReadFile(storagePath)
		if err != nil {
			return nil, fmt.Errorf("failed to read data file: %w", err)
		}
		if err := json.Unmarshal(data, &fs.articles); err != nil {
			return nil, fmt.Errorf("failed to parse json data: %w", err)
		}
	}

	if _, err := os.Stat(fs.usersPath); os.IsNotExist(err) {
		fs.users = seedDefaultUsers()
		if err := fs.persistUsers(); err != nil {
			return nil, fmt.Errorf("failed to write initial users: %w", err)
		}
	} else if data, err := os.ReadFile(fs.usersPath); err == nil {
		var recs []userRecord
		if err := json.Unmarshal(data, &recs); err == nil {
			for _, r := range recs {
				fs.users = append(fs.users, r.toModel())
			}
		}
		// Normalize legacy roles and ensure default admin@gmail.com is super_admin
		hasAdmin := false
		changed := false
		for idx := range fs.users {
			normalized := normalizeRole(fs.users[idx].Role)
			if strings.EqualFold(fs.users[idx].Email, "admin@gmail.com") {
				hasAdmin = true
				if normalized != "super_admin" {
					normalized = "super_admin"
				}
			}
			if normalized != fs.users[idx].Role {
				fs.users[idx].Role = normalized
				changed = true
			}
		}
		if !hasAdmin && os.Getenv("VERCEL") == "" {
			adminHash, _ := auth.HashPassword(initialAdminSeedPassword())
			fs.users = append([]model.User{{
				ID:           "usr-admin-001",
				Name:         "Super Admin Polindra",
				Email:        "admin@gmail.com",
				PasswordHash: adminHash,
				Role:         "super_admin",
				Status:       "active",
				Avatar:       "https://images.unsplash.com/photo-1560250097-0b93528c311a?q=80&w=200&auto=format&fit=crop",
				CreatedAt:    time.Now(),
			}}, fs.users...)
			changed = true
		}
		if changed {
			_ = fs.persistUsers()
		}
	}

	if data, err := os.ReadFile(fs.subscribersPath); err == nil {
		_ = json.Unmarshal(data, &fs.subscribers)
	}

	if _, err := os.Stat(fs.categoriesPath); os.IsNotExist(err) {
		fs.categories = defaultCategories()
		if err := fs.persistCategories(); err != nil {
			return nil, fmt.Errorf("failed to write initial categories: %w", err)
		}
	} else if data, err := os.ReadFile(fs.categoriesPath); err == nil {
		_ = json.Unmarshal(data, &fs.categories)
	}

	if _, err := os.Stat(fs.rbacPath); os.IsNotExist(err) {
		fs.rbac = DefaultRBACMatrix()
		if err := fs.persistRBAC(); err != nil {
			return nil, fmt.Errorf("failed to write initial rbac: %w", err)
		}
	} else if data, err := os.ReadFile(fs.rbacPath); err == nil {
		var loaded model.RolePermissionsMap
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.rbac = sanitizeRBACMatrix(loaded)
		}
	}

	if _, err := os.Stat(fs.adsPath); os.IsNotExist(err) {
		fs.ads = seedDefaultAds()
		if err := fs.persistAds(); err != nil {
			return nil, fmt.Errorf("failed to write initial ads: %w", err)
		}
		// One-time upgrade: grant ads:manage to admin when initializing ads.json for the first time
		hasAdsManage := false
		for _, p := range fs.rbac["admin"] {
			if p == "ads:manage" {
				hasAdsManage = true
				break
			}
		}
		if !hasAdsManage {
			fs.rbac["admin"] = append(fs.rbac["admin"], "ads:manage")
			_ = fs.persistRBAC()
		}
	} else if data, err := os.ReadFile(fs.adsPath); err == nil {
		_ = json.Unmarshal(data, &fs.ads)
	}

	if data, err := os.ReadFile(fs.heroSettingsPath); err == nil {
		var loaded model.HeroBannerSettings
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.heroSettings = normalizeHeroSettings(loaded)
		}
	}

	if data, err := os.ReadFile(fs.paywallSettingsPath); err == nil {
		var loaded model.PaywallSettings
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.paywallSettings = normalizePaywallSettings(loaded)
		}
	}

	if data, err := os.ReadFile(fs.adSettingsPath); err == nil {
		var loaded model.AdRotationSettings
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.adRotationMode = NormalizeAdRotationMode(loaded.RotationMode)
		}
	}

	if data, err := os.ReadFile(fs.midtransSettingsPath); err == nil {
		var loaded model.MidtransSettings
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.midtransSettings = normalizeMidtransSettings(loaded)
		}
	}

	if data, err := os.ReadFile(fs.sponsorAdsPath); err == nil {
		_ = json.Unmarshal(data, &fs.sponsorAds)
	}

	if data, err := os.ReadFile(fs.sponsorAdPackagesPath); err == nil {
		var loaded []model.SponsorAdPackage
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.sponsorAdPackages = NormalizeSponsorAdPackages(loaded)
		}
	}

	if data, err := os.ReadFile(fs.membershipPlansPath); err == nil {
		var loaded []model.MembershipPlan
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.membershipPlans = NormalizeMembershipPlans(loaded)
		}
	}

	if data, err := os.ReadFile(fs.membershipOrdersPath); err == nil {
		_ = json.Unmarshal(data, &fs.membershipOrders)
	}

	if data, err := os.ReadFile(fs.articleLikesPath); err == nil {
		var loaded map[string]map[string]bool
		if err := json.Unmarshal(data, &loaded); err == nil && loaded != nil {
			fs.articleLikes = loaded
		}
	}

	if data, err := os.ReadFile(fs.revenueSharePath); err == nil {
		var loaded model.RevenueShareState
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.revenueShareState = normalizeRevenueShareState(loaded)
		}
	}

	if data, err := os.ReadFile(fs.siteCMSPath); err == nil {
		var loaded model.SiteCMSConfig
		if err := json.Unmarshal(data, &loaded); err == nil {
			fs.siteCMS = NormalizeSiteCMSConfig(loaded)
		}
	}

	if data, err := os.ReadFile(fs.commentsPath); err == nil {
		_ = json.Unmarshal(data, &fs.comments)
	}

	if data, err := os.ReadFile(fs.notificationsPath); err == nil {
		_ = json.Unmarshal(data, &fs.notifications)
	}

	if data, err := os.ReadFile(fs.trafficDailyPath); err == nil {
		var loaded map[string]*model.TrafficDayPoint
		if err := json.Unmarshal(data, &loaded); err == nil && loaded != nil {
			fs.trafficDaily = loaded
		}
	}

	fs.loadReelsFromDisk()

	return fs, nil
}

func (fs *FileStore) persist() error {
	data, err := json.MarshalIndent(fs.articles, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.filePath, data, 0644)
}

func (fs *FileStore) persistUsers() error {
	recs := make([]userRecord, 0, len(fs.users))
	for _, u := range fs.users {
		recs = append(recs, toUserRecord(u))
	}
	data, err := json.MarshalIndent(recs, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.usersPath, data, 0644)
}

func (fs *FileStore) persistSubscribers() error {
	data, err := json.MarshalIndent(fs.subscribers, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.subscribersPath, data, 0644)
}

func (fs *FileStore) persistCategories() error {
	data, err := json.MarshalIndent(fs.categories, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.categoriesPath, data, 0644)
}

func (fs *FileStore) persistRBAC() error {
	data, err := json.MarshalIndent(fs.rbac, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.rbacPath, data, 0644)
}

func AllPermissions() []model.PermissionDefinition {
	return []model.PermissionDefinition{
		{
			Key:         "articles:create",
			Label:       "Tulis & Kirim Artikel",
			Description: "Membuat artikel baru (Pembaca masuk antrean konfirmasi admin; Penulis & Admin langsung tayang).",
		},
		{
			Key:         "articles:manage",
			Label:       "Kelola Semua Artikel",
			Description: "Mengedit isi artikel, mengatur status Featured, dan menghapus artikel.",
		},
		{
			Key:         "categories:manage",
			Label:       "Kelola Kategori Blog",
			Description: "Menambahkan dan menghapus kategori topik pada blog.",
		},
		{
			Key:         "subscribers:manage",
			Label:       "Kelola Newsletter",
			Description: "Melihat daftar subscriber, export CSV, dan menghapus email.",
		},
		{
			Key:         "users:manage",
			Label:       "Kelola Akun Pengguna",
			Description: "Melihat daftar akun, menambah, mengubah status/role, dan menghapus akun.",
		},
		{
			Key:         "ads:manage",
			Label:       "Kelola Iklan & Promo",
			Description: "Mengatur banner/popup iklan, link tujuan, posisi desktop, ukuran, dan melihat statistik tayang/klik.",
		},
		{
			Key:         "settings:manage",
			Label:       "Kelola CMS, SEO & Pengaturan",
			Description: "Mengatur tampilan CMS, SEO, Sitemap/GSC, dan pengaturan paywall.",
		},
		{
			Key:         "rbac:manage",
			Label:       "Kelola RBAC & Admin",
			Description: "Mengatur matriks hak akses role, menambah role custom, dan mengelola akun tingkat Admin.",
		},
	}
}

func IsValidCustomRoleKey(raw string) (string, bool) {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = strings.ReplaceAll(s, " ", "_")
	s = strings.ReplaceAll(s, "-", "_")
	if len(s) < 2 || len(s) > 32 {
		return "", false
	}
	switch s {
	case "super_admin", "superadmin", "admin", "penulis", "author", "pembaca", "member":
		return "", false
	}
	for i := 0; i < len(s); i++ {
		ch := s[i]
		if i == 0 {
			if ch < 'a' || ch > 'z' {
				return "", false
			}
			continue
		}
		if !((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_') {
			return "", false
		}
	}
	return s, true
}

func DefaultRBACMatrix() model.RolePermissionsMap {
	allKeys := make([]string, 0, len(AllPermissions()))
	for _, p := range AllPermissions() {
		allKeys = append(allKeys, p.Key)
	}
	return model.RolePermissionsMap{
		"super_admin": allKeys,
		"admin": []string{
			"articles:create",
			"articles:manage",
			"categories:manage",
			"subscribers:manage",
			"users:manage",
			"ads:manage",
			"settings:manage",
		},
		"penulis": []string{
			"articles:create",
		},
		"pembaca": []string{
			"articles:create",
		},
	}
}

func sanitizeRBACMatrix(input model.RolePermissionsMap) model.RolePermissionsMap {
	defaults := DefaultRBACMatrix()
	validPerm := make(map[string]bool)
	for _, p := range AllPermissions() {
		validPerm[p.Key] = true
	}

	filterPerms := func(rawList []string) []string {
		seen := make(map[string]bool)
		clean := make([]string, 0, len(rawList))
		for _, perm := range rawList {
			if validPerm[perm] && !seen[perm] {
				seen[perm] = true
				clean = append(clean, perm)
			}
		}
		return clean
	}

	out := make(model.RolePermissionsMap, len(input)+4)
	for _, role := range []string{"super_admin", "admin", "penulis", "pembaca"} {
		if role == "super_admin" {
			out[role] = append([]string(nil), defaults["super_admin"]...)
			continue
		}
		rawList, ok := input[role]
		if !ok {
			out[role] = append([]string(nil), defaults[role]...)
			continue
		}
		out[role] = filterPerms(rawList)
	}
	for rawRole, rawList := range input {
		if slug, ok := IsValidCustomRoleKey(rawRole); ok {
			out[slug] = filterPerms(rawList)
		}
	}
	return out
}

func copyRBACMatrix(src model.RolePermissionsMap) model.RolePermissionsMap {
	out := make(model.RolePermissionsMap, len(src))
	for k, v := range src {
		cp := make([]string, len(v))
		copy(cp, v)
		out[k] = cp
	}
	return out
}

func defaultCategories() []model.Category {
	return []model.Category{
		{ID: "design", Name: "Design", Slug: "design", Description: "UI/UX, design systems & critiques"},
		{ID: "product", Name: "Product", Slug: "product", Description: "Product strategy, roadmap & vision"},
		{ID: "dev", Name: "Development", Slug: "development", Description: "Software engineering, cloud & architecture"},
		{ID: "growth", Name: "Business Growth", Slug: "business-growth", Description: "Scalable growth, operations & KPIs"},
		{ID: "support", Name: "Customer Support", Slug: "customer-support", Description: "Customer success & retention"},
		{ID: "leadership", Name: "Leadership", Slug: "leadership", Description: "Culture, mentorship & tech leadership"},
		{ID: "management", Name: "Management", Slug: "management", Description: "Agile, project management & execution"},
		{ID: "interviews", Name: "Interviews", Slug: "interviews", Description: "Conversations with founders & experts"},
	}
}

func slugifyCategory(name string) string {
	s := strings.ToLower(strings.TrimSpace(name))
	var b strings.Builder
	prevDash := false
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			prevDash = false
		} else if !prevDash && b.Len() > 0 {
			b.WriteByte('-')
			prevDash = true
		}
	}
	return strings.Trim(b.String(), "-")
}

func normalizeRoleForMatrix(role string, known model.RolePermissionsMap) string {
	lower := strings.ToLower(strings.TrimSpace(role))
	if slug, ok := IsValidCustomRoleKey(lower); ok {
		if known != nil {
			if _, exists := known[slug]; exists {
				return slug
			}
		}
	}
	return normalizeRole(role)
}
func normalizeRole(role string) string {
	switch strings.ToLower(strings.TrimSpace(role)) {
	case "super_admin", "super admin", "superadmin":
		return "super_admin"
	case "admin", "editor":
		return "admin"
	case "penulis", "author":
		return "penulis"
	case "pembaca", "member", "":
		return "pembaca"
	default:
		return "pembaca"
	}
}

func initialAdminSeedPassword() string {
	if pw := strings.TrimSpace(os.Getenv("ADMIN_DEFAULT_PASSWORD")); pw != "" {
		return pw
	}
	if os.Getenv("VERCEL") != "" {
		buf := make([]byte, 16)
		_, _ = rand.Read(buf)
		log.Println("[store] PERINGATAN: ADMIN_DEFAULT_PASSWORD tidak diset di production; akun seed memakai password acak.")
		return "adm_" + hex.EncodeToString(buf)
	}
	return "admin123"
}

func seedDefaultUsers() []model.User {
	pw := initialAdminSeedPassword()
	superHash, _ := auth.HashPassword(pw)
	adminHash, _ := auth.HashPassword(pw)
	now := time.Now()
	return []model.User{
		{
			ID:           "usr-superadmin-001",
			Name:         "Super Admin Polindra",
			Email:        "admin@gmail.com",
			PasswordHash: superHash,
			Role:         "super_admin",
			Status:       "active",
			Avatar:       "https://images.unsplash.com/photo-1560250097-0b93528c311a?q=80&w=200&auto=format&fit=crop",
			CreatedAt:    now.Add(-96 * time.Hour),
		},
		{
			ID:           "usr-admin-002",
			Name:         "Admin Polindra",
			Email:        "admin2@gmail.com",
			PasswordHash: adminHash,
			Role:         "admin",
			Status:       "active",
			Avatar:       "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop",
			CreatedAt:    now.Add(-72 * time.Hour),
		},
	}
}

func effectiveArticleStatus(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "draft":
		return "draft"
	case "pending":
		return "pending"
	case "scheduled":
		return "scheduled"
	case "rejected":
		return "rejected"
	case "trash":
		return "trash"
	case "published", "":
		return "published"
	default:
		return "published"
	}
}

func (fs *FileStore) ListArticles(query, category string) ([]model.Article, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	var result []model.Article
	q := strings.ToLower(strings.TrimSpace(query))
	cat := strings.ToLower(strings.TrimSpace(category))

	for _, a := range fs.articles {
		if effectiveArticleStatus(a.Status) != "published" {
			continue
		}
		matchTag := false
		for _, t := range a.Tags {
			if strings.Contains(strings.ToLower(t), q) {
				matchTag = true
				break
			}
		}

		matchQuery := q == "" ||
			strings.Contains(strings.ToLower(a.Title), q) ||
			strings.Contains(strings.ToLower(a.Summary), q) ||
			strings.Contains(strings.ToLower(a.Content), q) ||
			strings.Contains(strings.ToLower(a.Category), q) ||
			matchTag

		matchCategory := cat == "" || cat == "semua" || cat == "view all" || cat == "all" || strings.ToLower(a.Category) == cat

		if matchQuery && matchCategory {
			a.Status = "published"
			result = append(result, a)
		}
	}

	return result, nil
}

func (fs *FileStore) ListAllArticles(statusFilter string) ([]model.Article, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	filter := strings.ToLower(strings.TrimSpace(statusFilter))
	var pending []model.Article
	var others []model.Article
	for _, a := range fs.articles {
		st := effectiveArticleStatus(a.Status)
		a.Status = st
		if filter != "" && filter != "all" && st != filter {
			continue
		}
		if st == "pending" {
			pending = append(pending, a)
		} else {
			others = append(others, a)
		}
	}
	return append(pending, others...), nil
}

func (fs *FileStore) ListUserArticles(userID string) ([]model.Article, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	var out []model.Article
	for _, a := range fs.articles {
		if a.SubmittedBy == userID {
			a.Status = effectiveArticleStatus(a.Status)
			out = append(out, a)
		}
	}
	return out, nil
}

func (fs *FileStore) GetArticleBySlug(slug string) (*model.Article, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	for _, a := range fs.articles {
		if a.Slug == slug && effectiveArticleStatus(a.Status) == "published" {
			a.Status = "published"
			return &a, nil
		}
	}
	return nil, errors.New("article not found")
}

func (fs *FileStore) IncrementViews(slug string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.articles {
		if fs.articles[i].Slug == slug {
			fs.articles[i].Views++
			fs.recordTrafficHitLocked("views", 1)
			return fs.persist()
		}
	}
	return errors.New("article not found")
}

func (fs *FileStore) persistArticleLikes() error {
	data, err := json.MarshalIndent(fs.articleLikes, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.articleLikesPath, data, 0644)
}

func (fs *FileStore) ToggleArticleLike(slug, actorKey string) (int, bool, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	cleanSlug := strings.TrimSpace(slug)
	cleanActor := strings.TrimSpace(actorKey)
	if cleanActor == "" {
		return 0, false, errors.New("identitas pengunjung wajib diisi")
	}
	for i := range fs.articles {
		if fs.articles[i].Slug == cleanSlug {
			if fs.articleLikes == nil {
				fs.articleLikes = make(map[string]map[string]bool)
			}
			actors := fs.articleLikes[fs.articles[i].ID]
			if actors == nil {
				actors = make(map[string]bool)
				fs.articleLikes[fs.articles[i].ID] = actors
			}
			likedNow := !actors[cleanActor]
			if likedNow {
				actors[cleanActor] = true
			} else {
				delete(actors, cleanActor)
			}
			fs.articles[i].Likes = len(actors)
			_ = fs.persist()
			_ = fs.persistArticleLikes()
			return fs.articles[i].Likes, likedNow, nil
		}
	}
	return 0, false, errors.New("artikel tidak ditemukan")
}

func (fs *FileStore) GetLikedArticleIDs(actorKey string) (map[string]bool, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	out := make(map[string]bool)
	cleanActor := strings.TrimSpace(actorKey)
	if cleanActor == "" {
		return out, nil
	}
	for artID, actors := range fs.articleLikes {
		if actors[cleanActor] {
			out[artID] = true
		}
	}
	return out, nil
}

func (fs *FileStore) CreateArticle(article model.Article) (*model.Article, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	if article.ID == "" {
		article.ID = fmt.Sprintf("art-%d", time.Now().UnixNano())
	}
	if article.Slug == "" {
		article.Slug = slugifyCategory(article.Title)
	}
	for _, existing := range fs.articles {
		if existing.Slug == article.Slug {
			article.Slug = fmt.Sprintf("%s-%d", article.Slug, time.Now().Unix()%100000)
			break
		}
	}
	if article.Status == "" {
		article.Status = "published"
	} else {
		article.Status = effectiveArticleStatus(article.Status)
	}
	if article.PublishedAt.IsZero() {
		article.PublishedAt = time.Now()
	}
	article.SeriesTitle = strings.TrimSpace(article.SeriesTitle)
	if article.SeriesTitle != "" && strings.TrimSpace(article.SeriesSlug) == "" {
		article.SeriesSlug = slugifyCategory(article.SeriesTitle)
	}
	if article.SeriesSlug != "" && article.SeriesOrder < 1 {
		article.SeriesOrder = 1
	}

	fs.articles = append([]model.Article{article}, fs.articles...)
	if err := fs.persist(); err != nil {
		return nil, err
	}
	return &article, nil
}

func (fs *FileStore) UpdateArticle(id string, article model.Article) (*model.Article, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.articles {
		if fs.articles[i].ID == id || fs.articles[i].Slug == id {
			if article.Title != "" {
				fs.articles[i].Title = article.Title
			}
			if strings.TrimSpace(article.Slug) != "" && article.Slug != fs.articles[i].Slug {
				fs.articles[i].Slug = slugifyCategory(article.Slug)
			}
			if article.Summary != "" {
				fs.articles[i].Summary = article.Summary
			}
			if article.Content != "" {
				fs.articles[i].Content = article.Content
			}
			if article.Category != "" {
				fs.articles[i].Category = article.Category
			}
			if article.CoverImage != "" {
				fs.articles[i].CoverImage = article.CoverImage
			}
			if article.CoverAlt != "" || article.CoverImage != "" {
				fs.articles[i].CoverAlt = article.CoverAlt
			}
			if article.CoverCaption != "" || article.CoverImage != "" {
				fs.articles[i].CoverCaption = article.CoverCaption
			}
			fs.articles[i].ProductVideoURL = strings.TrimSpace(article.ProductVideoURL)
			if article.ReadTime != "" {
				fs.articles[i].ReadTime = article.ReadTime
			}
			if article.Tags != nil {
				fs.articles[i].Tags = article.Tags
			}
			if article.Status != "" {
				fs.articles[i].Status = effectiveArticleStatus(article.Status)
			}
			if article.ScheduledAt != nil {
				t := article.ScheduledAt.UTC()
				fs.articles[i].ScheduledAt = &t
			} else if fs.articles[i].Status != "scheduled" {
				fs.articles[i].ScheduledAt = nil
			}
			if article.SEO != nil {
				fs.articles[i].SEO = article.SEO
			}
			if fs.articles[i].Version < 1 {
				fs.articles[i].Version = 1
			}
			fs.articles[i].Version++
			now := time.Now().UTC()
			fs.articles[i].UpdatedAt = &now
			if article.ReviewNote != "" {
				fs.articles[i].ReviewNote = article.ReviewNote
			}
			fs.articles[i].SeriesTitle = strings.TrimSpace(article.SeriesTitle)
			if fs.articles[i].SeriesTitle != "" {
				if strings.TrimSpace(article.SeriesSlug) != "" {
					fs.articles[i].SeriesSlug = strings.TrimSpace(article.SeriesSlug)
				} else {
					fs.articles[i].SeriesSlug = slugifyCategory(fs.articles[i].SeriesTitle)
				}
				if article.SeriesOrder > 0 {
					fs.articles[i].SeriesOrder = article.SeriesOrder
				} else if fs.articles[i].SeriesOrder < 1 {
					fs.articles[i].SeriesOrder = 1
				}
			} else {
				fs.articles[i].SeriesSlug = ""
				fs.articles[i].SeriesOrder = 0
			}
			fs.articles[i].IsPaid = article.IsPaid
			fs.articles[i].Featured = article.Featured
			if err := fs.persist(); err != nil {
				return nil, err
			}
			updated := fs.articles[i]
			updated.Status = effectiveArticleStatus(updated.Status)
			return &updated, nil
		}
	}
	return nil, errors.New("artikel tidak ditemukan")
}

func (fs *FileStore) ReviewArticle(id, status, reviewNote string) (*model.Article, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	nextStatus := effectiveArticleStatus(status)
	for i := range fs.articles {
		if fs.articles[i].ID == id || fs.articles[i].Slug == id {
			fs.articles[i].Status = nextStatus
			fs.articles[i].ReviewNote = strings.TrimSpace(reviewNote)
			if err := fs.persist(); err != nil {
				return nil, err
			}
			updated := fs.articles[i]
			return &updated, nil
		}
	}
	return nil, errors.New("artikel tidak ditemukan")
}

func (fs *FileStore) DeleteArticle(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.articles {
		if fs.articles[i].ID == id || fs.articles[i].Slug == id {
			fs.articles = append(fs.articles[:i], fs.articles[i+1:]...)
			return fs.persist()
		}
	}
	return errors.New("artikel tidak ditemukan")
}

func (fs *FileStore) ListUsers() ([]model.User, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	out := make([]model.User, len(fs.users))
	copy(out, fs.users)
	return out, nil
}

func (fs *FileStore) GetUserByEmail(email string) (*model.User, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	target := strings.ToLower(strings.TrimSpace(email))
	for _, u := range fs.users {
		if strings.ToLower(u.Email) == target {
			copyU := u
			return &copyU, nil
		}
	}
	return nil, errors.New("akun tidak ditemukan")
}

func (fs *FileStore) GetUserByID(id string) (*model.User, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	for _, u := range fs.users {
		if u.ID == id {
			copyU := u
			return &copyU, nil
		}
	}
	return nil, errors.New("akun tidak ditemukan")
}

var fileStoreUserSeq uint64

func (fs *FileStore) CreateUser(user model.User) (*model.User, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	email := strings.ToLower(strings.TrimSpace(user.Email))
	for _, existing := range fs.users {
		if strings.ToLower(existing.Email) == email {
			return nil, errors.New("email sudah terdaftar")
		}
	}

	if user.ID == "" {
		user.ID = fmt.Sprintf("usr-%d-%d", time.Now().UnixNano(), atomic.AddUint64(&fileStoreUserSeq, 1))
	}
	user.Email = email
	user.Role = normalizeRoleForMatrix(user.Role, fs.rbac)
	user.SubscriptionTier = NormalizeSubscriptionTier(user.SubscriptionTier)
	if user.Status == "" {
		user.Status = "active"
	}
	if user.Avatar == "" {
		user.Avatar = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop"
	}
	if user.CreatedAt.IsZero() {
		user.CreatedAt = time.Now()
	}

	fs.users = append([]model.User{user}, fs.users...)
	if err := fs.persistUsers(); err != nil {
		return nil, err
	}
	return &user, nil
}

func (fs *FileStore) UpdateUser(id string, updates model.UserUpdate) (*model.User, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.users {
		if fs.users[i].ID == id {
			if updates.Name != nil && strings.TrimSpace(*updates.Name) != "" {
				fs.users[i].Name = strings.TrimSpace(*updates.Name)
			}
			if updates.Email != nil && strings.TrimSpace(*updates.Email) != "" {
				newEmail := strings.ToLower(strings.TrimSpace(*updates.Email))
				for j, other := range fs.users {
					if j != i && strings.ToLower(other.Email) == newEmail {
						return nil, errors.New("email sudah digunakan akun lain")
					}
				}
				fs.users[i].Email = newEmail
			}
			if updates.Role != nil && *updates.Role != "" {
				fs.users[i].Role = normalizeRoleForMatrix(*updates.Role, fs.rbac)
			}
			if updates.Status != nil && *updates.Status != "" {
				fs.users[i].Status = *updates.Status
			}
			if updates.SubscriptionTier != nil && *updates.SubscriptionTier != "" {
				fs.users[i].SubscriptionTier = NormalizeSubscriptionTier(*updates.SubscriptionTier)
			}
			if updates.ClearSubscriptionExp {
				fs.users[i].SubscriptionExpiresAt = nil
			} else if updates.SubscriptionExpiresAt != nil {
				t := *updates.SubscriptionExpiresAt
				fs.users[i].SubscriptionExpiresAt = &t
			}
			if updates.Avatar != nil && strings.TrimSpace(*updates.Avatar) != "" {
				fs.users[i].Avatar = strings.TrimSpace(*updates.Avatar)
			}
			if updates.Verified != nil {
				fs.users[i].Verified = *updates.Verified
			}
			if updates.CoverImage != nil {
				fs.users[i].CoverImage = strings.TrimSpace(*updates.CoverImage)
			}
			if updates.Username != nil {
				uname := strings.ToLower(strings.TrimSpace(*updates.Username))
				uname = strings.TrimPrefix(uname, "@")
				if uname != "" && uname != strings.ToLower(fs.users[i].Username) {
					for j, other := range fs.users {
						if j != i && strings.EqualFold(other.Username, uname) {
							return nil, errors.New("username sudah digunakan akun lain")
						}
					}
				}
				fs.users[i].Username = uname
			}
			if updates.Bio != nil {
				fs.users[i].Bio = strings.TrimSpace(*updates.Bio)
			}
			if updates.Location != nil {
				fs.users[i].Location = strings.TrimSpace(*updates.Location)
			}
			if updates.Website != nil {
				fs.users[i].Website = strings.TrimSpace(*updates.Website)
			}
			if updates.PasswordHash != nil && *updates.PasswordHash != "" {
				fs.users[i].PasswordHash = *updates.PasswordHash
			}
			if err := fs.persistUsers(); err != nil {
				return nil, err
			}
			articlesChanged := false
			for j := range fs.articles {
				if fs.articles[j].SubmittedBy == id {
					if fs.users[i].Name != "" && fs.articles[j].Author.Name != fs.users[i].Name {
						fs.articles[j].Author.Name = fs.users[i].Name
						articlesChanged = true
					}
					if fs.users[i].Avatar != "" && fs.articles[j].Author.Avatar != fs.users[i].Avatar {
						fs.articles[j].Author.Avatar = fs.users[i].Avatar
						articlesChanged = true
					}
				}
			}
			if articlesChanged {
				_ = fs.persist()
			}
			u := fs.users[i]
			return &u, nil
		}
	}
	return nil, errors.New("akun tidak ditemukan")
}

func (fs *FileStore) DeleteUser(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.users {
		if fs.users[i].ID == id {
			fs.users = append(fs.users[:i], fs.users[i+1:]...)
			return fs.persistUsers()
		}
	}
	return errors.New("akun tidak ditemukan")
}

func (fs *FileStore) TouchUserLogin(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	now := time.Now()
	for i := range fs.users {
		if fs.users[i].ID == id {
			fs.users[i].LastLoginAt = &now
			return fs.persistUsers()
		}
	}
	return nil
}

func (fs *FileStore) ListSubscribers() ([]model.Subscriber, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	out := make([]model.Subscriber, len(fs.subscribers))
	copy(out, fs.subscribers)
	return out, nil
}

func (fs *FileStore) CreateSubscriber(email, source string) (*model.Subscriber, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	clean := strings.ToLower(strings.TrimSpace(email))
	for _, s := range fs.subscribers {
		if strings.ToLower(s.Email) == clean {
			copyS := s
			return &copyS, nil
		}
	}

	if source == "" {
		source = "web"
	}
	sub := model.Subscriber{
		ID:        fmt.Sprintf("sub-%d", time.Now().UnixNano()),
		Email:     clean,
		Source:    source,
		CreatedAt: time.Now(),
	}
	fs.subscribers = append([]model.Subscriber{sub}, fs.subscribers...)
	if err := fs.persistSubscribers(); err != nil {
		return nil, err
	}
	return &sub, nil
}

func (fs *FileStore) DeleteSubscriber(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	for i := range fs.subscribers {
		if fs.subscribers[i].ID == id {
			fs.subscribers = append(fs.subscribers[:i], fs.subscribers[i+1:]...)
			return fs.persistSubscribers()
		}
	}
	return errors.New("subscriber tidak ditemukan")
}

func (fs *FileStore) ListCategories() ([]model.Category, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	counts := make(map[string]int)
	publishedCount := 0
	for _, a := range fs.articles {
		if effectiveArticleStatus(a.Status) == "published" {
			counts[strings.ToLower(a.Category)]++
			publishedCount++
		}
	}

	categories := make([]model.Category, 0, len(fs.categories)+1)
	categories = append(categories, model.Category{
		ID:          "all",
		Name:        "View all",
		Slug:        "view-all",
		Description: "All articles and updates",
		Count:       publishedCount,
	})

	for _, c := range fs.categories {
		item := c
		item.Count = counts[strings.ToLower(c.Name)]
		categories = append(categories, item)
	}

	return categories, nil
}

func (fs *FileStore) CreateCategory(name, description string) (*model.Category, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	cleanName := strings.TrimSpace(name)
	cleanDesc := strings.TrimSpace(description)
	slug := slugifyCategory(cleanName)
	if cleanName == "" || slug == "" {
		return nil, errors.New("nama kategori wajib diisi")
	}
	if strings.EqualFold(cleanName, "view all") || strings.EqualFold(cleanName, "semua") {
		return nil, errors.New("nama kategori tersebut tidak diperbolehkan")
	}

	for _, existing := range fs.categories {
		if strings.EqualFold(existing.Name, cleanName) || existing.Slug == slug {
			return nil, errors.New("kategori tersebut sudah ada")
		}
	}

	cat := model.Category{
		ID:          fmt.Sprintf("cat-%d", time.Now().UnixNano()),
		Name:        cleanName,
		Slug:        slug,
		Description: cleanDesc,
	}
	fs.categories = append(fs.categories, cat)
	if err := fs.persistCategories(); err != nil {
		return nil, err
	}
	return &cat, nil
}

func (fs *FileStore) DeleteCategory(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	if id == "all" {
		return errors.New("kategori utama tidak dapat dihapus")
	}
	for i := range fs.categories {
		if fs.categories[i].ID == id {
			fs.categories = append(fs.categories[:i], fs.categories[i+1:]...)
			return fs.persistCategories()
		}
	}
	return errors.New("kategori tidak ditemukan")
}

func (fs *FileStore) GetRBACMatrix() (model.RolePermissionsMap, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	return copyRBACMatrix(fs.rbac), nil
}

func (fs *FileStore) UpdateRolePermissions(matrix model.RolePermissionsMap) (model.RolePermissionsMap, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	fs.rbac = sanitizeRBACMatrix(matrix)
	if err := fs.persistRBAC(); err != nil {
		return nil, err
	}
	return copyRBACMatrix(fs.rbac), nil
}

func (fs *FileStore) GetHeroSettings() (*model.HeroBannerSettings, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	cp := normalizeHeroSettings(fs.heroSettings)
	cp.SelectedSlugs = append([]string(nil), cp.SelectedSlugs...)
	return &cp, nil
}

func (fs *FileStore) UpdateHeroSettings(settings model.HeroBannerSettings) (*model.HeroBannerSettings, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := normalizeHeroSettings(settings)
	fs.heroSettings = clean
	data, err := json.MarshalIndent(clean, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(fs.heroSettingsPath, data, 0644); err != nil {
		return nil, err
	}
	cp := clean
	cp.SelectedSlugs = append([]string(nil), clean.SelectedSlugs...)
	return &cp, nil
}

func (fs *FileStore) GetPaywallSettings() (*model.PaywallSettings, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	cp := normalizePaywallSettings(fs.paywallSettings)
	return &cp, nil
}

func (fs *FileStore) UpdatePaywallSettings(settings model.PaywallSettings) (*model.PaywallSettings, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := normalizePaywallSettings(settings)
	fs.paywallSettings = clean
	data, err := json.MarshalIndent(clean, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(fs.paywallSettingsPath, data, 0644); err != nil {
		return nil, err
	}
	cp := clean
	return &cp, nil
}

func (fs *FileStore) GetAdRotationMode() (string, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	return NormalizeAdRotationMode(fs.adRotationMode), nil
}

func (fs *FileStore) UpdateAdRotationMode(mode string) (string, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := NormalizeAdRotationMode(mode)
	fs.adRotationMode = clean
	data, err := json.MarshalIndent(model.AdRotationSettings{RotationMode: clean}, "", "  ")
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(fs.adSettingsPath, data, 0644); err != nil {
		return "", err
	}
	return clean, nil
}

func (fs *FileStore) ListSeriesArticles(seriesSlug string) ([]model.Article, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	target := strings.TrimSpace(seriesSlug)
	var out []model.Article
	for _, a := range fs.articles {
		if strings.EqualFold(a.SeriesSlug, target) && effectiveArticleStatus(a.Status) == "published" {
			a.Status = "published"
			out = append(out, a)
		}
	}
	for i := 0; i < len(out); i++ {
		for j := i + 1; j < len(out); j++ {
			if out[j].SeriesOrder < out[i].SeriesOrder {
				out[i], out[j] = out[j], out[i]
			}
		}
	}
	return out, nil
}

func (fs *FileStore) BulkUpdateSeries(req model.BulkSeriesUpdate) ([]model.Article, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	slug := strings.TrimSpace(req.SeriesSlug)
	title := strings.TrimSpace(req.SeriesTitle)
	if slug == "" && title != "" {
		slug = slugifyCategory(title)
	}
	partMap := make(map[string]model.BulkSeriesPartInput, len(req.Parts))
	for _, p := range req.Parts {
		partMap[p.ID] = p
	}

	var updated []model.Article
	for i := range fs.articles {
		a := &fs.articles[i]
		pCfg, inParts := partMap[a.ID]
		inSeries := slug != "" && strings.EqualFold(a.SeriesSlug, slug)
		if !inParts && !inSeries {
			continue
		}
		if title != "" {
			a.SeriesTitle = title
		}
		if slug != "" {
			a.SeriesSlug = slug
		}
		if inParts {
			if pCfg.SeriesOrder > 0 {
				a.SeriesOrder = pCfg.SeriesOrder
			}
			a.IsPaid = pCfg.IsPaid
		} else if req.FreeUpToPart != nil {
			a.IsPaid = a.SeriesOrder > *req.FreeUpToPart
		}
		updated = append(updated, *a)
	}
	if err := fs.persist(); err != nil {
		return nil, err
	}
	return updated, nil
}

func (fs *FileStore) GetStats() (map[string]interface{}, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	totalViews := 0
	publishedArticles := 0
	pendingArticles := 0
	for _, a := range fs.articles {
		switch effectiveArticleStatus(a.Status) {
		case "published":
			publishedArticles++
			totalViews += a.Views
		case "pending":
			pendingArticles++
		}
	}

	activeUsers := 0
	for _, u := range fs.users {
		if u.Status == "active" {
			activeUsers++
		}
	}

	return map[string]interface{}{
		"totalArticles":    publishedArticles,
		"pendingArticles":  pendingArticles,
		"totalViews":       totalViews,
		"categories":       len(fs.categories),
		"totalUsers":       len(fs.users),
		"activeUsers":      activeUsers,
		"totalSubscribers": len(fs.subscribers),
	}, nil
}

func seedArticles() []model.Article {
	return []model.Article{}
}
