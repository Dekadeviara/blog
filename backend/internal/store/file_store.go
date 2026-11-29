package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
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
	CreateMembershipOrder(order model.MembershipOrder) (*model.MembershipOrder, error)
	ListMembershipOrders() ([]model.MembershipOrder, error)
	ListMembershipOrdersByUser(userID string) ([]model.MembershipOrder, error)
	GetMembershipOrderByID(id string) (*model.MembershipOrder, error)
	UpdateMembershipOrderPayment(orderIDOrID, paymentStatus string) (*model.MembershipOrder, *model.User, error)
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
		CreatedAt:             r.CreatedAt,
		LastLoginAt:           r.LastLoginAt,
	}
}

type FileStore struct {
	mu                   sync.RWMutex
	filePath             string
	usersPath            string
	subscribersPath      string
	categoriesPath       string
	rbacPath             string
	adsPath              string
	heroSettingsPath     string
	paywallSettingsPath  string
	adSettingsPath       string
	midtransSettingsPath string
	sponsorAdsPath       string
	membershipPlansPath  string
	membershipOrdersPath string
	articleLikesPath     string
	articles             []model.Article
	users                []model.User
	subscribers          []model.Subscriber
	categories           []model.Category
	rbac                 model.RolePermissionsMap
	ads                  []model.AdBanner
	sponsorAds           []model.SponsorAd
	membershipPlans      []model.MembershipPlan
	membershipOrders     []model.MembershipOrder
	articleLikes         map[string]map[string]bool
	heroSettings         model.HeroBannerSettings
	paywallSettings      model.PaywallSettings
	midtransSettings     model.MidtransSettings
	adRotationMode       string
}

func NormalizeAdRotationMode(mode string) string {
	switch strings.ToLower(strings.TrimSpace(mode)) {
	case "random", "a":
		return "random"
	case "capped", "c":
		return "capped"
	default:
		return "weighted"
	}
}

func defaultPaywallSettings() model.PaywallSettings {
	return model.PaywallSettings{
		Enabled:   true,
		FreeLimit: 10,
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
		filePath:             storagePath,
		usersPath:            filepath.Join(dir, "users.json"),
		subscribersPath:      filepath.Join(dir, "subscribers.json"),
		categoriesPath:       filepath.Join(dir, "categories.json"),
		rbacPath:             filepath.Join(dir, "rbac.json"),
		adsPath:              filepath.Join(dir, "ads.json"),
		heroSettingsPath:     filepath.Join(dir, "hero_settings.json"),
		paywallSettingsPath:  filepath.Join(dir, "paywall_settings.json"),
		adSettingsPath:       filepath.Join(dir, "ad_settings.json"),
		midtransSettingsPath: filepath.Join(dir, "midtrans_settings.json"),
		sponsorAdsPath:       filepath.Join(dir, "sponsor_ads.json"),
		membershipPlansPath:  filepath.Join(dir, "membership_plans.json"),
		membershipOrdersPath: filepath.Join(dir, "membership_orders.json"),
		articleLikesPath:     filepath.Join(dir, "article_likes.json"),
		articles:             []model.Article{},
		users:                []model.User{},
		subscribers:          []model.Subscriber{},
		categories:           []model.Category{},
		rbac:                 DefaultRBACMatrix(),
		ads:                  []model.AdBanner{},
		sponsorAds:           []model.SponsorAd{},
		membershipPlans:      DefaultMembershipPlans(),
		membershipOrders:     []model.MembershipOrder{},
		articleLikes:         make(map[string]map[string]bool),
		heroSettings:         defaultHeroSettings(),
		paywallSettings:      defaultPaywallSettings(),
		midtransSettings:     defaultMidtransSettings(),
		adRotationMode:       "weighted",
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

	// Ensure demo 7-part Series exists in FileStore as well
	existingSlugs := make(map[string]bool, len(fs.articles))
	for _, a := range fs.articles {
		existingSlugs[strings.ToLower(a.Slug)] = true
	}
	addedDemo := false
	for _, demo := range demoSeriesArticles() {
		if !existingSlugs[strings.ToLower(demo.Slug)] {
			fs.articles = append(fs.articles, demo)
			addedDemo = true
		}
	}
	if addedDemo {
		_ = fs.persist()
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
		if !hasAdmin {
			adminHash, _ := auth.HashPassword("admin123")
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
			Key:         "rbac:manage",
			Label:       "Kelola RBAC & Admin",
			Description: "Mengatur matriks hak akses role dan mengelola akun tingkat Admin.",
		},
	}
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

	out := make(model.RolePermissionsMap, 4)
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
		seen := make(map[string]bool)
		clean := make([]string, 0, len(rawList))
		for _, perm := range rawList {
			if validPerm[perm] && !seen[perm] {
				seen[perm] = true
				clean = append(clean, perm)
			}
		}
		out[role] = clean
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

func seedDefaultUsers() []model.User {
	superHash, _ := auth.HashPassword("admin123")
	adminHash, _ := auth.HashPassword("admin123")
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
	case "rejected":
		return "rejected"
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
			if article.ReadTime != "" {
				fs.articles[i].ReadTime = article.ReadTime
			}
			if article.Tags != nil {
				fs.articles[i].Tags = article.Tags
			}
			if article.Status != "" {
				fs.articles[i].Status = effectiveArticleStatus(article.Status)
			}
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
		user.ID = fmt.Sprintf("usr-%d", time.Now().UnixNano())
	}
	user.Email = email
	user.Role = normalizeRole(user.Role)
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
				fs.users[i].Role = normalizeRole(*updates.Role)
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
	now := time.Now()
	superAdminAuthor := model.Author{
		Name:   "Super Admin Polindra",
		Role:   "Super Admin",
		Avatar: "https://images.unsplash.com/photo-1560250097-0b93528c311a?q=80&w=200&auto=format&fit=crop",
		Bio:    "Administrator utama dan editor portal wawasan teknologi & bisnis Polindra.",
	}
	return []model.Article{
		{
			ID:          "art-001",
			Title:       "Strategi Modernisasi Arsitektur Cloud: Memangkas Latensi 60% dan Efisiensi Biaya Operasional",
			Slug:        "strategi-modernisasi-arsitektur-cloud",
			Summary:     "Bagaimana tim engineering kami merestrukturisasi sistem monolitik warisan menjadi event-driven microservices berskala tinggi menggunakan Go dan Kubernetes.",
			Category:    "Teknologi & Inovasi",
			CoverImage:  "https://images.unsplash.com/photo-1451187580459-43490279c0fa?q=80&w=1200&auto=format&fit=crop",
			ReadTime:    "6 min read",
			Views:       0,
			Featured:    true,
			Status:      "published",
			SubmittedBy: "usr-superadmin-001",
			PublishedAt: now.Add(-24 * time.Hour * 3),
			Author:      superAdminAuthor,
			KeyPoints: []string{
				"Migrasi bertahap menggunakan Strangler Fig pattern untuk meminimalisir downtime operasional.",
				"Pemanfaatan Go untuk microservices krusial menghasilkan pengurangan pemakaian memori hingga 75%.",
				"Implementasi observability terpusat dengan OpenTelemetry mempersingkat MTTR dari 45 menit menjadi 4 menit.",
			},
			Tags: []string{"Cloud", "Go", "Microservices", "DevOps", "Enterprise"},
			Content: `### Pengantar: Tantangan Skala Perusahaan

Dalam era percepatan digital, efisiensi infrastruktur bukan lagi sekadar urusan departemen TI, melainkan pilar vital yang menentukan keunggulan kompetitif perusahaan. Sistem monolitik yang telah beroperasi selama lebih dari 7 tahun di perusahaan mitra mulai memperlihatkan batas kemampuan saat volume transaksi harian melonjak 400%.

Tantangan utama yang dihadapi meliputi:
1. **Bottleneck database terpusat** pada jam sibuk pukul 09.00 - 14.00 WIB.
2. **Siklus rilis yang lambat**: Perubahan kecil pada modul billing mengharuskan redeployment keseluruhan sistem.
3. **Biaya komputasi eksponensial** akibat scaling vertikal server database.

---

### Solusi: Dekomposisi Bertahap dengan Go & Event-Driven Architecture

Alih-alih melakukan *big-bang rewrite* yang berisiko tinggi terhadap kelangsungan bisnis, tim kami merancang pendekatan **Strangler Fig Pattern**. Setiap domain bisnis (Identity, Order Processing, Payment Gateway, dan Reporting) dipisahkan satu per satu secara independen.

#### Mengapa Kami Memilih Go untuk Core Services?

Kami menetapkan Go sebagai bahasa utama untuk layanan backend berkinerja tinggi karena beberapa faktor terukur:
- **Goroutines & Concurrency**: Menangani puluhan ribu koneksi websocket dan HTTP bersamaan dengan footprint memori sangat rendah (<15 MB per container).
- **Single Static Binary**: Mempermudah pipeline CI/CD dan deployment Docker container berukuran kurang dari 25 MB.
- **Predictable Garbage Collector**: Mencegah jeda latensi tak terduga yang sering terjadi pada runtime ber-overhead tinggi.

---

### Hasil Terukur (Business & Technical Impact)

Setelah implementasi penuh selama 4 bulan:
- **Penurunan Latensi Rata-rata**: Dari 280ms menjadi **82ms** (p95 latency).
- **Efisiensi Tagihan Cloud bulanan**: Menghemat hingga **38%** biaya infrastruktur AWS.
- **Ketersediaan Sistem (Uptime)**: Mencapai **99.98% SLA** tanpa insiden downtime tak terencana.

---

### Kesimpulan & Rekomendasi untuk Manajemen

Modernisasi arsitektur bukan sekadar mengganti teknologi, melainkan menyelaraskan kemampuan rekayasa piranti lunak dengan arah strategis perusahaan. Jika PT Anda saat ini menghadapi kendala skalabilitas serupa, langkah awal yang terukur adalah melakukan audit arsitektur menyeluruh sebelum mengambil keputusan investasi infrastruktur.`,
		},
		{
			ID:          "art-002",
			Title:       "Studi Kasus: Otomatisasi Supply Chain & Logistik PT Nusantara Logistik Mandiri",
			Slug:        "studi-kasus-otomatisasi-supply-chain-logistik",
			Summary:     "Bagaimana solusi enterprise ERP kustom kami membantu klien memotong waktu pemrosesan dokumen pengiriman dari 4 jam menjadi hanya 8 menit.",
			Category:    "Studi Kasus",
			CoverImage:  "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?q=80&w=1200&auto=format&fit=crop",
			ReadTime:    "5 min read",
			Views:       0,
			Featured:    false,
			Status:      "published",
			SubmittedBy: "usr-superadmin-001",
			PublishedAt: now.Add(-24 * time.Hour * 7),
			Author:      superAdminAuthor,
			KeyPoints: []string{
				"Eliminasi input manual 10.000+ airway bills per minggu dengan integrasi API OCR.",
				"Pelacakan armada secara real-time via IoT dashboard dengan alert prediktif.",
				"Peningkatan akurasi manifest barang dari 91.2% menjadi 99.8%.",
			},
			Tags: []string{"Case Study", "Logistik", "Enterprise ERP", "Otomatisasi"},
			Content: `### Latar Belakang Klien

PT Nusantara Logistik Mandiri merupakan salah satu operator logistik pihak ketiga (3PL) terkemuka di Indonesia dengan jaringan 42 hub transit di seluruh nusantara. Seiring pertumbuhan pesat e-commerce, volume pengiriman harian meningkat lebih dari 300% dalam dua tahun terakhir.

### Masalah Operasional yang Kritis
Proses pencatatan manifes pengiriman masih sangat bergantung pada entri lembar kerja spreadsheet manual. Dampaknya:
- Terjadinya antrean armada truk hingga 3 jam di gerbang pergudangan.
- Human-error pada pencatatan nomor resi dan verifikasi berat timbangan.
- Keterlambatan rekonsiliasi data penagihan ke pelanggan korporat hingga 14 hari kerja.

### Solusi Terintegrasi Kami
Kami membangun sistem automasi rantai pasok modular dengan komponen:
1. **Automated Document Ingestion**: Mesin pemroses dokumen berbasis OCR yang mengekstrak nomor resi, tujuan, dan instruksi penanganan khusus dalam hitungan detik.
2. **Smart Dock Allocation Engine**: Algoritma alokasi pintu muat barang yang mengoptimalkan rute bongkar muat secara dinamis.
3. **Executive Real-time Cockpit**: Dashboard kontrol pusat yang memantau metrik throughput barang secara detik per detik.

### Dampak Nyata pada Kinerja Perusahaan
Dalam evaluasi kuartal pertama pasca peluncuran:
- Waktu turn-around armada di gudang berkurang hingga **68%**.
- Efisiensi biaya lembur tim entri data mencapai penghematan **Rp 480 juta per tahun**.
- Tingkat kepuasan klien B2B (CSAT) melonjak ke angka **4.8/5.0**.`,
		},
		{
			ID:          "art-003",
			Title:       "Menavigasi Kepatuhan Regulasi UU PDP: Panduan Praktis Keamanan Data untuk Perusahaan",
			Slug:        "panduan-keamanan-data-uu-pdp-perusahaan",
			Summary:     "Langkah konkret bagi C-Level dan pengambil keputusan TI dalam memastikan tata kelola privasi data konsumen sesuai Undang-Undang Perlindungan Data Pribadi.",
			Category:    "Insight Bisnis",
			CoverImage:  "https://images.unsplash.com/photo-1563986768609-322da13575f3?q=80&w=1200&auto=format&fit=crop",
			ReadTime:    "8 min read",
			Views:       0,
			Featured:    false,
			Status:      "published",
			SubmittedBy: "usr-superadmin-001",
			PublishedAt: now.Add(-24 * time.Hour * 12),
			Author:      superAdminAuthor,
			KeyPoints: []string{
				"Pemetaan siklus hidup data (Data Lifecycle Mapping) sebagai fondasi kepatuhan.",
				"Penerapan enkripsi end-to-end dan prinsip hak akses paling minim (Least Privilege Access).",
				"Prosedur penanganan insiden kebocoran data dengan batas waktu pelaporan maksimal 3x24 jam.",
			},
			Tags: []string{"Cybersecurity", "Compliance", "UU PDP", "Risk Management"},
			Content: `### Landasan Regulasi Perlindungan Data Pribadi

Pemberlakuan penuh Undang-Undang Perlindungan Data Pribadi (UU PDP) di Indonesia menandai babak baru bagi akuntabilitas digital korporasi. Kepatuhan bukan lagi opsi administratif, melainkan prasyarat mutlak untuk menjaga reputasi dan kepercayaan pemegang saham.

Sanksi bagi kelalaian pengelolaan data pribadi kini mencakup denda administratif yang signifikan hingga sanksi pidana bagi pihak pengendali data.

### 5 Pilar Implementasi di Lapangan

1. **Penunjukan Petugas Perlindungan Data (Data Protection Officer - DPO)**:
   Perusahaan wajib memiliki individu atau tim bersertifikasi yang mengawasi kepatuhan internal dan menjadi jembatan dengan lembaga otoritas.

2. **Data Discovery & Classification**:
   Klasifikasikan data konsumen ke dalam kategori umum dan spesifik (data biometrik, keuangan, rekam medis). Setiap kategori menuntut tingkat proteksi berbeda.

3. **Encryption at Rest & in Transit**:
   Pastikan seluruh transmisi data menggunakan protokol TLS 1.3 dan penyimpanan data pelanggan terenkripsi menggunakan AES-256.

4. **Hak Subjek Data (Right to be Forgotten & Consent Management)**:
   Sistem harus menyediakan mekanisme yang memungkinkan konsumen menarik persetujuan atau meminta penghapusan riwayat data mereka secara transparan.

5. **Simulasi Respon Insiden Siber Berkala**:
   Lakukan pengujian *penetration test* dan gladi bersih respon insiden minimal setiap 6 bulan sekali bersama seluruh pemangku kepentingan.`,
		},
		{
			ID:          "art-004",
			Title:       "Pencapaian Sertifikasi ISO 27001:2022: Komitmen PT Kami Terhadap Standar Keamanan Global",
			Slug:        "pencapaian-sertifikasi-iso-27001-2022",
			Summary:     "Bukti dedikasi kami dalam menghadirkan layanan piranti lunak berstandar keamanan internasional tertinggi bagi seluruh mitra bisnis strategis.",
			Category:    "Kabar Perusahaan",
			CoverImage:  "https://images.unsplash.com/photo-1551836022-d5d88e9218df?q=80&w=1200&auto=format&fit=crop",
			ReadTime:    "4 min read",
			Views:       0,
			Featured:    false,
			Status:      "published",
			SubmittedBy: "usr-superadmin-001",
			PublishedAt: now.Add(-24 * time.Hour * 18),
			Author:      superAdminAuthor,
			KeyPoints: []string{
				"Audit menyeluruh oleh badan sertifikasi independen internasional.",
				"Cakupan pengujian meliputi keamanan fisik, infrastruktur jaringan, hingga proses SDLC tim software.",
				"Menjadi standar acuan bagi seluruh pengembangan produk baru perusahaan.",
			},
			Tags: []string{"Company Update", "ISO 27001", "Achievement", "Trust"},
			Content: `Kami dengan bangga mengumumkan bahwa PT kami telah resmi meraih sertifikasi internasional **ISO/IEC 27001:2022** untuk Sistem Manajemen Keamanan Informasi (SMKI).

Pencapaian ini mencerminkan komitmen tanpa kompromi dari seluruh tim dalam melindungi aset informasi berharga milik klien, mitra strategis, serta seluruh pengguna layanan kami.

### Mengapa Versi 2022 Sangat Relevan?
Standar ISO 27001:2022 menghadirkan pembaruan kontrol keamanan yang sangat kontekstual dengan ancaman era modern, antara lain:
- Keamanan layanan berbasis *Cloud Services*.
- Manajemen kesiapan teknologi informasi untuk kelangsungan bisnis (*ICT Readiness for Business Continuity*).
- Pemantauan konfigurasi keamanan sistem otomatis (*Configuration Management*).
- Pengendalian kebocoran data (*Data Leakage Prevention*).

Dengan sertifikasi ini, seluruh mitra korporasi kami dapat yakin bahwa setiap baris kode, arsitektur cloud, dan alur kerja operasional kami dijalankan di bawah protokol keamanan berstandar dunia.`,
		},
		{
			ID:          "art-005",
			Title:       "Membangun Budaya Engineering Berkecepatan Tinggi Tanpa Mengorbankan Kualitas Kode",
			Slug:        "budaya-engineering-berkecepatan-tinggi",
			Summary:     "Panduan praktis menyelaraskan CI/CD otomatis, code review yang konstruktif, dan observabilitas produksi agar tim produk bisa merilis fitur setiap hari dengan aman.",
			Category:    "Teknologi & Inovasi",
			CoverImage:  "https://images.unsplash.com/photo-1522071820081-009f0129c71c?q=80&w=1200&auto=format&fit=crop",
			ReadTime:    "5 min read",
			Views:       0,
			Featured:    false,
			Status:      "published",
			SubmittedBy: "usr-superadmin-001",
			PublishedAt: now.Add(-24 * time.Hour * 21),
			Author:      superAdminAuthor,
			KeyPoints: []string{
				"Otomatisasi pengujian unit dan integrasi di setiap pull request.",
				"Feature flags memisahkan waktu deployment kode dari waktu rilis ke pengguna.",
				"Blameless postmortem mendorong tim belajar cepat dari setiap insiden.",
			},
			Tags: []string{"Engineering", "CI/CD", "Productivity", "Culture"},
			Content: `### Kecepatan dan Stabilitas Bukan Pilihan Biner

Banyak organisasi mengira pengiriman fitur yang cepat pasti mengorbankan stabilitas sistem. Dalam praktiknya, tim engineering dengan performa tertinggi justru mencapai keduanya melalui otomatisasi dan umpan balik yang singkat.

### Praktik Inti yang Diterapkan

1. **Small Batch Pull Requests**: Perubahan kecil lebih mudah direview, lebih cepat diuji, dan jauh lebih aman saat dirilis.
2. **Automated Quality Gates**: Linting, type-checking, dan test suite berjalan otomatis sebelum kode boleh digabung ke branch utama.
3. **Progressive Delivery dengan Feature Flags**: Fitur baru dapat diaktifkan bertahap ke sebagian kecil pengguna sebelum rilis penuh.

Dengan fondasi ini, tim produk dapat berfokus pada nilai bisnis yang dirasakan langsung oleh pelanggan.`,
		},
	}
}
