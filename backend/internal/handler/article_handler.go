package handler

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"log"
	"math"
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
	store               store.Store
	dagangBotHTTPClient *http.Client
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

func canViewerReadPaidArticle(user *model.User, article *model.Article) bool {
	if user == nil {
		return false
	}
	if isAdminRole(user.Role) || user.Role == "penulis" || userHasActivePremium(user) {
		return true
	}
	if article != nil && article.SubmittedBy != "" && article.SubmittedBy == user.ID {
		return true
	}
	return false
}

func redactSubmittedByForViewer(art *model.Article, viewer *model.User) {
	if art == nil {
		return
	}
	if viewer == nil || (viewer.ID != art.SubmittedBy && !isAdminRole(viewer.Role)) {
		art.SubmittedBy = ""
	}
}

// prepareArticleForViewer enforces centralized paywall/quota gating, HTML XSS sanitization,
// and author identity redaction across all article endpoints (detail, list, profile).
func prepareArticleForViewer(
	art *model.Article,
	viewer *model.User,
	paywall *model.PaywallSettings,
	isQuotaLocked bool,
	listOrProfileMode bool,
) {
	if art == nil {
		return
	}
	art.Content = sanitizeArticleHTML(art.Content)
	art.Title = stripPlainTextHTML(art.Title)
	art.Summary = stripPlainTextHTML(art.Summary)
	art.Author.Name = stripPlainTextHTML(art.Author.Name)
	art.Author.Role = stripPlainTextHTML(art.Author.Role)
	art.Author.Bio = stripPlainTextHTML(art.Author.Bio)
	if cleanAv, ok := sanitizeImageAssetURL(art.Author.Avatar); ok {
		art.Author.Avatar = cleanAv
	} else {
		art.Author.Avatar = ""
	}

	isAuthed := viewer != nil
	if art.IsPaid && !canViewerReadPaidArticle(viewer, art) {
		art.IsLocked = true
		art.LockedReason = "paid"
		art.KeyPoints = nil
		art.ProductVideoURL = ""
		if listOrProfileMode {
			art.Content = ""
		} else {
			art.Content = truncateLockedPreview(art.Content)
		}
	} else if !isAuthed && ((paywall != nil && paywall.Enabled && listOrProfileMode) || isQuotaLocked) {
		art.IsLocked = true
		art.LockedReason = "quota"
		art.KeyPoints = nil
		art.ProductVideoURL = ""
		if listOrProfileMode {
			art.Content = ""
		} else {
			art.Content = truncateLockedPreview(art.Content)
		}
	}

	if listOrProfileMode {
		// List and public profile cards never need the full HTML body.
		if paywall != nil && paywall.Enabled && !isAuthed {
			art.Content = ""
		}
	}
	redactSubmittedByForViewer(art, viewer)
}

func requestUsesHTTPS(r *http.Request) bool {
	if r == nil {
		return os.Getenv("VERCEL") != ""
	}
	return r.TLS != nil ||
		strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https") ||
		os.Getenv("VERCEL") != ""
}

func setAuthSessionCookie(w http.ResponseWriter, r *http.Request, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     "auth_token",
		Value:    token,
		Path:     "/",
		MaxAge:   7 * 24 * 60 * 60,
		HttpOnly: true,
		Secure:   requestUsesHTTPS(r),
		SameSite: http.SameSiteStrictMode,
	})
}

func (h *APIHandler) userCanAccessPaidArticle(r *http.Request, article *model.Article) bool {
	user, _, _ := h.extractUser(r)
	return canViewerReadPaidArticle(user, article)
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

func (h *APIHandler) resolveLikeActorKeyForViewer(r *http.Request, viewer *model.User, bodyVisitorID string) string {
	if viewer != nil {
		return "user:" + viewer.ID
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

func isUserVerified(u *model.User, _ int) bool {
	if u == nil || u.Status == "suspended" {
		return false
	}
	return u.Verified
}

func (h *APIHandler) buildAuthorHydratorWithSlim(publishedArticles []model.Article, slimAvatars bool) func(a *model.Article) {
	users, err := h.store.ListUsers()
	if err != nil || len(users) == 0 {
		return func(a *model.Article) {
			if a != nil {
				a.Author.Verified = false
			}
		}
	}
	byID := make(map[string]*model.User, len(users))
	byName := make(map[string]*model.User, len(users))
	for i := range users {
		u := &users[i]
		byID[u.ID] = u
		if nameKey := strings.ToLower(strings.TrimSpace(u.Name)); nameKey != "" {
			byName[nameKey] = u
		}
	}
	pubCountByID := make(map[string]int)
	pubCountByName := make(map[string]int)
	for _, a := range publishedArticles {
		if a.Status != "" && a.Status != "published" {
			continue
		}
		if a.SubmittedBy != "" {
			pubCountByID[a.SubmittedBy]++
		} else if nameKey := strings.ToLower(strings.TrimSpace(a.Author.Name)); nameKey != "" {
			pubCountByName[nameKey]++
		}
	}
	return func(a *model.Article) {
		if a == nil {
			return
		}
		var u *model.User
		if a.SubmittedBy != "" {
			u = byID[a.SubmittedBy]
		}
		if u == nil {
			u = byName[strings.ToLower(strings.TrimSpace(a.Author.Name))]
		}
		if u == nil {
			a.Author.Verified = false
			return
		}
		count := pubCountByID[u.ID] + pubCountByName[strings.ToLower(strings.TrimSpace(u.Name))]
		a.Author.Verified = isUserVerified(u, count)
		if avatar := strings.TrimSpace(u.Avatar); avatar != "" {
			a.Author.Avatar = avatar
		}
		if slimAvatars && isDataImageURL(a.Author.Avatar) {
			a.Author.Avatar = buildVersionedAvatarURL(u.ID, a.Author.Avatar)
		}
	}
}

func (h *APIHandler) buildAuthorHydrator(publishedArticles []model.Article) func(a *model.Article) {
	return h.buildAuthorHydratorWithSlim(publishedArticles, false)
}

func (h *APIHandler) buildPublicArticleList(
	query, category string,
	slim bool,
	viewer *model.User,
	actorKey string,
) ([]model.Article, error) {
	articles, err := h.store.ListArticles(query, category)
	if err != nil {
		return nil, err
	}

	var likedMap map[string]bool
	if actorKey != "" {
		likedMap, _ = h.store.GetLikedArticleIDs(actorKey)
	}

	paywall, _ := h.store.GetPaywallSettings()
	allPublished := articles
	if query != "" || category != "" {
		allPublished, _ = h.store.ListArticles("", "")
	}
	hydrateAuthor := h.buildAuthorHydratorWithSlim(allPublished, slim)
	for i := range articles {
		if likedMap != nil && likedMap[articles[i].ID] {
			articles[i].LikedByMe = true
		}
		hydrateAuthor(&articles[i])
		prepareArticleForViewer(&articles[i], viewer, paywall, false, true)
		if slim {
			articles[i].Content = ""
			articles[i].KeyPoints = nil
		}
	}
	if articles == nil {
		articles = []model.Article{}
	}
	return articles, nil
}

func (h *APIHandler) ListArticles(w http.ResponseWriter, r *http.Request) {
	_, _ = h.store.PublishDueScheduledArticles()
	query := r.URL.Query().Get("q")
	category := r.URL.Query().Get("category")
	slim := r.URL.Query().Get("slim") == "1"

	viewer, _, _ := h.extractUser(r)
	actorKey := h.resolveLikeActorKeyForViewer(r, viewer, "")
	articles, err := h.buildPublicArticleList(query, category, slim, viewer, actorKey)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat daftar artikel"})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    articles,
		"count":   len(articles),
	})
}

func (h *APIHandler) GetArticleBySlug(w http.ResponseWriter, r *http.Request) {
	_, _ = h.store.PublishDueScheduledArticles()
	slug := r.PathValue("slug")
	if slug == "" {
		// Fallback for query param or manual parsing if needed
		parts := strings.Split(r.URL.Path, "/")
		if len(parts) > 0 {
			slug = parts[len(parts)-1]
		}
	}

	viewer, _, _ := h.extractUser(r)
	previewToken := strings.TrimSpace(r.URL.Query().Get("previewToken"))

	article, err := h.store.GetArticleBySlug(slug)
	if err != nil {
		// 1. Check authorized preview token (noindex + private cache; block rejected/trashed articles)
		if previewToken != "" {
			if pt, pErr := h.store.GetPreviewToken(previewToken); pErr == nil && pt != nil {
				if pArt, aErr := h.store.GetArticleByID(pt.ArticleID); aErr == nil && pArt != nil {
					if pArt.Status != "rejected" && pArt.Status != "trash" {
						w.Header().Set("X-Robots-Tag", "noindex, nofollow")
						w.Header().Set("Cache-Control", "private, no-store")
						article = pArt
						err = nil
					}
				}
			}
		}
		// 2. Or owner/editor logged-in preview
		if err != nil && viewer != nil {
			if pArt, aErr := h.store.GetArticleByID(slug); aErr == nil && pArt != nil {
				isMgr := isAdminRole(viewer.Role) || h.hasPermission(viewer.Role, "articles:manage")
				if isMgr || pArt.SubmittedBy == viewer.ID {
					w.Header().Set("X-Robots-Tag", "noindex, nofollow")
					w.Header().Set("Cache-Control", "private, no-store")
					article = pArt
					err = nil
				}
			}
		}
		// 3. Or 301 redirect from historical published slug
		if err != nil {
			if redir, rErr := h.store.ResolveSlugRedirect(slug); rErr == nil && redir != nil {
				if targetArt, tErr := h.store.GetArticleBySlug(redir.NewSlug); tErr == nil && targetArt != nil && targetArt.Status == "published" {
					h.writeJSON(w, http.StatusOK, map[string]interface{}{
						"success":    true,
						"redirectTo": fmt.Sprintf("/%s/", targetArt.Slug),
						"targetSlug": targetArt.Slug,
					})
					return
				}
			}
			errLower := strings.ToLower(err.Error())
			if strings.Contains(errLower, "tidak ditemukan") || strings.Contains(errLower, "not found") {
				h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Artikel tidak ditemukan"})
				return
			}
			h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat artikel"})
			return
		}
	}
	actorKey := h.resolveLikeActorKeyForViewer(r, viewer, "")
	if likedMap, err := h.store.GetLikedArticleIDs(actorKey); err == nil && likedMap[article.ID] {
		article.LikedByMe = true
	}

	seriesParts := h.buildSeriesPartSummaries(article.SeriesSlug)

	paywall, _ := h.store.GetPaywallSettings()
	isAuthed := viewer != nil
	quotaLocked := !isAuthed && h.isRequestQuotaExceeded(r, slug, paywall)

	outCopy := *article
	allPublished, _ := h.store.ListArticles("", "")
	hydrateAuthor := h.buildAuthorHydrator(allPublished)
	hydrateAuthor(&outCopy)
	prepareArticleForViewer(&outCopy, viewer, paywall, quotaLocked, false)
	if !outCopy.IsLocked {
		go func(s string) {
			_ = h.store.IncrementViews(s)
		}(slug)
	}

	resp := map[string]interface{}{
		"success": true,
		"data":    outCopy,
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
	payload.Title = stripPlainTextHTML(payload.Title)
	payload.Summary = stripPlainTextHTML(payload.Summary)
	payload.Content = sanitizeArticleHTML(payload.Content)
	payload.Author.Name = stripPlainTextHTML(payload.Author.Name)
	payload.Author.Role = stripPlainTextHTML(payload.Author.Role)
	payload.Author.Bio = stripPlainTextHTML(payload.Author.Bio)
	payload.Views = 0
	payload.Likes = 0
	if cleanCover, ok := sanitizeImageAssetURL(payload.CoverImage); ok {
		payload.CoverImage = cleanCover
	} else {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL gambar sampul tidak valid"})
		return
	}
	if cleanVideo, ok := sanitizeProductVideoURL(payload.ProductVideoURL); ok {
		payload.ProductVideoURL = cleanVideo
	} else {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL video produk harus berupa link http(s) atau unggahan video MP4/WebM/OGG."})
		return
	}
	if cleanAv, ok := sanitizeImageAssetURL(payload.Author.Avatar); ok {
		payload.Author.Avatar = cleanAv
	} else {
		payload.Author.Avatar = ""
	}
	if strings.TrimSpace(user.Avatar) != "" {
		payload.Author.Avatar = user.Avatar
	}
	if strings.TrimSpace(user.Name) != "" && strings.TrimSpace(payload.Author.Name) == "" {
		payload.Author.Name = user.Name
	}
	isScheduled := strings.EqualFold(strings.TrimSpace(payload.Status), "scheduled")
	if isDraft {
		payload.Status = "draft"
		payload.Featured = false
	} else if user.Role == "pembaca" {
		// Reader submissions always wait for Admin approval before appearing publicly
		payload.Status = "pending"
		payload.Featured = false
		payload.IsPaid = false
	} else if isScheduled && payload.ScheduledAt != nil && payload.ScheduledAt.After(time.Now()) {
		payload.Status = "scheduled"
	} else if isScheduled && payload.ScheduledAt == nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tanggal & jam tayang jadwal wajib diisi"})
		return
	} else {
		payload.Status = "published"
	}
	if user.Role == "pembaca" {
		payload.IsPaid = false
	}
	payload.ReviewNote = ""

	created, err := h.store.CreateArticle(payload)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	if created != nil && h.hasPermission(user.Role, "categories:manage") {
		h.ensureCategoryExists(created.Category)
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

	invalidateSitemapCache(h.store)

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
	for i := range list {
		list[i].Content = sanitizeArticleHTML(list[i].Content)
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

	if cleanCover, ok := sanitizeImageAssetURL(payload.CoverImage); ok {
		payload.CoverImage = cleanCover
	} else {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL gambar sampul tidak valid"})
		return
	}
	if cleanVideo, ok := sanitizeProductVideoURL(payload.ProductVideoURL); ok {
		payload.ProductVideoURL = cleanVideo
	} else {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL video produk harus berupa link http(s) atau unggahan video MP4/WebM/OGG."})
		return
	}
	if cleanAv, ok := sanitizeImageAssetURL(payload.Author.Avatar); ok {
		payload.Author.Avatar = cleanAv
	} else {
		payload.Author.Avatar = existing.Author.Avatar
	}

	nextStatus := "published"
	if isDraft {
		nextStatus = "draft"
	} else if user.Role == "pembaca" {
		nextStatus = "pending"
	} else if strings.EqualFold(strings.TrimSpace(payload.Status), "scheduled") {
		if payload.ScheduledAt == nil {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tanggal & jam tayang jadwal wajib diisi"})
			return
		}
		if payload.ScheduledAt.After(time.Now()) {
			nextStatus = "scheduled"
		}
	}

	payload.Status = nextStatus
	payload.Title = stripPlainTextHTML(payload.Title)
	payload.Summary = stripPlainTextHTML(payload.Summary)
	payload.Content = sanitizeArticleHTML(payload.Content)
	payload.Author.Name = stripPlainTextHTML(payload.Author.Name)
	payload.Author.Role = stripPlainTextHTML(payload.Author.Role)
	payload.Author.Bio = stripPlainTextHTML(payload.Author.Bio)
	payload.Featured = existing.Featured
	payload.SubmittedBy = existing.SubmittedBy
	payload.Views = existing.Views
	payload.Likes = existing.Likes
	if user.Role == "pembaca" {
		payload.IsPaid = existing.IsPaid
	}
	updated, err := h.store.UpdateArticle(existing.ID, payload)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if existing.Status == "published" && updated.Slug != "" && existing.Slug != "" && updated.Slug != existing.Slug {
		_ = h.store.RecordSlugRedirect(model.SlugRedirect{
			OldSlug:   existing.Slug,
			NewSlug:   updated.Slug,
			ArticleID: updated.ID,
			TargetURL: fmt.Sprintf("/%s/", updated.Slug),
		})
	}
	var seoSnap model.PostSEO
	if updated.SEO != nil {
		seoSnap = *updated.SEO
	}
	_ = h.store.SavePostRevision(model.PostRevision{
		ArticleID:    updated.ID,
		Version:      updated.Version,
		Title:        updated.Title,
		Slug:         updated.Slug,
		Summary:      updated.Summary,
		Content:      updated.Content,
		Category:     updated.Category,
		Tags:         updated.Tags,
		SEO:          seoSnap,
		EditedBy:     user.ID,
		EditedByName: user.Name,
		Note:         "Pembaruan oleh penulis",
	})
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

	invalidateSitemapCache(h.store)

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
	invalidateSitemapCache(h.store)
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
	if _, ok := h.requireAdmin(w, r); !ok {
		return
	}
	stats, err := h.store.GetStats()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat ringkasan statistik"})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    stats,
	})
}

func (h *APIHandler) HealthCheck(w http.ResponseWriter, r *http.Request) {
	h.writeJSON(w, http.StatusOK, map[string]string{
		"status": "ok",
		"build":  "20261205-perf-v22",
	})
}

func (h *APIHandler) extractUser(r *http.Request) (*model.User, int, string) {
	token := rawTokenFromRequest(r)
	if token == "" {
		return nil, http.StatusUnauthorized, "Sesi login diperlukan"
	}
	claims, err := auth.VerifyToken(token)
	if err != nil {
		return nil, http.StatusUnauthorized, err.Error()
	}
	if claims.TokenID != "" {
		if revoked, rErr := h.store.IsTokenRevoked("jti:" + claims.TokenID); rErr == nil && revoked {
			return nil, http.StatusUnauthorized, "Sesi telah berakhir, silakan login ulang"
		}
	}
	if revoked, rErr := h.store.IsTokenRevoked("tok:" + auth.TokenDigest(token)); rErr == nil && revoked {
		return nil, http.StatusUnauthorized, "Sesi telah berakhir, silakan login ulang"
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

func (h *APIHandler) Logout(w http.ResponseWriter, r *http.Request) {
	rawToken := rawTokenFromRequest(r)
	if rawToken != "" {
		expAt := time.Now().UTC().Add(7 * 24 * time.Hour)
		if claims, err := auth.VerifyToken(rawToken); err == nil && claims != nil {
			if claims.Exp > 0 {
				expAt = time.Unix(claims.Exp, 0).UTC()
			}
			if claims.TokenID != "" {
				_ = h.store.RevokeToken("jti:"+claims.TokenID, expAt)
			}
		}
		_ = h.store.RevokeToken("tok:"+auth.TokenDigest(rawToken), expAt)
	}

	isSec := requestUsesHTTPS(r)
	for _, name := range []string{"auth_token", "token"} {
		http.SetCookie(w, &http.Cookie{
			Name:     name,
			Value:    "",
			Path:     "/",
			MaxAge:   -1,
			HttpOnly: true,
			Secure:   isSec,
			SameSite: http.SameSiteStrictMode,
		})
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"message": "Sesi berhasil diakhiri",
	})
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
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:login:ip:"+ip, 15, 5*time.Minute, "Terlalu banyak percobaan masuk. Silakan tunggu beberapa menit.") {
		return
	}

	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format permintaan tidak valid"})
		return
	}
	cleanEmail := strings.ToLower(strings.TrimSpace(req.Email))
	if cleanEmail == "" || req.Password == "" {
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Email atau password salah"})
		return
	}
	emailLimitKey := "rl:login:em:" + hashKeyPart(cleanEmail)
	if !h.enforceRateLimit(w, emailLimitKey, 7, 10*time.Minute, "Terlalu banyak percobaan gagal untuk akun ini. Silakan coba lagi beberapa menit lagi.") {
		return
	}

	user, err := h.store.GetUserByEmail(cleanEmail)
	if err != nil || !auth.VerifyPassword(req.Password, user.PasswordHash) {
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Email atau password salah"})
		return
	}
	if user.Status == "suspended" {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akun Anda sedang dinonaktifkan oleh Admin"})
		return
	}

	_ = h.store.ResetRateLimit(emailLimitKey)
	if auth.NeedsRehash(user.PasswordHash) {
		if newHash, hashErr := auth.HashPassword(req.Password); hashErr == nil {
			_, _ = h.store.UpdateUser(user.ID, model.UserUpdate{PasswordHash: &newHash})
		}
	}

	_ = h.store.TouchUserLogin(user.ID)
	token, err := auth.SignToken(user.ID, user.Email, user.Name, user.Role)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal membuat sesi login"})
		return
	}
	setAuthSessionCookie(w, r, token)

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"sessionMode": "cookie",
			"user":        h.withUserPermissions(user),
		},
	})
}

func (h *APIHandler) Register(w http.ResponseWriter, r *http.Request) {
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:reg:ip:"+ip, 8, time.Hour, "Terlalu banyak pendaftaran dari jaringan ini. Silakan coba lagi nanti.") {
		return
	}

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
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	atIdx := strings.Index(req.Email, "@")
	validEmail := atIdx > 0 && strings.Contains(req.Email[atIdx+1:], ".") && !strings.ContainsAny(req.Email, " \t\r\n")
	if req.Name == "" || !validEmail || len(req.Password) < 6 || len(req.Password) > 72 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Nama, email valid, dan password 6–72 karakter wajib diisi"})
		return
	}

	pwHash, err := auth.HashPassword(req.Password)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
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
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "Pendaftaran tidak dapat diproses dengan email ini. Periksa kembali data Anda atau masuk jika sudah memiliki akun.",
		})
		return
	}

	token, err := auth.SignToken(created.ID, created.Email, created.Name, created.Role)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Akun dibuat tapi gagal membuat sesi"})
		return
	}
	setAuthSessionCookie(w, r, token)

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"sessionMode": "cookie",
			"user":        h.withUserPermissions(created),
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
	setAuthSessionCookie(w, r, token)

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"sessionMode": "cookie",
			"user":        h.withUserPermissions(user),
			"isNewUser":   isNewUser,
		},
	})
}

func (h *APIHandler) Me(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		if r.URL.Query().Get("optional") == "1" {
			h.writeJSON(w, http.StatusOK, map[string]interface{}{
				"success":       true,
				"authenticated": false,
				"data":          nil,
			})
			return
		}
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":       true,
		"authenticated": true,
		"data":          h.withUserPermissions(user),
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
		CoverImage      *string `json:"coverImage"`
		Username        *string `json:"username"`
		Bio             *string `json:"bio"`
		Location        *string `json:"location"`
		Website         *string `json:"website"`
		CurrentPassword string  `json:"currentPassword"`
		NewPassword     string  `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format profil tidak valid"})
		return
	}

	if req.Avatar != nil {
		cleanAv, ok := sanitizeImageAssetURL(*req.Avatar)
		if !ok {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL avatar tidak valid"})
			return
		}
		req.Avatar = &cleanAv
	}
	if req.CoverImage != nil {
		cleanCov, ok := sanitizeImageAssetURL(*req.CoverImage)
		if !ok {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL sampul profil tidak valid"})
			return
		}
		req.CoverImage = &cleanCov
	}
	if req.Website != nil {
		wStr := strings.TrimSpace(*req.Website)
		if wStr != "" && !strings.HasPrefix(strings.ToLower(wStr), "http://") && !strings.HasPrefix(strings.ToLower(wStr), "https://") {
			wStr = "https://" + wStr
		}
		cleanWeb, ok := sanitizePublicLinkURL(wStr)
		if !ok {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL website profil tidak valid"})
			return
		}
		req.Website = &cleanWeb
	}

	updates := model.UserUpdate{
		Name:       req.Name,
		Email:      req.Email,
		Avatar:     req.Avatar,
		CoverImage: req.CoverImage,
		Username:   req.Username,
		Bio:      req.Bio,
		Location: req.Location,
		Website:  req.Website,
	}

	if strings.TrimSpace(req.NewPassword) != "" {
		if len(req.NewPassword) < 6 || len(req.NewPassword) > 72 {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Password baru harus 6–72 karakter"})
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
	if actor.Role != "super_admin" && (req.Role == "super_admin" || req.Role == "admin" || h.hasPermission(req.Role, "rbac:manage")) {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Super Admin yang dapat membuat akun dengan hak Admin atau RBAC"})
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
		Verified         *bool   `json:"verified"`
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
		if req.Role != nil && (*req.Role == "super_admin" || *req.Role == "admin" || h.hasPermission(*req.Role, "rbac:manage")) && *req.Role != targetUser.Role {
			h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Super Admin yang dapat menetapkan role Admin atau hak RBAC"})
			return
		}
	}
	if id == adminUser.ID {
		if req.Status != nil && *req.Status == "suspended" {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tidak dapat menonaktifkan akun admin yang sedang digunakan"})
			return
		}
		if req.Role != nil && *req.Role != adminUser.Role && !isAdminRole(*req.Role) {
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
		Verified:         req.Verified,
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
	for i := range articles {
		articles[i].Content = sanitizeArticleHTML(articles[i].Content)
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
	targetStatus := req.Status
	if req.Status == "published" {
		if existing, err := h.store.GetArticleByID(id); err == nil && existing != nil &&
			existing.ScheduledAt != nil && existing.ScheduledAt.After(time.Now()) {
			targetStatus = "scheduled"
		}
	}
	updated, err := h.store.ReviewArticle(id, targetStatus, req.ReviewNote)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if targetStatus == "published" && updated != nil {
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
	} else if targetStatus == "scheduled" && updated != nil && updated.SubmittedBy != "" {
		wibLoc := time.FixedZone("WIB", 7*3600)
		schedLabel := ""
		if updated.ScheduledAt != nil {
			schedLabel = updated.ScheduledAt.In(wibLoc).Format("02 Jan 2006 15:04 WIB")
		}
		h.notifyUserAsync(
			updated.SubmittedBy,
			"article_approved",
			"Artikel Disetujui & Dijadwalkan!",
			fmt.Sprintf("Artikel \"%s\" telah disetujui dan akan tayang otomatis pada %s.", updated.Title, schedLabel),
			"/dashboard/artikel",
		)
	} else if targetStatus == "rejected" && updated != nil && updated.SubmittedBy != "" {
		h.notifyUserAsync(
			updated.SubmittedBy,
			"article_rejected",
			"Artikel Perlu Revisi",
			fmt.Sprintf("\"%s\" ditolak. Alasan: %s", updated.Title, updated.ReviewNote),
			"/dashboard/artikel",
		)
	}
	invalidateSitemapCache(h.store)
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminUpdateArticle(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	id := r.PathValue("id")
	existing, _ := h.store.GetArticleByID(id)
	var payload model.Article
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}
	if existing != nil && payload.Version > 0 && existing.Version > 0 && payload.Version != existing.Version {
		h.writeJSON(w, http.StatusConflict, map[string]interface{}{
			"error":         "Artikel telah diperbarui oleh editor lain. Muat ulang versi terbaru terlebih dahulu.",
			"latestVersion": existing.Version,
		})
		return
	}
	if payload.Content != "" {
		payload.Content = sanitizeArticleHTML(payload.Content)
	}
	updated, err := h.store.UpdateArticle(id, payload)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if h.hasPermission(admin.Role, "categories:manage") {
		h.ensureCategoryExists(updated.Category)
	}
	if existing != nil && existing.Status == "published" && updated.Slug != "" && existing.Slug != "" && updated.Slug != existing.Slug {
		_ = h.store.RecordSlugRedirect(model.SlugRedirect{
			OldSlug:   existing.Slug,
			NewSlug:   updated.Slug,
			ArticleID: updated.ID,
			TargetURL: fmt.Sprintf("/%s/", updated.Slug),
		})
	}
	var seoSnap model.PostSEO
	if updated.SEO != nil {
		seoSnap = *updated.SEO
	}
	_ = h.store.SavePostRevision(model.PostRevision{
		ArticleID:    updated.ID,
		Version:      updated.Version,
		Title:        updated.Title,
		Slug:         updated.Slug,
		Summary:      updated.Summary,
		Content:      updated.Content,
		Category:     updated.Category,
		Tags:         updated.Tags,
		SEO:          seoSnap,
		EditedBy:     admin.ID,
		EditedByName: admin.Name,
		Note:         "Pembaruan editorial",
	})
	invalidateSitemapCache(h.store)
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
	invalidateSitemapCache(h.store)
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
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:sub:ip:"+ip, 10, 15*time.Minute, "Terlalu banyak permintaan langganan. Silakan coba beberapa saat lagi.") {
		return
	}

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
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal mendaftarkan email berlangganan"})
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
	safeSiteURL := html.EscapeString(siteURL)
	safeEmail := html.EscapeString(email)

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if email == "" || !service.VerifyUnsubscribeToken(email, token) {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = fmt.Fprintf(w, `<!doctype html><html lang="id"><body style="font-family:sans-serif;text-align:center;padding:60px 20px;color:#101828;"><h2>Tautan tidak valid</h2><p style="color:#475467;">Tautan berhenti berlangganan tidak valid atau sudah rusak.</p><a href="%s" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#0C111D;color:#fff;border-radius:999px;text-decoration:none;">Kembali ke Blog</a></body></html>`, safeSiteURL)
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
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="id"><body style="font-family:sans-serif;text-align:center;padding:60px 20px;color:#101828;"><h2>Berhasil Berhenti Berlangganan</h2><p style="color:#475467;">Email <strong>%s</strong> tidak akan lagi menerima notifikasi artikel terbaru dari ADT Blog.</p><a href="%s" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#0C111D;color:#fff;border-radius:999px;text-decoration:none;">Kembali ke ADT Blog</a></body></html>`, safeEmail, safeSiteURL)
}

func generateSixDigitOTP() string {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return fmt.Sprintf("%06d", time.Now().UnixNano()%1000000)
	}
	return fmt.Sprintf("%06d", n.Int64())
}

func (h *APIHandler) ForgotPassword(w http.ResponseWriter, r *http.Request) {
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:fp:ip:"+ip, 6, 15*time.Minute, "Terlalu banyak permintaan reset password. Silakan coba lagi nanti.") {
		return
	}

	var req struct {
		Email string `json:"email"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format permintaan tidak valid"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email == "" || !strings.Contains(email, "@") || strings.ContainsAny(email, " \t\r\n") {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Masukkan alamat email yang valid"})
		return
	}
	if !h.enforceRateLimit(w, "rl:fp:em:"+hashKeyPart(email), 3, 15*time.Minute, "Permintaan kode OTP terlalu sering untuk email ini. Silakan tunggu beberapa menit.") {
		return
	}

	expUnix := time.Now().Add(10 * time.Minute).Unix()
	challenge := service.CreateResetChallenge(email, "__dummy__"+randomHexToken(8), randomHexToken(12), expUnix)

	if !service.IsEmailConfigured() {
		log.Printf("[auth] forgot-password requested for %s but email provider is not configured", hashKeyPart(email))
	} else if user, err := h.store.GetUserByEmail(email); err == nil && user != nil && user.Status != "suspended" {
		otp := generateSixDigitOTP()
		realChallenge := service.CreateResetChallenge(user.Email, user.PasswordHash, otp, expUnix)
		sendCtx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
		sendErr := service.SendEmail(sendCtx, service.EmailMessage{
			To:      user.Email,
			Subject: "Kode Reset Password ADT Blog: " + otp,
			HTML:    service.BuildPasswordResetOTPHTML(user.Name, otp),
		})
		cancel()
		if sendErr != nil {
			log.Printf("[auth] failed sending reset OTP to %s: %v", hashKeyPart(user.Email), sendErr)
		} else {
			challenge = realChallenge
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"message": "Jika alamat email terdaftar dan aktif, kode OTP telah dikirim ke kotak masuk Anda.",
		"data": map[string]interface{}{
			"challenge":        challenge,
			"expiresInMinutes": 10,
		},
	})
}

func (h *APIHandler) checkResetChallengeAttempt(w http.ResponseWriter, challenge string) (string, bool) {
	chHash := hashKeyPart(challenge)
	revokedKey := "reset-ch:" + chHash
	if revoked, err := h.store.IsTokenRevoked(revokedKey); err == nil && revoked {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Sesi reset password sudah tidak berlaku, silakan minta kode OTP baru"})
		return chHash, false
	}
	allowed, retryAfter, err := h.store.CheckRateLimit("rl:otp-ch:"+chHash, 5, 16*time.Minute)
	if err == nil && !allowed {
		_ = h.store.RevokeToken(revokedKey, time.Now().UTC().Add(20*time.Minute))
		if retryAfter < 1 {
			retryAfter = 60
		}
		w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
		h.writeJSON(w, http.StatusTooManyRequests, map[string]string{
			"error": "Terlalu banyak percobaan OTP salah. Sesi ini telah dihanguskan, silakan minta kode baru.",
		})
		return chHash, false
	}
	return chHash, true
}

func (h *APIHandler) VerifyResetOTP(w http.ResponseWriter, r *http.Request) {
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:otp-ip:"+ip, 15, 15*time.Minute, "Terlalu banyak percobaan verifikasi OTP. Silakan tunggu beberapa menit.") {
		return
	}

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

	if _, ok := h.checkResetChallengeAttempt(w, req.Challenge); !ok {
		return
	}

	user, err := h.store.GetUserByEmail(email)
	if err != nil || user == nil || user.Status == "suspended" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Kode OTP tidak valid atau sudah kedaluwarsa"})
		return
	}
	if err := service.VerifyResetChallenge(req.Challenge, user.Email, user.PasswordHash, code); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Kode OTP tidak valid atau sudah kedaluwarsa"})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"message": "Kode OTP terverifikasi",
	})
}

func (h *APIHandler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:otp-ip:"+ip, 15, 15*time.Minute, "Terlalu banyak percobaan reset password. Silakan tunggu beberapa menit.") {
		return
	}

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
	if email == "" || len(code) != 6 || len(req.NewPassword) < 6 || len(req.NewPassword) > 72 || strings.TrimSpace(req.Challenge) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Email, kode OTP 6 digit, dan password baru (6–72 karakter) wajib diisi"})
		return
	}

	chHash, ok := h.checkResetChallengeAttempt(w, req.Challenge)
	if !ok {
		return
	}

	user, err := h.store.GetUserByEmail(email)
	if err != nil || user == nil || user.Status == "suspended" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Kode OTP tidak valid atau sudah kedaluwarsa"})
		return
	}
	if err := service.VerifyResetChallenge(req.Challenge, user.Email, user.PasswordHash, code); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Kode OTP tidak valid atau sudah kedaluwarsa"})
		return
	}

	newHash, err := auth.HashPassword(req.NewPassword)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if _, err := h.store.UpdateUser(user.ID, model.UserUpdate{PasswordHash: &newHash}); err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal menyimpan password baru"})
		return
	}

	_ = h.store.RevokeToken("reset-ch:"+chHash, time.Now().UTC().Add(20*time.Minute))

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

func (h *APIHandler) ensureCategoryExists(categoryName string) {
	trimmed := strings.TrimSpace(categoryName)
	if trimmed == "" {
		return
	}
	existing, err := h.store.ListCategories()
	if err == nil {
		for _, c := range existing {
			if strings.EqualFold(strings.TrimSpace(c.Name), trimmed) {
				return
			}
		}
	}
	_, _ = h.store.CreateCategory(trimmed, "")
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
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !isAdminRole(user.Role) && !h.hasPermission(user.Role, "rbac:manage") && !h.hasPermission(user.Role, "users:manage") {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses khusus Admin atau pengelola RBAC"})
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
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !h.enforceRateLimit(w, "rl:upload:"+user.ID, 20, 10*time.Minute, "Batas unggah gambar sementara tercapai. Silakan tunggu beberapa menit.") {
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 4<<20)
	if err := r.ParseMultipartForm(4 << 20); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Ukuran gambar terlalu besar (maksimal 4 MB)"})
		return
	}

	file, _, err := r.FormFile("file")
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "File gambar wajib disertakan"})
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, 4<<20))
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Gagal membaca file gambar"})
		return
	}

	contentType := http.DetectContentType(data)
	isValidWebP := contentType == "image/webp" &&
		len(data) >= 12 &&
		string(data[0:4]) == "RIFF" &&
		string(data[8:12]) == "WEBP"
	if !isValidWebP {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format gambar harus WebP. Kompres gambar ke WebP sebelum mengunggah."})
		return
	}
	ext := "webp"

	filename := fmt.Sprintf("cov-%s.%s", randomHexToken(8), ext)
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

func detectVideoContentType(data []byte, origFilename string) (contentType string, ext string, ok bool) {
	if len(data) < 12 {
		return "", "", false
	}
	// MP4 / M4V / MOV ISO Base Media container ("ftyp" at offset 4)
	if string(data[4:8]) == "ftyp" {
		return "video/mp4", "mp4", true
	}
	// WebM / Matroska EBML header
	if data[0] == 0x1a && data[1] == 0x45 && data[2] == 0xdf && data[3] == 0xa3 {
		return "video/webm", "webm", true
	}
	// Ogg container
	if string(data[0:4]) == "OggS" {
		return "video/ogg", "ogv", true
	}
	// Fallback to http.DetectContentType
	ct := http.DetectContentType(data)
	switch ct {
	case "video/mp4":
		return "video/mp4", "mp4", true
	case "video/webm":
		return "video/webm", "webm", true
	case "video/ogg":
		return "video/ogg", "ogv", true
	}
	_ = origFilename
	return "", "", false
}

func (h *APIHandler) UploadVideo(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !h.enforceRateLimit(w, "rl:upload:"+user.ID, 20, 10*time.Minute, "Terlalu banyak unggah file. Silakan tunggu beberapa menit.") {
		return
	}

	policy, _ := h.store.GetPaywallSettings()
	if policy != nil && policy.VideoFolderEnabled != nil && !*policy.VideoFolderEnabled {
		h.writeJSON(w, http.StatusForbidden, map[string]string{
			"error": "Upload video dari folder dinonaktifkan oleh Admin. Silakan tempel link YouTube atau Google Drive.",
		})
		return
	}
	maxMB := 1.3
	if policy != nil && policy.VideoMaxSizeMB > 0 {
		maxMB = policy.VideoMaxSizeMB
	}
	maxBytes := int64(math.Round(maxMB * 1024 * 1024))
	if maxBytes < 100*1024 {
		maxBytes = 100 * 1024
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxBytes+128*1024)
	if err := r.ParseMultipartForm(maxBytes + 128*1024); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": fmt.Sprintf("Ukuran video melebihi batas %.1f MB yang diatur Admin. Gunakan link YouTube atau Google Drive.", maxMB),
		})
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "File video wajib disertakan"})
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, maxBytes+1))
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Gagal membaca file video"})
		return
	}
	if int64(len(data)) > maxBytes {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": fmt.Sprintf("Ukuran video (%.2f MB) melebihi batas %.1f MB yang diatur Admin. Gunakan link YouTube atau Google Drive.", float64(len(data))/(1024*1024), maxMB),
		})
		return
	}

	origName := ""
	if header != nil {
		origName = header.Filename
	}
	contentType, ext, ok := detectVideoContentType(data, origName)
	if !ok {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format video tidak didukung. Gunakan MP4, WebM, atau OGG."})
		return
	}

	filename := fmt.Sprintf("vid-%s.%s", randomHexToken(8), ext)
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

	// Serverless read-only fallback (e.g. Vercel): allow small clips <= 3 MB as Data URL
	if len(data) > 3<<20 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "Video lebih dari 3 MB tidak bisa disimpan di mode serverless. Gunakan link YouTube, Google Drive, atau video yang lebih kecil.",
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
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Header().Set("Cache-Control", "public, max-age=31536000")
	http.ServeFile(w, r, fullPath)
}
