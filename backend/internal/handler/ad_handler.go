package handler

import (
	"context"
	"encoding/json"
	"errors"
	"html"
	"io"
	"math/rand"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"time"

	"blog-backend/internal/model"
	"blog-backend/internal/store"
)

func isAdWithinScheduleAndQuota(ad model.AdBanner, now time.Time) bool {
	if !ad.IsActive {
		return false
	}
	if ad.StartDate != nil && now.Before(*ad.StartDate) {
		return false
	}
	if ad.EndDate != nil && now.After(*ad.EndDate) {
		return false
	}
	if ad.MaxImpressions > 0 && ad.Impressions >= ad.MaxImpressions {
		return false
	}
	return true
}

func expandSponsorAreaPlacements(spPlace string) []string {
	switch strings.ToLower(strings.TrimSpace(spPlace)) {
	case "article_all":
		return []string{
			"in-article", "sidebar",
			"article_top", "article_middle", "article_bottom",
			"article_sidebar_top", "article_sidebar_middle", "article_sidebar_bottom",
		}
	case "landing_all":
		return []string{"landing_top_leaderboard", "landing_below_hero", "landing_below_categories", "landing_between_grid", "landing_after_categories"}
	case "popup_all":
		return []string{"landing_popup", "bottom_sticky", "desktop_floating_corner"}
	case "", "all", "both":
		return []string{
			"landing_top_leaderboard", "landing_below_hero", "landing_below_categories", "landing_between_grid", "landing_after_categories",
			"in-article", "sidebar",
			"article_top", "article_bottom",
			"article_sidebar_top", "article_sidebar_bottom",
			"landing_popup", "bottom_sticky", "desktop_floating_corner",
		}
	case "in-article":
		return []string{"in-article"}
	case "sidebar":
		return []string{"sidebar"}
	default:
		return []string{strings.ToLower(strings.TrimSpace(spPlace))}
	}
}

func matchesServePlacement(placements []string, target string) (string, bool) {
	t := strings.ToLower(strings.TrimSpace(target))
	if t == "" {
		if len(placements) > 0 {
			return placements[0], true
		}
		return "", false
	}
	if t == "in-article" {
		for _, p := range placements {
			if p == "in-article" || p == "article_middle" {
				return p, true
			}
		}
		return "", false
	}
	if t == "sidebar" {
		for _, p := range placements {
			if p == "sidebar" || p == "article_sidebar_top" || p == "article_sidebar_middle" || p == "article_sidebar_bottom" {
				return p, true
			}
		}
		return "", false
	}
	for _, p := range placements {
		if strings.EqualFold(p, t) {
			return p, true
		}
	}
	return "", false
}

func matchesServeTarget(ad model.AdBanner, category, slug string) bool {
	if len(ad.TargetArticleSlugs) > 0 {
		matched := false
		for _, s := range ad.TargetArticleSlugs {
			if slug != "" && strings.EqualFold(strings.TrimSpace(s), slug) {
				matched = true
				break
			}
		}
		if !matched {
			return false
		}
	}
	if ad.TargetCategory != "" {
		if category == "" || !strings.EqualFold(ad.TargetCategory, category) {
			return false
		}
	}
	return true
}

func selectAdByRotationMode(candidates []model.AdBanner, mode string, preferredCategories ...string) *model.AdBanner {
	if len(candidates) == 0 {
		return nil
	}
	if len(candidates) == 1 {
		cp := candidates[0]
		return &cp
	}

	switch store.NormalizeAdRotationMode(mode) {
	case "random":
		cp := candidates[rand.Intn(len(candidates))]
		return &cp

	case "smart_interest":
		prefMap := make(map[string]int)
		for idx, cat := range preferredCategories {
			clean := strings.ToLower(strings.TrimSpace(cat))
			if clean != "" {
				if _, exists := prefMap[clean]; !exists {
					// Top interest gets highest boost (4x, then 3x, then 2x)
					boost := 4 - idx
					if boost < 2 {
						boost = 2
					}
					prefMap[clean] = boost
				}
			}
		}
		totalWeight := 0
		weights := make([]int, len(candidates))
		for i, ad := range candidates {
			w := ad.Weight
			if w < 1 {
				w = 1
			}
			target := strings.ToLower(strings.TrimSpace(ad.TargetCategory))
			if target != "" {
				if boost, ok := prefMap[target]; ok {
					w = w * boost
				} else {
					// Non-matching category still keeps minimum fallback weight (1)
					w = 1
				}
			}
			weights[i] = w
			totalWeight += w
		}
		if totalWeight <= 0 {
			cp := candidates[rand.Intn(len(candidates))]
			return &cp
		}
		r := rand.Intn(totalWeight) + 1
		acc := 0
		for i, ad := range candidates {
			acc += weights[i]
			if r <= acc {
				cp := ad
				return &cp
			}
		}
		cp := candidates[0]
		return &cp

	case "capped":
		capped := make([]model.AdBanner, 0, len(candidates))
		for _, ad := range candidates {
			if ad.MaxImpressions > 0 && ad.Impressions < ad.MaxImpressions {
				capped = append(capped, ad)
			}
		}
		pool := capped
		if len(pool) == 0 {
			// Fallback to random among unlimited active candidates when no bounded-quota ad exists
			cp := candidates[rand.Intn(len(candidates))]
			return &cp
		}
		rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
		sort.SliceStable(pool, func(i, j int) bool {
			ratioI := float64(pool[i].Impressions) / float64(pool[i].MaxImpressions)
			ratioJ := float64(pool[j].Impressions) / float64(pool[j].MaxImpressions)
			return ratioI < ratioJ
		})
		cp := pool[0]
		return &cp

	default: // "weighted"
		totalWeight := 0
		for _, ad := range candidates {
			w := ad.Weight
			if w < 1 {
				w = 1
			}
			totalWeight += w
		}
		if totalWeight <= 0 {
			cp := candidates[rand.Intn(len(candidates))]
			return &cp
		}
		r := rand.Intn(totalWeight) + 1
		acc := 0
		for _, ad := range candidates {
			w := ad.Weight
			if w < 1 {
				w = 1
			}
			acc += w
			if r <= acc {
				cp := ad
				return &cp
			}
		}
		cp := candidates[0]
		return &cp
	}
}

func sponsorAdToBanner(sp model.SponsorAd, placements []string) model.AdBanner {
	wVal := sp.Weight
	if wVal < 1 {
		wVal = 1
	}
	freq := "always"
	isPopup := false
	isCorner := false
	for _, p := range placements {
		if p == "landing_popup" {
			freq = "once_per_session"
			isPopup = true
		} else if p == "desktop_floating_corner" {
			isCorner = true
		}
	}
	desktopWidth := "100%"
	if isPopup {
		desktopWidth = "920px"
	} else if isCorner {
		desktopWidth = "340px"
	}
	return model.AdBanner{
		ID:                sp.ID,
		SponsorName:       sp.SponsorName,
		Title:             sp.Title,
		Description:       sp.Description,
		ImageURL:          sp.ImageURL,
		TargetURL:         sp.TargetURL,
		OpenNewTab:        true,
		CtaText:           "Kunjungi Mitra",
		Placements:        placements,
		DesktopWidth:      desktopWidth,
		DesktopHeight:     "auto",
		UseCustomPosition: isCorner,
		CanvasX:           50,
		CanvasY:           50,
		PopupBackdrop:     isPopup,
		Alignment:         "center",
		ObjectFit:         "cover",
		Frequency:         freq,
		Priority:          wVal * 20,
		Weight:            wVal,
		MaxImpressions:    sp.MaxImpressions,
		IsActive:          true,
		Impressions:       sp.Impressions,
		Clicks:            sp.Clicks,
		StartDate:         &sp.StartDate,
		EndDate:           sp.EndDate,
		CreatedAt:         sp.CreatedAt,
	}
}

func redactAdForPublic(ad model.AdBanner) model.AdBanner {
	ad.Impressions = 0
	ad.Clicks = 0
	ad.Closes = 0
	ad.MaxImpressions = 0
	ad.PlacementStats = nil
	return ad
}

func (h *APIHandler) collectActivePublicAds() ([]model.AdBanner, string, error) {
	ads, err := h.store.ListAds(true)
	if err != nil {
		return nil, "", err
	}
	now := time.Now()
	eligible := make([]model.AdBanner, 0, len(ads))
	for _, ad := range ads {
		if isAdWithinScheduleAndQuota(ad, now) {
			eligible = append(eligible, redactAdForPublic(ad))
		}
	}
	if sponsorAds, spErr := h.store.ListSponsorAds(true); spErr == nil {
		for _, sp := range sponsorAds {
			targetPlacements := expandSponsorAreaPlacements(sp.Placement)
			banner := sponsorAdToBanner(sp, targetPlacements)
			if !isAdWithinScheduleAndQuota(banner, now) {
				continue
			}
			eligible = append(eligible, redactAdForPublic(banner))
		}
	}
	mode, _ := h.store.GetAdRotationMode()
	return eligible, mode, nil
}

func (h *APIHandler) ListActiveAds(w http.ResponseWriter, r *http.Request) {
	eligible, mode, err := h.collectActivePublicAds()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":      true,
		"rotationMode": mode,
		"data":         eligible,
	})
}

func (h *APIHandler) ServeAd(w http.ResponseWriter, r *http.Request) {
	placement := strings.TrimSpace(r.URL.Query().Get("placement"))
	if placement == "" {
		placement = "in-article"
	}
	category := strings.TrimSpace(r.URL.Query().Get("category"))
	slug := strings.TrimSpace(r.URL.Query().Get("slug"))
	excludeID := strings.TrimSpace(r.URL.Query().Get("excludeId"))
	inlineOnly := r.URL.Query().Get("inline") == "1" || r.URL.Query().Get("inline") == "true"
	skipTrack := r.URL.Query().Get("track") == "0" || r.URL.Query().Get("track") == "false"

	ads, err := h.store.ListAds(true)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	mode, _ := h.store.GetAdRotationMode()
	mode = store.NormalizeAdRotationMode(mode)

	// Gather user's preferred categories from query param + persisted profile/visitor interests + current category
	preferredCategories := make([]string, 0, 6)
	if qInt := strings.TrimSpace(r.URL.Query().Get("interestCategories")); qInt != "" {
		for _, part := range strings.Split(qInt, ",") {
			if p := strings.TrimSpace(part); p != "" {
				preferredCategories = append(preferredCategories, p)
			}
		}
	}
	if actorKey := h.resolveInterestActorKey(r); actorKey != "" {
		if dbTop, err := h.store.GetTopCategoryInterests(actorKey, 3); err == nil {
			preferredCategories = append(preferredCategories, dbTop...)
		}
	}
	if category != "" {
		preferredCategories = append(preferredCategories, category)
	}

	now := time.Now()
	candidates := make([]model.AdBanner, 0)
	resolvedPlacements := make(map[string]string)

	for _, ad := range ads {
		if !isAdWithinScheduleAndQuota(ad, now) {
			continue
		}
		if inlineOnly && ad.UseCustomPosition {
			continue
		}
		resolvedP, ok := matchesServePlacement(ad.Placements, placement)
		if !ok {
			continue
		}
		if mode != "smart_interest" && !matchesServeTarget(ad, category, slug) {
			continue
		}
		if mode == "smart_interest" && len(ad.TargetArticleSlugs) > 0 && !matchesServeTarget(ad, category, slug) {
			continue
		}
		candidates = append(candidates, ad)
		resolvedPlacements[ad.ID] = resolvedP
	}

	// Gabungkan iklan sponsor berbayar aktif (`ads` table) ke dalam engine rotasi yang sama
	if sponsorAds, spErr := h.store.ListSponsorAds(true); spErr == nil {
		for _, sp := range sponsorAds {
			expanded := expandSponsorAreaPlacements(sp.Placement)
			resolvedP, matched := matchesServePlacement(expanded, placement)
			if !matched {
				continue
			}
			banner := sponsorAdToBanner(sp, []string{resolvedP})
			if !isAdWithinScheduleAndQuota(banner, now) {
				continue
			}
			if inlineOnly && banner.UseCustomPosition {
				continue
			}
			candidates = append(candidates, banner)
			resolvedPlacements[sp.ID] = resolvedP
		}
	}

	if excludeID != "" {
		excluded := make(map[string]bool)
		for _, part := range strings.Split(excludeID, ",") {
			if trimmed := strings.TrimSpace(part); trimmed != "" {
				excluded[trimmed] = true
			}
		}
		if len(excluded) > 0 {
			filtered := make([]model.AdBanner, 0, len(candidates))
			for _, c := range candidates {
				if !excluded[c.ID] {
					filtered = append(filtered, c)
				}
			}
			candidates = filtered
		}
	}

	selected := selectAdByRotationMode(candidates, mode, preferredCategories...)
	if selected == nil {
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success":   true,
			"mode":      mode,
			"placement": placement,
			"data":      nil,
		})
		return
	}

	if !skipTrack {
		pKey := resolvedPlacements[selected.ID]
		go func(adID, pl, artSlug string) {
			if strings.HasPrefix(adID, "spad-") {
				_ = h.store.IncrementSponsorAdImpression(adID)
				return
			}
			_, _ = h.store.TrackAdEvent(adID, "impression", pl, artSlug, "")
		}(selected.ID, pKey, slug)
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"mode":      mode,
		"placement": placement,
		"data":      redactAdForPublic(*selected),
	})
}

func (h *APIHandler) resolveInterestActorKey(r *http.Request) string {
	if u, _, _ := h.extractUser(r); u != nil && u.ID != "" {
		return "user:" + u.ID
	}
	if vid := strings.TrimSpace(r.Header.Get("X-Visitor-Id")); vid != "" {
		return "visitor:" + vid
	}
	if ip := strings.TrimSpace(extractClientIP(r)); ip != "" {
		return "ip:" + ip
	}
	return ""
}

func (h *APIHandler) TrackCategoryInterest(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Category string `json:"category"`
		Weight   int    `json:"weight"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload minat kategori tidak valid"})
		return
	}
	cat := strings.TrimSpace(req.Category)
	if cat == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "category wajib diisi"})
		return
	}
	actorKey := h.resolveInterestActorKey(r)
	if actorKey != "" {
		_ = h.store.RecordCategoryInterest(actorKey, cat, req.Weight)
	}
	top, _ := h.store.GetTopCategoryInterests(actorKey, 5)
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":       true,
		"topCategories": top,
	})
}

func (h *APIHandler) GetMyCategoryInterests(w http.ResponseWriter, r *http.Request) {
	actorKey := h.resolveInterestActorKey(r)
	top, _ := h.store.GetTopCategoryInterests(actorKey, 5)
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"topCategories": top,
	})
}

func (h *APIHandler) ClickAd(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID iklan wajib diisi"})
		return
	}
	var req model.AdTrackRequest
	_ = json.NewDecoder(r.Body).Decode(&req)

	if strings.HasPrefix(id, "spad-") {
		updated, err := h.store.IncrementSponsorAdClick(id)
		if err != nil {
			status := http.StatusInternalServerError
			if strings.Contains(strings.ToLower(err.Error()), "tidak ditemukan") {
				status = http.StatusNotFound
			}
			h.writeJSON(w, status, map[string]string{"error": err.Error()})
			return
		}
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success":   true,
			"targetUrl": updated.TargetURL,
			"data": map[string]interface{}{
				"id":          updated.ID,
				"targetUrl":   updated.TargetURL,
				"impressions": updated.Impressions,
				"clicks":      updated.Clicks,
			},
		})
		return
	}

	updated, err := h.store.TrackAdEvent(id, "click", req.Placement, req.ArticleSlug, req.PagePath)
	if err != nil {
		status := http.StatusInternalServerError
		if strings.Contains(strings.ToLower(err.Error()), "tidak ditemukan") {
			status = http.StatusNotFound
		}
		h.writeJSON(w, status, map[string]string{"error": err.Error()})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"targetUrl": updated.TargetURL,
		"data": map[string]interface{}{
			"id":          updated.ID,
			"targetUrl":   updated.TargetURL,
			"impressions": updated.Impressions,
			"clicks":      updated.Clicks,
		},
	})
}

func (h *APIHandler) TrackAdEvent(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if strings.TrimSpace(id) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID iklan wajib diisi"})
		return
	}

	var req model.AdTrackRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format tracking tidak valid"})
		return
	}

	if strings.HasPrefix(id, "spad-") {
		if req.EventType == "impression" {
			_ = h.store.IncrementSponsorAdImpression(id)
		} else if req.EventType == "click" {
			if updated, err := h.store.IncrementSponsorAdClick(id); err == nil {
				h.writeJSON(w, http.StatusOK, map[string]interface{}{
					"success": true,
					"data": map[string]interface{}{
						"id":          updated.ID,
						"impressions": updated.Impressions,
						"clicks":      updated.Clicks,
						"closes":      0,
					},
				})
				return
			}
		}
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"data": map[string]interface{}{
				"id": id,
			},
		})
		return
	}

	updated, err := h.store.TrackAdEvent(id, req.EventType, req.Placement, req.ArticleSlug, req.PagePath)
	if err != nil {
		status := http.StatusInternalServerError
		lowerErr := strings.ToLower(err.Error())
		if strings.Contains(lowerErr, "tidak ditemukan") || strings.Contains(lowerErr, "tidak valid") {
			status = http.StatusNotFound
		}
		h.writeJSON(w, status, map[string]string{"error": err.Error()})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"id":          updated.ID,
			"impressions": updated.Impressions,
			"clicks":      updated.Clicks,
			"closes":      updated.Closes,
		},
	})
}

func (h *APIHandler) AdminListAds(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	ads, err := h.store.ListAds(false)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	sponsorAds, _ := h.store.ListSponsorAds(false)
	mode, _ := h.store.GetAdRotationMode()
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":      true,
		"rotationMode": mode,
		"data":         ads,
		"sponsorAds":   sponsorAds,
	})
}

func (h *APIHandler) AdminGetAdSettings(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	mode, err := h.store.GetAdRotationMode()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":      true,
		"rotationMode": mode,
		"data": model.AdRotationSettings{
			RotationMode: mode,
		},
	})
}

func (h *APIHandler) AdminUpdateAdSettings(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	var req model.AdRotationSettings
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format pengaturan rotasi iklan tidak valid"})
		return
	}
	updated, err := h.store.UpdateAdRotationMode(req.RotationMode)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":      true,
		"rotationMode": updated,
		"data": model.AdRotationSettings{
			RotationMode: updated,
		},
	})
}

func (h *APIHandler) validateAndSanitizeAdBanner(w http.ResponseWriter, payload *model.AdBanner, requireImage bool) bool {
	if strings.TrimSpace(payload.Title) == "" || strings.TrimSpace(payload.TargetURL) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Judul dan Link Tujuan wajib diisi"})
		return false
	}
	cleanTarget, ok := sanitizePublicLinkURL(payload.TargetURL)
	if !ok || cleanTarget == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Link Tujuan harus menggunakan URL http:// atau https:// yang valid"})
		return false
	}
	payload.TargetURL = cleanTarget

	if requireImage && strings.TrimSpace(payload.ImageURL) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Gambar banner iklan wajib diisi"})
		return false
	}
	cleanImg, ok := sanitizeImageAssetURL(payload.ImageURL)
	if !ok || (requireImage && cleanImg == "") {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL gambar banner iklan tidak valid"})
		return false
	}
	payload.ImageURL = cleanImg

	cleanMob, ok := sanitizeImageAssetURL(payload.MobileImageURL)
	if !ok {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL gambar mobile iklan tidak valid"})
		return false
	}
	payload.MobileImageURL = cleanMob
	return true
}

func (h *APIHandler) AdminCreateAd(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	var payload model.AdBanner
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data iklan tidak valid"})
		return
	}
	if !h.validateAndSanitizeAdBanner(w, &payload, true) {
		return
	}
	created, err := h.store.CreateAd(payload)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    created,
	})
}

func (h *APIHandler) AdminUpdateAd(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	var payload model.AdBanner
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data iklan tidak valid"})
		return
	}
	if !h.validateAndSanitizeAdBanner(w, &payload, false) {
		return
	}
	updated, err := h.store.UpdateAd(id, payload)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminDeleteAd(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	if err := h.store.DeleteAd(id); err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) AdminResetAdStats(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	updated, err := h.store.ResetAdStats(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) GetHeroSettings(w http.ResponseWriter, r *http.Request) {
	settings, err := h.store.GetHeroSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    settings,
	})
}

func (h *APIHandler) AdminUpdateHeroSettings(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !h.hasPermission(user.Role, "articles:manage") && !h.hasPermission(user.Role, "ads:manage") {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Role Anda tidak memiliki izin mengubah pengaturan banner"})
		return
	}
	var payload model.HeroBannerSettings
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format pengaturan banner tidak valid"})
		return
	}
	updated, err := h.store.UpdateHeroSettings(payload)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) GetPaywallSettings(w http.ResponseWriter, r *http.Request) {
	settings, err := h.store.GetPaywallSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	vidFolderEnabled := settings.VideoFolderEnabled == nil || *settings.VideoFolderEnabled
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":            true,
		"enabled":            settings.Enabled,
		"freeLimit":          settings.FreeLimit,
		"videoFolderEnabled": vidFolderEnabled,
		"videoMaxSizeMB":     settings.VideoMaxSizeMB,
		"data":               settings,
	})
}

func (h *APIHandler) AdminUpdatePaywallSettings(w http.ResponseWriter, r *http.Request) {
	user, ok := h.requirePermission(w, r, "settings:manage")
	if !ok || user == nil {
		return
	}
	var payload model.PaywallSettings
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format pengaturan tidak valid"})
		return
	}
	updated, err := h.store.UpdatePaywallSettings(payload)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	vidFolderEnabled := updated.VideoFolderEnabled == nil || *updated.VideoFolderEnabled
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":            true,
		"enabled":            updated.Enabled,
		"freeLimit":          updated.FreeLimit,
		"videoFolderEnabled": vidFolderEnabled,
		"videoMaxSizeMB":     updated.VideoMaxSizeMB,
		"data":               updated,
	})
}

var (
	metaTagRegex   = regexp.MustCompile(`(?is)<meta\b[^>]*>`)
	metaAttrRegex  = regexp.MustCompile(`(?is)([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>` + "`" + `]+))`)
	titleTagRegex  = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
)

func isSafePublicIP(ip net.IP) bool {
	if ip == nil {
		return false
	}
	return !ip.IsLoopback() &&
		!ip.IsPrivate() &&
		!ip.IsLinkLocalUnicast() &&
		!ip.IsLinkLocalMulticast() &&
		!ip.IsMulticast() &&
		!ip.IsUnspecified()
}

func validatePublicHTTPURL(ctx context.Context, rawURL string) (*url.URL, error) {
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return nil, errors.New("Format URL tidak valid")
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return nil, errors.New("URL harus diawali http:// atau https://")
	}
	host := strings.ToLower(strings.TrimSpace(parsed.Hostname()))
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return nil, errors.New("URL tujuan tidak diizinkan")
	}
	if ip := net.ParseIP(host); ip != nil {
		if !isSafePublicIP(ip) {
			return nil, errors.New("Alamat IP tujuan tidak diizinkan")
		}
		return parsed, nil
	}
	ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
	if err != nil || len(ips) == 0 {
		return nil, errors.New("Domain tujuan tidak dapat diakses")
	}
	for _, addr := range ips {
		if !isSafePublicIP(addr.IP) {
			return nil, errors.New("Alamat tujuan mengarah ke jaringan internal")
		}
	}
	return parsed, nil
}

func extractLinkPreviewMeta(body []byte, baseURL *url.URL) (imageURL, title, description string) {
	htmlStr := string(body)
	metaMap := make(map[string]string)

	for _, tag := range metaTagRegex.FindAllString(htmlStr, -1) {
		var key, val string
		for _, m := range metaAttrRegex.FindAllStringSubmatch(tag, -1) {
			attrName := strings.ToLower(m[1])
			attrVal := m[2]
			if attrVal == "" {
				attrVal = m[3]
			}
			if attrVal == "" {
				attrVal = m[4]
			}
			attrVal = strings.TrimSpace(html.UnescapeString(attrVal))
			switch attrName {
			case "property", "name", "itemprop":
				if key == "" && attrVal != "" {
					key = strings.ToLower(attrVal)
				}
			case "content":
				val = attrVal
			}
		}
		if key != "" && val != "" {
			if _, exists := metaMap[key]; !exists {
				metaMap[key] = val
			}
		}
	}

	for _, k := range []string{"og:image", "og:image:secure_url", "og:image:url", "twitter:image", "twitter:image:src", "image"} {
		if rawImg := strings.TrimSpace(metaMap[k]); rawImg != "" {
			if imgParsed, err := url.Parse(rawImg); err == nil {
				resolved := imgParsed
				if baseURL != nil {
					resolved = baseURL.ResolveReference(imgParsed)
				}
				s := strings.ToLower(resolved.Scheme)
				if s == "http" || s == "https" {
					imageURL = resolved.String()
					break
				}
			}
		}
	}

	for _, k := range []string{"og:title", "twitter:title"} {
		if v := strings.TrimSpace(metaMap[k]); v != "" {
			title = v
			break
		}
	}
	if title == "" {
		if m := titleTagRegex.FindStringSubmatch(htmlStr); len(m) > 1 {
			title = strings.TrimSpace(html.UnescapeString(m[1]))
		}
	}

	for _, k := range []string{"og:description", "twitter:description", "description"} {
		if v := strings.TrimSpace(metaMap[k]); v != "" {
			description = v
			break
		}
	}
	return imageURL, title, description
}

// PreviewAdLink fetches Open Graph / meta preview metadata (image, title, description) from a public target URL.
func (h *APIHandler) PreviewAdLink(w http.ResponseWriter, r *http.Request) {
	rawURL := strings.TrimSpace(r.URL.Query().Get("url"))
	if rawURL == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Parameter url wajib diisi"})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()

	parsedURL, err := validatePublicHTTPURL(ctx, rawURL)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	dialer := &net.Dialer{Timeout: 4 * time.Second}
	transport := &http.Transport{
		DialContext: func(dCtx context.Context, network, addr string) (net.Conn, error) {
			host, port, splitErr := net.SplitHostPort(addr)
			if splitErr != nil {
				return nil, splitErr
			}
			ips, lookupErr := net.DefaultResolver.LookupIPAddr(dCtx, host)
			if lookupErr != nil || len(ips) == 0 {
				return nil, errors.New("Domain tujuan tidak dapat diakses")
			}
			for _, ipAddr := range ips {
				if isSafePublicIP(ipAddr.IP) {
					return dialer.DialContext(dCtx, network, net.JoinHostPort(ipAddr.IP.String(), port))
				}
			}
			return nil, errors.New("Alamat tujuan tidak diizinkan")
		},
	}

	client := &http.Client{
		Timeout:   6 * time.Second,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 4 {
				return errors.New("Terlalu banyak redirect")
			}
			_, redirErr := validatePublicHTTPURL(req.Context(), req.URL.String())
			return redirErr
		},
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, parsedURL.String(), nil)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Gagal memproses URL"})
		return
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8")
	req.Header.Set("Accept-Language", "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7")

	var imageURL, title, description string
	finalURL := parsedURL
	wantScreenshot := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("mode")), "screenshot")

	if wantScreenshot {
		if mlImg, mlTitle, mlDesc, mlErr := fetchMicrolinkPreview(ctx, parsedURL.String(), true); mlErr == nil && mlImg != "" {
			imageURL = mlImg
			title = mlTitle
			description = mlDesc
		}
	}

	var resp *http.Response
	if imageURL == "" {
		resp, err = client.Do(req)
		if err == nil {
			defer resp.Body.Close()
			if resp.Request != nil && resp.Request.URL != nil {
				finalURL = resp.Request.URL
			}
			if resp.StatusCode < 400 {
				if body, readErr := io.ReadAll(io.LimitReader(resp.Body, 512*1024)); readErr == nil {
					imageURL, title, description = extractLinkPreviewMeta(body, finalURL)
				}
			}
		}
	}

	// Fallback via Microlink jika situs tujuan memblokir IP server/Cloudflare atau tidak mengembalikan og:image langsung
	if imageURL == "" {
		if mlImg, mlTitle, mlDesc, mlErr := fetchMicrolinkPreview(ctx, parsedURL.String(), wantScreenshot); mlErr == nil {
			if mlImg != "" {
				imageURL = mlImg
			}
			if title == "" {
				title = mlTitle
			}
			if description == "" {
				description = mlDesc
			}
		} else if err != nil || (resp != nil && resp.StatusCode >= 400) {
			h.writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "Halaman tujuan tidak dapat diakses atau memblokir pratinjau otomatis"})
			return
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]string{
			"imageUrl":    imageURL,
			"title":       title,
			"description": description,
			"url":         finalURL.String(),
		},
	})
}

func fetchMicrolinkPreview(ctx context.Context, targetURL string, wantScreenshot bool) (imageURL, title, description string, err error) {
	timeout := 5 * time.Second
	if wantScreenshot {
		timeout = 8 * time.Second
	}
	mlCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	endpoint := "https://api.microlink.io/?url=" + url.QueryEscape(targetURL)
	if wantScreenshot {
		endpoint += "&screenshot=true&viewport.width=1280&viewport.height=720"
	}
	req, err := http.NewRequestWithContext(mlCtx, http.MethodGet, endpoint, nil)
	if err != nil {
		return "", "", "", err
	}
	req.Header.Set("Accept", "application/json")

	client := &http.Client{Timeout: timeout}
	resp, err := client.Do(req)
	if err != nil {
		return "", "", "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return "", "", "", errors.New("microlink status error")
	}

	var parsed struct {
		Status string `json:"status"`
		Data   struct {
			Title       string `json:"title"`
			Description string `json:"description"`
			Screenshot  struct {
				URL string `json:"url"`
			} `json:"screenshot"`
			Image struct {
				URL string `json:"url"`
			} `json:"image"`
			Logo struct {
				URL string `json:"url"`
			} `json:"logo"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 256*1024)).Decode(&parsed); err != nil {
		return "", "", "", err
	}
	var img string
	if wantScreenshot {
		img = strings.TrimSpace(parsed.Data.Screenshot.URL)
	}
	if img == "" {
		img = strings.TrimSpace(parsed.Data.Image.URL)
	}
	if img == "" {
		img = strings.TrimSpace(parsed.Data.Logo.URL)
	}
	return img, strings.TrimSpace(parsed.Data.Title), strings.TrimSpace(parsed.Data.Description), nil
}
