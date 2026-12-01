package handler

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"strings"
	"time"

	"blog-backend/internal/model"
	"blog-backend/internal/service"
	"blog-backend/internal/store"
)

func randomCampaignHex(nBytes int) string {
	b := make([]byte, nBytes)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// decodeStaticWebPDimensions reads RIFF/WEBP VP8, VP8L, or VP8X headers and rejects animated WebP.
func decodeStaticWebPDimensions(data []byte) (int, int, bool, error) {
	if len(data) < 30 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return 0, 0, false, errors.New("bukan file WebP yang valid")
	}
	chunk := string(data[12:16])
	switch chunk {
	case "VP8 ":
		if len(data) < 30 || data[23] != 0x9d || data[24] != 0x01 || data[25] != 0x2a {
			return 0, 0, false, errors.New("header WebP VP8 tidak valid")
		}
		w := int(data[26]) | (int(data[27]&0x3f) << 8)
		h := int(data[28]) | (int(data[29]&0x3f) << 8)
		return w, h, false, nil
	case "VP8L":
		if len(data) < 25 || data[20] != 0x2f {
			return 0, 0, false, errors.New("header WebP VP8L tidak valid")
		}
		b0, b1, b2, b3 := uint32(data[21]), uint32(data[22]), uint32(data[23]), uint32(data[24])
		bits := b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)
		w := int(bits&0x3fff) + 1
		h := int((bits>>14)&0x3fff) + 1
		return w, h, false, nil
	case "VP8X":
		if len(data) < 30 {
			return 0, 0, false, errors.New("header WebP VP8X tidak valid")
		}
		flags := data[20]
		isAnimated := (flags & 0x02) != 0
		if isAnimated || bytes.Contains(data, []byte("ANIM")) {
			return 0, 0, true, nil
		}
		w := 1 + int(data[24]) + (int(data[25]) << 8) + (int(data[26]) << 16)
		h := 1 + int(data[27]) + (int(data[28]) << 8) + (int(data[29]) << 16)
		return w, h, false, nil
	default:
		return 0, 0, false, errors.New("format chunk WebP tidak dikenali")
	}
}

func validateAdCreativeBytes(data []byte, reqWidth, reqHeight int) (contentType string, w, h int, code string, httpStatus int, msg string) {
	if len(data) == 0 {
		return "", 0, 0, "INVALID_TYPE", http.StatusBadRequest, "File gambar kosong."
	}
	if len(data) > store.MaxAdCreativeBytes {
		return "", 0, 0, "FILE_TOO_LARGE", http.StatusRequestEntityTooLarge, "Ukuran file melebihi 150 KB."
	}

	ct := http.DetectContentType(data)
	switch ct {
	case "image/jpeg", "image/png":
		if ct == "image/png" {
			headLen := len(data)
			if headLen > 4096 {
				headLen = 4096
			}
			if bytes.Contains(data[:headLen], []byte("acTL")) {
				return "", 0, 0, "INVALID_TYPE", http.StatusUnsupportedMediaType, "Gunakan gambar JPG, PNG, atau WebP statis (bukan animasi)."
			}
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil || cfg.Width <= 0 || cfg.Height <= 0 {
			return "", 0, 0, "INVALID_TYPE", http.StatusUnsupportedMediaType, "File gambar rusak atau tidak dapat dibaca."
		}
		w, h = cfg.Width, cfg.Height
		contentType = ct
	case "image/webp":
		ww, hh, anim, err := decodeStaticWebPDimensions(data)
		if err != nil {
			return "", 0, 0, "INVALID_TYPE", http.StatusUnsupportedMediaType, "File WebP rusak atau tidak valid."
		}
		if anim {
			return "", 0, 0, "INVALID_TYPE", http.StatusUnsupportedMediaType, "Gunakan gambar JPG, PNG, atau WebP statis (bukan animasi)."
		}
		w, h = ww, hh
		contentType = "image/webp"
	default:
		return "", 0, 0, "INVALID_TYPE", http.StatusUnsupportedMediaType, "Gunakan gambar JPG, PNG, atau WebP statis."
	}

	if w != reqWidth || h != reqHeight {
		return "", w, h, "INVALID_DIMENSIONS", http.StatusUnprocessableEntity, fmt.Sprintf("File %d × %d px. Slot perlu %d × %d px.", w, h, reqWidth, reqHeight)
	}
	return contentType, w, h, "", 0, ""
}

func (h *APIHandler) writeAdError(w http.ResponseWriter, status int, code, msg string, extra map[string]interface{}) {
	payload := map[string]interface{}{
		"error": msg,
		"code":  code,
	}
	for k, v := range extra {
		payload[k] = v
	}
	h.writeJSON(w, status, payload)
}

func (h *APIHandler) GetAdCatalog(w http.ResponseWriter, r *http.Request) {
	includeDisabled := false
	if r.URL.Query().Get("all") == "1" {
		if user, _, _ := h.extractUser(r); user != nil && (isAdminRole(user.Role) || h.hasPermission(user.Role, "ads:manage")) {
			includeDisabled = true
		}
	}
	cat, err := h.store.GetAdCatalog(includeDisabled)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    cat,
	})
}

func (h *APIHandler) AdminUpdateAdCatalog(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	var req struct {
		Slots    []model.AdCatalogSlot    `json:"slots"`
		Packages []model.AdCatalogPackage `json:"packages"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format katalog iklan tidak valid"})
		return
	}
	updated, err := h.store.UpdateAdCatalog(req.Slots, req.Packages)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) ListMyAdCampaigns(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	items, err := h.store.ListAdCampaignsByUser(user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    items,
	})
}

func (h *APIHandler) CreateMyAdDraft(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	var req struct {
		ID           string `json:"id,omitempty"`
		CampaignName string `json:"campaignName"`
		SlotID       string `json:"slotId"`
		PackageID    string `json:"packageId"`
		TargetURL    string `json:"targetUrl"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload draf tidak valid"})
		return
	}
	name := strings.TrimSpace(req.CampaignName)
	if name == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Nama kampanye wajib diisi"})
		return
	}
	targetURL, urlOK := sanitizePublicLinkURL(req.TargetURL)
	if !urlOK {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL tujuan wajib diawali http:// atau https://"})
		return
	}

	cat, err := h.store.GetAdCatalog(false)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	var chosenSlot *model.AdCatalogSlot
	for i := range cat.Slots {
		if cat.Slots[i].ID == strings.TrimSpace(req.SlotID) {
			chosenSlot = &cat.Slots[i]
			break
		}
	}
	if chosenSlot == nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Slot iklan tidak tersedia atau sedang nonaktif"})
		return
	}
	var chosenPkg *model.AdCatalogPackage
	for i := range cat.Packages {
		if cat.Packages[i].ID == strings.TrimSpace(req.PackageID) {
			chosenPkg = &cat.Packages[i]
			break
		}
	}
	if chosenPkg == nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Paket iklan tidak tersedia atau sedang nonaktif"})
		return
	}

	lockedPrice := store.ComputeAdCampaignPrice(*chosenSlot, *chosenPkg)

	if strings.TrimSpace(req.ID) != "" {
		existing, err := h.store.GetAdCampaignByID(strings.TrimSpace(req.ID))
		if err != nil {
			h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
			return
		}
		if existing.UserID != user.ID {
			h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses ditolak"})
			return
		}
		if existing.PaymentStatus == model.AdPaymentPaid {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Kampanye yang sudah dibayar tidak dapat diubah"})
			return
		}
		slotChanged := existing.SlotID != chosenSlot.ID || existing.SpecVersion != chosenSlot.SpecVersion
		existing.CampaignName = name
		existing.SlotID = chosenSlot.ID
		existing.SlotName = chosenSlot.Name
		existing.PlacementKey = chosenSlot.PlacementKey
		existing.SlotWidth = chosenSlot.Width
		existing.SlotHeight = chosenSlot.Height
		existing.SpecVersion = chosenSlot.SpecVersion
		existing.PackageID = chosenPkg.ID
		existing.PackageName = chosenPkg.Name
		existing.TargetImpressions = chosenPkg.TargetImpressions
		existing.DurationDays = chosenPkg.DurationDays
		existing.LockedPrice = lockedPrice
		if targetURL != "" {
			existing.TargetURL = targetURL
		}
		if slotChanged {
			// Invalidate old creative binding until re-uploaded for new slot dimensions
			existing.ActiveMaterialID = ""
			existing.ActiveImageURL = ""
			existing.MaterialStatus = model.AdMaterialDraft
		}
		updated, err := h.store.UpdateAdCampaignDraft(existing.ID, *existing)
		if err != nil {
			h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success":     true,
			"slotChanged": slotChanged,
			"data":        updated,
		})
		return
	}

	draft := model.AdCampaign{
		UserID:            user.ID,
		UserName:          user.Name,
		UserEmail:         user.Email,
		CampaignName:      name,
		SlotID:            chosenSlot.ID,
		SlotName:          chosenSlot.Name,
		PlacementKey:      chosenSlot.PlacementKey,
		SlotWidth:         chosenSlot.Width,
		SlotHeight:        chosenSlot.Height,
		SpecVersion:       chosenSlot.SpecVersion,
		PackageID:         chosenPkg.ID,
		PackageName:       chosenPkg.Name,
		TargetImpressions: chosenPkg.TargetImpressions,
		DurationDays:      chosenPkg.DurationDays,
		LockedPrice:       lockedPrice,
		TargetURL:         targetURL,
		MaterialStatus:    model.AdMaterialDraft,
		PaymentStatus:     model.AdPaymentUnpaid,
		CampaignStatus:    model.AdCampaignDraft,
	}
	created, err := h.store.CreateAdCampaignDraft(draft)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    created,
	})
}

func (h *APIHandler) GetMyAdCampaignDetail(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	detail, err := h.store.GetAdCampaignDetail(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	isAdmin := isAdminRole(user.Role) || h.hasPermission(user.Role, "ads:manage")
	if detail.Campaign.UserID != user.ID && !isAdmin {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses ditolak"})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    detail,
	})
}

func (h *APIHandler) UploadMyAdCreative(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !h.enforceRateLimit(w, "rl:adcreative:"+user.ID, 30, 10*time.Minute, "Terlalu banyak unggah materi iklan. Silakan tunggu sebentar.") {
		return
	}

	id := r.PathValue("id")
	c, err := h.store.GetAdCampaignByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if c.UserID != user.ID {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses ditolak"})
		return
	}
	if c.PaymentStatus == model.AdPaymentPaid {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Kampanye yang sudah lunas tidak dapat mengganti materi"})
		return
	}

	// Verify slot is still active and spec version hasn't changed
	cat, err := h.store.GetAdCatalog(false)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	var activeSlot *model.AdCatalogSlot
	for i := range cat.Slots {
		if cat.Slots[i].ID == c.SlotID {
			activeSlot = &cat.Slots[i]
			break
		}
	}
	if activeSlot == nil || activeSlot.SpecVersion != c.SpecVersion {
		h.writeAdError(w, http.StatusConflict, "SLOT_SPEC_CHANGED", "Pilihan slot berubah. Pilih ulang slot.", nil)
		return
	}

	// Enforce 150 KB asset cap before reading full multipart body (+ 64 KB form field overhead)
	r.Body = http.MaxBytesReader(w, r.Body, int64(store.MaxAdCreativeBytes+64*1024))
	if err := r.ParseMultipartForm(int64(store.MaxAdCreativeBytes + 64*1024)); err != nil {
		h.writeAdError(w, http.StatusRequestEntityTooLarge, "FILE_TOO_LARGE", "Ukuran file melebihi 150 KB.", nil)
		return
	}

	file, _, err := r.FormFile("file")
	if err != nil {
		h.writeAdError(w, http.StatusBadRequest, "MISSING_FILE", "File banner wajib disertakan.", nil)
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, int64(store.MaxAdCreativeBytes+1)))
	if err != nil {
		h.writeAdError(w, http.StatusBadRequest, "READ_FAILED", "Gagal membaca file banner.", nil)
		return
	}

	ct, wPx, hPx, errCode, errStatus, errMsg := validateAdCreativeBytes(data, activeSlot.Width, activeSlot.Height)
	if errCode != "" {
		h.writeAdError(w, errStatus, errCode, errMsg, map[string]interface{}{
			"actualWidth":    wPx,
			"actualHeight":   hPx,
			"requiredWidth":  activeSlot.Width,
			"requiredHeight": activeSlot.Height,
		})
		return
	}

	targetURL, urlOK := sanitizePublicLinkURL(r.FormValue("targetUrl"))
	if !urlOK {
		h.writeAdError(w, http.StatusBadRequest, "INVALID_URL", "URL tujuan banner wajib diawali http:// atau https://.", nil)
		return
	}
	if targetURL == "" {
		targetURL = c.TargetURL
	}
	if targetURL == "" {
		h.writeAdError(w, http.StatusBadRequest, "INVALID_URL", "URL tujuan banner wajib diisi dengan awalan http:// atau https://.", nil)
		return
	}

	matID := randomCampaignHex(8)
	mat := model.AdMaterialVersion{
		ID:          "mat-" + matID,
		CampaignID:  c.ID,
		ImageURL:    "/api/ads/creatives/mat-" + matID,
		ImageData:   base64.StdEncoding.EncodeToString(data),
		ContentType: ct,
		Width:       wPx,
		Height:      hPx,
		SizeBytes:   len(data),
		TargetURL:   targetURL,
		Status:      "submitted",
	}
	createdMat, err := h.store.AddAdMaterialVersion(mat, true)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"message": "Banner valid.",
		"data":    createdMat,
	})
}

func (h *APIHandler) SubmitMyAdCampaign(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	c, err := h.store.GetAdCampaignByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if c.UserID != user.ID {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses ditolak"})
		return
	}
	if c.ActiveMaterialID == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Unggah materi banner yang valid terlebih dahulu sebelum mengirim review"})
		return
	}
	if cleanURL, ok := sanitizePublicLinkURL(c.TargetURL); !ok || cleanURL == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL tujuan banner wajib diisi"})
		return
	}

	mat, err := h.store.GetAdMaterialByID(c.ActiveMaterialID)
	if err != nil || mat.Width != c.SlotWidth || mat.Height != c.SlotHeight {
		h.writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "Materi tidak sesuai dengan dimensi slot. Silakan unggah ulang banner."})
		return
	}

	updated, err := h.store.SubmitAdCampaignForReview(id, user.ID, user.Name, user.Role)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	h.notifyUsersByPermission(
		"ads:manage",
		user.ID,
		"ad_review_pending",
		"Permintaan Review Iklan Baru",
		fmt.Sprintf("%s mengirim kampanye \"%s\" (%s · %s) untuk direview.", user.Name, updated.CampaignName, updated.SlotName, updated.PackageName),
		"/admin/iklan",
	)

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminReviewAdCampaign(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "ads:manage")
	if !ok {
		return
	}
	id := r.PathValue("id")
	var req model.AdCampaignReviewRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format review tidak valid"})
		return
	}
	decision := strings.ToLower(strings.TrimSpace(req.Decision))
	note := strings.TrimSpace(req.Note)
	if (decision == "revision" || decision == "reject") && note == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Catatan review wajib diisi jika meminta revisi atau menolak materi"})
		return
	}
	updated, err := h.store.ReviewAdCampaign(id, decision, note, admin.ID, admin.Name, admin.Role)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	switch decision {
	case "approve":
		h.notifyUserAsync(
			updated.UserID,
			"ad_material_approved",
			"Materi Iklan Disetujui!",
			fmt.Sprintf("Kampanye \"%s\" sudah disetujui dan siap dibayar di menu Iklan Saya.", updated.CampaignName),
			"/dashboard?tab=ads",
		)
	case "revision":
		h.notifyUserAsync(
			updated.UserID,
			"ad_material_revision",
			"Materi Iklan Perlu Revisi",
			fmt.Sprintf("Kampanye \"%s\" perlu revisi: %s", updated.CampaignName, note),
			"/dashboard?tab=ads",
		)
	case "reject":
		h.notifyUserAsync(
			updated.UserID,
			"ad_material_rejected",
			"Materi Iklan Ditolak",
			fmt.Sprintf("Kampanye \"%s\" ditolak: %s", updated.CampaignName, note),
			"/dashboard?tab=ads",
		)
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) CheckoutMyAdCampaign(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	c, err := h.store.GetAdCampaignByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if c.UserID != user.ID {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses ditolak"})
		return
	}
	if c.MaterialStatus != model.AdMaterialApproved {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Materi iklan harus disetujui Admin terlebih dahulu sebelum pembayaran"})
		return
	}
	if c.PaymentStatus == model.AdPaymentPaid {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Kampanye ini sudah lunas"})
		return
	}

	var req model.AdCampaignCheckoutRequest
	_ = json.NewDecoder(r.Body).Decode(&req)

	startAt := time.Now()
	if strings.TrimSpace(req.ScheduleStart) != "" {
		if t, err := time.Parse("2006-01-02", strings.TrimSpace(req.ScheduleStart)); err == nil {
			if t.After(startAt) {
				startAt = t
			}
		} else if t, err := time.Parse(time.RFC3339, strings.TrimSpace(req.ScheduleStart)); err == nil {
			if t.After(startAt) {
				startAt = t
			}
		}
	}
	dur := c.DurationDays
	if dur <= 0 {
		dur = 30
	}
	endAt := startAt.Add(time.Duration(dur) * 24 * time.Hour)
	payExpires := time.Now().Add(15 * time.Minute)
	orderID := fmt.Sprintf("ADC-%d-%s", time.Now().Unix(), strings.ToUpper(randomCampaignHex(3)))

	mc := service.NewMidtransClient(h.store)
	itemName := fmt.Sprintf("Iklan %s (%s)", c.SlotName, c.PackageName)
	snapToken, _, snapErr := mc.CreateSnapTransactionWithItem(orderID, c.LockedPrice, user.Name, user.Email, "", itemName)
	if snapErr != nil {
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Gagal membuat transaksi Midtrans: " + snapErr.Error()})
		return
	}

	updated, err := h.store.CreateAdCampaignCheckout(id, orderID, snapToken, startAt, endAt, payExpires, user.ID, user.Name, user.Role)
	if err != nil {
		if errors.Is(err, store.ErrSlotFull) {
			nextWeek := startAt.Add(7 * 24 * time.Hour).Format("2006-01-02")
			nextMonth := startAt.Add(30 * 24 * time.Hour).Format("2006-01-02")
			h.writeAdError(w, http.StatusConflict, "SLOT_FULL", "Kapasitas slot penuh pada jadwal yang dipilih. Pilih tanggal mulai lain.", map[string]interface{}{
				"suggestedDates": []string{nextWeek, nextMonth},
			})
			return
		}
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"orderId":   orderID,
		"snapToken": snapToken,
		"data":      updated,
	})
}

func (h *APIHandler) ExtendMyAdCampaign(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	updated, err := h.store.ExtendAdCampaignOnce(id, user.ID, user.Name, user.Role)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) GetMyAdCampaignReport(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	detail, err := h.store.GetAdCampaignDetail(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	isAdmin := isAdminRole(user.Role) || h.hasPermission(user.Role, "ads:manage")
	if detail.Campaign.UserID != user.ID && !isAdmin {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses ditolak"})
		return
	}

	c := detail.Campaign
	ctr := 0.0
	if c.ValidImpressions > 0 {
		ctr = (float64(c.ValidClicks) / float64(c.ValidImpressions)) * 100
	}
	remaining := c.TargetImpressions - c.ValidImpressions
	if remaining < 0 {
		remaining = 0
	}

	if strings.EqualFold(r.URL.Query().Get("format"), "csv") {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=\"laporan-iklan-%s.csv\"", c.ID))
		cw := csv.NewWriter(w)
		_ = cw.Write([]string{"ID Kampanye", "Nama Kampanye", "Slot", "Paket", "Harga (Rp)", "Impresi Valid", "Target Impresi", "Sisa Kuota", "Klik Valid", "CTR (%)", "Status Materi", "Status Bayar", "Status Kampanye"})
		_ = cw.Write([]string{
			c.ID,
			c.CampaignName,
			c.SlotName,
			c.PackageName,
			fmt.Sprintf("%d", c.LockedPrice),
			fmt.Sprintf("%d", c.ValidImpressions),
			fmt.Sprintf("%d", c.TargetImpressions),
			fmt.Sprintf("%d", remaining),
			fmt.Sprintf("%d", c.ValidClicks),
			fmt.Sprintf("%.2f", ctr),
			c.MaterialStatus,
			c.PaymentStatus,
			c.CampaignStatus,
		})
		cw.Flush()
		return
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"campaign":             c,
			"ctr":                  ctr,
			"remainingImpressions": remaining,
			"materials":            detail.Materials,
			"auditLogs":            detail.AuditLogs,
		},
	})
}

func (h *APIHandler) AdminGetAdCampaignOverview(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	campaigns, auditLogs, reservations, err := h.store.ListAllAdCampaigns()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	cat, _ := h.store.GetAdCatalog(true)

	now := time.Now()
	needReviewCount := 0
	awaitingPaymentAmount := int64(0)
	paidThisMonthAmount := int64(0)
	activeCount := 0
	underDeliveredCount := 0

	for _, c := range campaigns {
		if c.MaterialStatus == model.AdMaterialPendingReview {
			needReviewCount++
		}
		if c.MaterialStatus == model.AdMaterialApproved && (c.PaymentStatus == model.AdPaymentUnpaid || c.PaymentStatus == model.AdPaymentPending) {
			awaitingPaymentAmount += c.LockedPrice
		}
		if c.PaymentStatus == model.AdPaymentPaid && c.PaidAt != nil && c.PaidAt.Year() == now.Year() && c.PaidAt.Month() == now.Month() {
			paidThisMonthAmount += c.LockedPrice
		}
		if c.CampaignStatus == model.AdCampaignActive {
			activeCount++
		}
		if c.CampaignStatus == model.AdCampaignUnderDelivered {
			underDeliveredCount++
		}
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"summary": map[string]interface{}{
				"needReviewCount":       needReviewCount,
				"awaitingPaymentAmount": awaitingPaymentAmount,
				"paidThisMonthAmount":   paidThisMonthAmount,
				"activeCount":           activeCount,
				"underDeliveredCount":   underDeliveredCount,
			},
			"campaigns":    campaigns,
			"auditLogs":    auditLogs,
			"reservations": reservations,
			"catalog":      cat,
		},
	})
}

func (h *APIHandler) AdminManageAdCampaign(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "ads:manage")
	if !ok {
		return
	}
	id := r.PathValue("id")
	var req model.AdCampaignAdminActionRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format aksi tidak valid"})
		return
	}
	updated, err := h.store.AdminUpdateAdCampaign(id, req, admin.ID, admin.Name, admin.Role)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) ServeAdCreative(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	mat, err := h.store.GetAdMaterialByID(id)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	c, err := h.store.GetAdCampaignByID(mat.CampaignID)
	if err != nil {
		http.NotFound(w, r)
		return
	}

	isPublic := c.CampaignStatus == model.AdCampaignActive || c.CampaignStatus == model.AdCampaignCompleted || c.CampaignStatus == model.AdCampaignUnderDelivered
	if !isPublic {
		caller, _, _ := h.extractUser(r)
		if caller == nil || (caller.ID != c.UserID && !isAdminRole(caller.Role) && !h.hasPermission(caller.Role, "ads:manage")) {
			http.Error(w, "Akses materi privat ditolak", http.StatusForbidden)
			return
		}
	}

	raw, err := base64.StdEncoding.DecodeString(mat.ImageData)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", mat.ContentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if isPublic {
		w.Header().Set("Cache-Control", "public, max-age=86400")
	} else {
		w.Header().Set("Cache-Control", "private, no-store")
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(raw)
}

func (h *APIHandler) ServeAdCampaignsForPlacement(w http.ResponseWriter, r *http.Request) {
	placement := strings.TrimSpace(r.URL.Query().Get("placement"))
	articleSlug := strings.TrimSpace(r.URL.Query().Get("slug"))
	campaigns, err := h.store.ListServableAdCampaigns(placement)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	out := make([]model.AdServedCampaign, 0, len(campaigns))
	viewerKey := extractClientIP(r)
	for _, c := range campaigns {
		tokStr := "imp-" + randomCampaignHex(12)
		_ = h.store.IssueAdValidToken(model.AdValidToken{
			Token:       tokStr,
			CampaignID:  c.ID,
			SlotID:      c.SlotID,
			ArticleSlug: articleSlug,
			ViewerKey:   viewerKey,
			Consumed:    false,
			ExpiresAt:   time.Now().Add(30 * time.Minute),
			CreatedAt:   time.Now(),
		})
		out = append(out, model.AdServedCampaign{
			CampaignID:      c.ID,
			CampaignName:    c.CampaignName,
			SlotID:          c.SlotID,
			PlacementKey:    c.PlacementKey,
			Width:           c.SlotWidth,
			Height:          c.SlotHeight,
			ImageURL:        c.ActiveImageURL,
			TargetURL:       c.TargetURL,
			ImpressionToken: tokStr,
		})
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    out,
	})
}

func (h *APIHandler) TrackAdCampaignEvent(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var req struct {
		EventType       string `json:"eventType"` // "impression" | "click"
		ImpressionToken string `json:"impressionToken"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload tracking tidak valid"})
		return
	}
	switch strings.ToLower(strings.TrimSpace(req.EventType)) {
	case "impression":
		if strings.TrimSpace(req.ImpressionToken) == "" {
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "impressionToken wajib diisi"})
			return
		}
		updated, counted, err := h.store.ConsumeAdValidImpression(strings.TrimSpace(req.ImpressionToken), id)
		if err != nil {
			h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
			return
		}
		if counted {
			_ = h.store.RecordTrafficHit("ad_impressions", 1)
		}
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"counted": counted,
			"data":    updated,
		})
	case "click":
		updated, err := h.store.RecordAdValidClick(id)
		if err != nil {
			h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
			return
		}
		_ = h.store.RecordTrafficHit("ad_clicks", 1)
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"data":    updated,
		})
	default:
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "eventType harus impression atau click"})
	}
}
