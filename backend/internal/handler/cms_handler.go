package handler

import (
	"encoding/json"
	"net/http"
	"strings"

	"blog-backend/internal/model"
)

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
