package store

import (
	"errors"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"

	"blog-backend/internal/model"
)

// DefaultMembershipPlans returns initial reader-friendly plans; Admin can customize or replace all fields via Dashboard.
func DefaultMembershipPlans() []model.MembershipPlan {
	return []model.MembershipPlan{
		{
			ID:           "weekly",
			Name:         "Pass 7 Hari",
			Price:        5000,
			DurationDays: 7,
			Description:  "Cocok untuk menamatkan series pilihan Anda tanpa iklan selama 7 hari.",
			Enabled:      true,
		},
		{
			ID:           "monthly",
			Name:         "Member Bulanan",
			Price:        15000,
			DurationDays: 30,
			Description:  "Buka seluruh series berbayar dan baca semua artikel bebas iklan selama 30 hari.",
			Badge:        "Paling Populer",
			Popular:      true,
			Enabled:      true,
		},
		{
			ID:           "yearly",
			Name:         "Member Tahunan",
			Price:        99000,
			DurationDays: 365,
			Description:  "Akses penuh seluruh konten eksklusif & bebas iklan sepanjang tahun.",
			Badge:        "Hemat 45%",
			Enabled:      true,
		},
	}
}

// NormalizeMembershipPlans validates and cleans Admin-submitted membership packages.
func NormalizeMembershipPlans(in []model.MembershipPlan) []model.MembershipPlan {
	if len(in) == 0 {
		return DefaultMembershipPlans()
	}
	seen := make(map[string]bool)
	out := make([]model.MembershipPlan, 0, len(in))
	for idx, item := range in {
		id := strings.ToLower(strings.TrimSpace(item.ID))
		if id == "" {
			id = fmt.Sprintf("plan-%d", idx+1)
		}
		if seen[id] {
			continue
		}
		seen[id] = true

		name := strings.TrimSpace(item.Name)
		if name == "" {
			name = fmt.Sprintf("Paket %d", idx+1)
		}
		price := item.Price
		if price < 1000 {
			price = 1000
		}
		days := item.DurationDays
		if days < 0 {
			days = 0
		}
		out = append(out, model.MembershipPlan{
			ID:           id,
			Name:         name,
			Price:        price,
			DurationDays: days,
			Description:  strings.TrimSpace(item.Description),
			Badge:        strings.TrimSpace(item.Badge),
			Popular:      item.Popular,
			Enabled:      item.Enabled,
		})
	}
	if len(out) == 0 {
		return DefaultMembershipPlans()
	}
	return out
}

func computeExtendedExpiry(currentTier string, currentExpiry *time.Time, durationDays int) *time.Time {
	if durationDays <= 0 {
		return nil
	}
	base := time.Now().UTC()
	if strings.EqualFold(currentTier, "premium") && currentExpiry != nil && currentExpiry.After(base) {
		base = *currentExpiry
	}
	exp := base.Add(time.Duration(durationDays) * 24 * time.Hour)
	return &exp
}

func (fs *FileStore) persistMembershipPlans() error {
	data, err := json.MarshalIndent(fs.membershipPlans, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.membershipPlansPath, data, 0644)
}

func (fs *FileStore) persistMembershipOrders() error {
	data, err := json.MarshalIndent(fs.membershipOrders, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.membershipOrdersPath, data, 0644)
}

func (fs *FileStore) GetMembershipPlans() ([]model.MembershipPlan, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	out := make([]model.MembershipPlan, len(fs.membershipPlans))
	copy(out, fs.membershipPlans)
	return NormalizeMembershipPlans(out), nil
}

func (fs *FileStore) UpdateMembershipPlans(plans []model.MembershipPlan) ([]model.MembershipPlan, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := NormalizeMembershipPlans(plans)
	fs.membershipPlans = clean
	if err := fs.persistMembershipPlans(); err != nil {
		return nil, err
	}
	out := make([]model.MembershipPlan, len(clean))
	copy(out, clean)
	return out, nil
}

func (fs *FileStore) CreateMembershipOrder(order model.MembershipOrder) (*model.MembershipOrder, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	now := time.Now().UTC()
	if strings.TrimSpace(order.ID) == "" {
		order.ID = fmt.Sprintf("mord-%d", now.UnixNano())
	}
	if order.CreatedAt.IsZero() {
		order.CreatedAt = now
	}
	fs.membershipOrders = append([]model.MembershipOrder{order}, fs.membershipOrders...)
	if err := fs.persistMembershipOrders(); err != nil {
		return nil, err
	}
	cp := order
	return &cp, nil
}

func (fs *FileStore) ListMembershipOrders() ([]model.MembershipOrder, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	out := make([]model.MembershipOrder, len(fs.membershipOrders))
	copy(out, fs.membershipOrders)
	return out, nil
}

func (fs *FileStore) ListMembershipOrdersByUser(userID string) ([]model.MembershipOrder, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	uid := strings.TrimSpace(userID)
	out := make([]model.MembershipOrder, 0)
	for _, o := range fs.membershipOrders {
		if o.UserID == uid && uid != "" {
			out = append(out, o)
		}
	}
	return out, nil
}

func (fs *FileStore) GetMembershipOrderByID(id string) (*model.MembershipOrder, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	key := strings.TrimSpace(id)
	for _, o := range fs.membershipOrders {
		if o.ID == key || strings.EqualFold(o.OrderID, key) {
			cp := o
			return &cp, nil
		}
	}
	return nil, errors.New("transaksi membership tidak ditemukan")
}

func (fs *FileStore) UpdateMembershipOrderPayment(orderIDOrID, paymentStatus string) (*model.MembershipOrder, *model.User, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	key := strings.TrimSpace(orderIDOrID)
	pay := strings.ToLower(strings.TrimSpace(paymentStatus))
	now := time.Now().UTC()

	for i := range fs.membershipOrders {
		if fs.membershipOrders[i].ID == key || strings.EqualFold(fs.membershipOrders[i].OrderID, key) {
			wasPaid := fs.membershipOrders[i].PaymentStatus == "paid"
			fs.membershipOrders[i].PaymentStatus = pay
			var updatedUser *model.User

			for uIdx := range fs.users {
				if fs.users[uIdx].ID == fs.membershipOrders[i].UserID {
					if pay == "paid" && !wasPaid {
						paidNow := now
						fs.membershipOrders[i].PaidAt = &paidNow
						exp := computeExtendedExpiry(
							fs.users[uIdx].SubscriptionTier,
							fs.users[uIdx].SubscriptionExpiresAt,
							fs.membershipOrders[i].DurationDays,
						)
						fs.membershipOrders[i].ExpiresAt = exp
						fs.users[uIdx].SubscriptionTier = "premium"
						fs.users[uIdx].SubscriptionExpiresAt = exp
						_ = fs.persistUsers()
					}
					uCopy := fs.users[uIdx]
					updatedUser = &uCopy
					break
				}
			}

			if pay == "paid" && fs.membershipOrders[i].PaidAt == nil {
				paidNow := now
				fs.membershipOrders[i].PaidAt = &paidNow
			}

			_ = fs.persistMembershipOrders()
			cp := fs.membershipOrders[i]
			return &cp, updatedUser, nil
		}
	}
	return nil, nil, errors.New("transaksi membership tidak ditemukan")
}
