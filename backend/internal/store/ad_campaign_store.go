package store

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"blog-backend/internal/model"
)

const MaxAdCreativeBytes = 150 * 1024 // 150 KB

var ErrSlotFull = errors.New("kapasitas slot pada periode ini penuh")

func DefaultAdCatalogSlots() []model.AdCatalogSlot {
	return []model.AdCatalogSlot{
		{
			ID:                 "in_article",
			Name:               "Tengah Artikel",
			PlacementKey:       "article_in_content",
			LocationDesc:       "Di sela isi artikel · desktop dan mobile",
			DeviceScope:        "desktop_mobile",
			Width:              300,
			Height:             250,
			PriceMultiplierPct: 100,
			MaxActiveCampaigns: 3,
			SpecVersion:        1,
			Enabled:            true, // MVP aktif
			SortOrder:          1,
		},
		{
			ID:                 "mobile_feed",
			Name:               "Banner Mobile",
			PlacementKey:       "landing_mobile_feed",
			LocationDesc:       "Di antara kartu daftar artikel · mobile",
			DeviceScope:        "mobile",
			Width:              320,
			Height:             100,
			PriceMultiplierPct: 100,
			MaxActiveCampaigns: 3,
			SpecVersion:        1,
			Enabled:            true, // MVP aktif
			SortOrder:          2,
		},
		{
			ID:                 "sidebar_article",
			Name:               "Sidebar Artikel",
			PlacementKey:       "article_sidebar_top",
			LocationDesc:       "Kolom kanan artikel · desktop",
			DeviceScope:        "desktop",
			Width:              300,
			Height:             250,
			PriceMultiplierPct: 100,
			MaxActiveCampaigns: 3,
			SpecVersion:        1,
			Enabled:            false,
			SortOrder:          3,
		},
		{
			ID:                 "article_top",
			Name:               "Atas Artikel",
			PlacementKey:       "article_top",
			LocationDesc:       "Setelah judul dan penulis · desktop",
			DeviceScope:        "desktop",
			Width:              728,
			Height:             90,
			PriceMultiplierPct: 100,
			MaxActiveCampaigns: 3,
			SpecVersion:        1,
			Enabled:            false,
			SortOrder:          4,
		},
		{
			ID:                 "home_billboard",
			Name:               "Billboard Beranda",
			PlacementKey:       "landing_below_hero",
			LocationDesc:       "Bawah hero, sebelum daftar artikel · desktop",
			DeviceScope:        "desktop",
			Width:              970,
			Height:             250,
			PriceMultiplierPct: 150,
			MaxActiveCampaigns: 3,
			SpecVersion:        1,
			Enabled:            false,
			SortOrder:          5,
		},
		{
			ID:                 "sidebar_premium",
			Name:               "Sidebar Premium",
			PlacementKey:       "article_sidebar_premium",
			LocationDesc:       "Atas kolom kanan artikel · desktop",
			DeviceScope:        "desktop",
			Width:              300,
			Height:             600,
			PriceMultiplierPct: 150,
			MaxActiveCampaigns: 3,
			SpecVersion:        1,
			Enabled:            false,
			SortOrder:          6,
		},
		{
			ID:                 "home_below_nav",
			Name:               "Leaderboard Bawah Navigasi Kategori",
			PlacementKey:       "landing_below_categories",
			LocationDesc:       "Tepat di bawah navigasi kategori, di atas kategori pertama · beranda",
			DeviceScope:        "desktop_mobile",
			Width:              970,
			Height:             120,
			PriceMultiplierPct: 130,
			MaxActiveCampaigns: 3,
			SpecVersion:        1,
			Enabled:            true,
			SortOrder:          7,
		},
		{
			ID:                 "home_after_categories",
			Name:               "Leaderboard Bawah Kategori Terakhir",
			PlacementKey:       "landing_after_categories",
			LocationDesc:       "Tepat setelah blok kategori terakhir di navigasi · beranda",
			DeviceScope:        "desktop_mobile",
			Width:              970,
			Height:             120,
			PriceMultiplierPct: 120,
			MaxActiveCampaigns: 3,
			SpecVersion:        1,
			Enabled:            true,
			SortOrder:          8,
		},
	}
}

func DefaultAdCatalogPackages() []model.AdCatalogPackage {
	return []model.AdCatalogPackage{
		{
			ID:                "starter_5k",
			Name:              "Starter",
			TargetImpressions: 5000,
			BasePrice:         150000,
			DurationDays:      30,
			Enabled:           true, // MVP aktif
			SortOrder:         1,
		},
		{
			ID:                "growth_15k",
			Name:              "Growth",
			TargetImpressions: 15000,
			BasePrice:         375000,
			DurationDays:      30,
			Enabled:           true, // MVP aktif
			SortOrder:         2,
		},
		{
			ID:                "scale_30k",
			Name:              "Scale",
			TargetImpressions: 30000,
			BasePrice:         660000,
			DurationDays:      30,
			Enabled:           false,
			SortOrder:         3,
		},
	}
}

func ComputeAdCampaignPrice(slot model.AdCatalogSlot, pkg model.AdCatalogPackage) int64 {
	mult := slot.PriceMultiplierPct
	if mult <= 0 {
		mult = 100
	}
	return (pkg.BasePrice * int64(mult)) / 100
}

func randomAdStoreID(prefix string) string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%s-%s", prefix, hex.EncodeToString(b))
}

func reservationsOverlap(aStart, aEnd, bStart, bEnd time.Time) bool {
	return aStart.Before(bEnd) && bStart.Before(aEnd)
}

func syncAdCampaignLifecycle(c *model.AdCampaign, now time.Time) bool {
	changed := false
	if c.PaymentStatus == model.AdPaymentPaid && c.MaterialStatus == model.AdMaterialApproved {
		if c.CampaignStatus == model.AdCampaignScheduled && c.ScheduleStart != nil && !now.Before(*c.ScheduleStart) {
			c.CampaignStatus = model.AdCampaignActive
			c.UpdatedAt = now
			changed = true
		}
		if c.CampaignStatus == model.AdCampaignActive {
			if c.TargetImpressions > 0 && c.ValidImpressions >= c.TargetImpressions {
				c.CampaignStatus = model.AdCampaignCompleted
				c.UpdatedAt = now
				changed = true
			} else if c.ScheduleEnd != nil && now.After(*c.ScheduleEnd) {
				c.CampaignStatus = model.AdCampaignUnderDelivered
				c.UpdatedAt = now
				changed = true
			}
		}
	}
	return changed
}

type adCampaignsFileData struct {
	Slots        []model.AdCatalogSlot     `json:"slots"`
	Packages     []model.AdCatalogPackage  `json:"packages"`
	Campaigns    []model.AdCampaign        `json:"campaigns"`
	Materials    []model.AdMaterialVersion `json:"materials"`
	Reservations []model.AdReservation     `json:"reservations"`
	Tokens       []model.AdValidToken      `json:"tokens"`
	AuditLogs    []model.AdAuditLog        `json:"auditLogs"`
}

func (fs *FileStore) adCampaignsFilePath() string {
	return filepath.Join(filepath.Dir(fs.filePath), "ad_campaigns.json")
}

func (fs *FileStore) loadAdCampaignsData() (adCampaignsFileData, error) {
	path := fs.adCampaignsFilePath()
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return adCampaignsFileData{
				Slots:    DefaultAdCatalogSlots(),
				Packages: DefaultAdCatalogPackages(),
			}, nil
		}
		return adCampaignsFileData{}, err
	}
	var d adCampaignsFileData
	if err := json.Unmarshal(raw, &d); err != nil {
		return adCampaignsFileData{
			Slots:    DefaultAdCatalogSlots(),
			Packages: DefaultAdCatalogPackages(),
		}, nil
	}
	if len(d.Slots) == 0 {
		d.Slots = DefaultAdCatalogSlots()
	}
	if len(d.Packages) == 0 {
		d.Packages = DefaultAdCatalogPackages()
	}
	return d, nil
}

func (fs *FileStore) saveAdCampaignsData(d adCampaignsFileData) error {
	path := fs.adCampaignsFilePath()
	_ = os.MkdirAll(filepath.Dir(path), 0o755)
	b, err := json.MarshalIndent(d, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, b, 0o644)
}

func (fs *FileStore) GetAdCatalog(includeDisabled bool) (*model.AdCatalogResponse, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	slots := make([]model.AdCatalogSlot, 0, len(d.Slots))
	for _, s := range d.Slots {
		if includeDisabled || s.Enabled {
			slots = append(slots, s)
		}
	}
	pkgs := make([]model.AdCatalogPackage, 0, len(d.Packages))
	for _, p := range d.Packages {
		if includeDisabled || p.Enabled {
			pkgs = append(pkgs, p)
		}
	}
	sort.Slice(slots, func(i, j int) bool { return slots[i].SortOrder < slots[j].SortOrder })
	sort.Slice(pkgs, func(i, j int) bool { return pkgs[i].SortOrder < pkgs[j].SortOrder })
	return &model.AdCatalogResponse{
		Slots:        slots,
		Packages:     pkgs,
		MaxFileBytes: MaxAdCreativeBytes,
		AllowedTypes: []string{"image/jpeg", "image/png", "image/webp"},
	}, nil
}

func (fs *FileStore) UpdateAdCatalog(slots []model.AdCatalogSlot, packages []model.AdCatalogPackage) (*model.AdCatalogResponse, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	if len(slots) > 0 {
		d.Slots = slots
	}
	if len(packages) > 0 {
		d.Packages = packages
	}
	if err := fs.saveAdCampaignsData(d); err != nil {
		return nil, err
	}
	return &model.AdCatalogResponse{
		Slots:        d.Slots,
		Packages:     d.Packages,
		MaxFileBytes: MaxAdCreativeBytes,
		AllowedTypes: []string{"image/jpeg", "image/png", "image/webp"},
	}, nil
}

func (fs *FileStore) CreateAdCampaignDraft(c model.AdCampaign) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	if c.ID == "" {
		c.ID = randomAdStoreID("cmp")
	}
	now := time.Now()
	c.CreatedAt = now
	c.UpdatedAt = now
	d.Campaigns = append([]model.AdCampaign{c}, d.Campaigns...)
	d.AuditLogs = append([]model.AdAuditLog{{
		ID:         randomAdStoreID("adl"),
		CampaignID: c.ID,
		ActorID:    c.UserID,
		ActorName:  c.UserName,
		ActorRole:  "user",
		Action:     "draft_created",
		Note:       fmt.Sprintf("Draf kampanye dibuat (%s · %s)", c.SlotName, c.PackageName),
		CreatedAt:  now,
	}}, d.AuditLogs...)
	if err := fs.saveAdCampaignsData(d); err != nil {
		return nil, err
	}
	return &c, nil
}

func (fs *FileStore) UpdateAdCampaignDraft(id string, c model.AdCampaign) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	for i := range d.Campaigns {
		if d.Campaigns[i].ID == id {
			c.UpdatedAt = time.Now()
			d.Campaigns[i] = c
			if err := fs.saveAdCampaignsData(d); err != nil {
				return nil, err
			}
			out := d.Campaigns[i]
			return &out, nil
		}
	}
	return nil, errors.New("kampanye iklan tidak ditemukan")
}

func (fs *FileStore) GetAdCampaignByID(id string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	dirty := false
	for i := range d.Campaigns {
		if syncAdCampaignLifecycle(&d.Campaigns[i], now) {
			dirty = true
		}
		if d.Campaigns[i].ID == id {
			if dirty {
				_ = fs.saveAdCampaignsData(d)
			}
			out := d.Campaigns[i]
			return &out, nil
		}
	}
	return nil, errors.New("kampanye iklan tidak ditemukan")
}

func (fs *FileStore) GetAdCampaignByOrderID(orderID string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	for i := range d.Campaigns {
		if d.Campaigns[i].OrderID == orderID {
			out := d.Campaigns[i]
			return &out, nil
		}
	}
	return nil, errors.New("order kampanye iklan tidak ditemukan")
}

func (fs *FileStore) GetAdCampaignDetail(id string) (*model.AdCampaignDetail, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	var found *model.AdCampaign
	for i := range d.Campaigns {
		if syncAdCampaignLifecycle(&d.Campaigns[i], now) {
			_ = fs.saveAdCampaignsData(d)
		}
		if d.Campaigns[i].ID == id {
			cp := d.Campaigns[i]
			found = &cp
			break
		}
	}
	if found == nil {
		return nil, errors.New("kampanye iklan tidak ditemukan")
	}
	var mats []model.AdMaterialVersion
	for _, m := range d.Materials {
		if m.CampaignID == id {
			mats = append(mats, m)
		}
	}
	sort.Slice(mats, func(i, j int) bool { return mats[i].Version > mats[j].Version })
	var logs []model.AdAuditLog
	for _, l := range d.AuditLogs {
		if l.CampaignID == id {
			logs = append(logs, l)
		}
	}
	sort.Slice(logs, func(i, j int) bool { return logs[i].CreatedAt.After(logs[j].CreatedAt) })
	return &model.AdCampaignDetail{
		Campaign:  *found,
		Materials: mats,
		AuditLogs: logs,
	}, nil
}

func (fs *FileStore) ListAdCampaignsByUser(userID string) ([]model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	dirty := false
	out := make([]model.AdCampaign, 0)
	for i := range d.Campaigns {
		if syncAdCampaignLifecycle(&d.Campaigns[i], now) {
			dirty = true
		}
		if d.Campaigns[i].UserID == userID {
			out = append(out, d.Campaigns[i])
		}
	}
	if dirty {
		_ = fs.saveAdCampaignsData(d)
	}
	return out, nil
}

func (fs *FileStore) ListAllAdCampaigns() ([]model.AdCampaign, []model.AdAuditLog, []model.AdReservation, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, nil, nil, err
	}
	now := time.Now()
	dirty := false
	for i := range d.Campaigns {
		if syncAdCampaignLifecycle(&d.Campaigns[i], now) {
			dirty = true
		}
	}
	if dirty {
		_ = fs.saveAdCampaignsData(d)
	}
	return d.Campaigns, d.AuditLogs, d.Reservations, nil
}

func (fs *FileStore) AddAdMaterialVersion(m model.AdMaterialVersion, updateCampaign bool) (*model.AdMaterialVersion, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	maxVer := 0
	for i := range d.Materials {
		if d.Materials[i].CampaignID == m.CampaignID {
			if d.Materials[i].Version > maxVer {
				maxVer = d.Materials[i].Version
			}
			if d.Materials[i].Status == "submitted" {
				d.Materials[i].Status = "superseded"
			}
		}
	}
	if m.ID == "" {
		m.ID = randomAdStoreID("mat")
	}
	m.Version = maxVer + 1
	m.CreatedAt = time.Now()
	if m.ImageURL == "" {
		m.ImageURL = "/api/ads/creatives/" + m.ID
	}
	d.Materials = append([]model.AdMaterialVersion{m}, d.Materials...)

	if updateCampaign {
		for i := range d.Campaigns {
			if d.Campaigns[i].ID == m.CampaignID {
				d.Campaigns[i].ActiveMaterialID = m.ID
				d.Campaigns[i].ActiveImageURL = m.ImageURL
				d.Campaigns[i].MaterialVersion = m.Version
				d.Campaigns[i].TargetURL = m.TargetURL
				if d.Campaigns[i].MaterialStatus == model.AdMaterialNeedsRevision {
					d.Campaigns[i].MaterialStatus = model.AdMaterialDraft
				}
				d.Campaigns[i].UpdatedAt = time.Now()
				break
			}
		}
	}
	if err := fs.saveAdCampaignsData(d); err != nil {
		return nil, err
	}
	return &m, nil
}

func (fs *FileStore) GetAdMaterialByID(id string) (*model.AdMaterialVersion, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	for i := range d.Materials {
		if d.Materials[i].ID == id {
			out := d.Materials[i]
			return &out, nil
		}
	}
	return nil, errors.New("materi iklan tidak ditemukan")
}

func (fs *FileStore) SubmitAdCampaignForReview(id, actorID, actorName, actorRole string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	for i := range d.Campaigns {
		if d.Campaigns[i].ID == id {
			d.Campaigns[i].MaterialStatus = model.AdMaterialPendingReview
			d.Campaigns[i].ReviewNote = ""
			d.Campaigns[i].UpdatedAt = now
			d.AuditLogs = append([]model.AdAuditLog{{
				ID:         randomAdStoreID("adl"),
				CampaignID: id,
				ActorID:    actorID,
				ActorName:  actorName,
				ActorRole:  actorRole,
				Action:     "submitted_for_review",
				Note:       fmt.Sprintf("Materi v%d dikirim untuk review Admin", d.Campaigns[i].MaterialVersion),
				CreatedAt:  now,
			}}, d.AuditLogs...)
			if err := fs.saveAdCampaignsData(d); err != nil {
				return nil, err
			}
			out := d.Campaigns[i]
			return &out, nil
		}
	}
	return nil, errors.New("kampanye iklan tidak ditemukan")
}

func (fs *FileStore) ReviewAdCampaign(id, decision, note, adminID, adminName, adminRole string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	for i := range d.Campaigns {
		if d.Campaigns[i].ID == id {
			c := &d.Campaigns[i]
			matStatus := "approved"
			action := "material_approved"
			switch decision {
			case "approve":
				c.MaterialStatus = model.AdMaterialApproved
				c.ReviewNote = strings.TrimSpace(note)
				matStatus = "approved"
				action = "material_approved"
			case "revision":
				c.MaterialStatus = model.AdMaterialNeedsRevision
				c.ReviewNote = strings.TrimSpace(note)
				matStatus = "revision_requested"
				action = "revision_requested"
			case "reject":
				c.MaterialStatus = model.AdMaterialRejected
				c.ReviewNote = strings.TrimSpace(note)
				matStatus = "rejected"
				action = "material_rejected"
			default:
				return nil, errors.New("keputusan review tidak valid")
			}
			c.ReviewedBy = adminID
			c.ReviewedAt = &now
			c.UpdatedAt = now

			for j := range d.Materials {
				if d.Materials[j].ID == c.ActiveMaterialID {
					d.Materials[j].Status = matStatus
					d.Materials[j].ReviewNote = c.ReviewNote
					d.Materials[j].ReviewedBy = adminID
					d.Materials[j].ReviewedByName = adminName
					d.Materials[j].ReviewedAt = &now
				}
			}

			d.AuditLogs = append([]model.AdAuditLog{{
				ID:         randomAdStoreID("adl"),
				CampaignID: id,
				ActorID:    adminID,
				ActorName:  adminName,
				ActorRole:  adminRole,
				Action:     action,
				Note:       c.ReviewNote,
				CreatedAt:  now,
			}}, d.AuditLogs...)

			if err := fs.saveAdCampaignsData(d); err != nil {
				return nil, err
			}
			out := *c
			return &out, nil
		}
	}
	return nil, errors.New("kampanye iklan tidak ditemukan")
}

func (fs *FileStore) CreateAdCampaignCheckout(id, orderID, snapToken string, scheduleStart, scheduleEnd, payExpires time.Time, actorID, actorName, actorRole string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()

	// Release expired held reservations first
	for i := range d.Reservations {
		if d.Reservations[i].Status == "held" && d.Reservations[i].ExpiresAt != nil && now.After(*d.Reservations[i].ExpiresAt) {
			d.Reservations[i].Status = "expired"
		}
	}

	var target *model.AdCampaign
	for i := range d.Campaigns {
		if d.Campaigns[i].ID == id {
			target = &d.Campaigns[i]
			break
		}
	}
	if target == nil {
		return nil, errors.New("kampanye iklan tidak ditemukan")
	}

	maxCap := 3
	for _, s := range d.Slots {
		if s.ID == target.SlotID && s.MaxActiveCampaigns > 0 {
			maxCap = s.MaxActiveCampaigns
			break
		}
	}

	activeOverlap := 0
	for _, r := range d.Reservations {
		if r.CampaignID == id && r.Status == "held" {
			continue // replace own prior held reservation
		}
		if r.SlotID == target.SlotID && (r.Status == "confirmed" || r.Status == "held") {
			if reservationsOverlap(r.StartAt, r.EndAt, scheduleStart, scheduleEnd) {
				activeOverlap++
			}
		}
	}
	if activeOverlap >= maxCap {
		return nil, ErrSlotFull
	}

	// Expire any previous held reservations for this campaign
	for i := range d.Reservations {
		if d.Reservations[i].CampaignID == id && d.Reservations[i].Status == "held" {
			d.Reservations[i].Status = "released"
		}
	}

	d.Reservations = append([]model.AdReservation{{
		ID:         randomAdStoreID("res"),
		CampaignID: id,
		SlotID:     target.SlotID,
		OrderID:    orderID,
		Status:     "held",
		StartAt:    scheduleStart,
		EndAt:      scheduleEnd,
		ExpiresAt:  &payExpires,
		CreatedAt:  now,
	}}, d.Reservations...)

	target.OrderID = orderID
	target.SnapToken = snapToken
	target.PaymentStatus = model.AdPaymentPending
	target.PaymentExpiresAt = &payExpires
	target.ScheduleStart = &scheduleStart
	target.ScheduleEnd = &scheduleEnd
	target.UpdatedAt = now

	d.AuditLogs = append([]model.AdAuditLog{{
		ID:         randomAdStoreID("adl"),
		CampaignID: id,
		ActorID:    actorID,
		ActorName:  actorName,
		ActorRole:  actorRole,
		Action:     "checkout_created",
		Note:       fmt.Sprintf("Order %s dibuat · Rp %d (jadwal %s)", orderID, target.LockedPrice, scheduleStart.Format("02 Jan 2006")),
		CreatedAt:  now,
	}}, d.AuditLogs...)

	if err := fs.saveAdCampaignsData(d); err != nil {
		return nil, err
	}
	out := *target
	return &out, nil
}

func (fs *FileStore) ApplyAdCampaignPayment(orderID, paymentStatus string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	for i := range d.Campaigns {
		if d.Campaigns[i].OrderID == orderID {
			c := &d.Campaigns[i]
			// Idempotency guard: do not re-activate already paid campaign
			if c.PaymentStatus == model.AdPaymentPaid && paymentStatus == model.AdPaymentPaid {
				out := *c
				return &out, nil
			}
			c.PaymentStatus = paymentStatus
			c.UpdatedAt = now
			if paymentStatus == model.AdPaymentPaid {
				c.PaidAt = &now
				for rIdx := range d.Reservations {
					if d.Reservations[rIdx].OrderID == orderID {
						d.Reservations[rIdx].Status = "confirmed"
						d.Reservations[rIdx].ExpiresAt = nil
					}
				}
				if c.MaterialStatus == model.AdMaterialApproved {
					if c.ScheduleStart != nil && now.Before(*c.ScheduleStart) {
						c.CampaignStatus = model.AdCampaignScheduled
					} else {
						c.CampaignStatus = model.AdCampaignActive
					}
				}
				d.AuditLogs = append([]model.AdAuditLog{{
					ID:         randomAdStoreID("adl"),
					CampaignID: c.ID,
					ActorID:    "midtrans",
					ActorName:  "Midtrans Gateway",
					ActorRole:  "system",
					Action:     "payment_paid",
					Note:       fmt.Sprintf("Pembayaran %s lunas · status kampanye: %s", orderID, c.CampaignStatus),
					CreatedAt:  now,
				}}, d.AuditLogs...)
			} else if paymentStatus == model.AdPaymentFailed || paymentStatus == model.AdPaymentExpired {
				for rIdx := range d.Reservations {
					if d.Reservations[rIdx].OrderID == orderID && d.Reservations[rIdx].Status == "held" {
						d.Reservations[rIdx].Status = "released"
					}
				}
				d.AuditLogs = append([]model.AdAuditLog{{
					ID:         randomAdStoreID("adl"),
					CampaignID: c.ID,
					ActorID:    "midtrans",
					ActorName:  "Midtrans Gateway",
					ActorRole:  "system",
					Action:     "payment_" + paymentStatus,
					Note:       fmt.Sprintf("Pembayaran %s %s, reservasi dilepas", orderID, paymentStatus),
					CreatedAt:  now,
				}}, d.AuditLogs...)
			}
			if err := fs.saveAdCampaignsData(d); err != nil {
				return nil, err
			}
			out := *c
			return &out, nil
		}
	}
	return nil, errors.New("order kampanye iklan tidak ditemukan")
}

func (fs *FileStore) AdminUpdateAdCampaign(id string, req model.AdCampaignAdminActionRequest, adminID, adminName, adminRole string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	for i := range d.Campaigns {
		if d.Campaigns[i].ID == id {
			c := &d.Campaigns[i]
			switch req.Action {
			case "pause":
				c.CampaignStatus = model.AdCampaignPaused
				c.PauseReason = strings.TrimSpace(req.Reason)
			case "resume":
				if c.PaymentStatus != model.AdPaymentPaid || c.MaterialStatus != model.AdMaterialApproved {
					return nil, errors.New("kampanye belum lunas atau materi belum disetujui")
				}
				c.PauseReason = ""
				if c.ScheduleStart != nil && now.Before(*c.ScheduleStart) {
					c.CampaignStatus = model.AdCampaignScheduled
				} else {
					c.CampaignStatus = model.AdCampaignActive
				}
			case "mark_under_delivered":
				c.CampaignStatus = model.AdCampaignUnderDelivered
				c.PauseReason = strings.TrimSpace(req.Reason)
			case "complete":
				c.CampaignStatus = model.AdCampaignCompleted
			case "extend":
				if c.ScheduleEnd != nil {
					nextEnd := c.ScheduleEnd.Add(14 * 24 * time.Hour)
					c.ScheduleEnd = &nextEnd
				}
				if c.PaymentStatus == model.AdPaymentPaid && c.MaterialStatus == model.AdMaterialApproved {
					c.CampaignStatus = model.AdCampaignActive
				}
				c.ExtendedOnce = true
			case "reschedule":
				if req.ScheduleStart != "" {
					if t, pErr := time.Parse(time.RFC3339, req.ScheduleStart); pErr == nil {
						c.ScheduleStart = &t
					}
				}
				if req.ScheduleEnd != "" {
					if t, pErr := time.Parse(time.RFC3339, req.ScheduleEnd); pErr == nil {
						c.ScheduleEnd = &t
					}
				}
			default:
				return nil, errors.New("aksi kampanye tidak dikenali")
			}
			c.UpdatedAt = now
			d.AuditLogs = append([]model.AdAuditLog{{
				ID:         randomAdStoreID("adl"),
				CampaignID: id,
				ActorID:    adminID,
				ActorName:  adminName,
				ActorRole:  adminRole,
				Action:     "admin_" + req.Action,
				Note:       strings.TrimSpace(req.Reason),
				CreatedAt:  now,
			}}, d.AuditLogs...)
			if err := fs.saveAdCampaignsData(d); err != nil {
				return nil, err
			}
			out := *c
			return &out, nil
		}
	}
	return nil, errors.New("kampanye iklan tidak ditemukan")
}

func (fs *FileStore) ExtendAdCampaignOnce(id, userID, userName, userRole string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	for i := range d.Campaigns {
		if d.Campaigns[i].ID == id {
			c := &d.Campaigns[i]
			if c.UserID != userID {
				return nil, errors.New("akses ditolak")
			}
			if c.ExtendedOnce {
				return nil, errors.New("perpanjangan 14 hari hanya bisa dilakukan 1 kali")
			}
			if c.ValidImpressions >= c.TargetImpressions {
				return nil, errors.New("kuota impresi kampanye sudah terpenuhi")
			}
			base := now
			if c.ScheduleEnd != nil && c.ScheduleEnd.After(now) {
				base = *c.ScheduleEnd
			}
			nextEnd := base.Add(14 * 24 * time.Hour)
			c.ScheduleEnd = &nextEnd
			c.ExtendedOnce = true
			if c.PaymentStatus == model.AdPaymentPaid && c.MaterialStatus == model.AdMaterialApproved {
				c.CampaignStatus = model.AdCampaignActive
			}
			c.UpdatedAt = now
			d.AuditLogs = append([]model.AdAuditLog{{
				ID:         randomAdStoreID("adl"),
				CampaignID: id,
				ActorID:    userID,
				ActorName:  userName,
				ActorRole:  userRole,
				Action:     "extended_14d",
				Note:       "Masa tayang diperpanjang 14 hari karena sisa kuota impresi masih ada",
				CreatedAt:  now,
			}}, d.AuditLogs...)
			if err := fs.saveAdCampaignsData(d); err != nil {
				return nil, err
			}
			out := *c
			return &out, nil
		}
	}
	return nil, errors.New("kampanye iklan tidak ditemukan")
}

func (fs *FileStore) ListServableAdCampaigns(placementKey string) ([]model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	now := time.Now()
	dirty := false
	out := make([]model.AdCampaign, 0)
	for i := range d.Campaigns {
		if syncAdCampaignLifecycle(&d.Campaigns[i], now) {
			dirty = true
		}
		c := d.Campaigns[i]
		if c.CampaignStatus == model.AdCampaignActive &&
			c.PaymentStatus == model.AdPaymentPaid &&
			c.MaterialStatus == model.AdMaterialApproved &&
			c.ValidImpressions < c.TargetImpressions &&
			(placementKey == "" || c.PlacementKey == placementKey) {
			out = append(out, c)
		}
	}
	if dirty {
		_ = fs.saveAdCampaignsData(d)
	}
	return out, nil
}

func (fs *FileStore) IssueAdValidToken(token model.AdValidToken) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return err
	}
	now := time.Now()
	kept := make([]model.AdValidToken, 0, len(d.Tokens)+1)
	for _, t := range d.Tokens {
		if t.ExpiresAt.After(now) && !t.Consumed {
			kept = append(kept, t)
		}
	}
	kept = append(kept, token)
	if len(kept) > 2000 {
		kept = kept[len(kept)-2000:]
	}
	d.Tokens = kept
	return fs.saveAdCampaignsData(d)
}

func (fs *FileStore) ConsumeAdValidImpression(token, campaignID string) (*model.AdCampaign, bool, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, false, err
	}
	now := time.Now()
	foundTok := -1
	for i := range d.Tokens {
		if d.Tokens[i].Token == token && d.Tokens[i].CampaignID == campaignID {
			foundTok = i
			break
		}
	}
	if foundTok < 0 || d.Tokens[foundTok].Consumed || now.After(d.Tokens[foundTok].ExpiresAt) {
		return nil, false, nil
	}
	d.Tokens[foundTok].Consumed = true

	for i := range d.Campaigns {
		if d.Campaigns[i].ID == campaignID {
			c := &d.Campaigns[i]
			if c.CampaignStatus != model.AdCampaignActive || c.ValidImpressions >= c.TargetImpressions {
				_ = fs.saveAdCampaignsData(d)
				out := *c
				return &out, false, nil
			}
			c.ValidImpressions++
			if c.ValidImpressions >= c.TargetImpressions {
				c.CampaignStatus = model.AdCampaignCompleted
			}
			c.UpdatedAt = now
			if err := fs.saveAdCampaignsData(d); err != nil {
				return nil, false, err
			}
			out := *c
			return &out, true, nil
		}
	}
	return nil, false, errors.New("kampanye iklan tidak ditemukan")
}

func (fs *FileStore) RecordAdValidClick(campaignID string) (*model.AdCampaign, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadAdCampaignsData()
	if err != nil {
		return nil, err
	}
	for i := range d.Campaigns {
		if d.Campaigns[i].ID == campaignID {
			d.Campaigns[i].ValidClicks++
			d.Campaigns[i].UpdatedAt = time.Now()
			if err := fs.saveAdCampaignsData(d); err != nil {
				return nil, err
			}
			out := d.Campaigns[i]
			return &out, nil
		}
	}
	return nil, errors.New("kampanye iklan tidak ditemukan")
}
