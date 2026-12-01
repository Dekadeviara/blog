package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"sort"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func DefaultRevenueShareSettings() model.RevenueShareSettings {
	return model.RevenueShareSettings{
		Enabled:              true,
		CreatorSharePct:      60,
		MinWithdraw:          50000,
		WithdrawFee:          2500,
		PayoutStartDay:       1,
		PayoutEndDay:         5,
		ExcludeAdminFromPool: true,
	}
}

func NormalizeRevenueShareSettings(in model.RevenueShareSettings) model.RevenueShareSettings {
	out := in
	if out.CreatorSharePct < 0 {
		out.CreatorSharePct = 0
	}
	if out.CreatorSharePct > 95 {
		out.CreatorSharePct = 95
	}
	if out.MinWithdraw < 10000 {
		out.MinWithdraw = 10000
	}
	// Migrate legacy records created before withdrawFee & payout window existed
	if out.PayoutStartDay == 0 && out.PayoutEndDay == 0 {
		if out.WithdrawFee == 0 {
			out.WithdrawFee = 2500
		}
		out.PayoutStartDay = 1
		out.PayoutEndDay = 5
	}
	if out.WithdrawFee < 0 {
		out.WithdrawFee = 0
	}
	if out.PayoutStartDay < 1 || out.PayoutStartDay > 28 {
		out.PayoutStartDay = 1
	}
	if out.PayoutEndDay < out.PayoutStartDay || out.PayoutEndDay > 31 {
		out.PayoutEndDay = 5
	}
	return out
}

var indoMonths = [...]string{
	"", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
	"Juli", "Agustus", "September", "Oktober", "November", "Desember",
}

func computeNextPayoutWindow(now time.Time, startDay, endDay int) string {
	loc := time.FixedZone("WIB", 7*3600)
	local := now.In(loc)
	if startDay <= 0 {
		startDay = 1
	}
	if endDay < startDay {
		endDay = 5
	}
	target := local
	if local.Day() > endDay {
		target = time.Date(local.Year(), local.Month()+1, 1, 0, 0, 0, 0, loc)
	}
	return fmt.Sprintf("%d–%d %s %d", startDay, endDay, indoMonths[int(target.Month())], target.Year())
}

func buildNewCreatorPayout(
	user model.User,
	summary model.CreatorRevenueSummary,
	amount int64,
	bankName, accountNo, accountName string,
) (model.CreatorPayout, error) {
	settings := NormalizeRevenueShareSettings(summary.Settings)
	if amount < settings.MinWithdraw {
		return model.CreatorPayout{}, fmt.Errorf("minimal penarikan Rp %d", settings.MinWithdraw)
	}
	if amount > summary.AvailableBalance {
		return model.CreatorPayout{}, errors.New("saldo siap tarik tidak mencukupi")
	}
	fee := settings.WithdrawFee
	if amount <= fee {
		return model.CreatorPayout{}, fmt.Errorf("nominal penarikan harus lebih besar dari biaya admin Rp %d", fee)
	}
	now := time.Now().UTC()
	return model.CreatorPayout{
		ID:           fmt.Sprintf("pay-%d", now.UnixNano()),
		UserID:       user.ID,
		UserName:     user.Name,
		UserEmail:    user.Email,
		Amount:       amount,
		AdminFee:     fee,
		NetAmount:    amount - fee,
		ScheduledFor: computeNextPayoutWindow(now, settings.PayoutStartDay, settings.PayoutEndDay),
		BankName:     strings.TrimSpace(bankName),
		AccountNo:    strings.TrimSpace(accountNo),
		AccountName:  strings.TrimSpace(accountName),
		Status:       "pending",
		CreatedAt:    now,
	}, nil
}

func defaultRevenueShareState() model.RevenueShareState {
	return model.RevenueShareState{
		Settings:    DefaultRevenueShareSettings(),
		MonthlyRead: make(map[string]map[string]int64),
		SeenKeys:    make(map[string]string),
		Settlements: []model.MonthlySettlement{},
		Payouts:     []model.CreatorPayout{},
	}
}

func normalizeRevenueShareState(in model.RevenueShareState) model.RevenueShareState {
	out := in
	out.Settings = NormalizeRevenueShareSettings(out.Settings)
	if out.MonthlyRead == nil {
		out.MonthlyRead = make(map[string]map[string]int64)
	}
	if out.SeenKeys == nil {
		out.SeenKeys = make(map[string]string)
	}
	if out.Settlements == nil {
		out.Settlements = []model.MonthlySettlement{}
	}
	if out.Payouts == nil {
		out.Payouts = []model.CreatorPayout{}
	}
	return out
}

func normalizeMonthString(month string) string {
	m := strings.TrimSpace(month)
	if len(m) == 7 && m[4] == '-' {
		if _, err := time.Parse("2006-01", m); err == nil {
			return m
		}
	}
	return time.Now().Format("2006-01")
}

// computeMonthMembershipRevenue menghitung total pendapatan membership (paid) yang dialokasikan ke bulan target (YYYY-MM).
// Paket multi-bulan (>= 60 hari) dirata-ratakan per bulan agar adil bagi pool bulanan.
func computeMonthMembershipRevenue(orders []model.MembershipOrder, targetMonth string) int64 {
	targetTime, err := time.Parse("2006-01", targetMonth)
	if err != nil {
		return 0
	}
	var total int64
	for _, o := range orders {
		if !strings.EqualFold(o.PaymentStatus, "paid") || o.Amount <= 0 {
			continue
		}
		paidAt := o.CreatedAt
		if o.PaidAt != nil && !o.PaidAt.IsZero() {
			paidAt = *o.PaidAt
		}
		startMonth := time.Date(paidAt.Year(), paidAt.Month(), 1, 0, 0, 0, 0, time.UTC)

		months := 1
		if o.DurationDays >= 60 {
			months = int(math.Round(float64(o.DurationDays) / 30.0))
			if months < 1 {
				months = 1
			}
		} else if o.DurationDays == 0 {
			// Lifetime pass dibagi 12 bulan untuk pool bulanan
			months = 12
		}

		diffMonths := (targetTime.Year()-startMonth.Year())*12 + int(targetTime.Month()-startMonth.Month())
		if diffMonths >= 0 && diffMonths < months {
			total += o.Amount / int64(months)
		}
	}
	return total
}

func buildMonthPreview(
	state model.RevenueShareState,
	orders []model.MembershipOrder,
	users []model.User,
	month string,
) model.RevenueShareMonthPreview {
	m := normalizeMonthString(month)
	for _, s := range state.Settlements {
		if s.Month == m {
			return model.RevenueShareMonthPreview{
				Month:           s.Month,
				TotalRevenue:    s.TotalRevenue,
				CreatorSharePct: s.CreatorSharePct,
				CreatorPool:     s.CreatorPool,
				PlatformShare:   s.PlatformShare,
				TotalValidViews: s.TotalValidViews,
				IsFinalized:     true,
				Entries:         s.Entries,
			}
		}
	}

	userByID := make(map[string]model.User, len(users))
	for _, u := range users {
		userByID[u.ID] = u
	}

	totalRev := computeMonthMembershipRevenue(orders, m)
	pct := state.Settings.CreatorSharePct
	creatorPool := (totalRev * int64(pct)) / 100
	platformShare := totalRev - creatorPool

	authorMap := state.MonthlyRead[m]
	eligibleViews := make(map[string]int64, len(authorMap))
	var totalViews int64
	for authorID, v := range authorMap {
		if v <= 0 {
			continue
		}
		if state.Settings.ExcludeAdminFromPool {
			if u, ok := userByID[authorID]; ok {
				role := strings.ToLower(strings.TrimSpace(u.Role))
				if role == "admin" || role == "super_admin" {
					continue
				}
			}
		}
		eligibleViews[authorID] = v
		totalViews += v
	}

	entries := make([]model.AuthorShareEntry, 0, len(eligibleViews))
	for authorID, views := range eligibleViews {
		u := userByID[authorID]
		name := u.Name
		if strings.TrimSpace(name) == "" {
			name = authorID
		}
		sharePct := 0.0
		var amt int64
		if totalViews > 0 {
			sharePct = math.Round((float64(views)/float64(totalViews))*10000) / 100
			amt = (creatorPool * views) / totalViews
		}
		entries = append(entries, model.AuthorShareEntry{
			UserID:     authorID,
			UserName:   name,
			UserEmail:  u.Email,
			ValidViews: views,
			SharePct:   sharePct,
			Amount:     amt,
		})
	}
	sort.Slice(entries, func(i, j int) bool {
		return entries[i].ValidViews > entries[j].ValidViews
	})

	return model.RevenueShareMonthPreview{
		Month:           m,
		TotalRevenue:    totalRev,
		CreatorSharePct: pct,
		CreatorPool:     creatorPool,
		PlatformShare:   platformShare,
		TotalValidViews: totalViews,
		IsFinalized:     false,
		Entries:         entries,
	}
}

func pruneOldSeenKeys(seen map[string]string) {
	cutoff := time.Now().AddDate(0, 0, -45).Format("2006-01-02")
	for k, d := range seen {
		if d < cutoff {
			delete(seen, k)
		}
	}
}

func buildCreatorSummary(
	state model.RevenueShareState,
	orders []model.MembershipOrder,
	users []model.User,
	userID string,
) model.CreatorRevenueSummary {
	currentMonth := time.Now().Format("2006-01")
	preview := buildMonthPreview(state, orders, users, currentMonth)

	var monthViews, estimatedAmt int64
	for _, e := range preview.Entries {
		if e.UserID == userID {
			monthViews = e.ValidViews
			estimatedAmt = e.Amount
			break
		}
	}

	var totalFinalized, totalWithdrawn, pendingWithdraw int64
	for _, s := range state.Settlements {
		for _, e := range s.Entries {
			if e.UserID == userID {
				totalFinalized += e.Amount
			}
		}
	}

	userPayouts := make([]model.CreatorPayout, 0)
	for _, p := range state.Payouts {
		if p.UserID != userID {
			continue
		}
		userPayouts = append(userPayouts, p)
		switch p.Status {
		case "paid":
			totalWithdrawn += p.Amount
		case "pending":
			pendingWithdraw += p.Amount
		}
	}
	sort.Slice(userPayouts, func(i, j int) bool {
		return userPayouts[i].CreatedAt.After(userPayouts[j].CreatedAt)
	})

	avail := totalFinalized - totalWithdrawn - pendingWithdraw
	if avail < 0 {
		avail = 0
	}

	return model.CreatorRevenueSummary{
		Settings:         state.Settings,
		CurrentMonth:     currentMonth,
		MonthValidViews:  monthViews,
		MonthPool:        preview.CreatorPool,
		TotalMonthViews:  preview.TotalValidViews,
		EstimatedAmount:  estimatedAmt,
		TotalFinalized:   totalFinalized,
		TotalWithdrawn:   totalWithdrawn,
		PendingWithdraw:  pendingWithdraw,
		AvailableBalance: avail,
		Payouts:          userPayouts,
	}
}

func (fs *FileStore) persistRevenueShare() error {
	data, err := json.MarshalIndent(fs.revenueShareState, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.revenueSharePath, data, 0644)
}

func (fs *FileStore) GetRevenueShareSettings() (*model.RevenueShareSettings, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	s := NormalizeRevenueShareSettings(fs.revenueShareState.Settings)
	return &s, nil
}

func (fs *FileStore) UpdateRevenueShareSettings(cfg model.RevenueShareSettings) (*model.RevenueShareSettings, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := NormalizeRevenueShareSettings(cfg)
	fs.revenueShareState.Settings = clean
	_ = fs.persistRevenueShare()
	return &clean, nil
}

func (fs *FileStore) RecordPaidArticleValidView(slug, viewerID string) (bool, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	if !fs.revenueShareState.Settings.Enabled || strings.TrimSpace(viewerID) == "" {
		return false, nil
	}

	var target *model.Article
	for i := range fs.articles {
		if fs.articles[i].Slug == slug {
			target = &fs.articles[i]
			break
		}
	}
	if target == nil || !target.IsPaid || target.Status != "published" || strings.TrimSpace(target.SubmittedBy) == "" {
		return false, nil
	}
	if target.SubmittedBy == viewerID {
		return false, nil
	}

	now := time.Now()
	month := now.Format("2006-01")
	day := now.Format("2006-01-02")
	key := fmt.Sprintf("%s|%s|%s|%s", month, target.ID, viewerID, day)
	if _, exists := fs.revenueShareState.SeenKeys[key]; exists {
		return false, nil
	}

	pruneOldSeenKeys(fs.revenueShareState.SeenKeys)
	fs.revenueShareState.SeenKeys[key] = day
	if fs.revenueShareState.MonthlyRead[month] == nil {
		fs.revenueShareState.MonthlyRead[month] = make(map[string]int64)
	}
	fs.revenueShareState.MonthlyRead[month][target.SubmittedBy]++
	_ = fs.persistRevenueShare()
	return true, nil
}

func (fs *FileStore) GetAdminRevenueShareOverview(month string) (*model.RevenueShareMonthPreview, []model.MonthlySettlement, []model.CreatorPayout, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	preview := buildMonthPreview(fs.revenueShareState, fs.membershipOrders, fs.users, month)
	settlements := append([]model.MonthlySettlement{}, fs.revenueShareState.Settlements...)
	sort.Slice(settlements, func(i, j int) bool {
		return settlements[i].Month > settlements[j].Month
	})
	payouts := append([]model.CreatorPayout{}, fs.revenueShareState.Payouts...)
	sort.Slice(payouts, func(i, j int) bool {
		return payouts[i].CreatedAt.After(payouts[j].CreatedAt)
	})
	return &preview, settlements, payouts, nil
}

func (fs *FileStore) FinalizeMonthlyRevenueShare(month, adminID string) (*model.MonthlySettlement, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	m := normalizeMonthString(month)
	for _, s := range fs.revenueShareState.Settlements {
		if s.Month == m {
			return nil, fmt.Errorf("bulan %s sudah pernah ditutup buku", m)
		}
	}
	preview := buildMonthPreview(fs.revenueShareState, fs.membershipOrders, fs.users, m)
	settlement := model.MonthlySettlement{
		Month:           preview.Month,
		TotalRevenue:    preview.TotalRevenue,
		CreatorSharePct: preview.CreatorSharePct,
		CreatorPool:     preview.CreatorPool,
		PlatformShare:   preview.PlatformShare,
		TotalValidViews: preview.TotalValidViews,
		Entries:         preview.Entries,
		FinalizedAt:     time.Now().UTC(),
		FinalizedBy:     adminID,
	}
	fs.revenueShareState.Settlements = append(fs.revenueShareState.Settlements, settlement)
	_ = fs.persistRevenueShare()
	return &settlement, nil
}

func (fs *FileStore) GetCreatorRevenueSummary(userID string) (*model.CreatorRevenueSummary, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	summary := buildCreatorSummary(fs.revenueShareState, fs.membershipOrders, fs.users, userID)
	return &summary, nil
}

func (fs *FileStore) CreateCreatorPayout(user model.User, amount int64, bankName, accountNo, accountName string) (*model.CreatorPayout, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	summary := buildCreatorSummary(fs.revenueShareState, fs.membershipOrders, fs.users, user.ID)
	payout, err := buildNewCreatorPayout(user, summary, amount, bankName, accountNo, accountName)
	if err != nil {
		return nil, err
	}
	fs.revenueShareState.Payouts = append(fs.revenueShareState.Payouts, payout)
	_ = fs.persistRevenueShare()
	return &payout, nil
}

func (fs *FileStore) ProcessCreatorPayout(id, status, note string) (*model.CreatorPayout, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	st := strings.ToLower(strings.TrimSpace(status))
	if st != "paid" && st != "rejected" {
		return nil, errors.New("status payout harus 'paid' atau 'rejected'")
	}
	for i := range fs.revenueShareState.Payouts {
		if fs.revenueShareState.Payouts[i].ID == id {
			now := time.Now().UTC()
			fs.revenueShareState.Payouts[i].Status = st
			fs.revenueShareState.Payouts[i].Note = strings.TrimSpace(note)
			fs.revenueShareState.Payouts[i].ProcessedAt = &now
			_ = fs.persistRevenueShare()
			cp := fs.revenueShareState.Payouts[i]
			return &cp, nil
		}
	}
	return nil, errors.New("data penarikan tidak ditemukan")
}
