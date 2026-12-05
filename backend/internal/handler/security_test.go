package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"blog-backend/internal/auth"
	"blog-backend/internal/model"
	"blog-backend/internal/service"
	"blog-backend/internal/store"
)

func newTestHandler(t *testing.T) (*APIHandler, store.Store) {
	t.Helper()
	fs, err := store.NewFileStore(filepath.Join(t.TempDir(), "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}
	return NewAPIHandler(fs), fs
}

func TestPaymentSimulationBlockedOnProductionOrVercel(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("Pass12345")
	u, err := st.CreateUser(model.User{
		Name:         "Reader",
		Email:        "reader@example.com",
		PasswordHash: pwHash,
		Role:         "pembaca",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}
	tok, _ := auth.SignToken(u.ID, u.Email, u.Name, u.Role)

	// Enable Vercel flag without ENABLE_SIMULATE_PAY
	t.Setenv("VERCEL", "1")
	t.Setenv("ENABLE_SIMULATE_PAY", "")

	order, err := st.CreateMembershipOrder(model.MembershipOrder{
		ID:            "mord-test-1",
		UserID:        u.ID,
		UserName:      u.Name,
		UserEmail:     u.Email,
		PlanID:        "weekly",
		PlanName:      "Pass 7 Hari",
		DurationDays:  7,
		Amount:        5000,
		PaymentStatus: "unpaid",
		OrderID:       "MEM-TEST-1",
		CreatedAt:     time.Now().UTC(),
	})
	if err != nil {
		t.Fatalf("CreateMembershipOrder failed: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/membership/simulate-pay/"+order.ID, bytes.NewBufferString("{}"))
	req.SetPathValue("id", order.ID)
	req.Header.Set("Authorization", "Bearer "+tok)
	rr := httptest.NewRecorder()
	h.SimulatePayMembershipOrder(rr, req)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden on Vercel simulate-pay, got %d (%s)", rr.Code, rr.Body.String())
	}

	// Empty webhook signature must be rejected
	mc := service.NewMidtransClient(st)
	if mc.VerifySignature("ORD-1", "200", "5000.00", "") {
		t.Fatalf("expected VerifySignature with empty signature to return false")
	}
}

func TestPaidArticleServerSideRedaction(t *testing.T) {
	h, st := newTestHandler(t)
	created, err := st.CreateArticle(model.Article{
		Title:       "Artikel Eksklusif Berbayar",
		Slug:        "artikel-eksklusif-test",
		Summary:     "Ringkasan singkat",
		Content:     "Paragraf pembuka yang cukup panjang sebagai teaser awal artikel ini untuk menggoda pembaca.\n\nParagraf rahasia kedua yang hanya boleh dibaca oleh member berbayar dengan strategi lengkap dan detail rahasia.",
		Category:    "Product",
		Author:      model.Author{Name: "Redaksi"},
		Status:      "published",
		SubmittedBy: "usr-author-999",
		KeyPoints:   []string{"Rahasia 1", "Rahasia 2"},
		IsPaid:      true,
	})
	if err != nil {
		t.Fatalf("CreateArticle failed: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/articles/"+created.Slug, nil)
	req.SetPathValue("slug", created.Slug)
	rr := httptest.NewRecorder()
	h.GetArticleBySlug(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", rr.Code)
	}

	var parsed struct {
		Data model.Article `json:"data"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("unmarshal response failed: %v", err)
	}
	if !parsed.Data.IsLocked || parsed.Data.LockedReason != "paid" {
		t.Fatalf("expected locked paid article, got isLocked=%v reason=%s", parsed.Data.IsLocked, parsed.Data.LockedReason)
	}
	if strings.Contains(parsed.Data.Content, "Paragraf rahasia kedua") {
		t.Fatalf("locked response leaked full paid paragraph: %q", parsed.Data.Content)
	}
	if len(parsed.Data.KeyPoints) > 0 {
		t.Fatalf("expected keyPoints redacted on locked article, got %v", parsed.Data.KeyPoints)
	}
	if parsed.Data.SubmittedBy != "" {
		t.Fatalf("expected submittedBy redacted for anonymous viewer, got %q", parsed.Data.SubmittedBy)
	}
}

func TestLoginRateLimitAndUploadAndStatsAuth(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	_, _ = st.CreateUser(model.User{
		Name:         "Target",
		Email:        "target@example.com",
		PasswordHash: pwHash,
		Role:         "pembaca",
		Status:       "active",
	})

	for i := 0; i < 7; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"email":"target@example.com","password":"wrong"}`))
		req.RemoteAddr = "203.0.113.10:1234"
		rr := httptest.NewRecorder()
		h.Login(rr, req)
		if rr.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d expected 401, got %d", i+1, rr.Code)
		}
	}
	req8 := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"email":"target@example.com","password":"wrong"}`))
	req8.RemoteAddr = "203.0.113.10:1234"
	rr8 := httptest.NewRecorder()
	h.Login(rr8, req8)
	if rr8.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 Too Many Requests after threshold, got %d", rr8.Code)
	}

	// Upload without auth must return 401
	upReq := httptest.NewRequest(http.MethodPost, "/api/uploads/image", nil)
	upRR := httptest.NewRecorder()
	h.UploadImage(upRR, upReq)
	if upRR.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on unauthenticated upload, got %d", upRR.Code)
	}

	// Stats without auth must return 401
	stReq := httptest.NewRequest(http.MethodGet, "/api/stats", nil)
	stRR := httptest.NewRecorder()
	h.GetStats(stRR, stReq)
	if stRR.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on unauthenticated /api/stats, got %d", stRR.Code)
	}
}

func TestSecurityHardeningHTMLSSRFSecretsAndIP(t *testing.T) {
	// 1. HTML Sanitization strips script/iframe/onerror/javascript: while preserving safe HTML
	dirty := `<h2>Judul</h2><p onclick="alert(1)">Isi</p><script>alert(1)</script><iframe src="https://evil.test"></iframe><a href="javascript:alert(1)">klik</a><a href="https://sardeka.my.id">aman</a>`
	clean := sanitizeArticleHTML(dirty)
	if strings.Contains(clean, "<script") || strings.Contains(clean, "<iframe") || strings.Contains(clean, "onclick=") || strings.Contains(clean, "javascript:") {
		t.Fatalf("sanitizeArticleHTML failed to strip dangerous HTML: %s", clean)
	}
	if !strings.Contains(clean, "<h2>Judul</h2>") || !strings.Contains(clean, `href="https://sardeka.my.id"`) {
		t.Fatalf("sanitizeArticleHTML stripped safe HTML: %s", clean)
	}

	// 2. extractClientIP ignores spoofed X-Forwarded-For when not in trusted proxy mode
	t.Setenv("VERCEL", "")
	t.Setenv("TRUST_PROXY", "")
	ipReq := httptest.NewRequest(http.MethodGet, "/", nil)
	ipReq.RemoteAddr = "198.51.100.5:4321"
	ipReq.Header.Set("X-Forwarded-For", "1.2.3.4")
	if got := extractClientIP(ipReq); got != "198.51.100.5" {
		t.Fatalf("expected RemoteAddr 198.51.100.5, got %s", got)
	}

	// 3. SSRF block on AdminExecuteDagangBotAI & secret masking for non-super_admin
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("Pass12345")
	editor, err := st.CreateUser(model.User{
		Name:         "Editor",
		Email:        "editor-sec@example.com",
		PasswordHash: pwHash,
		Role:         "editor",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}
	editorJWT, _ := auth.SignToken(editor.ID, editor.Email, editor.Name, editor.Role)

	_, _ = st.UpdateDagangBotConfig(model.DagangBotConfig{
		DagangBotAPIKey:      "sk-super-secret-1234567890",
		BlogAPIToken:         "dbot_live_abcdef123456",
		DagangBotEndpointURL: "http://169.254.169.254/latest/meta-data",
	})

	getReq := httptest.NewRequest(http.MethodGet, "/api/admin/integrations/dagangbot", nil)
	getReq.Header.Set("Authorization", "Bearer "+editorJWT)
	getRR := httptest.NewRecorder()
	h.AdminGetDagangBotIntegration(getRR, getReq)
	if getRR.Code != http.StatusOK {
		t.Fatalf("expected 200 for editor get integration, got %d", getRR.Code)
	}
	if strings.Contains(getRR.Body.String(), "sk-super-secret-1234567890") || strings.Contains(getRR.Body.String(), "dbot_live_abcdef123456") {
		t.Fatalf("expected secrets to be masked for non-super_admin, got %s", getRR.Body.String())
	}

	ssrfReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/ai-execute", strings.NewReader(`{"task":"analyze_site","prompt":"test"}`))
	ssrfReq.Header.Set("Authorization", "Bearer "+editorJWT)
	ssrfRR := httptest.NewRecorder()
	h.AdminExecuteDagangBotAI(ssrfRR, ssrfReq)
	if ssrfRR.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 SSRF block on metadata IP, got %d (%s)", ssrfRR.Code, ssrfRR.Body.String())
	}
}

func TestPentestFixesXSSPaywallBypassCookieAuthAndAdsRedaction(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass99!")
	reader, err := st.CreateUser(model.User{
		Name:         "Pentester",
		Email:        "pentester@example.com",
		PasswordHash: pwHash,
		Role:         "pembaca",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser reader failed: %v", err)
	}
	author, err := st.CreateUser(model.User{
		ID:           "usr-paid-author",
		Name:         "Paid Author",
		Username:     "paidauthor",
		Email:        "paidauthor@example.com",
		PasswordHash: pwHash,
		Role:         "super_admin",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser author failed: %v", err)
	}
	readerJWT, _ := auth.SignToken(reader.ID, reader.Email, reader.Name, reader.Role)

	// 1. F-01 Stored XSS via UpdateMyArticle + ?previewToken= + tricky HTML5 payloads
	xssPayloads := `<h2>Intro</h2><img src=x onerror="document.documentElement.innerHTML='HACKED'"><svg onload=alert(1)></svg><details open ontoggle=alert(1)>x</details><img/src=x/onerror=alert(1)><a href="javascript:alert(1)">bad</a><a href="https://www.sardeka.my.id" target="_blank">good</a>`
	draftArt, err := st.CreateArticle(model.Article{
		Title:       "Pentest Uji XSS",
		Slug:        "pentest-uji-xss",
		Content:     "<p>awal</p>",
		Category:    "Product",
		Status:      "pending",
		SubmittedBy: reader.ID,
	})
	if err != nil {
		t.Fatalf("CreateArticle failed: %v", err)
	}

	updBody, _ := json.Marshal(map[string]interface{}{
		"title":    "Pentest Uji XSS",
		"content":  xssPayloads,
		"category": "Product",
		"status":   "pending",
	})
	updReq := httptest.NewRequest(http.MethodPut, "/api/my/articles/"+draftArt.ID, bytes.NewReader(updBody))
	updReq.SetPathValue("id", draftArt.ID)
	updReq.Header.Set("Authorization", "Bearer "+readerJWT)
	updRR := httptest.NewRecorder()
	h.UpdateMyArticle(updRR, updReq)
	if updRR.Code != http.StatusOK {
		t.Fatalf("UpdateMyArticle expected 200, got %d (%s)", updRR.Code, updRR.Body.String())
	}

	// Simulate pre-existing legacy XSS row directly stored in DB + opened anonymously via previewToken
	legacyXSS, err := st.CreateArticle(model.Article{
		Title:       "Legacy XSS Stored",
		Slug:        "legacy-xss-stored",
		Content:     `<img src=x onerror="alert('legacy')"><p>Aman</p>`,
		Category:    "Product",
		Status:      "pending",
		SubmittedBy: reader.ID,
	})
	if err != nil {
		t.Fatalf("CreateArticle legacy failed: %v", err)
	}
	_ = st.CreatePreviewToken(model.PreviewToken{
		Token:     "prv-test-legacy-xss",
		ArticleID: legacyXSS.ID,
		ExpiresAt: time.Now().UTC().Add(1 * time.Hour),
	})
	prevReq := httptest.NewRequest(http.MethodGet, "/api/articles/wrong-slug?previewToken=prv-test-legacy-xss", nil)
	prevReq.SetPathValue("slug", "wrong-slug")
	prevRR := httptest.NewRecorder()
	h.GetArticleBySlug(prevRR, prevReq)
	if prevRR.Code != http.StatusOK {
		t.Fatalf("GetArticleBySlug previewToken expected 200, got %d (%s)", prevRR.Code, prevRR.Body.String())
	}
	prevBody := prevRR.Body.String()
	if strings.Contains(prevBody, "onerror") || strings.Contains(prevBody, "alert(") {
		t.Fatalf("previewToken endpoint leaked unsanitized XSS payload: %s", prevBody)
	}

	// Rejected articles must NOT be accessible via anonymous previewToken, and Author.Name XSS tags must be stripped
	rejectedArt, err := st.CreateArticle(model.Article{
		Title:       "Rejected Pentest",
		Slug:        "rejected-pentest",
		Content:     "<p>Ditolak</p>",
		Category:    "Design",
		Status:      "rejected",
		Author:      model.Author{Name: `Attacker <img src=x onerror=alert(1)>`},
		SubmittedBy: reader.ID,
	})
	if err != nil {
		t.Fatalf("CreateArticle rejected failed: %v", err)
	}
	_ = st.CreatePreviewToken(model.PreviewToken{
		Token:     "prv-rejected-test",
		ArticleID: rejectedArt.ID,
		ExpiresAt: time.Now().UTC().Add(1 * time.Hour),
	})
	rejReq := httptest.NewRequest(http.MethodGet, "/api/articles/rejected-pentest?previewToken=prv-rejected-test", nil)
	rejReq.SetPathValue("slug", "rejected-pentest")
	rejRR := httptest.NewRecorder()
	h.GetArticleBySlug(rejRR, rejReq)
	if rejRR.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for rejected article previewToken, got %d (%s)", rejRR.Code, rejRR.Body.String())
	}
	if stripped := stripPlainTextHTML(`RIFQY <img src=x onerror=alert(1)>`); strings.Contains(stripped, "<img") || strings.Contains(stripped, "onerror") {
		t.Fatalf("stripPlainTextHTML failed: %s", stripped)
	}

	// Check UpdateMyArticle stored content is sanitized and safe link keeps rel=noopener noreferrer
	reloaded, _ := st.GetArticleByID(draftArt.ID)
	if strings.Contains(reloaded.Content, "onerror") || strings.Contains(reloaded.Content, "onload") || strings.Contains(reloaded.Content, "ontoggle") || strings.Contains(reloaded.Content, "<svg") || strings.Contains(reloaded.Content, "javascript:") {
		t.Fatalf("UpdateMyArticle failed to strip XSS vectors: %s", reloaded.Content)
	}
	if !strings.Contains(reloaded.Content, "noopener noreferrer") || !strings.Contains(reloaded.Content, "<h2>Intro</h2>") {
		t.Fatalf("UpdateMyArticle did not preserve safe elements/rel: %s", reloaded.Content)
	}

	// 2. F-02 Paywall Bypass via GET /api/profiles/{id}
	paidContentSecret := "PARAGRAF_RAHASIA_PREMIUM_TIDAK_BOLEH_BOCOR_KE_PUBLIK"
	_, err = st.CreateArticle(model.Article{
		Title:       "Materi Premium Rahasia",
		Slug:        "materi-premium-rahasia",
		Summary:     "Ringkasan publik",
		Content:     "<p>Pembuka teaser.</p><p>" + paidContentSecret + "</p>",
		Category:    "Product",
		Author:      model.Author{Name: author.Name},
		Status:      "published",
		SubmittedBy: author.ID,
		KeyPoints:   []string{"Poin rahasia"},
		IsPaid:      true,
	})
	if err != nil {
		t.Fatalf("CreateArticle paid failed: %v", err)
	}

	profReq := httptest.NewRequest(http.MethodGet, "/api/profiles/"+author.ID, nil)
	profReq.SetPathValue("identifier", author.ID)
	profRR := httptest.NewRecorder()
	h.GetPublicProfile(profRR, profReq)
	if profRR.Code != http.StatusOK {
		t.Fatalf("GetPublicProfile expected 200, got %d (%s)", profRR.Code, profRR.Body.String())
	}
	if strings.Contains(profRR.Body.String(), paidContentSecret) || strings.Contains(profRR.Body.String(), "Pembuka teaser") || strings.Contains(profRR.Body.String(), "Poin rahasia") {
		t.Fatalf("GetPublicProfile leaked paid article content/keyPoints: %s", profRR.Body.String())
	}

	// 3. HttpOnly; Secure; SameSite=Strict cookie session (no JWT in JSON body)
	loginReq := httptest.NewRequest(http.MethodPost, "/api/auth/login", strings.NewReader(`{"email":"pentester@example.com","password":"StrongPass99!"}`))
	loginReq.RemoteAddr = "198.51.100.77:1000"
	loginReq.Header.Set("X-Forwarded-Proto", "https")
	loginRR := httptest.NewRecorder()
	h.Login(loginRR, loginReq)
	if loginRR.Code != http.StatusOK {
		t.Fatalf("Login expected 200, got %d (%s)", loginRR.Code, loginRR.Body.String())
	}
	if strings.Contains(loginRR.Body.String(), `"token"`) {
		t.Fatalf("Login JSON should not expose raw session token: %s", loginRR.Body.String())
	}
	cookies := loginRR.Result().Cookies()
	var authCookie *http.Cookie
	for _, c := range cookies {
		if c.Name == "auth_token" {
			authCookie = c
			break
		}
	}
	if authCookie == nil || !authCookie.HttpOnly || !authCookie.Secure || authCookie.SameSite != http.SameSiteStrictMode {
		t.Fatalf("expected HttpOnly; Secure; SameSite=Strict auth_token cookie, got %+v", authCookie)
	}

	// Cookie auth works on /api/auth/me even with __cookie__ sentinel header
	meReq := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	meReq.AddCookie(authCookie)
	meReq.Header.Set("Authorization", "Bearer __cookie__")
	meRR := httptest.NewRecorder()
	h.Me(meRR, meReq)
	if meRR.Code != http.StatusOK {
		t.Fatalf("/api/auth/me with HttpOnly cookie expected 200, got %d (%s)", meRR.Code, meRR.Body.String())
	}

	// 4. F-03 Internal Ad Statistics Redaction on public /api/ads/active
	createdAd, err := st.CreateAd(model.AdBanner{
		SponsorName:    "Acme Corp",
		Title:          "Acme Promo",
		ImageURL:       "https://example.com/ad.webp",
		TargetURL:      "https://example.com",
		Placements:     []string{"in-article"},
		IsActive:       true,
		MaxImpressions: 5000,
	})
	if err != nil {
		t.Fatalf("CreateAd failed: %v", err)
	}
	_, _ = st.TrackAdEvent(createdAd.ID, "impression", "in-article", "", "")
	_, _ = st.TrackAdEvent(createdAd.ID, "click", "in-article", "", "")
	adsReq := httptest.NewRequest(http.MethodGet, "/api/ads/active", nil)
	adsRR := httptest.NewRecorder()
	h.ListActiveAds(adsRR, adsReq)
	if adsRR.Code != http.StatusOK {
		t.Fatalf("ListActiveAds expected 200, got %d", adsRR.Code)
	}
	var adsResp struct {
		Data []model.AdBanner `json:"data"`
	}
	if err := json.Unmarshal(adsRR.Body.Bytes(), &adsResp); err != nil {
		t.Fatalf("unmarshal ListActiveAds failed: %v", err)
	}
	for _, a := range adsResp.Data {
		if a.Impressions != 0 || a.Clicks != 0 || a.Closes != 0 || a.MaxImpressions != 0 || a.PlacementStats != nil {
			t.Fatalf("ListActiveAds leaked internal ad analytics: %+v", a)
		}
	}
}

func newUploadMultipartRequest(t *testing.T, field, filename string, payload []byte, jwt string) *http.Request {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, err := mw.CreateFormFile(field, filename)
	if err != nil {
		t.Fatalf("CreateFormFile failed: %v", err)
	}
	if _, err := fw.Write(payload); err != nil {
		t.Fatalf("Write payload failed: %v", err)
	}
	_ = mw.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/uploads/image", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Authorization", "Bearer "+jwt)
	return req
}

func TestUploadImageEnforcesWebPOnly(t *testing.T) {
	origWD, err := os.Getwd()
	if err != nil {
		t.Fatalf("Getwd failed: %v", err)
	}
	tmpWD := t.TempDir()
	if err := os.Chdir(tmpWD); err != nil {
		t.Fatalf("Chdir failed: %v", err)
	}
	t.Cleanup(func() { _ = os.Chdir(origWD) })

	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	u, err := st.CreateUser(model.User{
		Name:         "Penulis",
		Email:        "penulis-webp@example.com",
		PasswordHash: pwHash,
		Role:         "penulis",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}
	jwt, err := auth.SignToken(u.ID, u.Email, u.Name, u.Role)
	if err != nil {
		t.Fatalf("SignToken failed: %v", err)
	}

	// Non-WebP PNG payload must be rejected even if uploaded with .webp filename
	pngReq := newUploadMultipartRequest(t, "file", "fake.webp", makeTestPNG(8, 8), jwt)
	pngRR := httptest.NewRecorder()
	h.UploadImage(pngRR, pngReq)
	if pngRR.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 rejecting non-WebP PNG upload, got %d (%s)", pngRR.Code, pngRR.Body.String())
	}

	// Valid static 1x1 VP8L WebP payload must succeed and return .webp URL
	validWebP := []byte{
		0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00,
		0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c,
		0x0d, 0x00, 0x00, 0x00, 0x2f, 0x00, 0x00, 0x00,
		0x10, 0x07, 0x10, 0x11, 0x11, 0x88, 0x88, 0xfe,
		0x07, 0x00,
	}
	webpReq := newUploadMultipartRequest(t, "file", "photo.webp", validWebP, jwt)
	webpRR := httptest.NewRecorder()
	h.UploadImage(webpRR, webpReq)
	if webpRR.Code != http.StatusCreated {
		t.Fatalf("expected 201 for valid WebP upload, got %d (%s)", webpRR.Code, webpRR.Body.String())
	}
	var resp struct {
		Success bool `json:"success"`
		Data    struct {
			URL    string `json:"url"`
			Format string `json:"format"`
		} `json:"data"`
	}
	if err := json.Unmarshal(webpRR.Body.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal UploadImage response failed: %v", err)
	}
	if !strings.HasSuffix(resp.Data.URL, ".webp") || resp.Data.Format != "webp" {
		t.Fatalf("expected .webp upload url & format, got %+v", resp)
	}
}

func TestBrandManifestAndFaviconEndpoints(t *testing.T) {
	h, st := newTestHandler(t)
	curCMS, err := st.GetSiteCMS()
	if err != nil {
		t.Fatalf("GetSiteCMS failed: %v", err)
	}
	curCMS.Brand.SiteName = "Sardeka Custom"
	curCMS.Brand.FaviconURL = "data:image/png;base64,iVBORw0KGgo="
	curCMS.Brand.LogoURL = "data:image/png;base64,iVBORw0KGgo="
	if _, err := st.UpdateSiteCMS(*curCMS); err != nil {
		t.Fatalf("UpdateSiteCMS failed: %v", err)
	}

	favReq := httptest.NewRequest(http.MethodGet, "/api/brand/favicon", nil)
	favRR := httptest.NewRecorder()
	h.ServeBrandFavicon(favRR, favReq)
	if favRR.Code != http.StatusOK || favRR.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("expected 200 image/png from ServeBrandFavicon, got %d (%s)", favRR.Code, favRR.Header().Get("Content-Type"))
	}

	logoReq := httptest.NewRequest(http.MethodGet, "/api/brand/logo?v=abc123", nil)
	logoRR := httptest.NewRecorder()
	h.ServeBrandLogo(logoRR, logoReq)
	if logoRR.Code != http.StatusOK || logoRR.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("expected 200 image/png from ServeBrandLogo, got %d (%s)", logoRR.Code, logoRR.Header().Get("Content-Type"))
	}
	if !strings.Contains(logoRR.Header().Get("Cache-Control"), "immutable") {
		t.Fatalf("expected immutable Cache-Control on versioned brand logo, got %q", logoRR.Header().Get("Cache-Control"))
	}

	cmsReq := httptest.NewRequest(http.MethodGet, "/api/cms", nil)
	cmsRR := httptest.NewRecorder()
	h.GetPublicCMS(cmsRR, cmsReq)
	if cmsRR.Code != http.StatusOK || strings.Contains(cmsRR.Body.String(), "data:image/") || !strings.Contains(cmsRR.Body.String(), "/api/brand/logo") {
		t.Fatalf("expected GetPublicCMS to rewrite inline data assets to /api/brand/* URLs, got %s", cmsRR.Body.String())
	}

	bootReq := httptest.NewRequest(http.MethodGet, "/api/bootstrap", nil)
	bootRR := httptest.NewRecorder()
	h.GetPublicBootstrap(bootRR, bootReq)
	if bootRR.Code != http.StatusOK || strings.Contains(bootRR.Body.String(), "data:image/") {
		t.Fatalf("expected GetPublicBootstrap 200 without base64 blobs, got %d (%s)", bootRR.Code, bootRR.Body.String())
	}

	optMeReq := httptest.NewRequest(http.MethodGet, "/api/auth/me?optional=1", nil)
	optMeRR := httptest.NewRecorder()
	h.Me(optMeRR, optMeReq)
	if optMeRR.Code != http.StatusOK || !strings.Contains(optMeRR.Body.String(), `"authenticated":false`) {
		t.Fatalf("expected optional Me endpoint to return 200 unauthenticated for guests, got %d (%s)", optMeRR.Code, optMeRR.Body.String())
	}

	manReq := httptest.NewRequest(http.MethodGet, "/api/manifest.webmanifest", nil)
	manRR := httptest.NewRecorder()
	h.ServeWebManifest(manRR, manReq)
	if manRR.Code != http.StatusOK {
		t.Fatalf("expected 200 from ServeWebManifest, got %d", manRR.Code)
	}
	var manResp struct {
		Name  string `json:"name"`
		Icons []struct {
			Src string `json:"src"`
		} `json:"icons"`
	}
	if err := json.Unmarshal(manRR.Body.Bytes(), &manResp); err != nil {
		t.Fatalf("unmarshal manifest failed: %v", err)
	}
	if manResp.Name != "Sardeka Custom" || len(manResp.Icons) == 0 || !strings.Contains(manResp.Icons[0].Src, "/api/brand/favicon") {
		t.Fatalf("unexpected dynamic manifest payload: %+v", manResp)
	}
}

func TestRBACCustomRolesAndSettingsPermission(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	sa, err := st.CreateUser(model.User{
		Name:         "SA RBAC",
		Email:        "sa-rbac@example.com",
		PasswordHash: pwHash,
		Role:         "super_admin",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser SA failed: %v", err)
	}
	saJWT, _ := auth.SignToken(sa.ID, sa.Email, sa.Name, sa.Role)

	// 1. AllPermissions includes settings:manage (8 total)
	perms := store.AllPermissions()
	hasSettings := false
	for _, p := range perms {
		if p.Key == "settings:manage" {
			hasSettings = true
			break
		}
	}
	if !hasSettings || len(perms) != 8 {
		t.Fatalf("expected 8 permissions including settings:manage, got %d (%+v)", len(perms), perms)
	}

	// 2. Super Admin adds custom role "editor_berita" with articles:manage + settings:manage
	nextMatrix := store.DefaultRBACMatrix()
	nextMatrix["editor_berita"] = []string{"articles:create", "articles:manage", "settings:manage"}
	payload, _ := json.Marshal(map[string]interface{}{"matrix": nextMatrix})
	upReq := httptest.NewRequest(http.MethodPut, "/api/admin/rbac", bytes.NewReader(payload))
	upReq.Header.Set("Authorization", "Bearer "+saJWT)
	upRR := httptest.NewRecorder()
	h.AdminUpdateRBAC(upRR, upReq)
	if upRR.Code != http.StatusOK {
		t.Fatalf("AdminUpdateRBAC custom role failed: %d (%s)", upRR.Code, upRR.Body.String())
	}

	// 3. Super Admin creates user with custom role "editor_berita"
	userBody := `{"name":"Editor Berita","email":"editor-berita@example.com","password":"Password123","role":"editor_berita","status":"active"}`
	cuReq := httptest.NewRequest(http.MethodPost, "/api/admin/users", strings.NewReader(userBody))
	cuReq.Header.Set("Authorization", "Bearer "+saJWT)
	cuRR := httptest.NewRecorder()
	h.AdminCreateUser(cuRR, cuReq)
	if cuRR.Code != http.StatusCreated {
		t.Fatalf("AdminCreateUser with custom role failed: %d (%s)", cuRR.Code, cuRR.Body.String())
	}
	var cuResp struct {
		Data model.User `json:"data"`
	}
	_ = json.Unmarshal(cuRR.Body.Bytes(), &cuResp)
	if cuResp.Data.Role != "editor_berita" {
		t.Fatalf("expected custom role editor_berita, got %q", cuResp.Data.Role)
	}
	if !h.hasPermission("editor_berita", "settings:manage") || h.hasPermission("editor_berita", "rbac:manage") {
		t.Fatalf("unexpected permissions for editor_berita")
	}

	// 4. Delete custom role from RBAC matrix
	delete(nextMatrix, "editor_berita")
	delPayload, _ := json.Marshal(map[string]interface{}{"matrix": nextMatrix})
	delReq := httptest.NewRequest(http.MethodPut, "/api/admin/rbac", bytes.NewReader(delPayload))
	delReq.Header.Set("Authorization", "Bearer "+saJWT)
	delRR := httptest.NewRecorder()
	h.AdminUpdateRBAC(delRR, delReq)
	if delRR.Code != http.StatusOK {
		t.Fatalf("AdminUpdateRBAC delete custom role failed: %d", delRR.Code)
	}
	mAfter, _ := st.GetRBACMatrix()
	if _, exists := mAfter["editor_berita"]; exists {
		t.Fatalf("expected custom role editor_berita to be deleted")
	}
}

func TestProductVideoURLPersistenceAndSanitization(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	author, err := st.CreateUser(model.User{
		Name:         "Penulis Video",
		Email:        "penulis-video@example.com",
		PasswordHash: pwHash,
		Role:         "penulis",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}
	jwt, _ := auth.SignToken(author.ID, author.Email, author.Name, author.Role)

	// Reject javascript: scheme in productVideoUrl
	badPayload := `{"title":"Review Produk","summary":"Ringkas","category":"Product","content":"<p>Isi artikel produk</p>","productVideoUrl":"javascript:alert(1)"}`
	badReq := httptest.NewRequest(http.MethodPost, "/api/articles", strings.NewReader(badPayload))
	badReq.Header.Set("Authorization", "Bearer "+jwt)
	badRR := httptest.NewRecorder()
	h.CreateArticle(badRR, badReq)
	if badRR.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for javascript: productVideoUrl, got %d (%s)", badRR.Code, badRR.Body.String())
	}

	// Accept valid YouTube URL and persist on create + read
	goodPayload := `{"title":"Review Produk A","slug":"review-produk-a","summary":"Ringkas","category":"Product","content":"<p>Isi artikel produk</p>","productVideoUrl":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}`
	goodReq := httptest.NewRequest(http.MethodPost, "/api/articles", strings.NewReader(goodPayload))
	goodReq.Header.Set("Authorization", "Bearer "+jwt)
	goodRR := httptest.NewRecorder()
	h.CreateArticle(goodRR, goodReq)
	if goodRR.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating article with productVideoUrl, got %d (%s)", goodRR.Code, goodRR.Body.String())
	}

	getReq := httptest.NewRequest(http.MethodGet, "/api/articles/review-produk-a", nil)
	getReq.SetPathValue("slug", "review-produk-a")
	getRR := httptest.NewRecorder()
	h.GetArticleBySlug(getRR, getReq)
	if getRR.Code != http.StatusOK {
		t.Fatalf("expected 200 getting article, got %d", getRR.Code)
	}
	var parsed struct {
		Data model.Article `json:"data"`
	}
	if err := json.Unmarshal(getRR.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}
	if parsed.Data.ProductVideoURL != "https://www.youtube.com/watch?v=dQw4w9WgXcQ" {
		t.Fatalf("expected productVideoUrl persisted, got %q", parsed.Data.ProductVideoURL)
	}
}

func TestVideoUploadPolicyAdminConfigurable(t *testing.T) {
	origWD, err := os.Getwd()
	if err != nil {
		t.Fatalf("Getwd failed: %v", err)
	}
	tmpWD := t.TempDir()
	if err := os.Chdir(tmpWD); err != nil {
		t.Fatalf("Chdir failed: %v", err)
	}
	t.Cleanup(func() { _ = os.Chdir(origWD) })

	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	sa, _ := st.CreateUser(model.User{
		Name:         "SA Video",
		Email:        "sa-video@example.com",
		PasswordHash: pwHash,
		Role:         "super_admin",
		Status:       "active",
	})
	saJWT, _ := auth.SignToken(sa.ID, sa.Email, sa.Name, sa.Role)

	// Default policy: enabled=true, max=1.3 MB
	defCfg, err := st.GetPaywallSettings()
	if err != nil || defCfg.VideoFolderEnabled == nil || !*defCfg.VideoFolderEnabled || defCfg.VideoMaxSizeMB != 1.3 {
		t.Fatalf("unexpected default video upload policy: %+v err=%v", defCfg, err)
	}

	// Admin lowers limit to 0.2 MB and keeps enabled=true
	upBody := `{"enabled":true,"freeLimit":10,"videoFolderEnabled":true,"videoMaxSizeMB":0.2}`
	upReq := httptest.NewRequest(http.MethodPost, "/api/admin/settings/paywall", strings.NewReader(upBody))
	upReq.Header.Set("Authorization", "Bearer "+saJWT)
	upRR := httptest.NewRecorder()
	h.AdminUpdatePaywallSettings(upRR, upReq)
	if upRR.Code != http.StatusOK {
		t.Fatalf("expected 200 updating video upload policy, got %d (%s)", upRR.Code, upRR.Body.String())
	}

	// Upload ~300 KB MP4 -> must fail 400 under 0.2 MB cap
	bigMP4 := make([]byte, 300*1024)
	copy(bigMP4[4:8], "ftyp")
	overReq := newUploadMultipartRequest(t, "file", "clip.mp4", bigMP4, saJWT)
	overRR := httptest.NewRecorder()
	h.UploadVideo(overRR, overReq)
	if overRR.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 exceeding 0.2 MB video cap, got %d (%s)", overRR.Code, overRR.Body.String())
	}

	// Admin disables folder video upload completely -> must return 403
	disBody := `{"enabled":true,"freeLimit":10,"videoFolderEnabled":false,"videoMaxSizeMB":1.3}`
	disReq := httptest.NewRequest(http.MethodPost, "/api/admin/settings/paywall", strings.NewReader(disBody))
	disReq.Header.Set("Authorization", "Bearer "+saJWT)
	disRR := httptest.NewRecorder()
	h.AdminUpdatePaywallSettings(disRR, disReq)
	if disRR.Code != http.StatusOK {
		t.Fatalf("expected 200 disabling video upload, got %d", disRR.Code)
	}

	smallMP4 := make([]byte, 1024)
	copy(smallMP4[4:8], "ftyp")
	blkReq := newUploadMultipartRequest(t, "file", "tiny.mp4", smallMP4, saJWT)
	blkRR := httptest.NewRecorder()
	h.UploadVideo(blkRR, blkReq)
	if blkRR.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when folder video upload disabled, got %d (%s)", blkRR.Code, blkRR.Body.String())
	}
}

func TestVerifiedAuthorBadgeHybrid(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	sa, _ := st.CreateUser(model.User{
		Name:         "SA Badge",
		Email:        "sa-badge@example.com",
		PasswordHash: pwHash,
		Role:         "super_admin",
		Status:       "active",
	})
	saJWT, _ := auth.SignToken(sa.ID, sa.Email, sa.Name, sa.Role)

	writer, err := st.CreateUser(model.User{
		Name:         "Penulis Hebat",
		Email:        "penulis-hebat@example.com",
		PasswordHash: pwHash,
		Role:         "penulis",
		Status:       "active",
		Username:     "penulis_hebat",
		Avatar:       "https://example.com/avatar.webp",
		Bio:          "Penulis bisnis dan produk digital.",
	})
	if err != nil {
		t.Fatalf("CreateUser writer failed: %v", err)
	}
	writerJWT, _ := auth.SignToken(writer.ID, writer.Email, writer.Name, writer.Role)

	// 1. Create 1 published article -> not yet 5 articles, not manually verified -> false
	for i := 1; i <= 4; i++ {
		body := fmt.Sprintf(`{"title":"Artikel %d","slug":"artikel-badge-%d","summary":"Ringkas","category":"Product","content":"<p>Isi</p>"}`, i, i)
		req := httptest.NewRequest(http.MethodPost, "/api/articles", strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+writerJWT)
		rr := httptest.NewRecorder()
		h.CreateArticle(rr, req)
		if rr.Code != http.StatusCreated {
			t.Fatalf("create article %d failed: %d (%s)", i, rr.Code, rr.Body.String())
		}
	}

	profReq := httptest.NewRequest(http.MethodGet, "/api/profiles/penulis_hebat", nil)
	profReq.SetPathValue("identifier", "penulis_hebat")
	profRR := httptest.NewRecorder()
	h.GetPublicProfile(profRR, profReq)
	var profResp struct {
		Profile model.PublicProfile `json:"profile"`
	}
	_ = json.Unmarshal(profRR.Body.Bytes(), &profResp)
	if profResp.Profile.Verified {
		t.Fatalf("expected verified=false with only 4 published articles")
	}

	// 2. Publish 5th article -> still false because auto-verify is disabled for now
	body5 := `{"title":"Artikel 5","slug":"artikel-badge-5","summary":"Ringkas","category":"Product","content":"<p>Isi</p>"}`
	req5 := httptest.NewRequest(http.MethodPost, "/api/articles", strings.NewReader(body5))
	req5.Header.Set("Authorization", "Bearer "+writerJWT)
	rr5 := httptest.NewRecorder()
	h.CreateArticle(rr5, req5)
	if rr5.Code != http.StatusCreated {
		t.Fatalf("create article 5 failed: %d", rr5.Code)
	}

	profRR2 := httptest.NewRecorder()
	h.GetPublicProfile(profRR2, profReq)
	_ = json.Unmarshal(profRR2.Body.Bytes(), &profResp)
	if profResp.Profile.Verified {
		t.Fatalf("expected verified=false without manual admin approval")
	}

	// 3. Super Admin can also manually verify a user with 0 articles
	rookie, _ := st.CreateUser(model.User{
		Name:         "Rookie Redaksi",
		Email:        "rookie-badge@example.com",
		PasswordHash: pwHash,
		Role:         "penulis",
		Status:       "active",
		Username:     "rookie_redaksi",
	})
	upReq := httptest.NewRequest(http.MethodPut, "/api/admin/users/"+rookie.ID, strings.NewReader(`{"verified":true}`))
	upReq.SetPathValue("id", rookie.ID)
	upReq.Header.Set("Authorization", "Bearer "+saJWT)
	upRR := httptest.NewRecorder()
	h.AdminUpdateUser(upRR, upReq)
	if upRR.Code != http.StatusOK {
		t.Fatalf("AdminUpdateUser verified=true failed: %d (%s)", upRR.Code, upRR.Body.String())
	}
	rProfReq := httptest.NewRequest(http.MethodGet, "/api/profiles/rookie_redaksi", nil)
	rProfReq.SetPathValue("identifier", "rookie_redaksi")
	rProfRR := httptest.NewRecorder()
	h.GetPublicProfile(rProfRR, rProfReq)
	_ = json.Unmarshal(rProfRR.Body.Bytes(), &profResp)
	if !profResp.Profile.Verified {
		t.Fatalf("expected rookie verified=true after manual admin grant")
	}
}

func TestHighVolumeAndReelsActivitiesSuppressNotifications(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	creator, _ := st.CreateUser(model.User{
		Name:         "Creator One",
		Email:        "creator-notif@example.com",
		PasswordHash: pwHash,
		Role:         "penulis",
		Status:       "active",
	})
	viewer, _ := st.CreateUser(model.User{
		Name:         "Viewer One",
		Email:        "viewer-notif@example.com",
		PasswordHash: pwHash,
		Role:         "pembaca",
		Status:       "active",
	})
	viewerJWT, _ := auth.SignToken(viewer.ID, viewer.Email, viewer.Name, viewer.Role)

	reel, err := st.CreateReel(model.Reel{
		Title:      "Video Demo",
		VideoURL:   "https://example.com/demo.mp4",
		Category:   "Teknologi",
		AuthorID:   creator.ID,
		AuthorName: creator.Name,
		Status:     "published",
	})
	if err != nil {
		t.Fatalf("CreateReel failed: %v", err)
	}

	// 1. Reels like & comment/reply should NOT notify creator
	likeReelReq := httptest.NewRequest(http.MethodPost, "/api/reels/"+reel.ID+"/like", nil)
	likeReelReq.SetPathValue("id", reel.ID)
	likeReelReq.Header.Set("Authorization", "Bearer "+viewerJWT)
	likeReelRR := httptest.NewRecorder()
	h.ToggleReelLike(likeReelRR, likeReelReq)
	if likeReelRR.Code != http.StatusOK {
		t.Fatalf("ToggleReelLike failed: %d %s", likeReelRR.Code, likeReelRR.Body.String())
	}

	commentReelReq := httptest.NewRequest(http.MethodPost, "/api/reels/"+reel.ID+"/comments", strings.NewReader(`{"content":"Mantap videonya"}`))
	commentReelReq.SetPathValue("id", reel.ID)
	commentReelReq.Header.Set("Authorization", "Bearer "+viewerJWT)
	commentReelRR := httptest.NewRecorder()
	h.CreateReelComment(commentReelRR, commentReelReq)
	if commentReelRR.Code != http.StatusCreated {
		t.Fatalf("CreateReelComment failed: %d %s", commentReelRR.Code, commentReelRR.Body.String())
	}

	// 2. Article like & user follow should NOT notify creator
	art, err := st.CreateArticle(model.Article{
		Title:       "Artikel Uji Notif",
		Slug:        "artikel-uji-notif",
		Summary:     "Ringkas",
		Category:    "Technology",
		Content:     "<p>Konten artikel</p>",
		Status:      "published",
		SubmittedBy: creator.ID,
		Author:      model.Author{Name: creator.Name},
	})
	if err != nil {
		t.Fatalf("CreateArticle failed: %v", err)
	}

	likeArtReq := httptest.NewRequest(http.MethodPost, "/api/articles/"+art.Slug+"/like", nil)
	likeArtReq.SetPathValue("slug", art.Slug)
	likeArtReq.Header.Set("Authorization", "Bearer "+viewerJWT)
	likeArtRR := httptest.NewRecorder()
	h.ToggleArticleLike(likeArtRR, likeArtReq)
	if likeArtRR.Code != http.StatusOK {
		t.Fatalf("ToggleArticleLike failed: %d %s", likeArtRR.Code, likeArtRR.Body.String())
	}

	followReq := httptest.NewRequest(http.MethodPost, "/api/profiles/"+creator.ID+"/follow", nil)
	followReq.SetPathValue("id", creator.ID)
	followReq.Header.Set("Authorization", "Bearer "+viewerJWT)
	followRR := httptest.NewRecorder()
	h.FollowUser(followRR, followReq)
	if followRR.Code != http.StatusOK {
		t.Fatalf("FollowUser failed: %d %s", followRR.Code, followRR.Body.String())
	}

	// 3. Direct suppressed notification writes must also be dropped
	_ = st.CreateNotification(model.Notification{
		UserID: creator.ID,
		Type:   "reel_pending",
		Title:  "Reels baru menunggu moderasi",
		Link:   "/admin",
	})

	list, unread, err := st.ListUserNotifications(creator.ID, 40)
	if err != nil {
		t.Fatalf("ListUserNotifications failed: %v", err)
	}
	if len(list) != 0 || unread != 0 {
		t.Fatalf("expected 0 noisy notifications for creator, got len=%d unread=%d (%+v)", len(list), unread, list)
	}

	// 4. Meaningful notifications (e.g. article approval) continue to work
	_ = st.CreateNotification(model.Notification{
		UserID:  creator.ID,
		Type:    "article_approved",
		Title:   "Artikel Disetujui & Tayang!",
		Message: "Artikel sudah tayang",
		Link:    "/" + art.Slug + "/",
	})
	list2, unread2, err := st.ListUserNotifications(creator.ID, 40)
	if err != nil || len(list2) != 1 || unread2 != 1 {
		t.Fatalf("expected 1 editorial notification preserved, got len=%d unread=%d err=%v", len(list2), unread2, err)
	}
}

func TestArticleAuthorAvatarHydratedFromUserRecord(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	avatarDataURL := "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA="
	adminUser, err := st.CreateUser(model.User{
		Name:         "Penulis Hydrate Avatar",
		Email:        "sa-avatar@example.com",
		PasswordHash: pwHash,
		Role:         "penulis",
		Status:       "active",
		Avatar:       avatarDataURL,
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}
	_, err = st.CreateArticle(model.Article{
		Title:    "Artikel Hydrate Avatar",
		Slug:     "artikel-hydrate-avatar",
		Summary:  "Ringkas",
		Category: "Design",
		Content:  "<p>Konten</p>",
		Status:   "published",
		Author: model.Author{
			Name: adminUser.Name,
			Role: "Super Admin",
		},
	})
	if err != nil {
		t.Fatalf("CreateArticle failed: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/articles", nil)
	rr := httptest.NewRecorder()
	h.ListArticles(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("ListArticles failed: %d", rr.Code)
	}
	var resp struct {
		Data []model.Article `json:"data"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if len(resp.Data) == 0 || resp.Data[0].Author.Avatar != avatarDataURL {
		t.Fatalf("expected hydrated author avatar %q, got %+v", avatarDataURL, resp.Data)
	}
}



