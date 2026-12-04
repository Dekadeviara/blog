package handler

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"

	"blog-backend/internal/model"
)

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
		w.Header().Set("Content-Type", mime)
		w.Header().Set("Cache-Control", "public, max-age=300, must-revalidate")
		w.Header().Set("CDN-Cache-Control", "public, max-age=300")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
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

func (h *APIHandler) ServeWebManifest(w http.ResponseWriter, r *http.Request) {
	siteName := "ADT Blog"
	description := "Publikasi, wawasan bisnis, dan inovasi teknologi"
	fav := "/favicon.png?v=6"

	if cfg, err := h.store.GetSiteCMS(); err == nil && cfg != nil {
		if n := strings.TrimSpace(cfg.Brand.SiteName); n != "" {
			siteName = n
		}
		if d := strings.TrimSpace(cfg.Footer.Description); d != "" {
			description = d
		}
		if f := strings.TrimSpace(cfg.Brand.FaviconURL); f != "" &&
			f != "/favicon.png" && !strings.HasPrefix(f, "/favicon.png?") {
			if strings.HasPrefix(strings.ToLower(f), "data:") {
				fav = "/api/brand/favicon?v=6"
			} else if (strings.HasPrefix(f, "/") && !strings.HasPrefix(f, "//")) ||
				strings.HasPrefix(strings.ToLower(f), "https://") ||
				strings.HasPrefix(strings.ToLower(f), "http://") {
				fav = f
			}
		}
	}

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
	w.Header().Set("Cache-Control", "public, max-age=120, must-revalidate")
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
		"data":    cfg,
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
