package handler

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"blog-backend/internal/model"
	"blog-backend/internal/service"
)

type sponsorPackageSpec struct {
	Name           string
	Price          int64
	Weight         int
	MaxImpressions int
	Placement      string
}

func normalizeSponsorPlacement(raw string, fallback string) string {
	pl := strings.ToLower(strings.TrimSpace(raw))
	switch pl {
	case "all", "both", "in-article", "sidebar",
		"landing_popup", "landing_top_leaderboard", "landing_below_hero", "landing_between_grid",
		"article_top", "article_middle", "article_bottom",
		"article_sidebar_top", "article_sidebar_middle", "article_sidebar_bottom",
		"bottom_sticky", "desktop_floating_corner":
		return pl
	default:
		return fallback
	}
}

func resolveSponsorPackage(raw string, requestedPlacement string) sponsorPackageSpec {
	norm := strings.ToLower(strings.TrimSpace(raw))

	switch {
	case strings.Contains(norm, "enterprise") || strings.Contains(norm, "platinum"):
		return sponsorPackageSpec{
			Name:           "Enterprise (Platinum)",
			Price:          7000000,
			Weight:         5,
			MaxImpressions: 30000,
			Placement:      normalizeSponsorPlacement(requestedPlacement, "all"),
		}
	case strings.Contains(norm, "pro") || strings.Contains(norm, "gold"):
		return sponsorPackageSpec{
			Name:           "Pro (Gold)",
			Price:          3500000,
			Weight:         3,
			MaxImpressions: 15000,
			Placement:      normalizeSponsorPlacement(requestedPlacement, "all"),
		}
	default:
		return sponsorPackageSpec{
			Name:           "Starter (Silver)",
			Price:          1500000,
			Weight:         1,
			MaxImpressions: 5000,
			Placement:      normalizeSponsorPlacement(requestedPlacement, "article_middle"),
		}
	}
}

func randomHexToken(nBytes int) string {
	b := make([]byte, nBytes)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b)
}

// GetPublicSettings mengembalikan konfigurasi publik Midtrans (Client Key) dari database PostgreSQL.
func (h *APIHandler) GetPublicSettings(w http.ResponseWriter, r *http.Request) {
	cfg, err := h.store.GetMidtransSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	snapJsURL := "https://app.sandbox.midtrans.com/snap/snap.js"
	if cfg.IsProduction {
		snapJsURL = "https://app.midtrans.com/snap/snap.js"
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":            true,
		"clientKey":          cfg.ClientKey,
		"isProduction":       cfg.IsProduction,
		"snapJsUrl":          snapJsURL,
		"googleClientId":     cfg.GoogleClientID,
		"googleLoginEnabled": cfg.GoogleLoginEnabled && strings.TrimSpace(cfg.GoogleClientID) != "",
	})
}

func (h *APIHandler) AdminUpdateGoogleAuthSettings(w http.ResponseWriter, r *http.Request) {
	user, ok := h.requireAdmin(w, r)
	if !ok || user == nil {
		return
	}
	var payload struct {
		GoogleClientID     string `json:"googleClientId"`
		GoogleLoginEnabled bool   `json:"googleLoginEnabled"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format pengaturan Google Login tidak valid"})
		return
	}
	current, err := h.store.GetMidtransSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	current.GoogleClientID = strings.TrimSpace(payload.GoogleClientID)
	current.GoogleLoginEnabled = payload.GoogleLoginEnabled && current.GoogleClientID != ""
	updated, err := h.store.UpdateMidtransSettings(*current)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":            true,
		"googleClientId":     updated.GoogleClientID,
		"googleLoginEnabled": updated.GoogleLoginEnabled,
		"data": map[string]interface{}{
			"googleClientId":     updated.GoogleClientID,
			"googleLoginEnabled": updated.GoogleLoginEnabled,
		},
	})
}

// ApplySponsorAd menerima form pengajuan iklan sponsor, memanggil Midtrans Snap (dari DB), dan menyimpan order.
func (h *APIHandler) ApplySponsorAd(w http.ResponseWriter, r *http.Request) {
	var req model.SponsorAdApplyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format pengajuan iklan tidak valid"})
		return
	}

	req.SponsorName = strings.TrimSpace(req.SponsorName)
	req.PicName = strings.TrimSpace(req.PicName)
	req.Email = strings.TrimSpace(req.Email)
	req.Whatsapp = strings.TrimSpace(req.Whatsapp)
	req.Title = strings.TrimSpace(req.Title)
	req.Description = strings.TrimSpace(req.Description)
	req.ImageURL = strings.TrimSpace(req.ImageURL)
	req.TargetURL = strings.TrimSpace(req.TargetURL)

	if req.SponsorName == "" || req.PicName == "" || req.Email == "" || req.Whatsapp == "" ||
		req.Title == "" || req.ImageURL == "" || req.TargetURL == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "Nama perusahaan, PIC, email, WhatsApp, judul promo, URL gambar, dan link tujuan wajib diisi",
		})
		return
	}

	pkg := resolveSponsorPackage(req.PackageName, req.Placement)
	if storedPkgs, err := h.store.GetSponsorAdPackages(); err == nil && len(storedPkgs) > 0 {
		rawNorm := strings.ToLower(strings.TrimSpace(req.PackageName))
		var matched *model.SponsorAdPackage
		for i := range storedPkgs {
			if !storedPkgs[i].Enabled {
				continue
			}
			if strings.EqualFold(storedPkgs[i].ID, rawNorm) || strings.EqualFold(storedPkgs[i].Name, rawNorm) {
				matched = &storedPkgs[i]
				break
			}
		}
		if matched == nil {
			for i := range storedPkgs {
				if storedPkgs[i].Enabled {
					matched = &storedPkgs[i]
					break
				}
			}
		}
		if matched != nil {
			pkg = sponsorPackageSpec{
				Name:           matched.Name,
				Price:          matched.Price,
				Weight:         matched.Weight,
				MaxImpressions: matched.MaxImpressions,
				Placement:      normalizeSponsorPlacement(req.Placement, matched.DefaultPlacement),
			}
		}
	}
	now := time.Now().UTC()
	adID := fmt.Sprintf("spad-%d", now.UnixNano())
	orderID := fmt.Sprintf("SPONSOR-%d-%s", now.Unix(), strings.ToUpper(randomHexToken(3)))
	secretToken := "rpt_" + randomHexToken(16)

	midtransClient := service.NewMidtransClient(h.store)
	snapToken, redirectURL, snapErr := midtransClient.CreateSnapTransaction(
		orderID,
		pkg.Price,
		req.SponsorName,
		req.Email,
		req.Whatsapp,
		pkg.Name,
	)

	submittedBy := ""
	if user, _, _ := h.extractUser(r); user != nil {
		submittedBy = user.ID
	}

	endDate := now.Add(30 * 24 * time.Hour)
	created, err := h.store.CreateSponsorAd(model.SponsorAd{
		ID:             adID,
		SponsorName:    req.SponsorName,
		PicName:        req.PicName,
		Email:          req.Email,
		Whatsapp:       req.Whatsapp,
		Title:          req.Title,
		Description:    req.Description,
		ImageURL:       req.ImageURL,
		TargetURL:      req.TargetURL,
		Placement:      pkg.Placement,
		PackageName:    pkg.Name,
		Price:          pkg.Price,
		Weight:         pkg.Weight,
		MaxImpressions: pkg.MaxImpressions,
		Impressions:    0,
		Clicks:         0,
		Status:         "pending",
		PaymentStatus:  "unpaid",
		OrderID:        orderID,
		SnapToken:      snapToken,
		SecretToken:    secretToken,
		SubmittedBy:    submittedBy,
		StartDate:      now,
		EndDate:        &endDate,
		CreatedAt:      now,
	})
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	resp := map[string]interface{}{
		"success":     true,
		"data":        created,
		"snapToken":   snapToken,
		"redirectUrl": redirectURL,
	}
	if snapErr != nil {
		resp["midtransWarning"] = snapErr.Error()
	}

	h.writeJSON(w, http.StatusCreated, resp)
}

// SimulatePaySponsorAd mengaktifkan pembayaran secara instan untuk keperluan demo (non-produksi).
func (h *APIHandler) SimulatePaySponsorAd(w http.ResponseWriter, r *http.Request) {
	if cfg, err := h.store.GetMidtransSettings(); err == nil && cfg.IsProduction {
		h.writeJSON(w, http.StatusForbidden, map[string]string{
			"error": "Simulasi pembayaran dinonaktifkan pada mode produksi",
		})
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID iklan tidak valid"})
		return
	}
	updated, err := h.store.UpdateSponsorAdPayment(id, "paid", "active")
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

// MidtransWebhook memproses notifikasi server-to-server Midtrans dan mengaktifkan iklan otomatis saat lunas.
func (h *APIHandler) MidtransWebhook(w http.ResponseWriter, r *http.Request) {
	var payload struct {
		OrderID           string `json:"order_id"`
		StatusCode        string `json:"status_code"`
		GrossAmount       string `json:"gross_amount"`
		SignatureKey      string `json:"signature_key"`
		TransactionStatus string `json:"transaction_status"`
		FraudStatus       string `json:"fraud_status"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload webhook tidak valid"})
		return
	}
	if strings.TrimSpace(payload.OrderID) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "order_id wajib diisi"})
		return
	}

	mc := service.NewMidtransClient(h.store)
	if strings.TrimSpace(payload.SignatureKey) == "" ||
		!mc.VerifySignature(payload.OrderID, payload.StatusCode, payload.GrossAmount, payload.SignatureKey) {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Signature Midtrans tidak valid"})
		return
	}

	txStatus := strings.ToLower(strings.TrimSpace(payload.TransactionStatus))
	fraud := strings.ToLower(strings.TrimSpace(payload.FraudStatus))

	// Tangani order langganan Member Premium (prefix MEM-...)
	if strings.HasPrefix(strings.ToUpper(strings.TrimSpace(payload.OrderID)), "MEM-") {
		payStatus := "unpaid"
		switch txStatus {
		case "settlement":
			payStatus = "paid"
		case "capture":
			if fraud != "challenge" {
				payStatus = "paid"
			}
		case "deny", "cancel", "expire":
			payStatus = "failed"
		}
		updatedOrder, _, err := h.store.UpdateMembershipOrderPayment(payload.OrderID, payStatus)
		if err != nil {
			h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
			return
		}
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"data":    updatedOrder,
		})
		return
	}

	var updated *model.SponsorAd
	var err error

	switch txStatus {
	case "settlement":
		updated, err = h.store.UpdateSponsorAdPayment(payload.OrderID, "paid", "active")
	case "capture":
		if fraud != "challenge" {
			updated, err = h.store.UpdateSponsorAdPayment(payload.OrderID, "paid", "active")
		} else {
			updated, err = h.store.UpdateSponsorAdPayment(payload.OrderID, "unpaid", "pending")
		}
	case "pending":
		updated, err = h.store.UpdateSponsorAdPayment(payload.OrderID, "unpaid", "pending")
	case "deny", "cancel", "expire":
		updated, err = h.store.UpdateSponsorAdPayment(payload.OrderID, "unpaid", "rejected")
	default:
		updated, err = h.store.GetSponsorAdByOrderID(payload.OrderID)
	}

	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

// GetSponsorAdReport menampilkan analitik real-time khusus klien pemilik link secret_token tanpa login.
func (h *APIHandler) GetSponsorAdReport(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimSpace(r.PathValue("token"))
	if token == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Token laporan wajib diisi"})
		return
	}
	ad, err := h.store.GetSponsorAdBySecretToken(token)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}

	ctr := 0.0
	if ad.Impressions > 0 {
		ctr = math.Round((float64(ad.Clicks)/float64(ad.Impressions))*10000) / 100
	}
	remaining := 0
	if ad.MaxImpressions > 0 {
		remaining = ad.MaxImpressions - ad.Impressions
		if remaining < 0 {
			remaining = 0
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"ad":             ad,
			"ctr":            ctr,
			"remainingQuota": remaining,
		},
	})
}

// RecoverSponsorAds memverifikasi kombinasi email + nomor WhatsApp pengajuan untuk memulihkan kode laporan.
func (h *APIHandler) RecoverSponsorAds(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		Whatsapp string `json:"whatsapp"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format permintaan tidak valid"})
		return
	}
	cleanEmail := strings.TrimSpace(req.Email)
	cleanWA := strings.TrimSpace(req.Whatsapp)
	if cleanEmail == "" || !strings.Contains(cleanEmail, "@") || cleanWA == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Email dan nomor WhatsApp wajib diisi untuk verifikasi"})
		return
	}
	ads, err := h.store.RecoverSponsorAds(cleanEmail, cleanWA)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if len(ads) == 0 {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Tidak ada iklan yang cocok dengan kombinasi Email dan Nomor WhatsApp tersebut."})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    ads,
	})
}

func (h *APIHandler) MySponsorAds(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	list, err := h.store.ListSponsorAdsByUser(user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    list,
	})
}

func (h *APIHandler) AdminListSponsorAds(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	list, err := h.store.ListSponsorAds(false)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	mode, _ := h.store.GetAdRotationMode()
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":      true,
		"rotationMode": mode,
		"data":         list,
	})
}

func (h *APIHandler) AdminUpdateSponsorAdStatus(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	var req model.SponsorAdStatusUpdate
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format pembaruan status iklan tidak valid"})
		return
	}
	updated, err := h.store.UpdateSponsorAdStatus(id, req)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminGetMidtransSettings(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	cfg, err := h.store.GetMidtransSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    cfg,
	})
}

func (h *APIHandler) AdminUpdateMidtransSettings(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	var req model.MidtransSettings
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format pengaturan Midtrans tidak valid"})
		return
	}
	updated, err := h.store.UpdateMidtransSettings(req)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

// GetPublicSponsorPackages returns active self-serve sponsor ad packages configured by Admin.
func (h *APIHandler) GetPublicSponsorPackages(w http.ResponseWriter, r *http.Request) {
	pkgs, err := h.store.GetSponsorAdPackages()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	active := make([]model.SponsorAdPackage, 0, len(pkgs))
	for _, p := range pkgs {
		if p.Enabled {
			active = append(active, p)
		}
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    active,
	})
}

// AdminGetSponsorPackages returns all sponsor ad packages for Admin configuration.
func (h *APIHandler) AdminGetSponsorPackages(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	pkgs, err := h.store.GetSponsorAdPackages()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    pkgs,
	})
}

// AdminUpdateSponsorPackages updates sponsor ad package pricing, quotas, and weights.
func (h *APIHandler) AdminUpdateSponsorPackages(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	var req struct {
		Packages []model.SponsorAdPackage `json:"packages"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format daftar paket iklan tidak valid"})
		return
	}
	if len(req.Packages) == 0 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Minimal harus ada 1 paket iklan"})
		return
	}
	updated, err := h.store.UpdateSponsorAdPackages(req.Packages)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}
