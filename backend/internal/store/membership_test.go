package store

import (
	"path/filepath"
	"testing"
	"time"

	"blog-backend/internal/model"
)

func TestFileStoreMembershipPlansAndOrders(t *testing.T) {
	dir := t.TempDir()
	fs, err := NewFileStore(filepath.Join(dir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}

	plans, err := fs.GetMembershipPlans()
	if err != nil || len(plans) < 3 {
		t.Fatalf("expected default plans, got %d err=%v", len(plans), err)
	}

	updatedPlans, err := fs.UpdateMembershipPlans([]model.MembershipPlan{
		{
			ID:           "promo",
			Name:         "Promo Pelajar",
			Price:        9000,
			DurationDays: 30,
			Description:  "Harga promo dari admin dashboard",
			Enabled:      true,
		},
	})
	if err != nil || len(updatedPlans) != 1 || updatedPlans[0].Price != 9000 {
		t.Fatalf("UpdateMembershipPlans unexpected result: %+v err=%v", updatedPlans, err)
	}

	createdUser, err := fs.CreateUser(model.User{
		Name:             "Pembaca Biasa",
		Email:            "reader@example.com",
		PasswordHash:     "hash",
		Role:             "pembaca",
		SubscriptionTier: "free",
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}

	ord, err := fs.CreateMembershipOrder(model.MembershipOrder{
		UserID:        createdUser.ID,
		UserName:      createdUser.Name,
		UserEmail:     createdUser.Email,
		PlanID:        "promo",
		PlanName:      "Promo Pelajar",
		DurationDays:  30,
		Amount:        9000,
		PaymentStatus: "unpaid",
		OrderID:       "MEM-TEST-001",
	})
	if err != nil {
		t.Fatalf("CreateMembershipOrder failed: %v", err)
	}

	paidOrd, upgradedUser, err := fs.UpdateMembershipOrderPayment(ord.ID, "paid")
	if err != nil {
		t.Fatalf("UpdateMembershipOrderPayment failed: %v", err)
	}
	if paidOrd.PaymentStatus != "paid" || paidOrd.ExpiresAt == nil {
		t.Fatalf("expected paid order with ExpiresAt, got %+v", paidOrd)
	}
	if upgradedUser == nil || upgradedUser.SubscriptionTier != "premium" || upgradedUser.SubscriptionExpiresAt == nil {
		t.Fatalf("expected user upgraded to premium with expiry, got %+v", upgradedUser)
	}
	if upgradedUser.SubscriptionExpiresAt.Before(time.Now().UTC().Add(29 * 24 * time.Hour)) {
		t.Fatalf("expected expiry ~30 days out, got %v", upgradedUser.SubscriptionExpiresAt)
	}
}
