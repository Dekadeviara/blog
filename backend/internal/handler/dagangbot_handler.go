package handler

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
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
		Content:      sanitizeArticleHTML(in.Content),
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
	caller, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	cfg, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	cfgCopy := *cfg
	if !strings.EqualFold(caller.Role, "super_admin") {
		cfgCopy.DagangBotAPIKey = maskSecretValue(cfgCopy.DagangBotAPIKey)
		cfgCopy.DagangBotAllInOneKey = maskSecretValue(cfgCopy.DagangBotAllInOneKey)
		cfgCopy.OpenAIAPIKey = maskSecretValue(cfgCopy.OpenAIAPIKey)
		cfgCopy.ClaudeAPIKey = maskSecretValue(cfgCopy.ClaudeAPIKey)
		cfgCopy.DeepSeekAPIKey = maskSecretValue(cfgCopy.DeepSeekAPIKey)
		cfgCopy.BlogAPIToken = maskSecretValue(cfgCopy.BlogAPIToken)
	}
	logs, err := h.store.ListDagangBotLogs(30)
	if err != nil {
		logs = []model.DagangBotRequestLog{}
	}

	categories := make([]string, 0)
	if cats, catErr := h.store.ListCategories(); catErr == nil {
		for _, c := range cats {
			if strings.TrimSpace(c.Name) != "" {
				categories = append(categories, c.Name)
			}
		}
	}

	type siteArticleSummary struct {
		ID          string     `json:"id"`
		Title       string     `json:"title"`
		Slug        string     `json:"slug"`
		Category    string     `json:"category"`
		Status      string     `json:"status"`
		ScheduledAt *time.Time `json:"scheduledAt,omitempty"`
	}
	recentArticles := make([]siteArticleSummary, 0, 15)
	scheduledArticles := make([]siteArticleSummary, 0)
	if allArts, artErr := h.store.ListAllArticles(""); artErr == nil {
		for _, a := range allArts {
			item := siteArticleSummary{
				ID:          a.ID,
				Title:       a.Title,
				Slug:        a.Slug,
				Category:    a.Category,
				Status:      a.Status,
				ScheduledAt: a.ScheduledAt,
			}
			if len(recentArticles) < 15 {
				recentArticles = append(recentArticles, item)
			}
			if a.Status == "scheduled" {
				scheduledArticles = append(scheduledArticles, item)
			}
		}
	}

	type siteMediaSummary struct {
		ID      string `json:"id"`
		Title   string `json:"title"`
		URL     string `json:"url"`
		AltText string `json:"altText,omitempty"`
	}
	mediaSummaries := make([]siteMediaSummary, 0, 40)
	if mediaList, mErr := h.store.ListMediaAssets(); mErr == nil {
		for _, m := range mediaList {
			if strings.TrimSpace(m.URL) != "" {
				mediaSummaries = append(mediaSummaries, siteMediaSummary{
					ID:      m.ID,
					Title:   m.Title,
					URL:     m.URL,
					AltText: m.AltText,
				})
				if len(mediaSummaries) >= 40 {
					break
				}
			}
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"config": &cfgCopy,
			"logs":   logs,
			"siteContext": map[string]interface{}{
				"categories":        categories,
				"recentArticles":    recentArticles,
				"scheduledArticles": scheduledArticles,
				"mediaAssets":       mediaSummaries,
			},
		},
	})
}

func applyOptionalSecretUpdate(dst *string, incoming *string) {
	if incoming == nil {
		return
	}
	val := strings.TrimSpace(*incoming)
	if !strings.Contains(val, "••••") {
		*dst = val
	}
}

func (h *APIHandler) AdminUpdateDagangBotIntegration(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	var body struct {
		TextProvider             *string                      `json:"textProvider"`
		OpenAIAPIKey             *string                      `json:"openAiApiKey"`
		OpenAIModel              *string                      `json:"openAiModel"`
		ClaudeAPIKey             *string                      `json:"claudeApiKey"`
		ClaudeModel              *string                      `json:"claudeModel"`
		DeepSeekAPIKey           *string                      `json:"deepSeekApiKey"`
		DeepSeekModel            *string                      `json:"deepSeekModel"`
		DagangBotAPIKey          *string                      `json:"dagangBotApiKey"`
		DagangBotAllInOneKey     *string                      `json:"dagangBotAllInOneKey"`
		DagangBotEndpointURL     *string                      `json:"dagangBotEndpointUrl"`
		DagangBotModel           *string                      `json:"dagangBotModel"`
		ShowSaldo                *bool                        `json:"showSaldo"`
		MinWordsTOFU             *int                         `json:"minWordsTofu"`
		MinWordsMOFU             *int                         `json:"minWordsMofu"`
		MinWordsBOFU             *int                         `json:"minWordsBofu"`
		DefaultTone              *string                      `json:"defaultTone"`
		BatchSize                *int                         `json:"batchSize"`
		DefaultFileFormat        *string                      `json:"defaultFileFormat"`
		DefaultCategory          *string                      `json:"defaultCategory"`
		DefaultAuthorName        *string                      `json:"defaultAuthorName"`
		DefaultStatus            *string                      `json:"defaultStatus"`
		AutoPublishAllowed       *bool                        `json:"autoPublishAllowed"`
		AutoGenerateInlineImages *bool                        `json:"autoGenerateInlineImages"`
		AutoGenerateThumbnail    *bool                        `json:"autoGenerateThumbnail"`
		ArticleImageSource       *string                      `json:"articleImageSource"`
		ThumbnailImageSource     *string                      `json:"thumbnailImageSource"`
		GalleryMatchMode         *string                      `json:"galleryMatchMode"`
		ImageRatio               *string                      `json:"imageRatio"`
		IllustrationsPerArticle  *string                      `json:"illustrationsPerArticle"`
		ImageModel               *string                      `json:"imageModel"`
		ImageQuality             *string                      `json:"imageQuality"`
		ImageStyle               *string                      `json:"imageStyle"`
		PromptTemplate           *string                      `json:"promptTemplate"`
		SiteProfile              *model.DagangBotSiteProfile  `json:"siteProfile"`
		Keywords                 []model.DagangBotKeywordItem `json:"keywords"`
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

	if body.TextProvider != nil {
		current.TextProvider = strings.TrimSpace(*body.TextProvider)
	}
	applyOptionalSecretUpdate(&current.OpenAIAPIKey, body.OpenAIAPIKey)
	if body.OpenAIModel != nil {
		current.OpenAIModel = strings.TrimSpace(*body.OpenAIModel)
	}
	applyOptionalSecretUpdate(&current.ClaudeAPIKey, body.ClaudeAPIKey)
	if body.ClaudeModel != nil {
		current.ClaudeModel = strings.TrimSpace(*body.ClaudeModel)
	}
	applyOptionalSecretUpdate(&current.DeepSeekAPIKey, body.DeepSeekAPIKey)
	if body.DeepSeekModel != nil {
		current.DeepSeekModel = strings.TrimSpace(*body.DeepSeekModel)
	}
	applyOptionalSecretUpdate(&current.DagangBotAPIKey, body.DagangBotAPIKey)
	applyOptionalSecretUpdate(&current.DagangBotAllInOneKey, body.DagangBotAllInOneKey)
	if body.DagangBotEndpointURL != nil {
		current.DagangBotEndpointURL = strings.TrimSpace(*body.DagangBotEndpointURL)
	}
	if body.DagangBotModel != nil {
		current.DagangBotModel = strings.TrimSpace(*body.DagangBotModel)
	}
	if body.ShowSaldo != nil {
		current.ShowSaldo = *body.ShowSaldo
	}
	if body.MinWordsTOFU != nil {
		current.MinWordsTOFU = *body.MinWordsTOFU
	}
	if body.MinWordsMOFU != nil {
		current.MinWordsMOFU = *body.MinWordsMOFU
	}
	if body.MinWordsBOFU != nil {
		current.MinWordsBOFU = *body.MinWordsBOFU
	}
	if body.DefaultTone != nil {
		current.DefaultTone = strings.TrimSpace(*body.DefaultTone)
	}
	if body.BatchSize != nil {
		current.BatchSize = *body.BatchSize
	}
	if body.DefaultFileFormat != nil {
		current.DefaultFileFormat = strings.TrimSpace(*body.DefaultFileFormat)
	}
	if body.DefaultCategory != nil {
		current.DefaultCategory = strings.TrimSpace(*body.DefaultCategory)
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
	if body.AutoGenerateInlineImages != nil {
		current.AutoGenerateInlineImages = *body.AutoGenerateInlineImages
	}
	if body.AutoGenerateThumbnail != nil {
		current.AutoGenerateThumbnail = *body.AutoGenerateThumbnail
	}
	if body.ArticleImageSource != nil {
		current.ArticleImageSource = strings.TrimSpace(*body.ArticleImageSource)
	}
	if body.ThumbnailImageSource != nil {
		current.ThumbnailImageSource = strings.TrimSpace(*body.ThumbnailImageSource)
	}
	if body.GalleryMatchMode != nil {
		current.GalleryMatchMode = strings.TrimSpace(*body.GalleryMatchMode)
	}
	if body.ImageRatio != nil {
		current.ImageRatio = strings.TrimSpace(*body.ImageRatio)
	}
	if body.IllustrationsPerArticle != nil {
		current.IllustrationsPerArticle = strings.TrimSpace(*body.IllustrationsPerArticle)
	}
	if body.ImageModel != nil {
		current.ImageModel = strings.TrimSpace(*body.ImageModel)
	}
	if body.ImageQuality != nil {
		current.ImageQuality = strings.TrimSpace(*body.ImageQuality)
	}
	if body.ImageStyle != nil {
		current.ImageStyle = strings.TrimSpace(*body.ImageStyle)
	}
	if body.PromptTemplate != nil {
		current.PromptTemplate = *body.PromptTemplate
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
		Articles        []dagangBotArticleInput `json:"articles"`
		Mode            string                  `json:"mode"` // "draft" | "published" | "scheduled"
		StartAt         string                  `json:"startAt"`
		IntervalHours   int                     `json:"intervalHours"`
		OverwriteDrafts bool                    `json:"overwriteDrafts"`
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

	bySlug := make(map[string]model.Article)
	byTitle := make(map[string]model.Article)
	if body.OverwriteDrafts {
		if existingArts, listErr := h.store.ListAllArticles(""); listErr == nil {
			for _, ea := range existingArts {
				if s := strings.ToLower(strings.TrimSpace(ea.Slug)); s != "" {
					bySlug[s] = ea
				}
				if t := strings.ToLower(strings.TrimSpace(ea.Title)); t != "" {
					byTitle[t] = ea
				}
			}
		}
	}

	createdList := make([]*model.Article, 0, len(body.Articles))
	createdCount := 0
	updatedCount := 0
	skippedCount := 0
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

		if body.OverwriteDrafts {
			var existing *model.Article
			if s := strings.ToLower(strings.TrimSpace(item.Slug)); s != "" {
				if found, ok := bySlug[s]; ok {
					existing = &found
				}
			}
			if existing == nil {
				if t := strings.ToLower(strings.TrimSpace(item.Title)); t != "" {
					if found, ok := byTitle[t]; ok {
						existing = &found
					}
				}
			}
			if existing != nil {
				if existing.Status == "published" {
					skippedCount++
					_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
						ID:            newDagangBotLogID(),
						Source:        "json_import",
						StatusCode:    http.StatusOK,
						Success:       true,
						ArticleID:     existing.ID,
						ArticleTitle:  existing.Title,
						ArticleStatus: existing.Status,
						Message:       fmt.Sprintf("Dilewati: \"%s\" sudah terbit (tidak pernah ditimpa).", existing.Title),
					})
					continue
				}
				updated, updErr := h.store.UpdateArticle(existing.ID, art)
				if updErr != nil {
					continue
				}
				updatedCount++
				h.ensureCategoryExists(updated.Category)
				if updated.Status == "published" {
					h.notifySubscribersNewArticle(r.Context(), updated)
				}
				createdList = append(createdList, updated)
				_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
					ID:            newDagangBotLogID(),
					Source:        "json_import",
					StatusCode:    http.StatusOK,
					Success:       true,
					ArticleID:     updated.ID,
					ArticleTitle:  updated.Title,
					ArticleStatus: updated.Status,
					Message:       fmt.Sprintf("Draft ditimpa oleh %s: \"%s\" (%s).", admin.Name, updated.Title, updated.Status),
				})
				continue
			}
		}

		created, createErr := h.store.CreateArticle(art)
		if createErr != nil {
			continue
		}
		createdCount++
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

	if len(createdList) == 0 && skippedCount == 0 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tidak ada artikel valid yang berhasil diimpor (pastikan title & content terisi)"})
		return
	}

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success":      true,
		"count":        len(createdList),
		"createdCount": createdCount,
		"updatedCount": updatedCount,
		"skippedCount": skippedCount,
		"data":         createdList,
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
	invalidateSitemapCache(h.store)

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    created,
	})
}

func resolveDagangBotEndpoint(rawURL, task string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(rawURL), "/")
	if task == "generate_image" {
		if strings.HasSuffix(trimmed, "/images/generations") {
			return trimmed
		}
		if strings.HasSuffix(trimmed, "/chat/completions") {
			return strings.TrimSuffix(trimmed, "/chat/completions") + "/images/generations"
		}
		if strings.HasSuffix(trimmed, "/v1") || strings.HasSuffix(trimmed, "/api/v1/ai") {
			return trimmed + "/images/generations"
		}
		return trimmed
	}
	if strings.HasSuffix(trimmed, "/v1") || strings.HasSuffix(trimmed, "/api/v1/ai") {
		return trimmed + "/chat/completions"
	}
	return trimmed
}

func resolveDagangBotModelsURL(rawURL string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(rawURL), "/")
	for _, suffix := range []string{"/chat/completions", "/images/generations", "/models"} {
		if strings.HasSuffix(trimmed, suffix) {
			trimmed = strings.TrimSuffix(trimmed, suffix)
			break
		}
	}
	if trimmed == "" {
		return ""
	}
	return trimmed + "/models"
}

func (h *APIHandler) getSafeDagangBotHTTPClient(ctx context.Context, targetURL string) (*http.Client, error) {
	if h.dagangBotHTTPClient != nil {
		return h.dagangBotHTTPClient, nil
	}
	if _, urlErr := validatePublicHTTPURL(ctx, targetURL); urlErr != nil {
		return nil, urlErr
	}
	dialer := &net.Dialer{Timeout: 8 * time.Second}
	transport := &http.Transport{
		DialContext: func(dCtx context.Context, network, addr string) (net.Conn, error) {
			host, port, splitErr := net.SplitHostPort(addr)
			if splitErr != nil {
				return nil, splitErr
			}
			ips, lookupErr := net.DefaultResolver.LookupIPAddr(dCtx, host)
			if lookupErr != nil || len(ips) == 0 {
				return nil, errors.New("Domain endpoint AI tidak dapat diakses")
			}
			for _, ipAddr := range ips {
				if isSafePublicIP(ipAddr.IP) {
					return dialer.DialContext(dCtx, network, net.JoinHostPort(ipAddr.IP.String(), port))
				}
			}
			return nil, errors.New("Alamat endpoint AI tidak diizinkan (SSRF protection)")
		},
	}
	return &http.Client{
		Timeout:   60 * time.Second,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return errors.New("Terlalu banyak redirect")
			}
			_, redirErr := validatePublicHTTPURL(req.Context(), req.URL.String())
			return redirErr
		},
	}, nil
}

func extractDagangBotUpstreamError(raw []byte, fallbackStatus int) string {
	var m map[string]interface{}
	if err := json.Unmarshal(raw, &m); err == nil {
		if errObj, ok := m["error"].(map[string]interface{}); ok {
			if msg, ok := errObj["message"].(string); ok && strings.TrimSpace(msg) != "" {
				return fmt.Sprintf("HTTP %d: %s", fallbackStatus, strings.TrimSpace(msg))
			}
		}
		if msg, ok := m["error"].(string); ok && strings.TrimSpace(msg) != "" {
			return fmt.Sprintf("HTTP %d: %s", fallbackStatus, strings.TrimSpace(msg))
		}
		if msg, ok := m["message"].(string); ok && strings.TrimSpace(msg) != "" {
			return fmt.Sprintf("HTTP %d: %s", fallbackStatus, strings.TrimSpace(msg))
		}
	}
	return fmt.Sprintf("Endpoint AI mengembalikan HTTP %d. Periksa API Key, URL Endpoint, atau Model.", fallbackStatus)
}

func extractModelsFromResponse(raw []byte) []string {
	var parsed struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil
	}
	seen := make(map[string]bool)
	models := make([]string, 0, len(parsed.Data))
	for _, item := range parsed.Data {
		id := strings.TrimSpace(item.ID)
		if id != "" && !seen[id] {
			seen[id] = true
			models = append(models, id)
			if len(models) >= 50 {
				break
			}
		}
	}
	return models
}

func extractAIContentFromResponse(raw []byte, task string) (content string, imageURL string) {
	var m map[string]interface{}
	if err := json.Unmarshal(raw, &m); err != nil {
		return strings.TrimSpace(string(raw)), ""
	}

	if task == "generate_image" {
		if u, ok := m["imageUrl"].(string); ok && u != "" {
			return "", u
		}
		if u, ok := m["url"].(string); ok && u != "" {
			return "", u
		}
		if dataArr, ok := m["data"].([]interface{}); ok && len(dataArr) > 0 {
			if first, ok := dataArr[0].(map[string]interface{}); ok {
				if u, ok := first["url"].(string); ok && u != "" {
					return "", u
				}
				if b64, ok := first["b64_json"].(string); ok && b64 != "" {
					mime := "image/png"
					if rawBytes, decErr := base64.StdEncoding.DecodeString(b64); decErr == nil && len(rawBytes) > 0 {
						if detected := http.DetectContentType(rawBytes); strings.HasPrefix(detected, "image/") {
							mime = detected
						}
					}
					return "", "data:" + mime + ";base64," + b64
				}
			}
		}
	}

	// OpenAI-compatible choices[0].message.content
	if choices, ok := m["choices"].([]interface{}); ok && len(choices) > 0 {
		if c0, ok := choices[0].(map[string]interface{}); ok {
			if msg, ok := c0["message"].(map[string]interface{}); ok {
				if txt, ok := msg["content"].(string); ok && strings.TrimSpace(txt) != "" {
					return strings.TrimSpace(txt), ""
				}
			}
			if txt, ok := c0["text"].(string); ok && strings.TrimSpace(txt) != "" {
				return strings.TrimSpace(txt), ""
			}
		}
	}

	// Anthropic Messages API content: [{type: "text", text: "..."}]
	if contentArr, ok := m["content"].([]interface{}); ok && len(contentArr) > 0 {
		var parts []string
		for _, item := range contentArr {
			if block, ok := item.(map[string]interface{}); ok {
				if txt, ok := block["text"].(string); ok && strings.TrimSpace(txt) != "" {
					parts = append(parts, strings.TrimSpace(txt))
				}
			}
		}
		if len(parts) > 0 {
			return strings.Join(parts, "\n"), ""
		}
	}

	// Generic JSON keys
	for _, k := range []string{"content", "text", "output", "result"} {
		if v, ok := m[k].(string); ok && strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v), ""
		}
	}
	if dataMap, ok := m["data"].(map[string]interface{}); ok {
		for _, k := range []string{"content", "text", "output", "result"} {
			if v, ok := dataMap[k].(string); ok && strings.TrimSpace(v) != "" {
				return strings.TrimSpace(v), ""
			}
		}
		if u, ok := dataMap["imageUrl"].(string); ok && u != "" {
			return "", u
		}
	}

	return "", ""
}

const defaultDagangBotAIURL = "https://dagangbot.co.id/api/v1/ai"

type dagangBotDraftCredentials struct {
	TextProvider         string `json:"textProvider"`
	OpenAIAPIKey         string `json:"openAiApiKey"`
	OpenAIModel          string `json:"openAiModel"`
	ClaudeAPIKey         string `json:"claudeApiKey"`
	ClaudeModel          string `json:"claudeModel"`
	DeepSeekAPIKey       string `json:"deepSeekApiKey"`
	DeepSeekModel        string `json:"deepSeekModel"`
	DagangBotAPIKey      string `json:"dagangBotApiKey"`
	DagangBotAllInOneKey string `json:"dagangBotAllInOneKey"`
	DagangBotEndpointURL string `json:"dagangBotEndpointUrl"`
	DagangBotModel       string `json:"dagangBotModel"`
}

func resolveSecretInput(draftVal, savedVal string) string {
	v := strings.TrimSpace(draftVal)
	if v == "" || strings.Contains(v, "••••") {
		return strings.TrimSpace(savedVal)
	}
	return v
}

func resolveActiveAIProviderRuntime(
	cfg *model.DagangBotConfig,
	draft *dagangBotDraftCredentials,
	task string,
) (provider, apiKey, endpointRaw, modelName string) {
	provider = strings.ToLower(strings.TrimSpace(cfg.TextProvider))
	if draft != nil && strings.TrimSpace(draft.TextProvider) != "" {
		provider = strings.ToLower(strings.TrimSpace(draft.TextProvider))
	}
	switch provider {
	case "openai", "claude", "deepseek", "dagangbot":
	default:
		provider = "dagangbot"
	}

	openAIKey := strings.TrimSpace(cfg.OpenAIAPIKey)
	openAIModel := strings.TrimSpace(cfg.OpenAIModel)
	claudeKey := strings.TrimSpace(cfg.ClaudeAPIKey)
	claudeModel := strings.TrimSpace(cfg.ClaudeModel)
	deepSeekKey := strings.TrimSpace(cfg.DeepSeekAPIKey)
	deepSeekModel := strings.TrimSpace(cfg.DeepSeekModel)
	dbotKey := strings.TrimSpace(cfg.DagangBotAPIKey)
	dbotURL := strings.TrimSpace(cfg.DagangBotEndpointURL)
	dbotModel := strings.TrimSpace(cfg.DagangBotModel)

	if draft != nil {
		openAIKey = resolveSecretInput(draft.OpenAIAPIKey, cfg.OpenAIAPIKey)
		if m := strings.TrimSpace(draft.OpenAIModel); m != "" {
			openAIModel = m
		}
		claudeKey = resolveSecretInput(draft.ClaudeAPIKey, cfg.ClaudeAPIKey)
		if m := strings.TrimSpace(draft.ClaudeModel); m != "" {
			claudeModel = m
		}
		deepSeekKey = resolveSecretInput(draft.DeepSeekAPIKey, cfg.DeepSeekAPIKey)
		if m := strings.TrimSpace(draft.DeepSeekModel); m != "" {
			deepSeekModel = m
		}
		dbotKey = resolveSecretInput(draft.DagangBotAPIKey, cfg.DagangBotAPIKey)
		if u := strings.TrimSpace(draft.DagangBotEndpointURL); u != "" {
			dbotURL = u
		}
		if m := strings.TrimSpace(draft.DagangBotModel); m != "" {
			dbotModel = m
		}
	}

	if task == "generate_image" && (provider == "claude" || provider == "deepseek") {
		if openAIKey != "" {
			provider = "openai"
		} else if dbotKey != "" {
			provider = "dagangbot"
		}
	}

	switch provider {
	case "openai":
		if openAIModel == "" {
			openAIModel = "gpt-4o-mini"
		}
		if openAIKey == "" && dbotKey != "" {
			openAIKey = dbotKey
		}
		return "openai", openAIKey, "https://api.openai.com/v1", openAIModel
	case "claude":
		if claudeModel == "" {
			claudeModel = "claude-3-5-sonnet-latest"
		}
		return "claude", claudeKey, "https://api.anthropic.com/v1/messages", claudeModel
	case "deepseek":
		if deepSeekModel == "" {
			deepSeekModel = "deepseek-chat"
		}
		return "deepseek", deepSeekKey, "https://api.deepseek.com/v1", deepSeekModel
	default:
		if dbotURL == "" {
			dbotURL = defaultDagangBotAIURL
		}
		if dbotModel == "" {
			dbotModel = "gpt-4o-mini"
		}
		return "dagangbot", dbotKey, dbotURL, dbotModel
	}
}

func newProviderChatRequest(
	ctx context.Context,
	provider, targetURL, apiKey, modelName, sysPrompt, prompt string,
	maxTokens int,
) (*http.Request, error) {
	var payload interface{}
	if provider == "claude" {
		mt := maxTokens
		if mt <= 0 {
			mt = 4096
		}
		payload = map[string]interface{}{
			"model":      modelName,
			"max_tokens": mt,
			"system":     sysPrompt,
			"messages": []map[string]string{
				{"role": "user", "content": prompt},
			},
		}
	} else {
		body := map[string]interface{}{
			"model": modelName,
			"messages": []map[string]string{
				{"role": "system", "content": sysPrompt},
				{"role": "user", "content": prompt},
			},
			"temperature": 0.4,
		}
		if maxTokens > 0 {
			body["max_tokens"] = maxTokens
		}
		payload = body
	}
	b, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, targetURL, bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if provider == "claude" {
		req.Header.Set("x-api-key", apiKey)
		req.Header.Set("anthropic-version", "2023-06-01")
	} else {
		req.Header.Set("Authorization", "Bearer "+apiKey)
		req.Header.Set("X-API-Key", apiKey)
	}
	return req, nil
}

func (h *APIHandler) fetchDagangBotBalance(ctx context.Context, client *http.Client, allInOneKey string) string {
	if strings.TrimSpace(allInOneKey) == "" {
		return ""
	}
	balURL := "https://dagangbot.co.id/api/v1/all-in-one/billing/balance"
	if _, err := validatePublicHTTPURL(ctx, balURL); err != nil && h.dagangBotHTTPClient == nil {
		return ""
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, balURL, nil)
	if err != nil {
		return ""
	}
	req.Header.Set("X-API-Key", allInOneKey)
	resp, err := client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return ""
	}
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	var parsed map[string]interface{}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return ""
	}
	dataMap, _ := parsed["data"].(map[string]interface{})
	if dataMap == nil {
		dataMap = parsed
	}
	for _, k := range []string{"balance", "paid_balance", "token_balance", "remaining"} {
		if val, ok := dataMap[k]; ok && val != nil {
			s := strings.TrimSpace(fmt.Sprintf("%v", val))
			if s != "" && s != "<nil>" {
				return s
			}
		}
	}
	return ""
}

// AdminExecuteDagangBotAI proxies text/image generation tasks to the active AI provider (DagangBot, OpenAI, Claude, or DeepSeek).
func (h *APIHandler) AdminExecuteDagangBotAI(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	var body struct {
		Task         string `json:"task"`
		Prompt       string `json:"prompt"`
		SystemPrompt string `json:"systemPrompt"`
		Model        string `json:"model"`
		Size         string `json:"size"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format request AI tidak valid"})
		return
	}
	prompt := strings.TrimSpace(body.Prompt)
	if prompt == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Prompt tidak boleh kosong"})
		return
	}
	task := strings.TrimSpace(body.Task)
	if task == "" {
		task = "general"
	}

	cfg, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	provider, apiKey, endpointRaw, modelName := resolveActiveAIProviderRuntime(cfg, nil, task)
	if strings.TrimSpace(body.Model) != "" {
		modelName = strings.TrimSpace(body.Model)
	}
	if apiKey == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": fmt.Sprintf("API Key untuk provider %s belum diisi di tab Pengaturan.", provider),
		})
		return
	}
	lowerURL := strings.ToLower(endpointRaw)
	if !strings.HasPrefix(lowerURL, "https://") && !strings.HasPrefix(lowerURL, "http://") {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "URL Endpoint API harus diawali https:// atau http://",
		})
		return
	}

	targetURL := endpointRaw
	if provider != "claude" {
		targetURL = resolveDagangBotEndpoint(endpointRaw, task)
	}
	client, clientErr := h.getSafeDagangBotHTTPClient(r.Context(), targetURL)
	if clientErr != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": clientErr.Error()})
		return
	}

	var req *http.Request
	if task == "generate_image" {
		if provider == "claude" || provider == "deepseek" {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{
				"error": "Provider aktif tidak mendukung generate gambar. Isi OpenAI atau DagangBot API Key di Pengaturan.",
			})
			return
		}
		size := strings.TrimSpace(body.Size)
		if size == "" {
			size = "1792x1024"
		}
		imgPayload := map[string]interface{}{
			"prompt":          prompt,
			"n":               1,
			"size":            size,
			"response_format": "url",
		}
		if imgModel := strings.TrimSpace(cfg.ImageModel); imgModel != "" && imgModel != "dagangbot" && imgModel != "manual" {
			imgPayload["model"] = imgModel
		}
		payloadBytes, _ := json.Marshal(imgPayload)
		req, err = http.NewRequestWithContext(r.Context(), http.MethodPost, targetURL, bytes.NewReader(payloadBytes))
		if err == nil {
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Authorization", "Bearer "+apiKey)
			req.Header.Set("X-API-Key", apiKey)
		}
	} else {
		sysPrompt := strings.TrimSpace(body.SystemPrompt)
		if sysPrompt == "" {
			sysPrompt = "Kamu adalah asisten SEO & Content Marketing profesional berbahasa Indonesia."
		}
		req, err = newProviderChatRequest(r.Context(), provider, targetURL, apiKey, modelName, sysPrompt, prompt, 0)
	}
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL endpoint AI tidak valid"})
		return
	}

	resp, err := client.Do(req)
	if err != nil {
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "ai_execute",
			StatusCode: http.StatusBadGateway,
			Success:    false,
			Message:    fmt.Sprintf("Gagal menghubungi %s (%s): %v", provider, task, err),
		})
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": fmt.Sprintf("Gagal menghubungi endpoint AI: %v", err)})
		return
	}
	defer resp.Body.Close()

	respBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errMsg := extractDagangBotUpstreamError(respBytes, resp.StatusCode)
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "ai_execute",
			StatusCode: resp.StatusCode,
			Success:    false,
			Message:    fmt.Sprintf("%s gagal (%s): %s", provider, task, errMsg),
		})
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": errMsg})
		return
	}

	if balAfter := strings.TrimSpace(resp.Header.Get("X-DagangBot-Balance-After")); balAfter != "" {
		cfg.DagangBotBalance = balAfter
		_, _ = h.store.UpdateDagangBotConfig(*cfg)
	}

	content, imageURL := extractAIContentFromResponse(respBytes, task)
	if content == "" && imageURL == "" {
		h.writeJSON(w, http.StatusBadGateway, map[string]string{
			"error": "Respons dari endpoint AI tidak berisi teks atau URL gambar yang dikenali.",
		})
		return
	}

	_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
		ID:         newDagangBotLogID(),
		Source:     "ai_execute",
		StatusCode: http.StatusOK,
		Success:    true,
		Message:    fmt.Sprintf("Eksekusi AI %s (%s/%s) berhasil dijalankan oleh %s.", provider, modelName, task, admin.Name),
	})

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"task":         task,
			"provider":     provider,
			"model":        modelName,
			"balanceAfter": cfg.DagangBotBalance,
			"content":      content,
			"imageUrl":     imageURL,
		},
	})
}

// AdminTestDagangBotConnection validates the selected provider's API key, endpoint URL, and model.
func (h *APIHandler) AdminTestDagangBotConnection(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	var body dagangBotDraftCredentials
	_ = json.NewDecoder(r.Body).Decode(&body)

	cfg, err := h.store.GetDagangBotConfig()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	provider, apiKey, endpointRaw, modelName := resolveActiveAIProviderRuntime(cfg, &body, "analyze_site")
	if apiKey == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": fmt.Sprintf("Isi API Key untuk provider %s terlebih dahulu untuk mengetes koneksi.", provider),
		})
		return
	}
	lowerURL := strings.ToLower(endpointRaw)
	if !strings.HasPrefix(lowerURL, "https://") && !strings.HasPrefix(lowerURL, "http://") {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "URL Endpoint AI harus diawali https:// atau http://",
		})
		return
	}

	allInOneKey := resolveSecretInput(body.DagangBotAllInOneKey, cfg.DagangBotAllInOneKey)
	if allInOneKey == "" && strings.HasPrefix(apiKey, "dgb_all_") {
		allInOneKey = apiKey
	}

	started := time.Now()

	// Claude uses /v1/messages natively rather than OpenAI /models
	if provider == "claude" {
		client, clientErr := h.getSafeDagangBotHTTPClient(r.Context(), endpointRaw)
		if clientErr != nil {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": clientErr.Error()})
			return
		}
		cReq, reqErr := newProviderChatRequest(r.Context(), "claude", endpointRaw, apiKey, modelName, "Balas singkat OK.", "Halo", 8)
		if reqErr != nil {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL Endpoint Claude tidak valid"})
			return
		}
		cResp, cErr := client.Do(cReq)
		if cErr != nil {
			h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": fmt.Sprintf("Tidak dapat menghubungi Claude API: %v", cErr)})
			return
		}
		cBytes, _ := io.ReadAll(io.LimitReader(cResp.Body, 2<<20))
		cResp.Body.Close()
		latencyMs := time.Since(started).Milliseconds()
		if cResp.StatusCode < 200 || cResp.StatusCode >= 300 {
			errMsg := extractDagangBotUpstreamError(cBytes, cResp.StatusCode)
			_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
				ID:         newDagangBotLogID(),
				Source:     "connection_test",
				StatusCode: cResp.StatusCode,
				Success:    false,
				Message:    fmt.Sprintf("Test koneksi Claude ditolak: %s", errMsg),
			})
			h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": errMsg})
			return
		}
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "connection_test",
			StatusCode: cResp.StatusCode,
			Success:    true,
			Message:    fmt.Sprintf("Test koneksi Claude (%s) berhasil oleh %s.", modelName, admin.Name),
		})
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"data": map[string]interface{}{
				"ok":        true,
				"provider":  provider,
				"method":    "chat",
				"endpoint":  endpointRaw,
				"latencyMs": latencyMs,
				"models":    []string{modelName},
				"message":   fmt.Sprintf("Koneksi Claude berhasil! Model \"%s\" merespons (%d ms).", modelName, latencyMs),
			},
		})
		return
	}

	modelsURL := resolveDagangBotModelsURL(endpointRaw)
	client, clientErr := h.getSafeDagangBotHTTPClient(r.Context(), modelsURL)
	if clientErr != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": clientErr.Error()})
		return
	}

	mReq, reqErr := http.NewRequestWithContext(r.Context(), http.MethodGet, modelsURL, nil)
	if reqErr != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL Endpoint AI tidak valid"})
		return
	}
	mReq.Header.Set("Authorization", "Bearer "+apiKey)
	mReq.Header.Set("X-API-Key", apiKey)

	mResp, mErr := client.Do(mReq)
	if mErr != nil {
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "connection_test",
			StatusCode: http.StatusBadGateway,
			Success:    false,
			Message:    fmt.Sprintf("Test koneksi %s gagal (%s): %v", provider, modelsURL, mErr),
		})
		h.writeJSON(w, http.StatusBadGateway, map[string]string{
			"error": fmt.Sprintf("Tidak dapat menghubungi endpoint: %v", mErr),
		})
		return
	}
	mBytes, _ := io.ReadAll(io.LimitReader(mResp.Body, 2<<20))
	mResp.Body.Close()
	latencyMs := time.Since(started).Milliseconds()

	balance := ""
	if provider == "dagangbot" {
		if b := strings.TrimSpace(mResp.Header.Get("X-DagangBot-Balance-After")); b != "" {
			balance = b
		} else if allInOneKey != "" {
			balance = h.fetchDagangBotBalance(r.Context(), client, allInOneKey)
		}
		if balance != "" {
			cfg.DagangBotBalance = balance
			_, _ = h.store.UpdateDagangBotConfig(*cfg)
		}
	}

	if mResp.StatusCode >= 200 && mResp.StatusCode < 300 {
		models := extractModelsFromResponse(mBytes)
		msg := fmt.Sprintf("Koneksi %s berhasil! Terhubung ke %s (%d ms).", provider, modelsURL, latencyMs)
		if len(models) > 0 {
			msg = fmt.Sprintf("Koneksi %s berhasil! Ditemukan %d model aktif (%d ms).", provider, len(models), latencyMs)
		}
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "connection_test",
			StatusCode: mResp.StatusCode,
			Success:    true,
			Message:    fmt.Sprintf("Test koneksi %s berhasil oleh %s (%d model).", provider, admin.Name, len(models)),
		})
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"data": map[string]interface{}{
				"ok":        true,
				"provider":  provider,
				"method":    "models",
				"endpoint":  modelsURL,
				"latencyMs": latencyMs,
				"models":    models,
				"balance":   balance,
				"message":   msg,
			},
		})
		return
	}

	if mResp.StatusCode != http.StatusNotFound && mResp.StatusCode != http.StatusMethodNotAllowed {
		errMsg := extractDagangBotUpstreamError(mBytes, mResp.StatusCode)
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "connection_test",
			StatusCode: mResp.StatusCode,
			Success:    false,
			Message:    fmt.Sprintf("Test koneksi %s ditolak: %s", provider, errMsg),
		})
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": errMsg})
		return
	}

	chatURL := resolveDagangBotEndpoint(endpointRaw, "analyze_site")
	cReq, _ := newProviderChatRequest(r.Context(), provider, chatURL, apiKey, modelName, "Balas singkat OK.", "Balas OK", 5)
	cResp, cErr := client.Do(cReq)
	if cErr != nil {
		h.writeJSON(w, http.StatusBadGateway, map[string]string{
			"error": fmt.Sprintf("Tidak dapat menghubungi endpoint chat: %v", cErr),
		})
		return
	}
	cBytes, _ := io.ReadAll(io.LimitReader(cResp.Body, 2<<20))
	cResp.Body.Close()
	latencyMs = time.Since(started).Milliseconds()

	if cResp.StatusCode < 200 || cResp.StatusCode >= 300 {
		errMsg := extractDagangBotUpstreamError(cBytes, cResp.StatusCode)
		_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
			ID:         newDagangBotLogID(),
			Source:     "connection_test",
			StatusCode: cResp.StatusCode,
			Success:    false,
			Message:    fmt.Sprintf("Test koneksi chat %s gagal: %s", provider, errMsg),
		})
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": errMsg})
		return
	}

	if balAfter := strings.TrimSpace(cResp.Header.Get("X-DagangBot-Balance-After")); balAfter != "" {
		balance = balAfter
		cfg.DagangBotBalance = balAfter
		_, _ = h.store.UpdateDagangBotConfig(*cfg)
	}

	_ = h.store.AppendDagangBotLog(model.DagangBotRequestLog{
		ID:         newDagangBotLogID(),
		Source:     "connection_test",
		StatusCode: cResp.StatusCode,
		Success:    true,
		Message:    fmt.Sprintf("Test koneksi chat %s (model: %s) berhasil oleh %s.", provider, modelName, admin.Name),
	})
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"ok":        true,
			"provider":  provider,
			"method":    "chat",
			"endpoint":  chatURL,
			"latencyMs": latencyMs,
			"models":    []string{modelName},
			"balance":   balance,
			"message":   fmt.Sprintf("Koneksi %s berhasil! Model \"%s\" merespons (%d ms).", provider, modelName, latencyMs),
		},
	})
}
