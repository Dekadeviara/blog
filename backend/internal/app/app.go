package app

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"blog-backend/internal/handler"
	"blog-backend/internal/store"
)

func LoadEnv(files ...string) {
	for _, file := range files {
		data, err := os.ReadFile(file)
		if err != nil {
			continue
		}
		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			parts := strings.SplitN(line, "=", 2)
			if len(parts) == 2 {
				key := strings.TrimSpace(parts[0])
				val := strings.TrimSpace(parts[1])
				if os.Getenv(key) == "" {
					_ = os.Setenv(key, val)
				}
			}
		}
	}
}

func isAllowedCORSOrigin(origin string, host string) bool {
	o := strings.TrimSpace(origin)
	if o == "" {
		return false
	}
	lower := strings.ToLower(o)
	allowedExact := map[string]bool{
		"https://www.sardeka.my.id": true,
		"https://sardeka.my.id":     true,
		"http://www.sardeka.my.id":  false,
	}
	if allowed, exists := allowedExact[lower]; exists && allowed {
		return true
	}
	if host != "" {
		h := strings.ToLower(strings.TrimSpace(host))
		if lower == "https://"+h || lower == "http://"+h {
			return true
		}
	}
	for _, envKey := range []string{"SITE_URL", "VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL"} {
		if v := strings.TrimSpace(os.Getenv(envKey)); v != "" {
			norm := strings.ToLower(strings.TrimRight(v, "/"))
			if !strings.HasPrefix(norm, "http://") && !strings.HasPrefix(norm, "https://") {
				norm = "https://" + norm
			}
			if lower == norm {
				return true
			}
		}
	}
	if extra := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS")); extra != "" {
		for _, item := range strings.Split(extra, ",") {
			if strings.EqualFold(strings.TrimSpace(item), lower) {
				return true
			}
		}
	}
	if os.Getenv("VERCEL") == "" {
		if strings.HasPrefix(lower, "http://localhost:") || lower == "http://localhost" ||
			strings.HasPrefix(lower, "http://127.0.0.1:") || lower == "http://127.0.0.1" {
			return true
		}
	}
	return false
}

func hasRequestAuthCredentials(r *http.Request) bool {
	if strings.TrimSpace(r.Header.Get("Authorization")) != "" {
		return true
	}
	if c, err := r.Cookie("auth_token"); err == nil && strings.TrimSpace(c.Value) != "" {
		return true
	}
	if c, err := r.Cookie("token"); err == nil && strings.TrimSpace(c.Value) != "" {
		return true
	}
	return false
}

func isPublicCacheableAPIGET(r *http.Request) bool {
	if r.Method != http.MethodGet || hasRequestAuthCredentials(r) {
		return false
	}
	switch r.URL.Path {
	case "/api/bootstrap",
		"/api/cms",
		"/api/articles",
		"/api/categories",
		"/api/hero-settings",
		"/api/ads/active",
		"/api/settings/paywall",
		"/api/reels",
		"/api/reels/resolve-video",
		"/api/tags":
		return true
	}
	return strings.HasPrefix(r.URL.Path, "/api/brand/")
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := strings.TrimSpace(r.Header.Get("Origin"))
		originAllowed := isAllowedCORSOrigin(origin, r.Host)
		if originAllowed {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Read-Slugs, X-Quota-Exceeded, X-Visitor-Id")
		}

		// Baseline HTTP security headers across API responses
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
		if !strings.HasPrefix(r.URL.Path, "/api/") && !strings.HasPrefix(r.URL.Path, "/sitemap") {
			w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' https://app.midtrans.com https://app.sandbox.midtrans.com https://accounts.google.com https://apis.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https://api.midtrans.com https://api.sandbox.midtrans.com https://app.midtrans.com https://app.sandbox.midtrans.com https://accounts.google.com https://oauth2.googleapis.com https://api.microlink.io; frame-src 'self' https://app.midtrans.com https://app.sandbox.midtrans.com https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.tiktok.com https://www.dailymotion.com https://drive.google.com https://www.loom.com; object-src 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com https://app.midtrans.com https://app.sandbox.midtrans.com; frame-ancestors 'self'")
		}

		if strings.HasPrefix(r.URL.Path, "/api/") &&
			!strings.HasPrefix(r.URL.Path, "/api/uploads/") &&
			!strings.HasPrefix(r.URL.Path, "/api/sitemap") &&
			r.URL.Path != "/api/robots.txt" &&
			r.URL.Path != "/api/brand/favicon" &&
			r.URL.Path != "/api/brand/logo" &&
			!strings.HasPrefix(r.URL.Path, "/api/brand/avatar/") &&
			r.URL.Path != "/api/manifest.webmanifest" {
			if isPublicCacheableAPIGET(r) {
				w.Header().Set("Cache-Control", "public, max-age=15, s-maxage=45, stale-while-revalidate=180")
				w.Header().Set("CDN-Cache-Control", "public, s-maxage=45, stale-while-revalidate=180")
				w.Header().Set("Vercel-CDN-Cache-Control", "public, s-maxage=45, stale-while-revalidate=180")
			} else {
				w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate")
				w.Header().Set("Pragma", "no-cache")
				w.Header().Set("Expires", "0")
				w.Header().Set("CDN-Cache-Control", "no-store")
				w.Header().Set("Vercel-CDN-Cache-Control", "no-store")
			}
		}

		if r.Method == http.MethodOptions {
			if origin != "" && !originAllowed {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}

		if !strings.HasPrefix(r.URL.Path, "/api/uploads/") &&
			(r.Method == http.MethodPost || r.Method == http.MethodPut || r.Method == http.MethodPatch) &&
			r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
		}

		next.ServeHTTP(w, r)
	})
}

func loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("[%s] %s - %v", r.Method, r.URL.Path, time.Since(start))
	})
}

func maskURL(url string) string {
	parts := strings.Split(url, "@")
	if len(parts) == 2 {
		return "postgres://***@" + parts[1]
	}
	return "postgres://..."
}

// NewHandler initializes the database store and returns the configured HTTP handler.
// When serveSPA is true, it also serves the compiled React frontend from dist/.
func NewHandler(serveSPA bool) http.Handler {
	var articleStore store.Store
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = os.Getenv("POSTGRES_URL")
	}

	if dbURL != "" {
		log.Printf("🔌 Mencoba terhubung ke PostgreSQL (%s)...", maskURL(dbURL))
		pgStore, err := store.NewPostgresStore(dbURL)
		if err != nil {
			if os.Getenv("VERCEL") != "" {
				log.Fatalf("❌ Gagal menghubungkan ke PostgreSQL di Vercel (%v). Membatalkan fallback /tmp agar data tidak terpecah.", err)
			}
			log.Printf("⚠️ Gagal menghubungkan ke PostgreSQL (%v). Menggunakan JSON FileStore sebagai fallback.", err)
		} else {
			log.Printf("✅ Berhasil terhubung ke database PostgreSQL! Skema tabel & seed artikel siap.")
			articleStore = pgStore
		}
	}

	if articleStore == nil {
		dataPath := filepath.Join("data", "articles.json")
		if _, err := os.Stat(dataPath); os.IsNotExist(err) {
			if _, err2 := os.Stat(filepath.Join("backend", "data", "articles.json")); err2 == nil {
				dataPath = filepath.Join("backend", "data", "articles.json")
			}
		}
		// Vercel serverless filesystem is read-only outside /tmp; use os.TempDir() when running on Vercel
		if os.Getenv("VERCEL") != "" {
			dataPath = filepath.Join(os.TempDir(), "blog-data", "articles.json")
		}
		fileStore, err := store.NewFileStore(dataPath)
		if err != nil {
			tmpPath := filepath.Join(os.TempDir(), "blog-data", "articles.json")
			if dataPath != tmpPath {
				log.Printf("⚠️ Gagal inisialisasi storage di %s (%v), mencoba fallback %s", dataPath, err, tmpPath)
				fileStore, err = store.NewFileStore(tmpPath)
				dataPath = tmpPath
			}
			if err != nil {
				log.Fatalf("Gagal inisialisasi file store: %v", err)
			}
		}
		log.Printf("📂 Menggunakan storage JSON: %s", dataPath)
		articleStore = fileStore
	}

	api := handler.NewAPIHandler(articleStore)

	mux := http.NewServeMux()

	// REST API Endpoints
	mux.HandleFunc("GET /api/health", api.HealthCheck)
	mux.HandleFunc("GET /api/stats", api.GetStats)
	mux.HandleFunc("GET /api/categories", api.ListCategories)
	mux.HandleFunc("GET /api/articles", api.ListArticles)
	mux.HandleFunc("GET /api/articles/{slug}", api.GetArticleBySlug)
	mux.HandleFunc("POST /api/articles/{id}/preview-token", api.CreateArticlePreviewToken)
	mux.HandleFunc("GET /api/articles/{id}/revisions", api.ListArticleRevisions)
	mux.HandleFunc("GET /api/sitemap.xml", api.ServeSitemapXML)
	mux.HandleFunc("GET /api/sitemap_index.xml", api.ServeSitemapXML)
	mux.HandleFunc("GET /api/sitemap-all.xml", api.ServeSitemapAllXML)
	mux.HandleFunc("GET /api/sitemap-pages.xml", api.ServeSitemapPagesXML)
	mux.HandleFunc("GET /api/sitemap-legal.xml", api.ServeSitemapLegalXML)
	mux.HandleFunc("GET /api/sitemap-authors.xml", api.ServeSitemapAuthorsXML)
	mux.HandleFunc("GET /api/sitemap-posts/{page}", api.ServeSitemapPostsXML)
	mux.HandleFunc("GET /api/sitemap.xsl", api.ServeSitemapXSL)
	mux.HandleFunc("GET /api/robots.txt", api.ServeRobotsTxt)
	mux.HandleFunc("GET /sitemap.xml", api.ServeSitemapXML)
	mux.HandleFunc("GET /sitemap_index.xml", api.ServeSitemapXML)
	mux.HandleFunc("GET /sitemap-all.xml", api.ServeSitemapAllXML)
	mux.HandleFunc("GET /sitemap-pages.xml", api.ServeSitemapPagesXML)
	mux.HandleFunc("GET /sitemap-legal.xml", api.ServeSitemapLegalXML)
	mux.HandleFunc("GET /sitemap-authors.xml", api.ServeSitemapAuthorsXML)
	mux.HandleFunc("GET /sitemap.xsl", api.ServeSitemapXSL)
	mux.HandleFunc("GET /robots.txt", api.ServeRobotsTxt)
	mux.HandleFunc("GET /api/seo/resolve", api.ResolveArticleSEOOrRedirect)
	mux.HandleFunc("GET /api/ssr/article", api.ServeSSRArticleMeta)
	mux.HandleFunc("GET /api/tags", api.ListPublicTags)
	mux.HandleFunc("GET /api/media", api.ListMediaLibrary)
	mux.HandleFunc("POST /api/media", api.RegisterMediaAsset)
	mux.HandleFunc("PUT /api/media/{id}", api.UpdateMediaAssetMeta)
	mux.HandleFunc("POST /api/articles/{slug}/like", api.ToggleArticleLike)
	mux.HandleFunc("GET /api/articles/{slug}/comments", api.ListArticleComments)
	mux.HandleFunc("POST /api/articles/{slug}/comments", api.CreateArticleComment)
	mux.HandleFunc("DELETE /api/articles/{slug}/comments/{id}", api.DeleteArticleComment)
	mux.HandleFunc("GET /api/notifications", api.ListMyNotifications)
	mux.HandleFunc("PUT /api/notifications/read-all", api.MarkAllNotificationsRead)
	mux.HandleFunc("PUT /api/notifications/{id}/read", api.MarkNotificationRead)
	mux.HandleFunc("POST /api/articles", api.CreateArticle)
	mux.HandleFunc("POST /api/subscribers", api.Subscribe)
	mux.HandleFunc("GET /api/subscribers/unsubscribe", api.Unsubscribe)
	mux.HandleFunc("POST /api/uploads/image", api.UploadImage)
	mux.HandleFunc("POST /api/uploads/video", api.UploadVideo)
	mux.HandleFunc("GET /api/uploads/{filename}", api.ServeUploadedImage)
	mux.HandleFunc("GET /api/ads/active", api.ListActiveAds)
	mux.HandleFunc("GET /api/ads/catalog", api.GetAdCatalog)
	mux.HandleFunc("GET /api/ads/creatives/{id}", api.ServeAdCreative)
	mux.HandleFunc("GET /api/ads/campaigns/serve", api.ServeAdCampaignsForPlacement)
	mux.HandleFunc("POST /api/ads/campaigns/{id}/track", api.TrackAdCampaignEvent)
	mux.HandleFunc("GET /api/ads/packages", api.GetPublicSponsorPackages)
	mux.HandleFunc("GET /api/ads/preview-link", api.PreviewAdLink)
	mux.HandleFunc("GET /api/ads/serve", api.ServeAd)
	mux.HandleFunc("POST /api/interests/track", api.TrackCategoryInterest)
	mux.HandleFunc("GET /api/interests/me", api.GetMyCategoryInterests)
	mux.HandleFunc("GET /api/ads/report/{token}", api.GetSponsorAdReport)
	mux.HandleFunc("POST /api/ads/recover", api.RecoverSponsorAds)
	mux.HandleFunc("GET /api/hero-settings", api.GetHeroSettings)
	mux.HandleFunc("GET /api/settings/public", api.GetPublicSettings)
	mux.HandleFunc("POST /api/ads/apply", api.ApplySponsorAd)
	mux.HandleFunc("POST /api/ads/{p1}/{p2}", func(w http.ResponseWriter, r *http.Request) {
		p1 := r.PathValue("p1")
		p2 := r.PathValue("p2")
		if p1 == "simulate-pay" {
			r.SetPathValue("id", p2)
			api.SimulatePaySponsorAd(w, r)
			return
		}
		r.SetPathValue("id", p1)
		switch p2 {
		case "click":
			api.ClickAd(w, r)
		case "track":
			api.TrackAdEvent(w, r)
		default:
			http.NotFound(w, r)
		}
	})
	mux.HandleFunc("POST /api/payment/midtrans-webhook", api.MidtransWebhook)
	mux.HandleFunc("POST /api/payment/sync-status", api.SyncPaymentStatus)
	mux.HandleFunc("POST /api/admin/payments/sync", api.AdminSyncPayments)
	mux.HandleFunc("GET /api/membership/plans", api.GetPublicMembershipPlans)
	mux.HandleFunc("POST /api/membership/checkout", api.CreateMembershipCheckout)
	mux.HandleFunc("POST /api/membership/simulate-pay/{id}", api.SimulatePayMembershipOrder)
	mux.HandleFunc("GET /api/my/membership-orders", api.MyMembershipOrders)
	mux.HandleFunc("GET /api/settings/paywall", api.GetPaywallSettings)
	mux.HandleFunc("POST /api/admin/settings/paywall", api.AdminUpdatePaywallSettings)
	mux.HandleFunc("PUT /api/admin/settings/paywall", api.AdminUpdatePaywallSettings)

	// Auth Endpoints
	mux.HandleFunc("POST /api/auth/login", api.Login)
	mux.HandleFunc("POST /api/auth/register", api.Register)
	mux.HandleFunc("POST /api/auth/google", api.GoogleLogin)
	mux.HandleFunc("POST /api/auth/logout", api.Logout)
	mux.HandleFunc("POST /api/auth/forgot-password", api.ForgotPassword)
	mux.HandleFunc("POST /api/auth/verify-reset-otp", api.VerifyResetOTP)
	mux.HandleFunc("POST /api/auth/reset-password", api.ResetPassword)
	mux.HandleFunc("GET /api/auth/me", api.Me)
	mux.HandleFunc("PUT /api/auth/profile", api.UpdateMyProfile)
	mux.HandleFunc("GET /api/profiles/{identifier}", api.GetPublicProfile)
	mux.HandleFunc("POST /api/users/{id}/follow", api.FollowUser)
	mux.HandleFunc("DELETE /api/users/{id}/follow", api.UnfollowUser)
	mux.HandleFunc("GET /api/users/{id}/followers", api.ListUserFollowers)
	mux.HandleFunc("GET /api/users/{id}/following", api.ListUserFollowing)
	mux.HandleFunc("POST /api/auth/become-author", api.BecomeAuthor)
	mux.HandleFunc("GET /api/my/articles", api.MyArticles)
	mux.HandleFunc("GET /api/my/sponsor-ads", api.MySponsorAds)
	mux.HandleFunc("GET /api/my/ads", api.ListMyAdCampaigns)
	mux.HandleFunc("POST /api/my/ads/drafts", api.CreateMyAdDraft)
	mux.HandleFunc("GET /api/my/ads/{id}", api.GetMyAdCampaignDetail)
	mux.HandleFunc("POST /api/my/ads/{id}/creative", api.UploadMyAdCreative)
	mux.HandleFunc("POST /api/my/ads/{id}/submit", api.SubmitMyAdCampaign)
	mux.HandleFunc("POST /api/my/ads/{id}/checkout", api.CheckoutMyAdCampaign)
	mux.HandleFunc("POST /api/my/ads/{id}/extend", api.ExtendMyAdCampaign)
	mux.HandleFunc("GET /api/my/ads/{id}/report", api.GetMyAdCampaignReport)
	mux.HandleFunc("PUT /api/my/articles/{id}", api.UpdateMyArticle)
	mux.HandleFunc("DELETE /api/my/articles/{id}", api.DeleteMyArticle)

	// Admin Management Endpoints
	mux.HandleFunc("GET /api/admin/users", api.AdminListUsers)
	mux.HandleFunc("POST /api/admin/users", api.AdminCreateUser)
	mux.HandleFunc("PUT /api/admin/users/{id}", api.AdminUpdateUser)
	mux.HandleFunc("DELETE /api/admin/users/{id}", api.AdminDeleteUser)
	mux.HandleFunc("GET /api/admin/articles", api.AdminListArticles)
	mux.HandleFunc("POST /api/admin/articles/publish-scheduled", api.PublishScheduledArticlesWorker)
	mux.HandleFunc("POST /api/admin/articles/bulk", api.AdminBulkArticlesAction)
	mux.HandleFunc("PUT /api/admin/articles/{id}/review", api.AdminReviewArticle)
	mux.HandleFunc("PUT /api/admin/articles/{id}", api.AdminUpdateArticle)
	mux.HandleFunc("DELETE /api/admin/articles/{id}", api.AdminDeleteArticle)

	// Reels / Short Video Endpoints
	mux.HandleFunc("GET /api/reels", api.ListReels)
	mux.HandleFunc("GET /api/reels/saved", api.ListSavedReels)
	mux.HandleFunc("GET /api/reels/resolve-video", api.ResolveReelVideo)
	mux.HandleFunc("POST /api/reels", api.CreateReel)
	mux.HandleFunc("DELETE /api/reels/{id}", api.DeleteReel)
	mux.HandleFunc("POST /api/reels/{id}/view", api.IncrementReelView)
	mux.HandleFunc("POST /api/reels/{id}/like", api.ToggleReelLike)
	mux.HandleFunc("POST /api/reels/{id}/save", api.ToggleReelSave)
	mux.HandleFunc("GET /api/reels/{id}/comments", api.ListReelComments)
	mux.HandleFunc("POST /api/reels/{id}/comments", api.CreateReelComment)
	mux.HandleFunc("POST /api/reels/{id}/comments/{commentId}/like", api.ToggleReelCommentLike)
	mux.HandleFunc("DELETE /api/reels/{id}/comments/{commentId}", api.DeleteReelComment)
	mux.HandleFunc("GET /api/admin/reels", api.AdminListReels)
	mux.HandleFunc("PUT /api/admin/reels/{id}/review", api.AdminReviewReel)
	mux.HandleFunc("GET /api/admin/series", api.AdminListSeries)
	mux.HandleFunc("POST /api/admin/series/bulk-lock", api.AdminBulkUpdateSeries)
	mux.HandleFunc("GET /api/admin/subscribers", api.AdminListSubscribers)
	mux.HandleFunc("DELETE /api/admin/subscribers/{id}", api.AdminDeleteSubscriber)
	mux.HandleFunc("POST /api/admin/categories", api.AdminCreateCategory)
	mux.HandleFunc("PUT /api/admin/categories/{id}", api.AdminUpdateCategory)
	mux.HandleFunc("DELETE /api/admin/categories/{id}", api.AdminDeleteCategoryWithMove)
	mux.HandleFunc("POST /api/admin/tags", api.AdminUpsertTag)
	mux.HandleFunc("DELETE /api/admin/tags/{id}", api.AdminDeleteTag)
	mux.HandleFunc("GET /api/admin/seo/redirects", api.ListAndManageRedirects)
	mux.HandleFunc("GET /api/admin/seo/gsc/status", api.AdminGetGSCStatus)
	mux.HandleFunc("POST /api/admin/seo/gsc/test", api.AdminTestGSCConnection)
	mux.HandleFunc("POST /api/admin/seo/sitemap/regenerate", api.AdminRegenerateSitemap)
	mux.HandleFunc("POST /api/admin/seo/gsc/submit", api.AdminSubmitGSCSitemap)
	mux.HandleFunc("POST /api/admin/seo/gsc/refresh", api.AdminRefreshGSCStatus)
	mux.HandleFunc("POST /api/admin/seo/redirects", api.ListAndManageRedirects)
	mux.HandleFunc("GET /api/admin/rbac", api.AdminGetRBAC)
	mux.HandleFunc("PUT /api/admin/rbac", api.AdminUpdateRBAC)
	mux.HandleFunc("GET /api/admin/ads", api.AdminListAds)
	mux.HandleFunc("GET /api/admin/ads/overview", api.AdminGetAdCampaignOverview)
	mux.HandleFunc("PUT /api/admin/ads/catalog", api.AdminUpdateAdCatalog)
	mux.HandleFunc("POST /api/admin/ads/{id}/review", api.AdminReviewAdCampaign)
	mux.HandleFunc("PUT /api/admin/ads/{id}/campaign", api.AdminManageAdCampaign)
	mux.HandleFunc("GET /api/admin/sponsor-ads", api.AdminListSponsorAds)
	mux.HandleFunc("PUT /api/admin/ads/{id}/status", api.AdminUpdateSponsorAdStatus)
	mux.HandleFunc("GET /api/admin/settings", api.AdminGetMidtransSettings)
	mux.HandleFunc("POST /api/admin/settings", api.AdminUpdateMidtransSettings)
	mux.HandleFunc("PUT /api/admin/settings", api.AdminUpdateMidtransSettings)
	mux.HandleFunc("POST /api/admin/settings/google", api.AdminUpdateGoogleAuthSettings)
	mux.HandleFunc("PUT /api/admin/settings/google", api.AdminUpdateGoogleAuthSettings)
	mux.HandleFunc("GET /api/admin/ads/settings", api.AdminGetAdSettings)
	mux.HandleFunc("POST /api/admin/ads/settings", api.AdminUpdateAdSettings)
	mux.HandleFunc("PUT /api/admin/ads/settings", api.AdminUpdateAdSettings)
	mux.HandleFunc("GET /api/admin/ads/packages", api.AdminGetSponsorPackages)
	mux.HandleFunc("PUT /api/admin/ads/packages", api.AdminUpdateSponsorPackages)
	mux.HandleFunc("POST /api/admin/ads", api.AdminCreateAd)
	mux.HandleFunc("PUT /api/admin/ads/{id}", api.AdminUpdateAd)
	mux.HandleFunc("DELETE /api/admin/ads/{id}", api.AdminDeleteAd)
	mux.HandleFunc("POST /api/admin/ads/{id}/reset-stats", api.AdminResetAdStats)
	mux.HandleFunc("PUT /api/admin/hero-settings", api.AdminUpdateHeroSettings)
	mux.HandleFunc("GET /api/admin/membership/plans", api.AdminGetMembershipPlans)
	mux.HandleFunc("PUT /api/admin/membership/plans", api.AdminUpdateMembershipPlans)
	mux.HandleFunc("GET /api/revenue-share/settings", api.GetRevenueShareSettings)
	mux.HandleFunc("POST /api/articles/{slug}/valid-view", api.RecordPaidValidView)
	mux.HandleFunc("GET /api/my/revenue-share", api.MyRevenueShare)
	mux.HandleFunc("POST /api/my/revenue-share/withdraw", api.RequestCreatorWithdraw)
	mux.HandleFunc("GET /api/admin/revenue-share", api.AdminGetRevenueShareOverview)
	mux.HandleFunc("PUT /api/admin/revenue-share/settings", api.AdminUpdateRevenueShareSettings)
	mux.HandleFunc("POST /api/admin/revenue-share/finalize", api.AdminFinalizeRevenueShare)
	mux.HandleFunc("PUT /api/admin/revenue-share/payouts/{id}", api.AdminProcessCreatorPayout)
	mux.HandleFunc("GET /api/admin/traffic", api.AdminGetTrafficAnalytics)
	mux.HandleFunc("GET /manifest.webmanifest", api.ServeWebManifest)
	mux.HandleFunc("GET /api/manifest.webmanifest", api.ServeWebManifest)
	mux.HandleFunc("GET /api/brand/favicon", api.ServeBrandFavicon)
	mux.HandleFunc("GET /api/brand/logo", api.ServeBrandLogo)
	mux.HandleFunc("GET /api/brand/avatar/{id}", api.ServeBrandAvatar)
	mux.HandleFunc("GET /api/bootstrap", api.GetPublicBootstrap)
	mux.HandleFunc("GET /api/cms", api.GetPublicCMS)
	mux.HandleFunc("GET /api/admin/cms", api.AdminGetCMS)
	mux.HandleFunc("PUT /api/admin/cms", api.AdminUpdateCMS)
	mux.HandleFunc("POST /api/admin/cms/reset", api.AdminResetCMS)
	mux.HandleFunc("POST /api/admin/membership/plans", api.AdminUpdateMembershipPlans)
	mux.HandleFunc("GET /api/admin/membership/orders", api.AdminListMembershipOrders)
	mux.HandleFunc("PUT /api/admin/membership/orders/{id}/confirm", api.AdminConfirmMembershipOrder)

	// Dagang Bot Studio & Automated Article API
	mux.HandleFunc("GET /api/admin/integrations/dagangbot", api.AdminGetDagangBotIntegration)
	mux.HandleFunc("PUT /api/admin/integrations/dagangbot", api.AdminUpdateDagangBotIntegration)
	mux.HandleFunc("POST /api/admin/integrations/dagangbot/token/generate", api.AdminGenerateDagangBotToken)
	mux.HandleFunc("DELETE /api/admin/integrations/dagangbot/token", api.AdminRevokeDagangBotToken)
	mux.HandleFunc("POST /api/admin/integrations/dagangbot/import", api.AdminImportDagangBotArticles)
	mux.HandleFunc("POST /api/admin/integrations/dagangbot/ai-execute", api.AdminExecuteDagangBotAI)
	mux.HandleFunc("POST /api/admin/integrations/dagangbot/test", api.AdminTestDagangBotConnection)
	mux.HandleFunc("POST /api/integrations/dagangbot/articles", api.DagangBotCreateArticle)

	if serveSPA {
		distCandidates := []string{
			filepath.Join("..", "frontend", "dist"),
			filepath.Join("frontend", "dist"),
		}

		var frontendDist string
		for _, candidate := range distCandidates {
			if stat, err := os.Stat(candidate); err == nil && stat.IsDir() {
				frontendDist = candidate
				break
			}
		}

		if frontendDist != "" {
			log.Printf("📦 Menyajikan frontend React dari: %s", frontendDist)
			fs := http.FileServer(http.Dir(frontendDist))
			mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
				if strings.HasPrefix(r.URL.Path, "/api") {
					http.NotFound(w, r)
					return
				}
				fPath := filepath.Join(frontendDist, filepath.Clean(r.URL.Path))
				if info, err := os.Stat(fPath); os.IsNotExist(err) || info.IsDir() {
					http.ServeFile(w, r, filepath.Join(frontendDist, "index.html"))
					return
				}
				fs.ServeHTTP(w, r)
			})
		}
	}

	rootHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/sitemap.xml/" {
			r2 := r.Clone(r.Context())
			r2.URL.Path = "/sitemap.xml"
			mux.ServeHTTP(w, r2)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/sitemap-posts-") && strings.HasSuffix(r.URL.Path, ".xml") {
			page := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/sitemap-posts-"), ".xml")
			r2 := r.Clone(r.Context())
			r2.URL.Path = "/api/sitemap-posts/" + page
			mux.ServeHTTP(w, r2)
			return
		}
		mux.ServeHTTP(w, r)
	})

	return loggingMiddleware(corsMiddleware(rootHandler))
}
