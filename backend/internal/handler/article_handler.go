package handler

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"blog-backend/internal/auth"
	"blog-backend/internal/model"
	"blog-backend/internal/service"
	"blog-backend/internal/store"
)

type APIHandler struct {
	store store.Store
}

func NewAPIHandler(s store.Store) *APIHandler {
	return &APIHandler{store: s}
}

func (h *APIHandler) writeJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(data); err != nil {
		http.Error(w, `{"error":"failed to encode response"}`, http.StatusInternalServerError)
	}
}

func truncateToTwoParagraphs(content string) string {
	normalized := strings.ReplaceAll(content, "\r\n", "\n")
	lines := strings.Split(normalized, "\n")
	var kept []string
	var currentPara []string
	paraCount := 0

	flushPara := func() bool {
		if len(currentPara) == 0 {
			return false
		}
		paraCount++
		kept = append(kept, strings.Join(currentPara, "\n"))
		currentPara = nil
		return paraCount >= 2
	}

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			if flushPara() {
				break
			}
			continue
		}
		if strings.HasPrefix(trimmed, "#") || trimmed == "---" || strings.HasPrefix(trimmed, ">") || strings.HasPrefix(trimmed, "- ") || strings.HasPrefix(trimmed, "* ") {
			if len(currentPara) > 0 && flushPara() {
				break
			}
			if paraCount >= 2 {
				break
			}
			kept = append(kept, line)
			continue
		}
		currentPara = append(currentPara, line)
	}
	if paraCount < 2 {
		flushPara()
	}
	return strings.Join(kept, "\n\n")
}

func (h *APIHandler) hasAuthenticatedSession(r *http.Request) bool {
	user, _, _ := h.extractUser(r)
	return user != nil
}

func (h *APIHandler) isRequestQuotaExceeded(r *http.Request, slug string, paywall *model.PaywallSettings) bool {
	if paywall == nil || !paywall.Enabled {
		return false
	}
	if paywall.FreeLimit <= 0 {
		return true
	}
	q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("quotaExceeded")))
	l := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("locked")))
	hx := strings.ToLower(strings.TrimSpace(r.Header.Get("X-Quota-Exceeded")))
	if q == "true" || q == "1" || l == "true" || l == "1" || hx == "true" || hx == "1" {
		return true
	}
	readHeader := strings.TrimSpace(r.Header.Get("X-Read-Slugs"))
	if readHeader == "" {
		return false
	}
	seen := make(map[string]bool)
	alreadyRead := false
	for _, part := range strings.Split(readHeader, ",") {
		s := strings.TrimSpace(part)
		if s == "" {
			continue
		}
		if s == slug {
			alreadyRead = true
		}
		seen[s] = true
	}
	return !alreadyRead && len(seen) >= paywall.FreeLimit
}

func (h *APIHandler) userCanAccessPaidArticle(r *http.Request, article *model.Article) bool {
	user, _, _ := h.extractUser(r)
	if user == nil {
		return false
	}
	if isAdminRole(user.Role) || user.Role == "penulis" || strings.EqualFold(user.SubscriptionTier, "premium") {
		return true
	}
	if article != nil && article.SubmittedBy != "" && article.SubmittedBy == user.ID {
		return true
	}
	return false
}

func (h *APIHandler) buildSeriesPartSummaries(seriesSlug string) []model.SeriesPartSummary {
	slug := strings.TrimSpace(seriesSlug)
	if slug == "" {
		return nil
	}
	parts, err := h.store.ListSeriesArticles(slug)
	if err != nil || len(parts) == 0 {
		return nil
	}
	out := make([]model.SeriesPartSummary, 0, len(parts))
	for _, p := range parts {
		out = append(out, model.SeriesPartSummary{
			ID:          p.ID,
			Title:       p.Title,
			Slug:        p.Slug,
			SeriesOrder: p.SeriesOrder,
			IsPaid:      p.IsPaid,
			ReadTime:    p.ReadTime,
			Views:       p.Views,
			PublishedAt: p.PublishedAt,
		})
	}
	return out
}

func (h *APIHandler) resolveLikeActorKey(r *http.Request, bodyVisitorID string) string {
	if user, _, _ := h.extractUser(r); user != nil {
		return "user:" + user.ID
	}
	v := strings.TrimSpace(r.Header.Get("X-Visitor-Id"))
	if v == "" {
		v = strings.TrimSpace(bodyVisitorID)
	}
	if len(v) > 80 {
		v = v[:80]
	}
	if v == "" {
		return ""
	}
	return "visitor:" + v
}

func (h *APIHandler) ListArticles(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query().Get("q")
	category := r.URL.Query().Get("category")

	articles, err := h.store.ListArticles(query, category)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	actorKey := h.resolveLikeActorKey(r, "")
	likedMap, _ := h.store.GetLikedArticleIDs(actorKey)

	paywall, _ := h.store.GetPaywallSettings()
	isAuthed := h.hasAuthenticatedSession(r)
	for i := range articles {
		if likedMap[articles[i].ID] {
			articles[i].LikedByMe = true
		}
		if (paywall != nil && paywall.Enabled && !isAuthed) || (articles[i].IsPaid && !h.userCanAccessPaidArticle(r, &articles[i])) {
			articles[i].Content = ""
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    articles,
		"count":   len(articles),
	})
}

func (h *APIHandler) GetArticleBySlug(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	if slug == "" {
		// Fallback for query param or manual parsing if needed
		parts := strings.Split(r.URL.Path, "/")
		if len(parts) > 0 {
			slug = parts[len(parts)-1]
		}
	}

	article, err := h.store.GetArticleBySlug(slug)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "tidak ditemukan") {
			h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Artikel tidak ditemukan"})
			return
		}
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	actorKey := h.resolveLikeActorKey(r, "")
	if likedMap, err := h.store.GetLikedArticleIDs(actorKey); err == nil && likedMap[article.ID] {
		article.LikedByMe = true
	}

	seriesParts := h.buildSeriesPartSummaries(article.SeriesSlug)

	if article.IsPaid && !h.userCanAccessPaidArticle(r, article) {
		lockedCopy := *article
		lockedCopy.Content = truncateToTwoParagraphs(article.Content)
		lockedCopy.IsLocked = true
		lockedCopy.LockedReason = "paid"
		resp := map[string]interface{}{
			"success": true,
			"data":    lockedCopy,
		}
		if len(seriesParts) > 0 {
			resp["seriesParts"] = seriesParts
		}
		h.writeJSON(w, http.StatusOK, resp)
		return
	}

	paywall, _ := h.store.GetPaywallSettings()
	isAuthed := h.hasAuthenticatedSession(r)
	if !isAuthed && h.isRequestQuotaExceeded(r, slug, paywall) {
		lockedCopy := *article
		lockedCopy.Content = truncateToTwoParagraphs(article.Content)
		lockedCopy.IsLocked = true
		lockedCopy.LockedReason = "quota"
		resp := map[string]interface{}{
			"success": true,
			"data":    lockedCopy,
		}
		if len(seriesParts) > 0 {
			resp["seriesParts"] = seriesParts
		}
		h.writeJSON(w, http.StatusOK, resp)
		return
	}

	// Increment view count in background
	go func(s string) {
		_ = h.store.IncrementViews(s)
	}(slug)

	resp := map[string]interface{}{
		"success": true,
		"data":    article,
	}
	if len(seriesParts) > 0 {
		resp["seriesParts"] = seriesParts
	}
	h.writeJSON(w, http.StatusOK, resp)
}

func (h *APIHandler) ToggleArticleLike(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": "Silakan masuk ke akun untuk menyukai artikel: " + msg})
		return
	}
	slug := strings.TrimSpace(r.PathValue("slug"))
	if slug == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Slug artikel wajib diisi"})
		return
	}
	actorKey := "user:" + user.ID

	likes, liked, err := h.store.ToggleArticleLike(slug, actorKey)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}

	if liked {
		if art, aErr := h.store.GetArticleBySlug(slug); aErr == nil && art != nil &&
			art.SubmittedBy != "" && art.SubmittedBy != user.ID {
			h.notifyUserAsync(
				art.SubmittedBy,
				"article_like",
				fmt.Sprintf("%s menyukai artikel Anda", user.Name),
				fmt.Sprintf("\"%s\"", art.Title),
				fmt.Sprintf("/%s/", art.Slug),
			)
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"likes": likes,
			"liked": liked,
		},
	})
}

func (h *APIHandler) CreateArticle(w http.ResponseWriter, r *http.Request) {
	user, ok := h.requirePermission(w, r, "articles:create")
	if !ok {
		return
	}

	var payload model.Article
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}

	isDraft := strings.EqualFold(strings.TrimSpace(payload.Status), "draft")
	if strings.TrimSpace(payload.Title) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Judul artikel wajib diisi"})
		return
	}
	if !isDraft && strings.TrimSpace(payload.Content) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Judul dan konten wajib diisi"})
		return
	}

	payload.SubmittedBy = user.ID
	if strings.TrimSpace(user.Avatar) != "" {
		payload.Author.Avatar = user.Avatar
	}
	if strings.TrimSpace(user.Name) != "" && strings.TrimSpace(payload.Author.Name) == "" {
		payload.Author.Name = user.Name
	}
	if isDraft {
		payload.Status = "draft"
		payload.Featured = false
	} else if user.Role == "pembaca" {
		// Reader submissions always wait for Admin approval before appearing publicly
		payload.Status = "pending"
		payload.Featured = false
	} else {
		payload.Status = "published"
	}
	payload.ReviewNote = ""

	created, err := h.store.CreateArticle(payload)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	if created != nil && created.Status == "published" {
		h.notifySubscribersNewArticle(r.Context(), created)
	} else if created != nil && created.Status == "pending" {
		h.notifyUsersByPermission(
			"articles:manage",
			user.ID,
			"article_pending",
			"Artikel Baru Menunggu Review",
			fmt.Sprintf("%s mengajukan artikel \"%s\" untuk ditinjau.", user.Name, created.Title),
			"/admin/moderasi",
		)
	}

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    created,
	})
}

func (h *APIHandler) MyArticles(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	list, err := h.store.ListUserArticles(user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    list,
	})
}

func (h *APIHandler) UpdateMyArticle(w http.ResponseWriter, r *http.Request) {
	user, ok := h.requirePermission(w, r, "articles:create")
	if !ok {
		return
	}
	id := r.PathValue("id")
	owned, err := h.store.ListUserArticles(user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	var existing *model.Article
	for i := range owned {
		if owned[i].ID == id || owned[i].Slug == id {
			existing = &owned[i]
			break
		}
	}
	if existing == nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Artikel tidak ditemukan atau bukan milik Anda"})
		return
	}

	var payload model.Article
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}

	isDraft := strings.EqualFold(strings.TrimSpace(payload.Status), "draft")
	if strings.TrimSpace(payload.Title) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Judul artikel wajib diisi"})
		return
	}
	if !isDraft && strings.TrimSpace(payload.Content) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Judul dan konten wajib diisi sebelum dikirim"})
		return
	}

	nextStatus := "published"
	if isDraft {
		nextStatus = "draft"
	} else if user.Role == "pembaca" {
		nextStatus = "pending"
	}

	payload.Status = nextStatus
	payload.Featured = existing.Featured
	updated, err := h.store.UpdateArticle(existing.ID, payload)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if cleared, reviewErr := h.store.ReviewArticle(existing.ID, nextStatus, ""); reviewErr == nil {
		updated = cleared
	}
	if nextStatus == "pending" && updated != nil {
		h.notifyUsersByPermission(
			"articles:manage",
			user.ID,
			"article_pending",
			"Revisi Artikel Menunggu Review",
			fmt.Sprintf("%s mengirim artikel \"%s\" untuk ditinjau.", user.Name, updated.Title),
			"/admin/moderasi",
		)
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) DeleteMyArticle(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	owned, err := h.store.ListUserArticles(user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	var existingID string
	for _, a := range owned {
		if a.ID == id || a.Slug == id {
			existingID = a.ID
			break
		}
	}
	if existingID == "" {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Artikel tidak ditemukan atau bukan milik Anda"})
		return
	}
	if err := h.store.DeleteArticle(existingID); err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) ListCategories(w http.ResponseWriter, r *http.Request) {
	categories, err := h.store.ListCategories()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    categories,
	})
}

func (h *APIHandler) GetStats(w http.ResponseWriter, r *http.Request) {
	stats, err := h.store.GetStats()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    stats,
	})
}

func (h *APIHandler) HealthCheck(w http.ResponseWriter, r *http.Request) {
	h.writeJSON(w, http.StatusOK, map[string]string{
		"status":  "healthy",
		"version": "1.0.0",
		"service": "corporate-blog-api",
	})
}

func (h *APIHandler) extractUser(r *http.Request) (*model.User, int, string) {
	var token string
	authHeader := r.Header.Get("Authorization")
	if strings.HasPrefix(authHeader, "Bearer ") {
		token = strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
	} else if c, err := r.Cookie("auth_token"); err == nil && c.Value != "" {
		token = strings.TrimSpace(c.Value)
	} else if c, err := r.Cookie("token"); err == nil && c.Value != "" {
		token = strings.TrimSpace(c.Value)
	}
	if token == "" {
		return nil, http.StatusUnauthorized, "Sesi login diperlukan"
	}
	claims, err := auth.VerifyToken(token)
	if err != nil {
		return nil, http.StatusUnauthorized, err.Error()
	}
	user, err := h.store.GetUserByID(claims.UserID)
	if err != nil && strings.TrimSpace(claims.Email) != "" {
		user, err = h.store.GetUserByEmail(claims.Email)
	}
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "tidak ditemukan") {
			return nil, http.StatusUnauthorized, "Akun tidak ditemukan"
		}
		return nil, http.StatusServiceUnavailable, "Database sedang sibuk, silakan coba lagi"
	}
	if user == nil {
		return nil, http.StatusUnauthorized, "Akun tidak ditemukan"
	}
	if user.Status == "suspended" {
		return nil, http.StatusForbidden, "Akun ini telah dinonaktifkan"
	}
	return user, http.StatusOK, ""
}

func isAdminRole(role string) bool {
	return role == "admin" || role == "super_admin"
}

func (h *APIHandler) hasPermission(role, perm string) bool {
	if role == "super_admin" {
		return true
	}
	matrix, err := h.store.GetRBACMatrix()
	if err != nil {
		matrix = store.DefaultRBACMatrix()
	}
	for _, p := range matrix[role] {
		if p == perm {
			return true
		}
	}
	return false
}

func (h *APIHandler) withUserPermissions(u *model.User) model.User {
	out := *u
	out.HasPassword = strings.TrimSpace(u.PasswordHash) != ""
	matrix, err := h.store.GetRBACMatrix()
	if err != nil {
		matrix = store.DefaultRBACMatrix()
	}
	if out.Role == "super_admin" {
		out.Permissions = matrix["super_admin"]
	} else {
		out.Permissions = matrix[out.Role]
	}
	return out
}

func (h *APIHandler) requireAdmin(w http.ResponseWriter, r *http.Request) (*model.User, bool) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return nil, false
	}
	if !isAdminRole(user.Role) {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses khusus Admin atau Super Admin"})
		return nil, false
	}
	return user, true
}

func (h *APIHandler) requirePermission(w http.ResponseWriter, r *http.Request, perm string) (*model.User, bool) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return nil, false
	}
	if !h.hasPermission(user.Role, perm) {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Role Anda tidak memiliki izin untuk mengakses fitur ini"})
		return nil, false
	}
	return user, true
}

func (h *APIHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format permintaan tidak valid"})
		return
	}

	user, err := h.store.GetUserByEmail(req.Email)
	if err != nil || !auth.VerifyPassword(req.Password, user.PasswordHash) {
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Email atau password salah"})
		return
	}
	if user.Status == "suspended" {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akun Anda sedang dinonaktifkan oleh Admin"})
		return
	}

	_ = h.store.TouchUserLogin(user.ID)
	token, err := auth.SignToken(user.ID, user.Email, user.Name, user.Role)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal membuat sesi login"})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"token": token,
			"user":  h.withUserPermissions(user),
		},
	})
}

func (h *APIHandler) Register(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name     string `json:"name"`
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Email = strings.TrimSpace(req.Email)
	if req.Name == "" || req.Email == "" || len(req.Password) < 6 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Nama, email valid, dan password minimal 6 karakter wajib diisi"})
		return
	}

	pwHash, err := auth.HashPassword(req.Password)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memproses password"})
		return
	}

	created, err := h.store.CreateUser(model.User{
		Name:         req.Name,
		Email:        req.Email,
		PasswordHash: pwHash,
		Role:         "pembaca",
		Status:       "active",
	})
	if err != nil {
		h.writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
		return
	}

	token, err := auth.SignToken(created.ID, created.Email, created.Name, created.Role)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Akun dibuat tapi gagal membuat sesi"})
		return
	}

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"token": token,
			"user":  h.withUserPermissions(created),
		},
	})
}

func (h *APIHandler) GoogleLogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Credential string `json:"credential"`
		Mode       string `json:"mode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format permintaan Google Login tidak valid"})
		return
	}
	idToken := strings.TrimSpace(req.Credential)
	if idToken == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Token kredensial Google wajib disertakan"})
		return
	}
	mode := strings.ToLower(strings.TrimSpace(req.Mode))
	if mode == "" {
		mode = "login"
	}

	cfg, _ := h.store.GetMidtransSettings()
	expectedClientID := ""
	googleEnabled := false
	if cfg != nil {
		expectedClientID = strings.TrimSpace(cfg.GoogleClientID)
		googleEnabled = cfg.GoogleLoginEnabled
	}
	if expectedClientID == "" {
		expectedClientID = strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID"))
		if expectedClientID != "" {
			googleEnabled = true
		}
	}
	if !googleEnabled || expectedClientID == "" {
		h.writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Login dengan Google belum diaktifkan. Hubungi Admin untuk mengatur Google Client ID."})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()

	verifyURL := "https://oauth2.googleapis.com/tokeninfo?id_token=" + url.QueryEscape(idToken)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, verifyURL, nil)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal menyiapkan verifikasi Google"})
		return
	}
	client := &http.Client{Timeout: 6 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Gagal menghubungi layanan verifikasi Google"})
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Token Google tidak valid atau sudah kedaluwarsa"})
		return
	}

	var tokenInfo struct {
		Aud           string      `json:"aud"`
		Iss           string      `json:"iss"`
		Email         string      `json:"email"`
		EmailVerified interface{} `json:"email_verified"`
		Name          string      `json:"name"`
		Picture       string      `json:"picture"`
		Exp           string      `json:"exp"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64*1024)).Decode(&tokenInfo); err != nil {
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Respons verifikasi Google tidak valid"})
		return
	}

	if strings.TrimSpace(tokenInfo.Aud) != expectedClientID {
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Client ID Google tidak cocok dengan aplikasi ini"})
		return
	}
	iss := strings.TrimSpace(tokenInfo.Iss)
	if iss != "https://accounts.google.com" && iss != "accounts.google.com" {
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Penerbit token Google tidak valid"})
		return
	}
	if expUnix, err := strconv.ParseInt(strings.TrimSpace(tokenInfo.Exp), 10, 64); err == nil && expUnix > 0 {
		if time.Now().Unix() > expUnix {
			h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Sesi token Google sudah kedaluwarsa"})
			return
		}
	}

	verified := false
	switch v := tokenInfo.EmailVerified.(type) {
	case bool:
		verified = v
	case string:
		verified = strings.EqualFold(strings.TrimSpace(v), "true")
	}
	email := strings.ToLower(strings.TrimSpace(tokenInfo.Email))
	if email == "" || !verified {
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Email akun Google belum terverifikasi"})
		return
	}

	name := strings.TrimSpace(tokenInfo.Name)
	if name == "" {
		name = strings.Split(email, "@")[0]
	}
	picture := strings.TrimSpace(tokenInfo.Picture)

	isNewUser := false
	user, err := h.store.GetUserByEmail(email)
	if err != nil {
		created, createErr := h.store.CreateUser(model.User{
			Name:         name,
			Email:        email,
			PasswordHash: "",
			Role:         "pembaca",
			Status:       "active",
			Avatar:       picture,
		})
		if createErr != nil {
			h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal mendaftarkan akun Google: " + createErr.Error()})
			return
		}
		user = created
		isNewUser = true
	} else {
		if user.Status == "suspended" {
			h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akun Anda sedang dinonaktifkan oleh Admin"})
			return
		}
		if strings.TrimSpace(user.Avatar) == "" && picture != "" {
			if updated, upErr := h.store.UpdateUser(user.ID, model.UserUpdate{Avatar: &picture}); upErr == nil && updated != nil {
				user = updated
			}
		}
		_ = h.store.TouchUserLogin(user.ID)
	}

	token, err := auth.SignToken(user.ID, user.Email, user.Name, user.Role)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal membuat sesi login Google"})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"token":     token,
			"user":      h.withUserPermissions(user),
			"isNewUser": isNewUser,
		},
	})
}

func (h *APIHandler) Me(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    h.withUserPermissions(user),
	})
}

func (h *APIHandler) UpdateMyProfile(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}

	var req struct {
		Name            *string `json:"name"`
		Email           *string `json:"email"`
		Avatar          *string `json:"avatar"`
		CurrentPassword string  `json:"currentPassword"`
		NewPassword     string  `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format profil tidak valid"})
		return
	}

	updates := model.UserUpdate{
		Name:   req.Name,
		Email:  req.Email,
		Avatar: req.Avatar,
	}

	if strings.TrimSpace(req.NewPassword) != "" {
		if len(req.NewPassword) < 6 {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Password baru minimal 6 karakter"})
			return
		}
		if strings.TrimSpace(user.PasswordHash) != "" && !auth.VerifyPassword(req.CurrentPassword, user.PasswordHash) {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Password saat ini tidak sesuai"})
			return
		}
		hashed, err := auth.HashPassword(req.NewPassword)
		if err != nil {
			h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memproses password baru"})
			return
		}
		updates.PasswordHash = &hashed
	}

	updated, err := h.store.UpdateUser(user.ID, updates)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    h.withUserPermissions(updated),
	})
}

func (h *APIHandler) BecomeAuthor(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}

	updated := user
	if user.Role == "pembaca" {
		nextRole := "penulis"
		resUser, err := h.store.UpdateUser(user.ID, model.UserUpdate{Role: &nextRole})
		if err != nil {
			h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal mengaktifkan akses penulis"})
			return
		}
		updated = resUser
	}

	token, err := auth.SignToken(updated.ID, updated.Email, updated.Name, updated.Role)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memperbarui sesi login"})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"token": token,
			"user":  h.withUserPermissions(updated),
		},
	})
}

func (h *APIHandler) AdminListUsers(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "users:manage"); !ok {
		return
	}
	users, err := h.store.ListUsers()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    users,
	})
}

func (h *APIHandler) AdminCreateUser(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.requirePermission(w, r, "users:manage")
	if !ok {
		return
	}
	var req struct {
		Name             string `json:"name"`
		Email            string `json:"email"`
		Password         string `json:"password"`
		Role             string `json:"role"`
		Status           string `json:"status"`
		SubscriptionTier string `json:"subscriptionTier"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}
	if strings.TrimSpace(req.Name) == "" || strings.TrimSpace(req.Email) == "" || len(req.Password) < 6 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Nama, email, dan password minimal 6 karakter wajib diisi"})
		return
	}
	if actor.Role != "super_admin" && (req.Role == "super_admin" || req.Role == "admin") {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Super Admin yang dapat membuat akun Admin atau Super Admin"})
		return
	}
	pwHash, err := auth.HashPassword(req.Password)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal mengenkripsi password"})
		return
	}
	created, err := h.store.CreateUser(model.User{
		Name:             strings.TrimSpace(req.Name),
		Email:            req.Email,
		PasswordHash:     pwHash,
		Role:             req.Role,
		Status:           req.Status,
		SubscriptionTier: store.NormalizeSubscriptionTier(req.SubscriptionTier),
	})
	if err != nil {
		h.writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    created,
	})
}

func (h *APIHandler) AdminUpdateUser(w http.ResponseWriter, r *http.Request) {
	adminUser, ok := h.requirePermission(w, r, "users:manage")
	if !ok {
		return
	}
	id := r.PathValue("id")
	var req struct {
		Name             *string `json:"name"`
		Email            *string `json:"email"`
		Role             *string `json:"role"`
		Status           *string `json:"status"`
		SubscriptionTier *string `json:"subscriptionTier"`
		Password         *string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}
	targetUser, err := h.store.GetUserByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Akun tidak ditemukan"})
		return
	}
	if adminUser.Role != "super_admin" {
		if targetUser.Role == "super_admin" || targetUser.Role == "admin" && targetUser.ID != adminUser.ID {
			h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Super Admin yang dapat mengubah akun Admin atau Super Admin"})
			return
		}
		if req.Role != nil && (*req.Role == "super_admin" || *req.Role == "admin") && *req.Role != targetUser.Role {
			h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Super Admin yang dapat menetapkan role Admin atau Super Admin"})
			return
		}
	}
	if id == adminUser.ID {
		if req.Status != nil && *req.Status == "suspended" {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tidak dapat menonaktifkan akun admin yang sedang digunakan"})
			return
		}
		if req.Role != nil && !isAdminRole(*req.Role) {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tidak dapat menurunkan role akun admin Anda sendiri"})
			return
		}
		if adminUser.Role == "super_admin" && req.Role != nil && *req.Role != "super_admin" {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tidak dapat menurunkan role Super Admin Anda sendiri"})
			return
		}
	}

	updates := model.UserUpdate{
		Name:             req.Name,
		Email:            req.Email,
		Role:             req.Role,
		Status:           req.Status,
		SubscriptionTier: req.SubscriptionTier,
	}
	if req.Password != nil && strings.TrimSpace(*req.Password) != "" {
		if len(*req.Password) < 6 {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Password baru minimal 6 karakter"})
			return
		}
		hash, err := auth.HashPassword(*req.Password)
		if err != nil {
			h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal mengenkripsi password"})
			return
		}
		updates.PasswordHash = &hash
	}

	updated, err := h.store.UpdateUser(id, updates)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminDeleteUser(w http.ResponseWriter, r *http.Request) {
	adminUser, ok := h.requirePermission(w, r, "users:manage")
	if !ok {
		return
	}
	id := r.PathValue("id")
	if id == adminUser.ID {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tidak dapat menghapus akun yang sedang aktif login"})
		return
	}
	targetUser, err := h.store.GetUserByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Akun tidak ditemukan"})
		return
	}
	if adminUser.Role != "super_admin" && isAdminRole(targetUser.Role) {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Super Admin yang dapat menghapus akun Admin atau Super Admin"})
		return
	}
	if err := h.store.DeleteUser(id); err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) AdminListArticles(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	status := r.URL.Query().Get("status")
	articles, err := h.store.ListAllArticles(status)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    articles,
	})
}

func (h *APIHandler) AdminReviewArticle(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	var req struct {
		Status     string `json:"status"`
		ReviewNote string `json:"reviewNote"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}
	if req.Status != "published" && req.Status != "rejected" && req.Status != "pending" && req.Status != "draft" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Status review tidak valid"})
		return
	}
	if req.Status == "rejected" && strings.TrimSpace(req.ReviewNote) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Alasan penolakan wajib diisi saat menolak artikel"})
		return
	}
	updated, err := h.store.ReviewArticle(id, req.Status, req.ReviewNote)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if req.Status == "published" && updated != nil {
		h.notifySubscribersNewArticle(r.Context(), updated)
		if updated.SubmittedBy != "" {
			h.notifyUserAsync(
				updated.SubmittedBy,
				"article_approved",
				"Artikel Disetujui & Tayang!",
				fmt.Sprintf("Artikel \"%s\" telah disetujui dan tayang ke publik.", updated.Title),
				fmt.Sprintf("/%s/", updated.Slug),
			)
		}
	} else if req.Status == "rejected" && updated != nil && updated.SubmittedBy != "" {
		h.notifyUserAsync(
			updated.SubmittedBy,
			"article_rejected",
			"Artikel Perlu Revisi",
			fmt.Sprintf("\"%s\" ditolak. Alasan: %s", updated.Title, updated.ReviewNote),
			"/dashboard/artikel",
		)
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminUpdateArticle(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	var payload model.Article
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}
	updated, err := h.store.UpdateArticle(id, payload)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminDeleteArticle(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	if err := h.store.DeleteArticle(id); err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) AdminListSeries(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	articles, err := h.store.ListAllArticles("")
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	type seriesGroup struct {
		SeriesSlug  string          `json:"seriesSlug"`
		SeriesTitle string          `json:"seriesTitle"`
		FreeCount   int             `json:"freeCount"`
		PaidCount   int             `json:"paidCount"`
		Parts       []model.Article `json:"parts"`
	}

	groupMap := make(map[string]*seriesGroup)
	orderKeys := make([]string, 0)
	for _, a := range articles {
		slug := strings.TrimSpace(a.SeriesSlug)
		if slug == "" {
			continue
		}
		key := strings.ToLower(slug)
		grp, exists := groupMap[key]
		if !exists {
			title := strings.TrimSpace(a.SeriesTitle)
			if title == "" {
				title = slug
			}
			grp = &seriesGroup{
				SeriesSlug:  slug,
				SeriesTitle: title,
				Parts:       []model.Article{},
			}
			groupMap[key] = grp
			orderKeys = append(orderKeys, key)
		}
		if strings.TrimSpace(a.SeriesTitle) != "" && grp.SeriesTitle == grp.SeriesSlug {
			grp.SeriesTitle = strings.TrimSpace(a.SeriesTitle)
		}
		a.Content = ""
		if a.IsPaid {
			grp.PaidCount++
		} else {
			grp.FreeCount++
		}
		grp.Parts = append(grp.Parts, a)
	}

	out := make([]seriesGroup, 0, len(orderKeys))
	for _, key := range orderKeys {
		grp := groupMap[key]
		sort.SliceStable(grp.Parts, func(i, j int) bool {
			if grp.Parts[i].SeriesOrder != grp.Parts[j].SeriesOrder {
				return grp.Parts[i].SeriesOrder < grp.Parts[j].SeriesOrder
			}
			return grp.Parts[i].PublishedAt.Before(grp.Parts[j].PublishedAt)
		})
		out = append(out, *grp)
	}
	sort.SliceStable(out, func(i, j int) bool {
		return strings.ToLower(out[i].SeriesTitle) < strings.ToLower(out[j].SeriesTitle)
	})

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    out,
	})
}

func (h *APIHandler) AdminBulkUpdateSeries(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	var req model.BulkSeriesUpdate
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data series tidak valid"})
		return
	}
	if strings.TrimSpace(req.SeriesSlug) == "" && strings.TrimSpace(req.SeriesTitle) == "" && len(req.Parts) == 0 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Series slug atau daftar part wajib diisi"})
		return
	}
	updated, err := h.store.BulkUpdateSeries(req)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	for i := range updated {
		updated[i].Content = ""
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) Subscribe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email  string `json:"email"`
		Source string `json:"source"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Email) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Email valid wajib diisi"})
		return
	}
	sub, err := h.store.CreateSubscriber(req.Email, req.Source)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if service.IsEmailConfigured() && sub != nil {
		siteURL := service.GetSiteBaseURL()
		unsubURL := fmt.Sprintf("%s/api/subscribers/unsubscribe?email=%s&token=%s",
			siteURL, url.QueryEscape(sub.Email), url.QueryEscape(service.SignUnsubscribeToken(sub.Email)))
		emailCtx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		_ = service.SendEmail(emailCtx, service.EmailMessage{
			To:      sub.Email,
			Subject: "Selamat datang di Notifikasi Artikel ADT Blog",
			HTML:    service.BuildWelcomeSubscriberHTML(siteURL, unsubURL),
		})
		cancel()
	}
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    sub,
	})
}

func (h *APIHandler) notifySubscribersNewArticle(ctx context.Context, art *model.Article) {
	if art == nil || !service.IsEmailConfigured() {
		return
	}
	subs, err := h.store.ListSubscribers()
	if err != nil || len(subs) == 0 {
		return
	}
	siteURL := service.GetSiteBaseURL()
	articleURL := fmt.Sprintf("%s/%s/", siteURL, url.PathEscape(art.Slug))
	msgs := make([]service.EmailMessage, 0, len(subs))
	for _, s := range subs {
		email := strings.TrimSpace(s.Email)
		if email == "" {
			continue
		}
		unsubURL := fmt.Sprintf("%s/api/subscribers/unsubscribe?email=%s&token=%s",
			siteURL, url.QueryEscape(email), url.QueryEscape(service.SignUnsubscribeToken(email)))
		msgs = append(msgs, service.EmailMessage{
			To:      email,
			Subject: "Artikel Baru: " + art.Title,
			HTML:    service.BuildNewArticleHTML(*art, articleURL, unsubURL),
		})
	}
	if len(msgs) == 0 {
		return
	}
	sendCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	_ = service.SendBatchEmails(sendCtx, msgs)
}

func (h *APIHandler) Unsubscribe(w http.ResponseWriter, r *http.Request) {
	email := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("email")))
	token := strings.TrimSpace(r.URL.Query().Get("token"))
	siteURL := service.GetSiteBaseURL()

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if email == "" || !service.VerifyUnsubscribeToken(email, token) {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = fmt.Fprintf(w, `<!doctype html><html lang="id"><body style="font-family:sans-serif;text-align:center;padding:60px 20px;color:#101828;"><h2>Tautan tidak valid</h2><p style="color:#475467;">Tautan berhenti berlangganan tidak valid atau sudah rusak.</p><a href="%s" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#0C111D;color:#fff;border-radius:999px;text-decoration:none;">Kembali ke Blog</a></body></html>`, siteURL)
		return
	}

	if subs, err := h.store.ListSubscribers(); err == nil {
		for _, s := range subs {
			if strings.EqualFold(strings.TrimSpace(s.Email), email) {
				_ = h.store.DeleteSubscriber(s.ID)
			}
		}
	}

	w.WriteHeader(http.StatusOK)
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="id"><body style="font-family:sans-serif;text-align:center;padding:60px 20px;color:#101828;"><h2>Berhasil Berhenti Berlangganan</h2><p style="color:#475467;">Email <strong>%s</strong> tidak akan lagi menerima notifikasi artikel terbaru dari ADT Blog.</p><a href="%s" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#0C111D;color:#fff;border-radius:999px;text-decoration:none;">Kembali ke ADT Blog</a></body></html>`, email, siteURL)
}

func generateSixDigitOTP() string {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return fmt.Sprintf("%06d", time.Now().UnixNano()%1000000)
	}
	return fmt.Sprintf("%06d", n.Int64())
}

func (h *APIHandler) ForgotPassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format permintaan tidak valid"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email == "" || !strings.Contains(email, "@") {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Masukkan alamat email yang valid"})
		return
	}
	if !service.IsEmailConfigured() {
		h.writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Layanan pengiriman email belum dikonfigurasi oleh Admin (RESEND_API_KEY)"})
		return
	}

	user, err := h.store.GetUserByEmail(email)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Email tersebut belum terdaftar"})
		return
	}
	if user.Status == "suspended" {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akun Anda sedang dinonaktifkan oleh Admin"})
		return
	}

	otp := generateSixDigitOTP()
	expUnix := time.Now().Add(15 * time.Minute).Unix()
	challenge := service.CreateResetChallenge(user.Email, user.PasswordHash, otp, expUnix)

	sendCtx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	if err := service.SendEmail(sendCtx, service.EmailMessage{
		To:      user.Email,
		Subject: "Kode Reset Password ADT Blog: " + otp,
		HTML:    service.BuildPasswordResetOTPHTML(user.Name, otp),
	}); err != nil {
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Gagal mengirim email OTP: " + err.Error()})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"challenge":        challenge,
			"expiresInMinutes": 15,
		},
	})
}

func (h *APIHandler) VerifyResetOTP(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email     string `json:"email"`
		Code      string `json:"code"`
		Challenge string `json:"challenge"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format verifikasi OTP tidak valid"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	code := strings.TrimSpace(req.Code)
	if email == "" || len(code) != 6 || strings.TrimSpace(req.Challenge) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Masukkan 6 digit kode OTP yang valid"})
		return
	}

	user, err := h.store.GetUserByEmail(email)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Akun tidak ditemukan"})
		return
	}
	if err := service.VerifyResetChallenge(req.Challenge, user.Email, user.PasswordHash, code); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"message": "Kode OTP terverifikasi",
	})
}

func (h *APIHandler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email       string `json:"email"`
		Code        string `json:"code"`
		NewPassword string `json:"newPassword"`
		Challenge   string `json:"challenge"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format permintaan reset password tidak valid"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	code := strings.TrimSpace(req.Code)
	if email == "" || len(code) != 6 || len(req.NewPassword) < 6 || strings.TrimSpace(req.Challenge) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Email, kode OTP 6 digit, dan password baru minimal 6 karakter wajib diisi"})
		return
	}

	user, err := h.store.GetUserByEmail(email)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Akun tidak ditemukan"})
		return
	}
	if err := service.VerifyResetChallenge(req.Challenge, user.Email, user.PasswordHash, code); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	newHash, err := auth.HashPassword(req.NewPassword)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memproses password baru"})
		return
	}
	if _, err := h.store.UpdateUser(user.ID, model.UserUpdate{PasswordHash: &newHash}); err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal menyimpan password baru"})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"message": "Password berhasil diperbarui. Silakan masuk menggunakan password baru Anda.",
	})
}

func (h *APIHandler) AdminListSubscribers(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "subscribers:manage"); !ok {
		return
	}
	subs, err := h.store.ListSubscribers()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    subs,
	})
}

func (h *APIHandler) AdminDeleteSubscriber(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "subscribers:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	if err := h.store.DeleteSubscriber(id); err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) AdminCreateCategory(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "categories:manage"); !ok {
		return
	}
	var body struct {
		Name        string `json:"name"`
		Description string `json:"description"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}
	cat, err := h.store.CreateCategory(body.Name, body.Description)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    cat,
	})
}

func (h *APIHandler) AdminDeleteCategory(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "categories:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	if err := h.store.DeleteCategory(id); err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) AdminGetRBAC(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAdmin(w, r); !ok {
		return
	}
	matrix, err := h.store.GetRBACMatrix()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"definitions": store.AllPermissions(),
			"matrix":      matrix,
		},
	})
}

func (h *APIHandler) AdminUpdateRBAC(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "rbac:manage"); !ok {
		return
	}
	var req struct {
		Matrix       model.RolePermissionsMap `json:"matrix"`
		ResetDefault bool                     `json:"resetDefault"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data RBAC tidak valid"})
		return
	}
	next := req.Matrix
	if req.ResetDefault {
		next = store.DefaultRBACMatrix()
	}
	updated, err := h.store.UpdateRolePermissions(next)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"definitions": store.AllPermissions(),
			"matrix":      updated,
		},
	})
}

func (h *APIHandler) UploadImage(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 12<<20)
	if err := r.ParseMultipartForm(10 << 20); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Ukuran gambar terlalu besar (maksimal 10 MB)"})
		return
	}

	file, _, err := r.FormFile("file")
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "File gambar wajib disertakan"})
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, 10<<20))
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Gagal membaca file gambar"})
		return
	}

	contentType := http.DetectContentType(data)
	var ext string
	switch contentType {
	case "image/webp":
		ext = "webp"
	case "image/png":
		ext = "png"
	case "image/jpeg":
		ext = "jpg"
	case "image/gif":
		ext = "gif"
	default:
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format gambar tidak didukung. Gunakan WebP, PNG, JPG, atau GIF."})
		return
	}

	filename := fmt.Sprintf("cov-%d.%s", time.Now().UnixNano(), ext)
	uploadDir := filepath.Join("data", "uploads")
	if err := os.MkdirAll(uploadDir, 0755); err == nil {
		fullPath := filepath.Join(uploadDir, filename)
		if writeErr := os.WriteFile(fullPath, data, 0644); writeErr == nil {
			h.writeJSON(w, http.StatusCreated, map[string]interface{}{
				"success": true,
				"data": map[string]interface{}{
					"url":      "/api/uploads/" + filename,
					"filename": filename,
					"size":     len(data),
					"format":   ext,
				},
			})
			return
		}
	}

	// Fallback untuk environment serverless read-only (misal Vercel): kembalikan Data URL WebP/gambar agar tersimpan permanen di DB.
	if len(data) > 2<<20 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "Ukuran gambar terlalu besar untuk mode serverless (maksimal 2 MB). Coba gunakan gambar yang lebih kecil.",
		})
		return
	}
	dataURL := fmt.Sprintf("data:%s;base64,%s", contentType, base64.StdEncoding.EncodeToString(data))
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"url":      dataURL,
			"filename": filename,
			"size":     len(data),
			"format":   ext,
		},
	})
}

func (h *APIHandler) ServeUploadedImage(w http.ResponseWriter, r *http.Request) {
	name := filepath.Base(r.PathValue("filename"))
	if name == "" || name == "." || name == ".." || strings.ContainsAny(name, `/\`) {
		http.NotFound(w, r)
		return
	}
	fullPath := filepath.Join("data", "uploads", name)
	if _, err := os.Stat(fullPath); os.IsNotExist(err) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000")
	http.ServeFile(w, r, fullPath)
}
