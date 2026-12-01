package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"blog-backend/internal/model"
	"blog-backend/internal/service"
)

// GetPublicMembershipPlans returns active membership plans configured by Admin in the database.
func (h *APIHandler) GetPublicMembershipPlans(w http.ResponseWriter, r *http.Request) {
	plans, err := h.store.GetMembershipPlans()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	active := make([]model.MembershipPlan, 0, len(plans))
	for _, p := range plans {
		if p.Enabled {
			active = append(active, p)
		}
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    active,
	})
}

// CreateMembershipCheckout creates a membership upgrade order + Midtrans Snap transaction for the signed-in reader.
func (h *APIHandler) CreateMembershipCheckout(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}

	var req struct {
		PlanID string `json:"planId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format checkout membership tidak valid"})
		return
	}
	targetID := strings.ToLower(strings.TrimSpace(req.PlanID))
	if targetID == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Pilih paket membership terlebih dahulu"})
		return
	}

	plans, err := h.store.GetMembershipPlans()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	var chosen *model.MembershipPlan
	for i := range plans {
		if strings.EqualFold(plans[i].ID, targetID) && plans[i].Enabled {
			chosen = &plans[i]
			break
		}
	}
	if chosen == nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Paket membership tidak ditemukan atau sedang nonaktif"})
		return
	}

	now := time.Now().UTC()
	orderID := fmt.Sprintf("MEM-%d-%s", now.Unix(), strings.ToUpper(randomHexToken(3)))
	mc := service.NewMidtransClient(h.store)
	snapToken, redirectURL, snapErr := mc.CreateSnapTransactionWithItem(
		orderID,
		chosen.Price,
		user.Name,
		user.Email,
		"",
		fmt.Sprintf("Member Premium: %s", chosen.Name),
	)

	created, err := h.store.CreateMembershipOrder(model.MembershipOrder{
		ID:            fmt.Sprintf("mord-%d", now.UnixNano()),
		UserID:        user.ID,
		UserName:      user.Name,
		UserEmail:     user.Email,
		PlanID:        chosen.ID,
		PlanName:      chosen.Name,
		DurationDays:  chosen.DurationDays,
		Amount:        chosen.Price,
		PaymentStatus: "unpaid",
		OrderID:       orderID,
		SnapToken:     snapToken,
		CreatedAt:     now,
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

// SimulatePayMembershipOrder marks a membership order as paid ONLY in non-production demo mode.
func (h *APIHandler) SimulatePayMembershipOrder(w http.ResponseWriter, r *http.Request) {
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

	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}

	id := strings.TrimSpace(r.PathValue("id"))
	existing, err := h.store.GetMembershipOrderByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if existing.UserID != user.ID && !isAdminRole(user.Role) && !h.hasPermission(user.Role, "ads:manage") {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Anda tidak berhak memproses transaksi ini"})
		return
	}

	order, updatedUser, err := h.store.UpdateMembershipOrderPayment(id, "paid")
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if order != nil {
		h.notifyUserAsync(
			order.UserID,
			"membership_paid",
			"Membership Premium Aktif!",
			fmt.Sprintf("Paket %s berhasil diaktifkan.", order.PlanName),
			"/profile",
		)
	}

	resp := map[string]interface{}{
		"success": true,
		"data":    order,
	}
	if updatedUser != nil {
		resp["user"] = h.withUserPermissions(updatedUser)
	}
	h.writeJSON(w, http.StatusOK, resp)
}

// MyMembershipOrders lists the signed-in reader's membership upgrade transactions.
func (h *APIHandler) MyMembershipOrders(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	orders, err := h.store.ListMembershipOrdersByUser(user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    orders,
	})
}

func (h *APIHandler) AdminGetMembershipPlans(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !h.hasPermission(user.Role, "ads:manage") && !h.hasPermission(user.Role, "users:manage") {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses admin diperlukan"})
		return
	}
	plans, err := h.store.GetMembershipPlans()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    plans,
	})
}

func (h *APIHandler) AdminUpdateMembershipPlans(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !h.hasPermission(user.Role, "ads:manage") && !h.hasPermission(user.Role, "users:manage") {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses admin diperlukan"})
		return
	}
	var req struct {
		Plans []model.MembershipPlan `json:"plans"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format paket membership tidak valid"})
		return
	}
	saved, err := h.store.UpdateMembershipPlans(req.Plans)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    saved,
	})
}

func (h *APIHandler) AdminListMembershipOrders(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	list, err := h.store.ListMembershipOrders()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    list,
	})
}

func (h *APIHandler) AdminConfirmMembershipOrder(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "ads:manage"); !ok {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	order, updatedUser, err := h.store.UpdateMembershipOrderPayment(id, "paid")
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if order != nil {
		h.notifyUserAsync(
			order.UserID,
			"membership_paid",
			"Membership Premium Dikonfirmasi!",
			fmt.Sprintf("Admin telah mengonfirmasi paket %s Anda.", order.PlanName),
			"/profile",
		)
	}
	resp := map[string]interface{}{
		"success": true,
		"data":    order,
	}
	if updatedUser != nil {
		resp["user"] = h.withUserPermissions(updatedUser)
	}
	h.writeJSON(w, http.StatusOK, resp)
}
