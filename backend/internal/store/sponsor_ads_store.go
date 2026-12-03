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
	envGoogleClientID := strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID"))
	envMerchantID := strings.TrimSpace(os.Getenv("MIDTRANS_MERCHANT_ID"))
	envClientKey := strings.TrimSpace(os.Getenv("MIDTRANS_CLIENT_KEY"))
	envServerKey := strings.TrimSpace(os.Getenv("MIDTRANS_SERVER_KEY"))
	isProd := strings.EqualFold(strings.TrimSpace(os.Getenv("MIDTRANS_IS_PRODUCTION")), "true")
	return model.MidtransSettings{
		MerchantID:         envMerchantID,
		ClientKey:          envClientKey,
		ServerKey:          envServerKey,
		IsProduction:       isProd,
		AdRotationMode:     "weighted",
		GoogleClientID:     envGoogleClientID,
		GoogleLoginEnabled: envGoogleClientID != "",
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
	out.GoogleClientID = strings.TrimSpace(out.GoogleClientID)
	if out.GoogleClientID == "" {
		out.GoogleClientID = def.GoogleClientID
	}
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
			fs.recordTrafficHitLocked("adImpressions", 1)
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
			fs.recordTrafficHitLocked("adClicks", 1)
			_ = fs.persistSponsorAds()
			cp := fs.sponsorAds[i]
			return &cp, nil
		}
	}
	return nil, errors.New("iklan sponsor tidak ditemukan")
}

// DefaultSponsorAdPackages returns the default area-based self-serve sponsor ad packages.
func DefaultSponsorAdPackages() []model.SponsorAdPackage {
	return []model.SponsorAdPackage{
		{
			ID:               "area_artikel",
			Name:             "Iklan di Halaman Artikel",
			Badge:            "Area Artikel",
			Price:            1500000,
			Weight:           1,
			MaxImpressions:   10000,
			PlacementLabel:   "Di Halaman Artikel",
			DefaultPlacement: "article_all",
			Features: []string{
				"Tayang merata di halaman artikel (atas, tengah bacaan, bawah, & sidebar)",
				"Kuota 10.000 Impressions / 30 hari",
				"Harga flat untuk seluruh posisi di artikel",
			},
			Enabled: true,
		},
		{
			ID:               "area_beranda",
			Name:             "Iklan di Halaman Beranda",
			Badge:            "Area Beranda",
			Price:            2500000,
			Weight:           2,
			MaxImpressions:   12000,
			PlacementLabel:   "Di Halaman Beranda",
			DefaultPlacement: "landing_all",
			Features: []string{
				"Tampil strategis di Beranda utama (atas, bawah hero, & antar-artikel)",
				"Kuota 12.000 Impressions / 30 hari",
				"Prioritas rotasi 2x lebih sering",
			},
			Enabled: true,
		},
		{
			ID:               "area_popup",
			Name:             "Iklan Popup & Mengambang",
			Badge:            "High Impact",
			Price:            3500000,
			Weight:           3,
			MaxImpressions:   15000,
			PlacementLabel:   "Popup / Mengambang",
			DefaultPlacement: "popup_all",
			Features: []string{
				"Popup awal beranda, sticky banner bawah, & pojok mengambang",
				"Kuota 15.000 Impressions / 30 hari",
				"Visibilitas tinggi dengan bobot 3x",
			},
			Enabled: true,
		},
		{
			ID:               "area_semua",
			Name:             "Paket Semua Area",
			Badge:            "Terlengkap",
			Price:            5000000,
			Weight:           5,
			MaxImpressions:   30000,
			PlacementLabel:   "Semua Area",
			DefaultPlacement: "all",
			Features: []string{
				"Tayang di Halaman Beranda, seluruh Artikel, & Popup/Mengambang",
				"Prioritas bobot rotasi tertinggi (5x)",
				"Kuota 30.000 Impressions + laporan CTR real-time",
			},
			Recommended: true,
			Enabled:     true,
		},
	}
}

// NormalizeSponsorAdPackages validates and cleans admin-configured sponsor ad packages.
func NormalizeSponsorAdPackages(in []model.SponsorAdPackage) []model.SponsorAdPackage {
	if len(in) == 0 {
		return DefaultSponsorAdPackages()
	}
	seen := make(map[string]bool)
	out := make([]model.SponsorAdPackage, 0, len(in))
	for idx, item := range in {
		id := strings.ToLower(strings.TrimSpace(item.ID))
		if id == "" {
			id = fmt.Sprintf("pkg-%d", idx+1)
		}
		if seen[id] {
			continue
		}
		seen[id] = true

		name := strings.TrimSpace(item.Name)
		if name == "" {
			name = fmt.Sprintf("Paket Iklan %d", idx+1)
		}
		price := item.Price
		if price < 1000 {
			price = 1000
		}
		weight := item.Weight
		if weight < 1 {
			weight = 1
		}
		if weight > 100 {
			weight = 100
		}
		maxImp := item.MaxImpressions
		if maxImp < 0 {
			maxImp = 0
		}
		defPlace := strings.ToLower(strings.TrimSpace(item.DefaultPlacement))
		if defPlace == "" {
			defPlace = "all"
		}
		cleanFeatures := make([]string, 0, len(item.Features))
		for _, f := range item.Features {
			if tf := strings.TrimSpace(f); tf != "" {
				cleanFeatures = append(cleanFeatures, tf)
			}
		}
		out = append(out, model.SponsorAdPackage{
			ID:               id,
			Name:             name,
			Badge:            strings.TrimSpace(item.Badge),
			Price:            price,
			Weight:           weight,
			MaxImpressions:   maxImp,
			PlacementLabel:   strings.TrimSpace(item.PlacementLabel),
			DefaultPlacement: defPlace,
			Features:         cleanFeatures,
			Recommended:      item.Recommended,
			Enabled:          item.Enabled,
		})
	}
	if len(out) == 0 {
		return DefaultSponsorAdPackages()
	}
	return out
}

func (fs *FileStore) GetSponsorAdPackages() ([]model.SponsorAdPackage, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	if len(fs.sponsorAdPackages) == 0 {
		return DefaultSponsorAdPackages(), nil
	}
	out := make([]model.SponsorAdPackage, len(fs.sponsorAdPackages))
	copy(out, fs.sponsorAdPackages)
	return out, nil
}

func (fs *FileStore) UpdateSponsorAdPackages(pkgs []model.SponsorAdPackage) ([]model.SponsorAdPackage, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := NormalizeSponsorAdPackages(pkgs)
	fs.sponsorAdPackages = clean
	if data, err := json.MarshalIndent(clean, "", "  "); err == nil {
		_ = os.WriteFile(fs.sponsorAdPackagesPath, data, 0644)
	}
	out := make([]model.SponsorAdPackage, len(clean))
	copy(out, clean)
	return out, nil
}
