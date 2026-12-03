package handler

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func generateDagangBotSecretToken() (string, error) {
	buf := make([]byte, 20)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return "dbot_live_" + hex.EncodeToString(buf), nil
}

func extractIntegrationToken(r *http.Request) string {
	if auth := strings.TrimSpace(r.Header.Get("Authorization")); auth != "" {
		if strings.HasPrefix(strings.ToLower(auth), "bearer ") {
			return strings.TrimSpace(auth[7:])
		}
		return auth
	}
	if tok := strings.TrimSpace(r.Header.Get("X-DagangBot-Token")); tok != "" {
		return tok
	}
	return strings.TrimSpace(r.Header.Get("X-API-Key"))
}

func newDagangBotLogID() string {
	buf := make([]byte, 6)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Sprintf("log_%d", time.Now().UnixNano())
	}
	return "log_" + hex.EncodeToString(buf)
}

func (h *APIHandler) AdminGetDagangBotIntegration(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	cfg, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	logs, err := h.store.ListDagangBotLogs(30)
	if err != nil {
		logs = []model.DagangBotRequestLog{}
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"config": cfg,
			"logs":   logs,
		},
	})
}

func (h *APIHandler) AdminUpdateDagangBotIntegration(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	var body struct {
		DagangBotAPIKey      string `json:"dagangBotApiKey"`
		DagangBotEndpointURL string `json:"dagangBotEndpointUrl"`
		DefaultAuthorName    string `json:"defaultAuthorName"`
		DefaultStatus        string `json:"defaultStatus"`
		AutoPublishAllowed   bool   `json:"autoPublishAllowed"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}

	current, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	current.DagangBotAPIKey = strings.TrimSpace(body.DagangBotAPIKey)
	current.DagangBotEndpointURL = strings.TrimSpace(body.DagangBotEndpointURL)
	current.DefaultAuthorName = strings.TrimSpace(body.DefaultAuthorName)
	current.DefaultStatus = strings.TrimSpace(body.DefaultStatus)
	current.AutoPublishAllowed = body.AutoPublishAllowed

	updated, err := h.store.UpdateDagangBotConfig(*current)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
		ID:         newDagangBotLogID(),
		Source:     "config_update",
		StatusCode: http.StatusOK,
		Success:    true,
		Message:    fmt.Sprintf("Konfigurasi Dagang Bot diperbarui oleh %s.", admin.Name),
	})

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminGenerateDagangBotToken(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	current, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	tok, err := generateDagangBotSecretToken()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal membuat token"})
		return
	}
	current.BlogAPIToken = tok
	current.BlogTokenCreatedAt = time.Now().UTC().Format(time.RFC3339)

	updated, err := h.store.UpdateDagangBotConfig(*current)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
		ID:         newDagangBotLogID(),
		Source:     "token_generated",
		StatusCode: http.StatusOK,
		Success:    true,
		Message:    fmt.Sprintf("Token API Blog baru dibuat oleh %s.", admin.Name),
	})

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminRevokeDagangBotToken(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	current, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	current.BlogAPIToken = ""
	current.BlogTokenCreatedAt = ""

	updated, err := h.store.UpdateDagangBotConfig(*current)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
		ID:         newDagangBotLogID(),
		Source:     "token_revoked",
		StatusCode: http.StatusOK,
		Success:    true,
		Message:    fmt.Sprintf("Token API Blog dicabut (revoke) oleh %s.", admin.Name),
	})

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) DagangBotCreateArticle(w http.ResponseWriter, r *http.Request) {
	cfg, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat konfigurasi integrasi"})
		return
	}

	providedToken := extractIntegrationToken(r)
	expectedToken := strings.TrimSpace(cfg.BlogAPIToken)
	if expectedToken == "" || subtle.ConstantTimeCompare([]byte(providedToken), []byte(expectedToken)) != 1 {
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "inbound_article",
			StatusCode: http.StatusUnauthorized,
			Success:    false,
			Message:    "Permintaan ditolak: token API tidak valid atau sudah dicabut.",
		})
		h.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Token API Dagang Bot tidak valid atau belum aktif"})
		return
	}

	var body struct {
		Title        string   `json:"title"`
		Slug         string   `json:"slug"`
		Summary      string   `json:"summary"`
		Content      string   `json:"content"`
		Category     string   `json:"category"`
		Tags         []string `json:"tags"`
		CoverImage   string   `json:"coverImage"`
		CoverAlt     string   `json:"coverAlt"`
		CoverCaption string   `json:"coverCaption"`
		Status       string   `json:"status"`
		AuthorName   string   `json:"authorName"`
		KeyPoints    []string `json:"keyPoints"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "inbound_article",
			StatusCode: http.StatusBadRequest,
			Success:    false,
			Message:    "Payload JSON tidak valid.",
		})
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format JSON tidak valid"})
		return
	}

	title := strings.TrimSpace(body.Title)
	content := strings.TrimSpace(body.Content)
	if title == "" || content == "" {
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:           newDagangBotLogID(),
			Source:       "inbound_article",
			StatusCode:   http.StatusBadRequest,
			Success:      false,
			ArticleTitle: title,
			Message:      "Gagal: title dan content wajib diisi.",
		})
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Field title dan content wajib diisi"})
		return
	}

	coverImage := ""
	if strings.TrimSpace(body.CoverImage) != "" {
		cleanCover, ok := sanitizeImageAssetURL(body.CoverImage)
		if !ok {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL coverImage tidak valid"})
			return
		}
		coverImage = cleanCover
	}

	requestedStatus := strings.ToLower(strings.TrimSpace(body.Status))
	if requestedStatus == "" {
		requestedStatus = cfg.DefaultStatus
	}
	finalStatus := "draft"
	if requestedStatus == "published" && cfg.AutoPublishAllowed {
		finalStatus = "published"
	}

	category := strings.TrimSpace(body.Category)
	if category == "" {
		category = "Business Growth"
	}
	authorName := strings.TrimSpace(body.AuthorName)
	if authorName == "" {
		authorName = cfg.DefaultAuthorName
	}

	article := model.Article{
		Title:        title,
		Slug:         strings.TrimSpace(body.Slug),
		Summary:      strings.TrimSpace(body.Summary),
		Content:      content,
		Category:     category,
		Tags:         body.Tags,
		CoverImage:   coverImage,
		CoverAlt:     strings.TrimSpace(body.CoverAlt),
		CoverCaption: strings.TrimSpace(body.CoverCaption),
		KeyPoints:    body.KeyPoints,
		Status:       finalStatus,
		Author: model.Author{
			Name: authorName,
			Role: "Automation Bot",
			Bio:  "Konten otomatis terintegrasi melalui Dagang Bot API.",
		},
	}

	created, err := h.store.CreateArticle(article)
	if err != nil {
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:           newDagangBotLogID(),
			Source:       "inbound_article",
			StatusCode:   http.StatusInternalServerError,
			Success:      false,
			ArticleTitle: title,
			Message:      fmt.Sprintf("Gagal menyimpan artikel: %v", err),
		})
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	h.ensureCategoryExists(created.Category)
	cfg.BlogTokenLastUsedAt = time.Now().UTC().Format(time.RFC3339)
	_, _ = h.store.UpdateDagangBotConfig(*cfg)

	_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
		ID:            newDagangBotLogID(),
		Source:        "inbound_article",
		StatusCode:    http.StatusCreated,
		Success:       true,
		ArticleID:     created.ID,
		ArticleTitle:  created.Title,
		ArticleStatus: created.Status,
		Message:       fmt.Sprintf("Artikel \"%s\" berhasil dibuat (%s).", created.Title, created.Status),
	})

	if created.Status == "published" {
		h.notifySubscribersNewArticle(r.Context(), created)
	}

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    created,
	})
}
