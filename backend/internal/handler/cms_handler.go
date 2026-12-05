package handler

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"image"
	"image/color"
	_ "image/jpeg"
	"image/png"
	"net/http"
	"strconv"
	"strings"

	"blog-backend/internal/model"
)

func isDataImageURL(raw string) bool {
	return strings.HasPrefix(strings.ToLower(strings.TrimSpace(raw)), "data:")
}

func shortAssetVersionHash(raw string) string {
	h := fnv.New32a()
	_, _ = h.Write([]byte(raw))
	return fmt.Sprintf("%08x", h.Sum32())
}

func buildVersionedAvatarURL(userID, rawAvatar string) string {
	if strings.TrimSpace(userID) == "" || !isDataImageURL(rawAvatar) {
		return rawAvatar
	}
	return fmt.Sprintf("/api/brand/avatar/%s?w=96&v=%s", userID, shortAssetVersionHash(rawAvatar))
}

func downscaleRasterImage(raw []byte, mime string, maxWidth int) (string, []byte) {
	if maxWidth <= 0 || mime == "image/gif" || mime == "image/x-icon" || mime == "image/vnd.microsoft.icon" {
		return mime, raw
	}
	src, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return mime, raw
	}
	bounds := src.Bounds()
	srcW, srcH := bounds.Dx(), bounds.Dy()
	if srcW <= maxWidth || srcW <= 0 || srcH <= 0 {
		return mime, raw
	}
	dstW := maxWidth
	dstH := (srcH * dstW) / srcW
	if dstH < 1 {
		dstH = 1
	}

	dst := image.NewNRGBA(image.Rect(0, 0, dstW, dstH))
	nrgba := image.NewNRGBA(image.Rect(0, 0, srcW, srcH))
	for y := 0; y < srcH; y++ {
		for x := 0; x < srcW; x++ {
			nrgba.Set(x, y, color.NRGBAModel.Convert(src.At(bounds.Min.X+x, bounds.Min.Y+y)))
		}
	}

	// Area averaging downscale for sharp logos/icons with transparent edges
	for dy := 0; dy < dstH; dy++ {
		sy0 := (dy * srcH) / dstH
		sy1 := ((dy + 1) * srcH) / dstH
		if sy1 <= sy0 {
			sy1 = sy0 + 1
		}
		for dx := 0; dx < dstW; dx++ {
			sx0 := (dx * srcW) / dstW
			sx1 := ((dx + 1) * srcW) / dstW
			if sx1 <= sx0 {
				sx1 = sx0 + 1
			}
			var rSum, gSum, bSum, aSum, count uint64
			for sy := sy0; sy < sy1 && sy < srcH; sy++ {
				rowOff := sy * nrgba.Stride
				for sx := sx0; sx < sx1 && sx < srcW; sx++ {
					off := rowOff + sx*4
					r := uint64(nrgba.Pix[off])
					g := uint64(nrgba.Pix[off+1])
					b := uint64(nrgba.Pix[off+2])
					a := uint64(nrgba.Pix[off+3])
					rSum += r * a
					gSum += g * a
					bSum += b * a
					aSum += a
					count++
				}
			}
			if count == 0 || aSum == 0 {
				dst.SetNRGBA(dx, dy, color.NRGBA{0, 0, 0, 0})
				continue
			}
			dst.SetNRGBA(dx, dy, color.NRGBA{
				R: uint8(rSum / aSum),
				G: uint8(gSum / aSum),
				B: uint8(bSum / aSum),
				A: uint8(aSum / count),
			})
		}
	}

	var buf bytes.Buffer
	enc := png.Encoder{CompressionLevel: png.BestCompression}
	if err := enc.Encode(&buf, dst); err != nil {
		return mime, raw
	}
	return "image/png", buf.Bytes()
}

func parseRequestedMaxWidth(r *http.Request, defaultMax, minW, maxW int) int {
	raw := strings.TrimSpace(r.URL.Query().Get("w"))
	if raw == "" {
		return defaultMax
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n <= 0 {
		return defaultMax
	}
	if n < minW {
		return minW
	}
	if n > maxW {
		return maxW
	}
	return n
}

func writeCachedBrandBinary(w http.ResponseWriter, r *http.Request, mime string, data []byte) {
	w.Header().Set("Content-Type", mime)
	if strings.TrimSpace(r.URL.Query().Get("v")) != "" {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		w.Header().Set("CDN-Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable")
		w.Header().Set("Vercel-CDN-Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "public, max-age=300, must-revalidate")
		w.Header().Set("CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=600")
		w.Header().Set("Vercel-CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=600")
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func parseRasterDataImageURL(raw string) (mime string, data []byte, ok bool) {
	if !strings.HasPrefix(strings.ToLower(raw), "data:") {
		return "", nil, false
	}
	comma := strings.IndexByte(raw, ',')
	if comma < 0 {
		return "", nil, false
	}
	header := strings.ToLower(raw[5:comma])
	if !strings.HasSuffix(header, ";base64") {
		return "", nil, false
	}
	mime = strings.TrimSuffix(header, ";base64")
	switch mime {
	case "image/png", "image/webp", "image/jpeg", "image/jpg", "image/gif", "image/x-icon", "image/vnd.microsoft.icon":
	default:
		return "", nil, false
	}
	decoded, err := base64.StdEncoding.DecodeString(strings.TrimSpace(raw[comma+1:]))
	if err != nil || len(decoded) == 0 {
		return "", nil, false
	}
	if mime == "image/jpg" {
		mime = "image/jpeg"
	}
	return mime, decoded, true
}

func (h *APIHandler) ServeBrandFavicon(w http.ResponseWriter, r *http.Request) {
	cfg, err := h.store.GetSiteCMS()
	fav := "/favicon.png?v=6"
	if err == nil && cfg != nil && strings.TrimSpace(cfg.Brand.FaviconURL) != "" {
		fav = strings.TrimSpace(cfg.Brand.FaviconURL)
	}
	if mime, data, ok := parseRasterDataImageURL(fav); ok {
		maxW := parseRequestedMaxWidth(r, 0, 32, 512)
		if maxW > 0 {
			mime, data = downscaleRasterImage(data, mime, maxW)
		}
		writeCachedBrandBinary(w, r, mime, data)
		return
	}
	lower := strings.ToLower(fav)
	if strings.HasPrefix(lower, "/api/brand/favicon") {
		fav = "/favicon.png?v=6"
	} else if !((strings.HasPrefix(fav, "/") && !strings.HasPrefix(fav, "//")) ||
		strings.HasPrefix(lower, "https://") ||
		strings.HasPrefix(lower, "http://")) {
		fav = "/favicon.png?v=6"
	}
	w.Header().Set("Cache-Control", "public, max-age=60, must-revalidate")
	http.Redirect(w, r, fav, http.StatusFound)
}

func (h *APIHandler) ServeBrandLogo(w http.ResponseWriter, r *http.Request) {
	cfg, err := h.store.GetSiteCMS()
	logo := "/logo.png?v=6"
	if err == nil && cfg != nil && strings.TrimSpace(cfg.Brand.LogoURL) != "" {
		logo = strings.TrimSpace(cfg.Brand.LogoURL)
	}
	if mime, data, ok := parseRasterDataImageURL(logo); ok {
		maxW := parseRequestedMaxWidth(r, 480, 64, 1600)
		mime, data = downscaleRasterImage(data, mime, maxW)
		writeCachedBrandBinary(w, r, mime, data)
		return
	}
	lower := strings.ToLower(logo)
	if strings.HasPrefix(lower, "/api/brand/logo") {
		logo = "/logo.png?v=6"
	} else if !((strings.HasPrefix(logo, "/") && !strings.HasPrefix(logo, "//")) ||
		strings.HasPrefix(lower, "https://") ||
		strings.HasPrefix(lower, "http://")) {
		logo = "/logo.png?v=6"
	}
	w.Header().Set("Cache-Control", "public, max-age=300, must-revalidate")
	http.Redirect(w, r, logo, http.StatusFound)
}

func (h *APIHandler) ServeBrandAvatar(w http.ResponseWriter, r *http.Request) {
	userID := strings.TrimSpace(r.PathValue("id"))
	if userID == "" {
		http.NotFound(w, r)
		return
	}
	u, err := h.store.GetUserByID(userID)
	if err != nil || u == nil || strings.TrimSpace(u.Avatar) == "" {
		http.NotFound(w, r)
		return
	}
	if mime, data, ok := parseRasterDataImageURL(strings.TrimSpace(u.Avatar)); ok {
		maxW := parseRequestedMaxWidth(r, 96, 32, 512)
		mime, data = downscaleRasterImage(data, mime, maxW)
		writeCachedBrandBinary(w, r, mime, data)
		return
	}
	av := strings.TrimSpace(u.Avatar)
	lower := strings.ToLower(av)
	if strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "http://") || (strings.HasPrefix(av, "/") && !strings.HasPrefix(av, "//")) {
		http.Redirect(w, r, av, http.StatusFound)
		return
	}
	http.NotFound(w, r)
}

func resolvePublicLogoURL(cfg *model.SiteCMSConfig) string {
	logo := "/logo.png?v=6"
	if cfg == nil {
		return logo
	}
	raw := strings.TrimSpace(cfg.Brand.LogoURL)
	if raw == "" || raw == "/logo.png" || strings.HasPrefix(raw, "/logo.png?") {
		return logo
	}
	lower := strings.ToLower(raw)
	if strings.HasPrefix(lower, "data:") || strings.HasPrefix(lower, "/api/brand/logo") {
		return "/api/brand/logo?w=320&v=" + shortAssetVersionHash(raw)
	}
	if (strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "//")) ||
		strings.HasPrefix(lower, "https://") ||
		strings.HasPrefix(lower, "http://") {
		return raw
	}
	return logo
}

func resolvePublicFaviconURL(cfg *model.SiteCMSConfig) string {
	fav := "/favicon.png?v=6"
	if cfg == nil {
		return fav
	}
	f := strings.TrimSpace(cfg.Brand.FaviconURL)
	if f == "" || f == "/favicon.png" || strings.HasPrefix(f, "/favicon.png?") || f == "/favicon.ico" || strings.HasPrefix(f, "/favicon.ico?") {
		return fav
	}
	lower := strings.ToLower(f)
	if strings.HasPrefix(lower, "data:") || strings.HasPrefix(lower, "/api/brand/favicon") {
		return "/api/brand/favicon?w=128&v=" + shortAssetVersionHash(f)
	}
	if (strings.HasPrefix(f, "/") && !strings.HasPrefix(f, "//")) ||
		strings.HasPrefix(lower, "https://") ||
		strings.HasPrefix(lower, "http://") {
		return f
	}
	return fav
}

func sanitizePublicCMSConfig(cfg *model.SiteCMSConfig) *model.SiteCMSConfig {
	if cfg == nil {
		return nil
	}
	clone := *cfg
	if isDataImageURL(clone.Brand.LogoURL) {
		clone.Brand.LogoURL = resolvePublicLogoURL(cfg)
	}
	if isDataImageURL(clone.Brand.FaviconURL) {
		clone.Brand.FaviconURL = resolvePublicFaviconURL(cfg)
	}
	return &clone
}

func resolveSiteBrandSEO(cfg *model.SiteCMSConfig, origin string) (siteName, logoURL string) {
	siteName = "ADT Blog"
	if cfg != nil && strings.TrimSpace(cfg.Brand.SiteName) != "" {
		siteName = strings.TrimSpace(cfg.Brand.SiteName)
	}
	logoPath := resolvePublicFaviconURL(cfg)
	if strings.HasPrefix(logoPath, "/") {
		logoURL = strings.TrimRight(origin, "/") + logoPath
	} else {
		logoURL = logoPath
	}
	return siteName, logoURL
}

func (h *APIHandler) ServeWebManifest(w http.ResponseWriter, r *http.Request) {
	siteName := "ADT Blog"
	description := "Publikasi, wawasan bisnis, dan inovasi teknologi"
	var cfg *model.SiteCMSConfig
	if loaded, err := h.store.GetSiteCMS(); err == nil && loaded != nil {
		cfg = loaded
		if n := strings.TrimSpace(cfg.Brand.SiteName); n != "" {
			siteName = n
		}
		if d := strings.TrimSpace(cfg.Footer.Description); d != "" {
			description = d
		}
	}
	fav := resolvePublicFaviconURL(cfg)

	iconType := "image/png"
	iconSizes := "384x384"
	if fav != "/favicon.png?v=6" {
		iconSizes = "any"
		lowerFav := strings.ToLower(fav)
		if strings.Contains(lowerFav, ".webp") {
			iconType = "image/webp"
		} else if !strings.Contains(lowerFav, ".png") {
			iconType = ""
		}
	}
	iconObj := map[string]interface{}{
		"src":     fav,
		"sizes":   iconSizes,
		"purpose": "any",
	}
	if iconType != "" {
		iconObj["type"] = iconType
	}
	icons := []map[string]interface{}{iconObj}
	if fav != "/favicon.png?v=6" {
		icons = append(icons, map[string]interface{}{
			"src":     "/favicon.png?v=6",
			"sizes":   "384x384",
			"type":    "image/png",
			"purpose": "any",
		})
	}

	manifest := map[string]interface{}{
		"id":               "/",
		"name":             siteName,
		"short_name":       siteName,
		"description":      description,
		"start_url":        "/",
		"display":          "standalone",
		"background_color": "#ffffff",
		"theme_color":      "#0c111d",
		"icons":            icons,
	}

	w.Header().Set("Content-Type", "application/manifest+json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=120, s-maxage=300, stale-while-revalidate=1800")
	w.Header().Set("CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=1800")
	w.Header().Set("Vercel-CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=1800")
	_ = json.NewEncoder(w).Encode(manifest)
}

func (h *APIHandler) GetPublicCMS(w http.ResponseWriter, r *http.Request) {
	cfg, err := h.store.GetSiteCMS()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    sanitizePublicCMSConfig(cfg),
	})
}

func (h *APIHandler) GetPublicBootstrap(w http.ResponseWriter, r *http.Request) {
	_, _ = h.store.PublishDueScheduledArticles()

	viewer, _, _ := h.extractUser(r)
	actorKey := ""
	if viewer != nil {
		actorKey = "u:" + viewer.ID
	}

	articles, err := h.buildPublicArticleList("", "", true, viewer, actorKey)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat daftar artikel"})
		return
	}
	cmsCfg, _ := h.store.GetSiteCMS()
	categories, _ := h.store.ListCategories()
	if categories == nil {
		categories = []model.Category{}
	}
	heroSettings, _ := h.store.GetHeroSettings()
	ads, adRotationMode, _ := h.collectActivePublicAds()
	if ads == nil {
		ads = []model.AdBanner{}
	}
	paywall, _ := h.store.GetPaywallSettings()
	activeCampaigns, _ := h.store.ListServableAdCampaigns("")

	reels, _ := h.store.ListReels("published", "", "")
	if reels == nil {
		reels = []model.Reel{}
	}
	h.hydrateReelsForViewer(reels, viewer)
	if len(reels) > 12 {
		reels = reels[:12]
	}
	for i := range reels {
		if isDataImageURL(reels[i].AuthorAvatar) && reels[i].AuthorID != "" {
			reels[i].AuthorAvatar = buildVersionedAvatarURL(reels[i].AuthorID, reels[i].AuthorAvatar)
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":        true,
		"cms":            sanitizePublicCMSConfig(cmsCfg),
		"articles":       articles,
		"categories":     categories,
		"heroSettings":   heroSettings,
		"ads":                ads,
		"hasActiveCampaigns": len(activeCampaigns) > 0,
		"adRotationMode":     adRotationMode,
		"paywall":            paywall,
		"reels":              reels,
	})
}

func (h *APIHandler) AdminGetCMS(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "settings:manage"); !ok {
		return
	}
	cfg, err := h.store.GetSiteCMS()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    cfg,
	})
}

func (h *APIHandler) AdminUpdateCMS(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "settings:manage"); !ok {
		return
	}
	var req model.SiteCMSConfig
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format konfigurasi CMS tidak valid"})
		return
	}
	updated, err := h.store.UpdateSiteCMS(req)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminResetCMS(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "settings:manage"); !ok {
		return
	}
	var req struct {
		Section string `json:"section"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	updated, err := h.store.ResetSiteCMS(strings.TrimSpace(req.Section))
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}
