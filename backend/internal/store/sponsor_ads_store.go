package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func defaultMidtransSettings() model.MidtransSettings {
	return model.MidtransSettings{
		MerchantID:     "G098935550",
		ClientKey:      "SB-Mid-client-m5l0_wQCmxM0mOBG",
		ServerKey:      "SB-Mid-server-lFU0nRa_FT2XS9EPEUd8APgt",
		IsProduction:   false,
		AdRotationMode: "weighted",
	}
}

func normalizeMidtransSettings(cfg model.MidtransSettings) model.MidtransSettings {
	def := defaultMidtransSettings()
	out := cfg
	out.MerchantID = strings.TrimSpace(out.MerchantID)
	if out.MerchantID == "" {
		out.MerchantID = def.MerchantID
	}
	out.ClientKey = strings.TrimSpace(out.ClientKey)
	if out.ClientKey == "" {
		out.ClientKey = def.ClientKey
	}
	out.ServerKey = strings.TrimSpace(out.ServerKey)
	if out.ServerKey == "" {
		out.ServerKey = def.ServerKey
	}
	out.AdRotationMode = NormalizeAdRotationMode(out.AdRotationMode)
	return out
}

func (fs *FileStore) persistMidtransSettings() error {
	data, err := json.MarshalIndent(fs.midtransSettings, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.midtransSettingsPath, data, 0644)
}

func (fs *FileStore) persistSponsorAds() error {
	data, err := json.MarshalIndent(fs.sponsorAds, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.sponsorAdsPath, data, 0644)
}

func (fs *FileStore) GetMidtransSettings() (*model.MidtransSettings, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	out := normalizeMidtransSettings(fs.midtransSettings)
	out.AdRotationMode = NormalizeAdRotationMode(fs.adRotationMode)
	return &out, nil
}

func (fs *FileStore) UpdateMidtransSettings(cfg model.MidtransSettings) (*model.MidtransSettings, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := normalizeMidtransSettings(cfg)
	fs.midtransSettings = clean
	fs.adRotationMode = clean.AdRotationMode
	_ = fs.persistMidtransSettings()
	if data, err := json.MarshalIndent(model.AdRotationSettings{RotationMode: clean.AdRotationMode}, "", "  "); err == nil {
		_ = os.WriteFile(fs.adSettingsPath, data, 0644)
	}
	return &clean, nil
}

func (fs *FileStore) CreateSponsorAd(ad model.SponsorAd) (*model.SponsorAd, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	now := time.Now().UTC()
	if strings.TrimSpace(ad.ID) == "" {
		ad.ID = fmt.Sprintf("spad-%d", now.UnixNano())
	}
	if ad.StartDate.IsZero() {
		ad.StartDate = now
	}
	if ad.CreatedAt.IsZero() {
		ad.CreatedAt = now
	}
	if ad.EndDate == nil {
		end := ad.StartDate.Add(30 * 24 * time.Hour)
		ad.EndDate = &end
	}
	fs.sponsorAds = append([]model.SponsorAd{ad}, fs.sponsorAds...)
	if err := fs.persistSponsorAds(); err != nil {
		return nil, err
	}
	cp := ad
	return &cp, nil
}

func (fs *FileStore) ListSponsorAds(activeOnly bool) ([]model.SponsorAd, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	now := time.Now().UTC()
	out := make([]model.SponsorAd, 0, len(fs.sponsorAds))
	for _, ad := range fs.sponsorAds {
		if activeOnly {
			if ad.Status != "active" {
				continue
			}
			if !ad.StartDate.IsZero() && now.Before(ad.StartDate) {
				continue
			}
			if ad.EndDate != nil && now.After(*ad.EndDate) {
				continue
			}
			if ad.MaxImpressions > 0 && ad.Impressions >= ad.MaxImpressions {
				continue
			}
		}
		out = append(out, ad)
	}
	return out, nil
}

func (fs *FileStore) ListSponsorAdsByUser(userID string) ([]model.SponsorAd, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	uid := strings.TrimSpace(userID)
	out := make([]model.SponsorAd, 0)
	for _, ad := range fs.sponsorAds {
		if ad.SubmittedBy == uid && uid != "" {
			out = append(out, ad)
		}
	}
	return out, nil
}

func (fs *FileStore) GetSponsorAdByID(id string) (*model.SponsorAd, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	for _, ad := range fs.sponsorAds {
		if ad.ID == strings.TrimSpace(id) {
			cp := ad
			return &cp, nil
		}
	}
	return nil, errors.New("iklan sponsor tidak ditemukan")
}

func (fs *FileStore) GetSponsorAdByOrderID(orderID string) (*model.SponsorAd, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	for _, ad := range fs.sponsorAds {
		if ad.OrderID == strings.TrimSpace(orderID) {
			cp := ad
			return &cp, nil
		}
	}
	return nil, errors.New("order iklan tidak ditemukan")
}

func (fs *FileStore) GetSponsorAdBySecretToken(token string) (*model.SponsorAd, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	clean := strings.TrimSpace(token)
	for _, ad := range fs.sponsorAds {
		if ad.SecretToken == clean || strings.EqualFold(ad.OrderID, clean) {
			cp := ad
			return &cp, nil
		}
	}
	return nil, errors.New("laporan iklan tidak ditemukan atau kode token/order tidak valid")
}

// NormalizeSponsorPhone strips non-digits and normalizes leading Indonesian 62 prefix to 0.
func NormalizeSponsorPhone(raw string) string {
	var digits strings.Builder
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			digits.WriteRune(r)
		}
	}
	s := digits.String()
	if strings.HasPrefix(s, "62") && len(s) > 4 {
		s = "0" + s[2:]
	}
	return s
}

func (fs *FileStore) RecoverSponsorAds(email, whatsapp string) ([]model.SponsorAd, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	targetEmail := strings.ToLower(strings.TrimSpace(email))
	targetPhone := NormalizeSponsorPhone(whatsapp)
	if targetEmail == "" || len(targetPhone) < 8 {
		return nil, errors.New("email dan nomor WhatsApp wajib diisi dengan benar")
	}
	out := make([]model.SponsorAd, 0)
	for _, ad := range fs.sponsorAds {
		if strings.EqualFold(strings.TrimSpace(ad.Email), targetEmail) &&
			NormalizeSponsorPhone(ad.Whatsapp) == targetPhone {
			out = append(out, ad)
		}
	}
	return out, nil
}

func (fs *FileStore) UpdateSponsorAdPayment(orderIDOrID, paymentStatus, status string) (*model.SponsorAd, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	key := strings.TrimSpace(orderIDOrID)
	now := time.Now().UTC()
	for i := range fs.sponsorAds {
		if fs.sponsorAds[i].ID == key || fs.sponsorAds[i].OrderID == key {
			fs.sponsorAds[i].PaymentStatus = strings.TrimSpace(paymentStatus)
			fs.sponsorAds[i].Status = strings.TrimSpace(status)
			if fs.sponsorAds[i].Status == "active" {
				fs.sponsorAds[i].StartDate = now
				end := now.Add(30 * 24 * time.Hour)
				fs.sponsorAds[i].EndDate = &end
			}
			_ = fs.persistSponsorAds()
			cp := fs.sponsorAds[i]
			return &cp, nil
		}
	}
	return nil, errors.New("iklan sponsor tidak ditemukan")
}

func (fs *FileStore) UpdateSponsorAdStatus(id string, req model.SponsorAdStatusUpdate) (*model.SponsorAd, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	key := strings.TrimSpace(id)
	for i := range fs.sponsorAds {
		if fs.sponsorAds[i].ID == key {
			if req.Status != nil && strings.TrimSpace(*req.Status) != "" {
				fs.sponsorAds[i].Status = strings.ToLower(strings.TrimSpace(*req.Status))
			}
			if req.PaymentStatus != nil && strings.TrimSpace(*req.PaymentStatus) != "" {
				fs.sponsorAds[i].PaymentStatus = strings.ToLower(strings.TrimSpace(*req.PaymentStatus))
			}
			if req.Weight != nil && *req.Weight >= 1 {
				fs.sponsorAds[i].Weight = *req.Weight
			}
			if req.MaxImpressions != nil && *req.MaxImpressions >= 0 {
				fs.sponsorAds[i].MaxImpressions = *req.MaxImpressions
			}
			_ = fs.persistSponsorAds()
			cp := fs.sponsorAds[i]
			return &cp, nil
		}
	}
	return nil, errors.New("iklan sponsor tidak ditemukan")
}

func (fs *FileStore) IncrementSponsorAdImpression(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	key := strings.TrimSpace(id)
	for i := range fs.sponsorAds {
		if fs.sponsorAds[i].ID == key {
			fs.sponsorAds[i].Impressions++
			if fs.sponsorAds[i].MaxImpressions > 0 && fs.sponsorAds[i].Impressions >= fs.sponsorAds[i].MaxImpressions {
				fs.sponsorAds[i].Status = "completed"
			}
			_ = fs.persistSponsorAds()
			return nil
		}
	}
	return nil
}

func (fs *FileStore) IncrementSponsorAdClick(id string) (*model.SponsorAd, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	key := strings.TrimSpace(id)
	for i := range fs.sponsorAds {
		if fs.sponsorAds[i].ID == key {
			fs.sponsorAds[i].Clicks++
			_ = fs.persistSponsorAds()
			cp := fs.sponsorAds[i]
			return &cp, nil
		}
	}
	return nil, errors.New("iklan sponsor tidak ditemukan")
}
