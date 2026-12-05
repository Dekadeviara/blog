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
	case "all", "both", "article_all", "landing_all", "popup_all",
		"in-article", "sidebar",
		"landing_popup", "landing_top_leaderboard", "landing_below_hero", "landing_below_categories", "landing_between_grid", "landing_after_categories",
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
	case strings.Contains(norm, "semua") || strings.Contains(norm, "enterprise") || strings.Contains(norm, "platinum"):
		return sponsorPackageSpec{
			Name:           "Paket Semua Area",
			Price:          5000000,
			Weight:         5,
			MaxImpressions: 30000,
			Placement:      normalizeSponsorPlacement(requestedPlacement, "all"),
		}
	case strings.Contains(norm, "popup") || strings.Contains(norm, "mengambang"):
		return sponsorPackageSpec{
			Name:           "Iklan Popup & Mengambang",
			Price:          3500000,
			Weight:         3,
			MaxImpressions: 15000,
			Placement:      normalizeSponsorPlacement(requestedPlacement, "popup_all"),
		}
	case strings.Contains(norm, "beranda") || strings.Contains(norm, "landing") || strings.Contains(norm, "pro") || strings.Contains(norm, "gold"):
		return sponsorPackageSpec{
			Name:           "Iklan di Beranda",
			Price:          2500000,
			Weight:         2,
			MaxImpressions: 12000,
			Placement:      normalizeSponsorPlacement(requestedPlacement, "landing_all"),
		}
	default:
		return sponsorPackageSpec{
			Name:           "Iklan di Artikel",
			Price:          1500000,
			Weight:         1,
			MaxImpressions: 10000,
			Placement:      normalizeSponsorPlacement(requestedPlacement, "article_all"),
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

// GetPublicSettings mengembalikan konfigurasi publik Midtrans (Client Key) dan Google Login tanpa membocorkan mode internal secara berlebihan.
func (h *APIHandler) GetPublicSettings(w http.ResponseWriter, r *http.Request) {
	cfg, err := h.store.GetMidtransSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat pengaturan publik"})
		return
	}
	snapJsURL := "https://app.sandbox.midtrans.com/snap/snap.js"
	if cfg.IsProduction {
		snapJsURL = "https://app.midtrans.com/snap/snap.js"
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":               true,
		"clientKey":             cfg.ClientKey,
		"snapJsUrl":             snapJsURL,
		"demoSimulationEnabled": isDemoPaymentAllowed(cfg),
		"googleClientId":        cfg.GoogleClientID,
		"googleLoginEnabled":    cfg.GoogleLoginEnabled && strings.TrimSpace(cfg.GoogleClientID) != "",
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
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:spad:ip:"+ip, 10, 30*time.Minute, "Terlalu banyak pengajuan iklan dari jaringan ini. Silakan coba beberapa saat lagi.") {
		return
	}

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
	cleanTarget, ok := sanitizePublicLinkURL(req.TargetURL)
	if !ok || cleanTarget == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "Link tujuan harus menggunakan URL http:// atau https:// yang valid",
		})
		return
	}
	req.TargetURL = cleanTarget
	cleanImg, ok := sanitizeImageAssetURL(req.ImageURL)
	if !ok || cleanImg == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "URL gambar banner tidak valid",
		})
		return
	}
	req.ImageURL = cleanImg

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

	if created != nil {
		h.notifyUsersByPermission(
			"ads:manage",
			submittedBy,
			"sponsor_applied",
			"Pengajuan Iklan Sponsor Baru",
			fmt.Sprintf("%s mengajukan iklan \"%s\" (%s).", created.SponsorName, created.Title, created.PackageName),
			"/admin/iklan",
		)
		if submittedBy != "" {
			h.notifyUserAsync(
				submittedBy,
				"sponsor_applied",
				"Order Iklan Sponsor Dibuat",
				fmt.Sprintf("Kampanye \"%s\" siap dibayar untuk langsung aktif.", created.Title),
				"/dashboard/iklan",
			)
		}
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

// SimulatePaySponsorAd mengaktifkan pembayaran secara instan HANYA untuk keperluan demo non-produksi lokal.
func (h *APIHandler) SimulatePaySponsorAd(w http.ResponseWriter, r *http.Request) {
	if cfg, err := h.store.GetMidtransSettings(); err == nil && !isDemoPaymentAllowed(cfg) {
		h.writeJSON(w, http.StatusForbidden, map[string]string{
			"error": "Simulasi pembayaran dinonaktifkan. Silakan selesaikan pembayaran melalui Midtrans.",
		})
		return
	} else if err != nil && !isDemoPaymentAllowed(nil) {
		h.writeJSON(w, http.StatusForbidden, map[string]string{
			"error": "Simulasi pembayaran dinonaktifkan. Silakan selesaikan pembayaran melalui Midtrans.",
		})
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID iklan tidak valid"})
		return
	}
	if ads, err := h.store.ListSponsorAds(false); err == nil {
		for _, ad := range ads {
			if ad.ID == id || ad.OrderID == id {
				if ad.SubmittedBy != "" {
					user, code, msg := h.extractUser(r)
					if user == nil {
						h.writeJSON(w, code, map[string]string{"error": msg})
						return
					}
					if ad.SubmittedBy != user.ID && !isAdminRole(user.Role) && !h.hasPermission(user.Role, "ads:manage") {
						h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Anda tidak berhak memproses iklan ini"})
						return
					}
				}
				break
			}
		}
	}
	updated, err := h.store.UpdateSponsorAdPayment(id, "paid", "active")
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if updated != nil {
		if updated.SubmittedBy != "" {
			h.notifyUserAsync(
				updated.SubmittedBy,
				"sponsor_paid",
				"Iklan Sponsor Aktif!",
				fmt.Sprintf("Pembayaran \"%s\" lunas dan iklan Anda mulai tayang.", updated.Title),
				"/dashboard/iklan",
			)
		}
		h.notifyUsersByPermission(
			"ads:manage",
			"",
			"sponsor_paid",
			"Pembayaran Iklan Sponsor Lunas",
			fmt.Sprintf("Iklan \"%s\" dari %s sudah dibayar & aktif.", updated.Title, updated.SponsorName),
			"/admin/keuangan",
		)
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

// applyMidtransOutcome memetakan transaction_status & fraud_status Midtrans ke status lokal MembershipOrder atau SponsorAd.
func (h *APIHandler) applyMidtransOutcome(orderID, txStatus, fraud string) (interface{}, error) {
	oid := strings.TrimSpace(orderID)
	tx := strings.ToLower(strings.TrimSpace(txStatus))
	fr := strings.ToLower(strings.TrimSpace(fraud))

	if strings.HasPrefix(strings.ToUpper(oid), "ADC-") {
		payStatus := model.AdPaymentPending
		switch tx {
		case "settlement":
			payStatus = model.AdPaymentPaid
		case "capture":
			if fr != "challenge" {
				payStatus = model.AdPaymentPaid
			}
		case "pending":
			payStatus = model.AdPaymentPending
		case "deny", "cancel", "failure", "failed":
			payStatus = model.AdPaymentFailed
		case "expire":
			payStatus = model.AdPaymentExpired
		default:
			return h.store.GetAdCampaignByOrderID(oid)
		}
		updatedCamp, cErr := h.store.ApplyAdCampaignPayment(oid, payStatus)
		if cErr == nil && updatedCamp != nil && payStatus == model.AdPaymentPaid {
			h.notifyUserAsync(
				updatedCamp.UserID,
				"ad_campaign_paid",
				"Pembayaran Iklan Lunas!",
				fmt.Sprintf("Kampanye \"%s\" (%s) sudah lunas dan siap tayang sesuai jadwal.", updatedCamp.CampaignName, updatedCamp.SlotName),
				"/dashboard?tab=ads",
			)
			h.notifyUsersByPermission(
				"ads:manage",
				updatedCamp.UserID,
				"ad_campaign_paid",
				"Pembayaran Iklan Masuk",
				fmt.Sprintf("%s melunasi kampanye \"%s\" (Rp %d).", updatedCamp.UserName, updatedCamp.CampaignName, updatedCamp.LockedPrice),
				"/admin/iklan",
			)
		}
		return updatedCamp, cErr
	}

	if strings.HasPrefix(strings.ToUpper(oid), "MEM-") {
		payStatus := "unpaid"
		switch tx {
		case "settlement":
			payStatus = "paid"
		case "capture":
			if fr != "challenge" {
				payStatus = "paid"
			}
		case "deny", "cancel", "expire", "failure", "failed":
			payStatus = "failed"
		default:
			return h.store.GetMembershipOrderByID(oid)
		}
		updatedOrder, _, err := h.store.UpdateMembershipOrderPayment(oid, payStatus)
		if err == nil && updatedOrder != nil && payStatus == "paid" {
			h.notifyUserAsync(
				updatedOrder.UserID,
				"membership_paid",
				"Membership Premium Aktif!",
				fmt.Sprintf("Paket %s berhasil diaktifkan. Selamat menikmati akses penuh.", updatedOrder.PlanName),
				"/profile",
			)
			h.notifyUsersByPermission(
				"ads:manage",
				updatedOrder.UserID,
				"membership_paid",
				"Pembayaran Membership Baru",
				fmt.Sprintf("%s berlangganan %s.", updatedOrder.UserName, updatedOrder.PlanName),
				"/admin/keuangan",
			)
		}
		return updatedOrder, err
	}

	var sp *model.SponsorAd
	var err error
	switch tx {
	case "settlement":
		sp, err = h.store.UpdateSponsorAdPayment(oid, "paid", "active")
	case "capture":
		if fr != "challenge" {
			sp, err = h.store.UpdateSponsorAdPayment(oid, "paid", "active")
		} else {
			sp, err = h.store.UpdateSponsorAdPayment(oid, "unpaid", "pending")
		}
	case "pending":
		sp, err = h.store.UpdateSponsorAdPayment(oid, "unpaid", "pending")
	case "deny", "cancel", "expire", "failure", "failed":
		sp, err = h.store.UpdateSponsorAdPayment(oid, "failed", "rejected")
	default:
		return h.store.GetSponsorAdByOrderID(oid)
	}
	if err == nil && sp != nil && sp.PaymentStatus == "paid" {
		if sp.SubmittedBy != "" {
			h.notifyUserAsync(
				sp.SubmittedBy,
				"sponsor_paid",
				"Iklan Sponsor Aktif!",
				fmt.Sprintf("Pembayaran \"%s\" lunas dan iklan Anda mulai tayang.", sp.Title),
				"/dashboard/iklan",
			)
		}
		h.notifyUsersByPermission(
			"ads:manage",
			"",
			"sponsor_paid",
			"Pembayaran Iklan Sponsor Lunas",
			fmt.Sprintf("Iklan \"%s\" dari %s sudah dibayar & aktif.", sp.Title, sp.SponsorName),
			"/admin/keuangan",
		)
	}
	return sp, err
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

	updated, err := h.applyMidtransOutcome(payload.OrderID, payload.TransactionStatus, payload.FraudStatus)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

// SyncPaymentStatus menyinkronkan status transaksi dengan Midtrans Core API secara server-side.
func (h *APIHandler) SyncPaymentStatus(w http.ResponseWriter, r *http.Request) {
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:syncpay:ip:"+ip, 30, 5*time.Minute, "Terlalu banyak permintaan pengecekan status pembayaran.") {
		return
	}

	var req struct {
		OrderID      string `json:"orderId"`
		ClientStatus string `json:"clientStatus"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format sinkronisasi pembayaran tidak valid"})
		return
	}
	orderID := strings.TrimSpace(req.OrderID)
	if orderID == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "orderId wajib diisi"})
		return
	}

	caller, _, _ := h.extractUser(r)
	canForceClientFail := false
	if caller != nil {
		if isAdminRole(caller.Role) || h.hasPermission(caller.Role, "ads:manage") {
			canForceClientFail = true
		} else if strings.HasPrefix(strings.ToUpper(orderID), "ADC-") {
			if camp, err := h.store.GetAdCampaignByOrderID(orderID); err == nil && camp != nil && camp.UserID == caller.ID {
				canForceClientFail = true
			}
		} else if strings.HasPrefix(strings.ToUpper(orderID), "MEM-") {
			if mo, err := h.store.GetMembershipOrderByID(orderID); err == nil && mo != nil && mo.UserID == caller.ID {
				canForceClientFail = true
			}
		} else if sp, err := h.store.GetSponsorAdByOrderID(orderID); err == nil && sp != nil && sp.SubmittedBy == caller.ID {
			canForceClientFail = true
		}
	}

	mc := service.NewMidtransClient(h.store)
	txStatus, fraud, _, statusErr := mc.CheckTransactionStatus(orderID)
	if statusErr != nil {
		if canForceClientFail && strings.EqualFold(strings.TrimSpace(req.ClientStatus), "failed") {
			txStatus = "failure"
		} else {
			h.writeJSON(w, http.StatusOK, map[string]interface{}{
				"success": false,
				"message": "Status pembayaran belum terkonfirmasi di Midtrans",
			})
			return
		}
	} else if txStatus == "pending" && canForceClientFail && strings.EqualFold(strings.TrimSpace(req.ClientStatus), "failed") {
		txStatus = "failure"
	}

	updated, err := h.applyMidtransOutcome(orderID, txStatus, fraud)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}

	resp := map[string]interface{}{
		"success":           true,
		"transactionStatus": txStatus,
		"data":              updated,
	}
	if caller != nil {
		if mo, ok := updated.(*model.MembershipOrder); ok && mo != nil && mo.PaymentStatus == "paid" && mo.UserID == caller.ID {
			if freshUser, uErr := h.store.GetUserByID(caller.ID); uErr == nil && freshUser != nil {
				resp["user"] = h.withUserPermissions(freshUser)
			}
		}
	}
	h.writeJSON(w, http.StatusOK, resp)
}

// AdminSyncPayments memeriksa seluruh tagihan yang masih unpaid ke Midtrans Core API dan memperbarui status lunas/gagal/ditolak secara otomatis.
func (h *APIHandler) AdminSyncPayments(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}

	mc := service.NewMidtransClient(h.store)
	updatedCount := 0
	checkedCount := 0

	if ads, err := h.store.ListSponsorAds(false); err == nil {
		for _, ad := range ads {
			if ad.PaymentStatus == "paid" || ad.PaymentStatus == "failed" || ad.Status == "rejected" || strings.TrimSpace(ad.OrderID) == "" {
				continue
			}
			if checkedCount >= 20 {
				break
			}
			checkedCount++
			txStatus, fraud, _, sErr := mc.CheckTransactionStatus(ad.OrderID)
			if sErr != nil {
				continue
			}
			if txStatus == "settlement" || txStatus == "capture" || txStatus == "deny" || txStatus == "cancel" || txStatus == "expire" || txStatus == "failure" {
				if _, upErr := h.applyMidtransOutcome(ad.OrderID, txStatus, fraud); upErr == nil {
					updatedCount++
				}
			}
		}
	}

	if orders, err := h.store.ListMembershipOrders(); err == nil {
		for _, mo := range orders {
			if mo.PaymentStatus != "unpaid" || strings.TrimSpace(mo.OrderID) == "" {
				continue
			}
			if checkedCount >= 30 {
				break
			}
			checkedCount++
			txStatus, fraud, _, sErr := mc.CheckTransactionStatus(mo.OrderID)
			if sErr != nil {
				continue
			}
			if txStatus == "settlement" || txStatus == "capture" || txStatus == "deny" || txStatus == "cancel" || txStatus == "expire" || txStatus == "failure" {
				if _, upErr := h.applyMidtransOutcome(mo.OrderID, txStatus, fraud); upErr == nil {
					updatedCount++
				}
			}
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":      true,
		"checkedCount": checkedCount,
		"updatedCount": updatedCount,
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
	ip := extractClientIP(r)
	if !h.enforceRateLimit(w, "rl:rec:ip:"+ip, 6, 15*time.Minute, "Terlalu banyak percobaan pemulihan laporan. Silakan tunggu beberapa menit.") {
		return
	}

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
	if updated != nil && updated.SubmittedBy != "" {
		if updated.Status == "active" {
			h.notifyUserAsync(
				updated.SubmittedBy,
				"sponsor_approved",
				"Iklan Sponsor Diaktifkan",
				fmt.Sprintf("Kampanye iklan \"%s\" sekarang aktif tayang.", updated.Title),
				"/dashboard/iklan",
			)
		} else if updated.Status == "rejected" {
			h.notifyUserAsync(
				updated.SubmittedBy,
				"sponsor_rejected",
				"Iklan Sponsor Ditolak",
				fmt.Sprintf("Kampanye iklan \"%s\" ditolak atau dinonaktifkan oleh Admin.", updated.Title),
				"/dashboard/iklan",
			)
		}
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminGetMidtransSettings(w http.ResponseWriter, r *http.Request) {
	caller, ok := h.requirePermission(w, r, "ads:manage")
	if !ok {
		return
	}
	cfg, err := h.store.GetMidtransSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	cfgCopy := *cfg
	if !strings.EqualFold(caller.Role, "super_admin") {
		cfgCopy.ServerKey = maskSecretValue(cfgCopy.ServerKey)
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    &cfgCopy,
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
	if strings.Contains(req.ServerKey, "••••") || strings.TrimSpace(req.ServerKey) == "" {
		if existingCfg, gErr := h.store.GetMidtransSettings(); gErr == nil && existingCfg != nil {
			req.ServerKey = existingCfg.ServerKey
		}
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
