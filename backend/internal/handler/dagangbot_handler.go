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

type dagangBotArticleInput struct {
	Title           string   `json:"title"`
	Slug            string   `json:"slug"`
	Summary         string   `json:"summary"`
	Content         string   `json:"content"`
	Category        string   `json:"category"`
	Tags            []string `json:"tags"`
	CoverImage      string   `json:"coverImage"`
	CoverAlt        string   `json:"coverAlt"`
	CoverCaption    string   `json:"coverCaption"`
	Status          string   `json:"status"`
	AuthorName      string   `json:"authorName"`
	KeyPoints       []string `json:"keyPoints"`
	FocusKeyphrase  string   `json:"focusKeyphrase"`
	SEOTitle        string   `json:"seoTitle"`
	MetaTitle       string   `json:"metaTitle"`
	MetaDescription string   `json:"metaDescription"`
	ScheduledAt     string   `json:"scheduledAt"`
}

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

func (h *APIHandler) buildArticleFromDagangBotInput(
	in dagangBotArticleInput,
	defaultAuthor string,
	status string,
	scheduledAt *time.Time,
) (model.Article, error) {
	coverImage := ""
	if strings.TrimSpace(in.CoverImage) != "" {
		cleanCover, ok := sanitizeImageAssetURL(in.CoverImage)
		if !ok {
			return model.Article{}, fmt.Errorf("URL coverImage tidak valid")
		}
		coverImage = cleanCover
	}
	category := strings.TrimSpace(in.Category)
	if category == "" {
		category = "Business Growth"
	}
	authorName := strings.TrimSpace(in.AuthorName)
	if authorName == "" {
		authorName = defaultAuthor
	}
	seoTitleVal := strings.TrimSpace(in.SEOTitle)
	if seoTitleVal == "" {
		seoTitleVal = strings.TrimSpace(in.MetaTitle)
	}
	var seo *model.PostSEO
	if strings.TrimSpace(in.FocusKeyphrase) != "" || seoTitleVal != "" || strings.TrimSpace(in.MetaDescription) != "" {
		seo = &model.PostSEO{
			FocusKeyphrase:  strings.TrimSpace(in.FocusKeyphrase),
			SEOTitle:        seoTitleVal,
			MetaDescription: strings.TrimSpace(in.MetaDescription),
			SchemaType:      "BlogPosting",
		}
	}
	return model.Article{
		Title:        strings.TrimSpace(in.Title),
		Slug:         strings.TrimSpace(in.Slug),
		Summary:      strings.TrimSpace(in.Summary),
		Content:      strings.TrimSpace(in.Content),
		Category:     category,
		Tags:         in.Tags,
		CoverImage:   coverImage,
		CoverAlt:     strings.TrimSpace(in.CoverAlt),
		CoverCaption: strings.TrimSpace(in.CoverCaption),
		KeyPoints:    in.KeyPoints,
		Status:       status,
		ScheduledAt:  scheduledAt,
		SEO:          seo,
		Author: model.Author{
			Name: authorName,
			Role: "Automation Bot",
			Bio:  "Konten otomatis terintegrasi melalui Dagang Bot Studio.",
		},
	}, nil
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
		DagangBotAPIKey      *string                      `json:"dagangBotApiKey"`
		DagangBotEndpointURL *string                      `json:"dagangBotEndpointUrl"`
		DefaultAuthorName    *string                      `json:"defaultAuthorName"`
		DefaultStatus        *string                      `json:"defaultStatus"`
		AutoPublishAllowed   *bool                        `json:"autoPublishAllowed"`
		SiteProfile          *model.DagangBotSiteProfile  `json:"siteProfile"`
		Keywords             []model.DagangBotKeywordItem `json:"keywords"`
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

	if body.DagangBotAPIKey != nil {
		current.DagangBotAPIKey = strings.TrimSpace(*body.DagangBotAPIKey)
	}
	if body.DagangBotEndpointURL != nil {
		current.DagangBotEndpointURL = strings.TrimSpace(*body.DagangBotEndpointURL)
	}
	if body.DefaultAuthorName != nil {
		current.DefaultAuthorName = strings.TrimSpace(*body.DefaultAuthorName)
	}
	if body.DefaultStatus != nil {
		current.DefaultStatus = strings.TrimSpace(*body.DefaultStatus)
	}
	if body.AutoPublishAllowed != nil {
		current.AutoPublishAllowed = *body.AutoPublishAllowed
	}
	if body.SiteProfile != nil {
		current.SiteProfile = *body.SiteProfile
	}
	if body.Keywords != nil {
		current.Keywords = body.Keywords
	}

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
		Message:    fmt.Sprintf("Konfigurasi Dagang Bot Studio diperbarui oleh %s.", admin.Name),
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

func (h *APIHandler) AdminImportDagangBotArticles(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	var body struct {
		Articles      []dagangBotArticleInput `json:"articles"`
		Mode          string                  `json:"mode"` // "draft" | "published" | "scheduled"
		StartAt       string                  `json:"startAt"`
		IntervalHours int                     `json:"intervalHours"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format JSON import tidak valid"})
		return
	}
	if len(body.Articles) == 0 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Minimal 1 artikel diperlukan untuk import"})
		return
	}

	cfg, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	mode := strings.ToLower(strings.TrimSpace(body.Mode))
	if mode != "published" && mode != "scheduled" {
		mode = "draft"
	}
	interval := body.IntervalHours
	if interval <= 0 {
		interval = 24
	}
	startTime := time.Now().UTC().Add(1 * time.Hour)
	if strings.TrimSpace(body.StartAt) != "" {
		if parsed, parseErr := time.Parse(time.RFC3339, strings.TrimSpace(body.StartAt)); parseErr == nil {
			startTime = parsed.UTC()
		}
	}

	createdList := make([]*model.Article, 0, len(body.Articles))
	for idx, item := range body.Articles {
		if strings.TrimSpace(item.Title) == "" || strings.TrimSpace(item.Content) == "" {
			continue
		}
		var sched *time.Time
		st := mode
		if mode == "scheduled" {
			t := startTime.Add(time.Duration(idx*interval) * time.Hour)
			sched = &t
		}
		art, buildErr := h.buildArticleFromDagangBotInput(item, cfg.DefaultAuthorName, st, sched)
		if buildErr != nil {
			continue
		}
		created, createErr := h.store.CreateArticle(art)
		if createErr != nil {
			continue
		}
		h.ensureCategoryExists(created.Category)
		if created.Status == "published" {
			h.notifySubscribersNewArticle(r.Context(), created)
		}
		createdList = append(createdList, created)
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:            newDagangBotLogID(),
			Source:        "json_import",
			StatusCode:    http.StatusCreated,
			Success:       true,
			ArticleID:     created.ID,
			ArticleTitle:  created.Title,
			ArticleStatus: created.Status,
			Message:       fmt.Sprintf("Import JSON oleh %s: \"%s\" (%s).", admin.Name, created.Title, created.Status),
		})
	}

	if len(createdList) == 0 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tidak ada artikel valid yang berhasil diimpor (pastikan title & content terisi)"})
		return
	}

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"count":   len(createdList),
		"data":    createdList,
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

	var body dagangBotArticleInput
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

	requestedStatus := strings.ToLower(strings.TrimSpace(body.Status))
	if requestedStatus == "" {
		requestedStatus = cfg.DefaultStatus
	}
	finalStatus := "draft"
	if requestedStatus == "published" && cfg.AutoPublishAllowed {
		finalStatus = "published"
	}

	article, buildErr := h.buildArticleFromDagangBotInput(body, cfg.DefaultAuthorName, finalStatus, nil)
	if buildErr != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": buildErr.Error()})
		return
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
