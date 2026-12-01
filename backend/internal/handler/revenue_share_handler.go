package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func userHasActivePremium(u *model.User) bool {
	if u == nil {
		return false
	}
	if isAdminRole(u.Role) {
		return true
	}
	if !strings.EqualFold(u.SubscriptionTier, "premium") {
		return false
	}
	if u.SubscriptionExpiresAt != nil && u.SubscriptionExpiresAt.Before(time.Now().UTC()) {
		return false
	}
	return true
}

// RecordPaidValidView mencatat view valid dari pembaca Member Premium pada artikel berbayar (maks 1x/user/artikel/hari, bukan penulis sendiri).
func (h *APIHandler) RecordPaidValidView(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !userHasActivePremium(user) {
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success":  true,
			"recorded": false,
		})
		return
	}
	slug := strings.TrimSpace(r.PathValue("slug"))
	if slug == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Slug artikel tidak valid"})
		return
	}
	recorded, err := h.store.RecordPaidArticleValidView(slug, user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":  true,
		"recorded": recorded,
	})
}

func (h *APIHandler) GetRevenueShareSettings(w http.ResponseWriter, r *http.Request) {
	cfg, err := h.store.GetRevenueShareSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    cfg,
	})
}

func (h *APIHandler) AdminGetRevenueShareOverview(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	month := strings.TrimSpace(r.URL.Query().Get("month"))
	cfg, err := h.store.GetRevenueShareSettings()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	preview, settlements, payouts, err := h.store.GetAdminRevenueShareOverview(month)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"settings":    cfg,
			"preview":     preview,
			"settlements": settlements,
			"payouts":     payouts,
		},
	})
}

func (h *APIHandler) AdminUpdateRevenueShareSettings(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	var req model.RevenueShareSettings
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format pengaturan bagi hasil tidak valid"})
		return
	}
	updated, err := h.store.UpdateRevenueShareSettings(req)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) AdminFinalizeRevenueShare(w http.ResponseWriter, r *http.Request) {
	adminUser, ok := h.requirePermission(w, r, "ads:manage")
	if !ok {
		return
	}
	var req struct {
		Month string `json:"month"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	settlement, err := h.store.FinalizeMonthlyRevenueShare(req.Month, adminUser.ID)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    settlement,
	})
}

func (h *APIHandler) AdminProcessCreatorPayout(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	var req struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}
	updated, err := h.store.ProcessCreatorPayout(id, req.Status, req.Note)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if updated != nil && updated.UserID != "" {
		if updated.Status == "paid" {
			h.notifyUserAsync(
				updated.UserID,
				"withdraw_paid",
				"Withdraw Saldo Ditransfer!",
				fmt.Sprintf("Penarikan bersih Rp %d ke %s (%s) telah selesai ditransfer.", updated.NetAmount, updated.BankName, updated.AccountNo),
				"/dashboard/artikel",
			)
		} else if updated.Status == "rejected" {
			h.notifyUserAsync(
				updated.UserID,
				"withdraw_rejected",
				"Pengajuan Withdraw Ditolak",
				fmt.Sprintf("Pengajuan withdraw Rp %d ditolak dan saldo dikembalikan. %s", updated.Amount, updated.Note),
				"/dashboard/artikel",
			)
		}
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}

func (h *APIHandler) MyRevenueShare(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	summary, err := h.store.GetCreatorRevenueSummary(user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    summary,
	})
}

func (h *APIHandler) RequestCreatorWithdraw(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	var req struct {
		Amount      int64  `json:"amount"`
		BankName    string `json:"bankName"`
		AccountNo   string `json:"accountNo"`
		AccountName string `json:"accountName"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format penarikan tidak valid"})
		return
	}
	if strings.TrimSpace(req.BankName) == "" || strings.TrimSpace(req.AccountNo) == "" || strings.TrimSpace(req.AccountName) == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Nama bank/e-wallet, nomor rekening, dan atas nama wajib diisi"})
		return
	}
	payout, err := h.store.CreateCreatorPayout(*user, req.Amount, req.BankName, req.AccountNo, req.AccountName)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.notifyUsersByPermission(
		"ads:manage",
		user.ID,
		"withdraw_requested",
		"Pengajuan Withdraw Baru",
		fmt.Sprintf("%s mengajukan withdraw Rp %d (net Rp %d • jadwal %s).", user.Name, payout.Amount, payout.NetAmount, payout.ScheduledFor),
		"/admin/keuangan",
	)
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    payout,
	})
}
