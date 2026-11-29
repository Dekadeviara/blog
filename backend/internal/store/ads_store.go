package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"blog-backend/internal/model"
)

var validAdPlacements = map[string]bool{
	"landing_popup":           true,
	"landing_top_leaderboard": true,
	"landing_below_hero":      true,
	"landing_between_grid":    true,
	"article_top":             true,
	"article_middle":          true,
	"article_bottom":          true,
	"article_sidebar_top":     true,
	"article_sidebar_middle":  true,
	"article_sidebar_bottom":  true,
	"bottom_sticky":           true,
	"desktop_floating_corner": true,
	"in-article":              true,
	"sidebar":                 true,
}

func normalizeAdCssUnit(raw, fallback string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return fallback
	}
	if _, err := strconv.ParseFloat(s, 64); err == nil {
		return s + "px"
	}
	return s
}

func normalizeAdBanner(input model.AdBanner, existing *model.AdBanner) model.AdBanner {
	now := time.Now()
	out := input

	if existing != nil {
		out.ID = existing.ID
		out.CreatedAt = existing.CreatedAt
		out.Impressions = existing.Impressions
		out.Clicks = existing.Clicks
		out.Closes = existing.Closes
		out.PlacementStats = existing.PlacementStats
	} else {
		if strings.TrimSpace(out.ID) == "" {
			out.ID = fmt.Sprintf("ad-%d", now.UnixNano())
		}
		if out.CreatedAt.IsZero() {
			out.CreatedAt = now
		}
		if out.PlacementStats == nil {
			out.PlacementStats = map[string]model.AdPlacementStat{}
		}
	}
	out.UpdatedAt = now

	out.SponsorName = strings.TrimSpace(out.SponsorName)
	out.Title = strings.TrimSpace(out.Title)
	out.Description = strings.TrimSpace(out.Description)
	out.ImageURL = strings.TrimSpace(out.ImageURL)
	out.MobileImageURL = strings.TrimSpace(out.MobileImageURL)
	out.TargetURL = strings.TrimSpace(out.TargetURL)
	out.CtaText = strings.TrimSpace(out.CtaText)
	if out.CtaText == "" {
		out.CtaText = "Kunjungi Link"
	}

	seen := make(map[string]bool)
	cleanPlacements := make([]string, 0, len(out.Placements))
	for _, p := range out.Placements {
		p = strings.TrimSpace(p)
		if validAdPlacements[p] && !seen[p] {
			seen[p] = true
			cleanPlacements = append(cleanPlacements, p)
		}
	}
	if len(cleanPlacements) == 0 {
		cleanPlacements = []string{"landing_popup"}
	}
	out.Placements = cleanPlacements

	if strings.TrimSpace(out.SizePreset) == "" {
		out.SizePreset = "large_85"
	}
	out.DesktopWidth = normalizeAdCssUnit(out.DesktopWidth, "86vw")
	out.DesktopHeight = normalizeAdCssUnit(out.DesktopHeight, "82vh")
	switch out.Alignment {
	case "left", "center", "right":
	default:
		out.Alignment = "center"
	}
	switch out.ObjectFit {
	case "cover", "contain":
	default:
		out.ObjectFit = "cover"
	}
	switch out.Frequency {
	case "once_per_session", "once_per_day", "always":
	default:
		if mins, ok := parseEveryMinutes(out.Frequency); ok {
			out.Frequency = fmt.Sprintf("every_%d_minutes", mins)
		} else {
			out.Frequency = "once_per_session"
		}
	}
	if out.MiddleAfterParagraph <= 0 {
		out.MiddleAfterParagraph = 2
	}
	if out.CanvasX <= 0 || out.CanvasX > 100 {
		out.CanvasX = 50
	}
	if out.CanvasY <= 0 || out.CanvasY > 100 {
		out.CanvasY = 50
	}
	switch out.AspectRatio {
	case "free", "1:1", "16:9", "4:3", "9:16":
	default:
		out.AspectRatio = "free"
	}
	out.TargetCategory = strings.TrimSpace(out.TargetCategory)
	seenSlugs := make(map[string]bool)
	cleanSlugs := make([]string, 0, len(out.TargetArticleSlugs))
	for _, s := range out.TargetArticleSlugs {
		s = strings.TrimSpace(s)
		if s != "" && !seenSlugs[s] {
			seenSlugs[s] = true
			cleanSlugs = append(cleanSlugs, s)
		}
	}
	out.TargetArticleSlugs = cleanSlugs
	if out.Weight < 1 {
		out.Weight = 1
	}
	if out.Weight > 100 {
		out.Weight = 100
	}
	if out.MaxImpressions < 0 {
		out.MaxImpressions = 0
	}
	if out.PlacementStats == nil {
		out.PlacementStats = map[string]model.AdPlacementStat{}
	}
	return out
}

func parseEveryMinutes(freq string) (int, bool) {
	if !strings.HasPrefix(freq, "every_") || !strings.HasSuffix(freq, "_minutes") {
		return 0, false
	}
	raw := strings.TrimSuffix(strings.TrimPrefix(freq, "every_"), "_minutes")
	mins, err := strconv.Atoi(raw)
	if err != nil || mins < 1 || mins > 1440 {
		return 0, false
	}
	return mins, true
}

func seedDefaultAds() []model.AdBanner {
	now := time.Now()
	return []model.AdBanner{
		{
			ID:                   "ad-dagang-landing-popup",
			Title:                "PT Aplikasi Dagang Teknologi — Jasa Pembuatan Website & Software",
			Description:          "Tampilan langsung landing page resmi aplikasidagang.co.id.",
			ImageURL:             "/ads/aplikasi-dagang-landing.webp",
			MobileImageURL:       "/ads/aplikasi-dagang-landing-mobile.webp",
			TargetURL:            "https://aplikasidagang.co.id/",
			OpenNewTab:           true,
			OpenOnClose:          true,
			CtaText:              "Kunjungi aplikasidagang.co.id",
			Placements:           []string{"landing_popup"},
			SizePreset:           "compact_landing",
			DesktopWidth:         "920px",
			DesktopHeight:        "auto",
			UseCustomPosition:    false,
			CanvasX:              50,
			CanvasY:              50,
			AspectRatio:          "16:9",
			PopupBackdrop:        true,
			Alignment:            "center",
			ObjectFit:            "cover",
			Frequency:            "once_per_session",
			MiddleAfterParagraph: 2,
			TargetCategory:       "",
			Priority:             50,
			IsActive:             true,
			Impressions:          0,
			Clicks:               0,
			Closes:               0,
			PlacementStats:       map[string]model.AdPlacementStat{},
			CreatedAt:            now,
			UpdatedAt:            now,
		},
		{
			ID:                   "ad-dagang-article-banner",
			Title:                "Aplikasi Dagang Teknologi — Jasa Pembuatan Website & Aplikasi Custom",
			Description:          "Dipercaya 500+ perusahaan di seluruh Indonesia. Konsultasikan website & sistem bisnis Anda sekarang.",
			ImageURL:             "/ads/aplikasi-dagang-banner.webp",
			TargetURL:            "https://aplikasidagang.co.id/",
			OpenNewTab:           true,
			CtaText:              "Lihat Layanan",
			Placements:           []string{"article_bottom", "article_sidebar_bottom"},
			SizePreset:           "wide_banner",
			DesktopWidth:         "100%",
			DesktopHeight:        "200px",
			Alignment:            "center",
			ObjectFit:            "contain",
			Frequency:            "always",
			MiddleAfterParagraph: 2,
			TargetCategory:       "",
			Priority:             50,
			IsActive:             true,
			Impressions:          0,
			Clicks:               0,
			Closes:               0,
			PlacementStats:       map[string]model.AdPlacementStat{},
			CreatedAt:            now.Add(-time.Minute),
			UpdatedAt:            now.Add(-time.Minute),
		},
	}
}

func sortAds(items []model.AdBanner) {
	sort.Slice(items, func(i, j int) bool {
		if items[i].Priority != items[j].Priority {
			return items[i].Priority > items[j].Priority
		}
		return items[i].UpdatedAt.After(items[j].UpdatedAt)
	})
}

// =========================================================================
// FileStore Ad Implementation
// =========================================================================

func (fs *FileStore) persistAds() error {
	data, err := json.MarshalIndent(fs.ads, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.adsPath, data, 0644)
}

func (fs *FileStore) ListAds(activeOnly bool) ([]model.AdBanner, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	out := make([]model.AdBanner, 0, len(fs.ads))
	for _, ad := range fs.ads {
		if activeOnly && !ad.IsActive {
			continue
		}
		cp := ad
		cp.Placements = append([]string(nil), ad.Placements...)
		cp.TargetArticleSlugs = append([]string(nil), ad.TargetArticleSlugs...)
		if cp.TargetArticleSlugs == nil {
			cp.TargetArticleSlugs = []string{}
		}
		cp.PlacementStats = copyPlacementStats(ad.PlacementStats)
		out = append(out, cp)
	}
	sortAds(out)
	return out, nil
}

func (fs *FileStore) CreateAd(ad model.AdBanner) (*model.AdBanner, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	created := normalizeAdBanner(ad, nil)
	fs.ads = append([]model.AdBanner{created}, fs.ads...)
	if err := fs.persistAds(); err != nil {
		return nil, err
	}
	return &created, nil
}

func (fs *FileStore) UpdateAd(id string, ad model.AdBanner) (*model.AdBanner, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.ads {
		if fs.ads[i].ID == id {
			existing := fs.ads[i]
			updated := normalizeAdBanner(ad, &existing)
			fs.ads[i] = updated
			if err := fs.persistAds(); err != nil {
				return nil, err
			}
			return &updated, nil
		}
	}
	return nil, errors.New("iklan tidak ditemukan")
}

func (fs *FileStore) DeleteAd(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.ads {
		if fs.ads[i].ID == id {
			fs.ads = append(fs.ads[:i], fs.ads[i+1:]...)
			return fs.persistAds()
		}
	}
	return errors.New("iklan tidak ditemukan")
}

func (fs *FileStore) TrackAdEvent(id, eventType, placement, _, _ string) (*model.AdBanner, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.ads {
		if fs.ads[i].ID == id {
			if fs.ads[i].PlacementStats == nil {
				fs.ads[i].PlacementStats = map[string]model.AdPlacementStat{}
			}
			pKey := strings.TrimSpace(placement)
			if pKey == "" && len(fs.ads[i].Placements) > 0 {
				pKey = fs.ads[i].Placements[0]
			}
			stat := fs.ads[i].PlacementStats[pKey]
			switch eventType {
			case "impression":
				fs.ads[i].Impressions++
				stat.Impressions++
			case "click":
				fs.ads[i].Clicks++
				stat.Clicks++
			case "close":
				fs.ads[i].Closes++
				stat.Closes++
			default:
				return nil, errors.New("jenis event tracking tidak valid")
			}
			if pKey != "" {
				fs.ads[i].PlacementStats[pKey] = stat
			}
			if err := fs.persistAds(); err != nil {
				return nil, err
			}
			cp := fs.ads[i]
			cp.PlacementStats = copyPlacementStats(fs.ads[i].PlacementStats)
			return &cp, nil
		}
	}
	return nil, errors.New("iklan tidak ditemukan")
}

func (fs *FileStore) ResetAdStats(id string) (*model.AdBanner, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.ads {
		if fs.ads[i].ID == id {
			fs.ads[i].Impressions = 0
			fs.ads[i].Clicks = 0
			fs.ads[i].Closes = 0
			fs.ads[i].PlacementStats = map[string]model.AdPlacementStat{}
			fs.ads[i].UpdatedAt = time.Now()
			if err := fs.persistAds(); err != nil {
				return nil, err
			}
			cp := fs.ads[i]
			return &cp, nil
		}
	}
	return nil, errors.New("iklan tidak ditemukan")
}

func copyPlacementStats(src map[string]model.AdPlacementStat) map[string]model.AdPlacementStat {
	out := make(map[string]model.AdPlacementStat, len(src))
	for k, v := range src {
		out[k] = v
	}
	return out
}

// =========================================================================
// PostgresStore Ad Implementation
// =========================================================================

func (ps *PostgresStore) seedAdsIfEmpty() error {
	var count int
	if err := ps.db.QueryRow("SELECT COUNT(*) FROM ad_banners").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	for _, ad := range seedDefaultAds() {
		if _, err := ps.CreateAd(ad); err != nil {
			return err
		}
	}
	return nil
}

const adSelectCols = `
	id, sponsor_name, title, description, image_url, mobile_image_url, target_url, open_new_tab, open_on_close, cta_text,
	placements, size_preset, desktop_width, desktop_height, use_custom_position, canvas_x, canvas_y, aspect_ratio, popup_backdrop,
	alignment, object_fit, frequency, middle_after_paragraph, target_category, target_article_slugs, priority, weight, max_impressions, is_active,
	impressions, clicks, closes, start_date, end_date, created_at, updated_at
`

func scanAdBanner(scanner interface{ Scan(...interface{}) error }) (*model.AdBanner, error) {
	var ad model.AdBanner
	var placementsJSON []byte
	var targetArticleSlugsJSON []byte
	var startDate, endDate sql.NullTime
	err := scanner.Scan(
		&ad.ID, &ad.SponsorName, &ad.Title, &ad.Description, &ad.ImageURL, &ad.MobileImageURL, &ad.TargetURL, &ad.OpenNewTab, &ad.OpenOnClose, &ad.CtaText,
		&placementsJSON, &ad.SizePreset, &ad.DesktopWidth, &ad.DesktopHeight, &ad.UseCustomPosition, &ad.CanvasX, &ad.CanvasY, &ad.AspectRatio, &ad.PopupBackdrop,
		&ad.Alignment, &ad.ObjectFit, &ad.Frequency, &ad.MiddleAfterParagraph, &ad.TargetCategory, &targetArticleSlugsJSON, &ad.Priority, &ad.Weight, &ad.MaxImpressions, &ad.IsActive,
		&ad.Impressions, &ad.Clicks, &ad.Closes, &startDate, &endDate, &ad.CreatedAt, &ad.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	if startDate.Valid {
		t := startDate.Time
		ad.StartDate = &t
	}
	if endDate.Valid {
		t := endDate.Time
		ad.EndDate = &t
	}
	if ad.Weight < 1 {
		ad.Weight = 1
	}
	_ = json.Unmarshal(placementsJSON, &ad.Placements)
	if ad.Placements == nil {
		ad.Placements = []string{}
	}
	_ = json.Unmarshal(targetArticleSlugsJSON, &ad.TargetArticleSlugs)
	if ad.TargetArticleSlugs == nil {
		ad.TargetArticleSlugs = []string{}
	}
	ad.PlacementStats = map[string]model.AdPlacementStat{}
	return &ad, nil
}

func (ps *PostgresStore) ListAds(activeOnly bool) ([]model.AdBanner, error) {
	query := `SELECT ` + adSelectCols + ` FROM ad_banners `
	if activeOnly {
		query += `WHERE is_active = TRUE `
	}
	query += `ORDER BY priority DESC, updated_at DESC`

	rows, err := ps.db.Query(query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	ads := make([]model.AdBanner, 0)
	byID := make(map[string]int)
	for rows.Next() {
		ad, err := scanAdBanner(rows)
		if err != nil {
			return nil, err
		}
		byID[ad.ID] = len(ads)
		ads = append(ads, *ad)
	}

	// Aggregate per-placement stats from ad_events
	statRows, err := ps.db.Query(`
		SELECT ad_id, placement, event_type, COUNT(*)
		FROM ad_events
		WHERE placement <> ''
		GROUP BY ad_id, placement, event_type
	`)
	if err == nil {
		defer statRows.Close()
		for statRows.Next() {
			var adID, placement, evType string
			var cnt int
			if err := statRows.Scan(&adID, &placement, &evType, &cnt); err != nil {
				continue
			}
			idx, ok := byID[adID]
			if !ok {
				continue
			}
			if ads[idx].PlacementStats == nil {
				ads[idx].PlacementStats = map[string]model.AdPlacementStat{}
			}
			psStat := ads[idx].PlacementStats[placement]
			switch evType {
			case "impression":
				psStat.Impressions = cnt
			case "click":
				psStat.Clicks = cnt
			case "close":
				psStat.Closes = cnt
			}
			ads[idx].PlacementStats[placement] = psStat
		}
		if err := statRows.Err(); err != nil {
			return ads, err
		}
	}

	return ads, nil
}

func (ps *PostgresStore) CreateAd(ad model.AdBanner) (*model.AdBanner, error) {
	clean := normalizeAdBanner(ad, nil)
	placementsJSON, _ := json.Marshal(clean.Placements)
	targetArticleSlugsJSON, _ := json.Marshal(clean.TargetArticleSlugs)

	row := ps.db.QueryRow(`
		INSERT INTO ad_banners (
			id, sponsor_name, title, description, image_url, mobile_image_url, target_url, open_new_tab, open_on_close, cta_text,
			placements, size_preset, desktop_width, desktop_height, use_custom_position, canvas_x, canvas_y, aspect_ratio, popup_backdrop,
			alignment, object_fit, frequency, middle_after_paragraph, target_category, target_article_slugs, priority, weight, max_impressions, is_active,
			impressions, clicks, closes, start_date, end_date, created_at, updated_at
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
			$11, $12, $13, $14, $15, $16, $17, $18, $19,
			$20, $21, $22, $23, $24, $25, $26, $27, $28, $29,
			$30, $31, $32, $33, $34, $35, $36
		)
		RETURNING `+adSelectCols,
		clean.ID, clean.SponsorName, clean.Title, clean.Description, clean.ImageURL, clean.MobileImageURL, clean.TargetURL, clean.OpenNewTab, clean.OpenOnClose, clean.CtaText,
		placementsJSON, clean.SizePreset, clean.DesktopWidth, clean.DesktopHeight, clean.UseCustomPosition, clean.CanvasX, clean.CanvasY, clean.AspectRatio, clean.PopupBackdrop,
		clean.Alignment, clean.ObjectFit, clean.Frequency, clean.MiddleAfterParagraph, clean.TargetCategory, targetArticleSlugsJSON, clean.Priority, clean.Weight, clean.MaxImpressions, clean.IsActive,
		clean.Impressions, clean.Clicks, clean.Closes, clean.StartDate, clean.EndDate, clean.CreatedAt, clean.UpdatedAt,
	)
	return scanAdBanner(row)
}

func (ps *PostgresStore) UpdateAd(id string, ad model.AdBanner) (*model.AdBanner, error) {
	existingRow := ps.db.QueryRow(`SELECT `+adSelectCols+` FROM ad_banners WHERE id = $1`, id)
	existing, err := scanAdBanner(existingRow)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("iklan tidak ditemukan")
		}
		return nil, err
	}

	clean := normalizeAdBanner(ad, existing)
	placementsJSON, _ := json.Marshal(clean.Placements)
	targetArticleSlugsJSON, _ := json.Marshal(clean.TargetArticleSlugs)

	row := ps.db.QueryRow(`
		UPDATE ad_banners SET
			sponsor_name = $2,
			title = $3,
			description = $4,
			image_url = $5,
			mobile_image_url = $6,
			target_url = $7,
			open_new_tab = $8,
			open_on_close = $9,
			cta_text = $10,
			placements = $11,
			size_preset = $12,
			desktop_width = $13,
			desktop_height = $14,
			use_custom_position = $15,
			canvas_x = $16,
			canvas_y = $17,
			aspect_ratio = $18,
			popup_backdrop = $19,
			alignment = $20,
			object_fit = $21,
			frequency = $22,
			middle_after_paragraph = $23,
			target_category = $24,
			target_article_slugs = $25,
			priority = $26,
			weight = $27,
			max_impressions = $28,
			is_active = $29,
			start_date = $30,
			end_date = $31,
			updated_at = $32
		WHERE id = $1
		RETURNING `+adSelectCols,
		id, clean.SponsorName, clean.Title, clean.Description, clean.ImageURL, clean.MobileImageURL, clean.TargetURL, clean.OpenNewTab, clean.OpenOnClose, clean.CtaText,
		placementsJSON, clean.SizePreset, clean.DesktopWidth, clean.DesktopHeight, clean.UseCustomPosition, clean.CanvasX, clean.CanvasY, clean.AspectRatio, clean.PopupBackdrop,
		clean.Alignment, clean.ObjectFit, clean.Frequency, clean.MiddleAfterParagraph, clean.TargetCategory, targetArticleSlugsJSON, clean.Priority, clean.Weight, clean.MaxImpressions, clean.IsActive,
		clean.StartDate, clean.EndDate, clean.UpdatedAt,
	)
	updated, err := scanAdBanner(row)
	if err != nil {
		return nil, err
	}
	// Preserve aggregated stats
	all, err := ps.ListAds(false)
	if err == nil {
		for _, item := range all {
			if item.ID == updated.ID {
				updated.PlacementStats = item.PlacementStats
				break
			}
		}
	}
	return updated, nil
}

func (ps *PostgresStore) DeleteAd(id string) error {
	_, _ = ps.db.Exec("DELETE FROM ad_events WHERE ad_id = $1", id)
	res, err := ps.db.Exec("DELETE FROM ad_banners WHERE id = $1", id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return errors.New("iklan tidak ditemukan")
	}
	return nil
}

func (ps *PostgresStore) TrackAdEvent(id, eventType, placement, articleSlug, pagePath string) (*model.AdBanner, error) {
	col := ""
	switch eventType {
	case "impression":
		col = "impressions"
	case "click":
		col = "clicks"
	case "close":
		col = "closes"
	default:
		return nil, errors.New("jenis event tracking tidak valid")
	}

	query := fmt.Sprintf(`UPDATE ad_banners SET %s = %s + 1 WHERE id = $1 RETURNING %s`, col, col, adSelectCols)
	row := ps.db.QueryRow(query, id)
	updated, err := scanAdBanner(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("iklan tidak ditemukan")
		}
		return nil, err
	}

	pKey := strings.TrimSpace(placement)
	if pKey == "" && len(updated.Placements) > 0 {
		pKey = updated.Placements[0]
	}

	evID := fmt.Sprintf("adev-%d", time.Now().UnixNano())
	_, _ = ps.db.Exec(`
		INSERT INTO ad_events (id, ad_id, event_type, placement, article_slug, page_path, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, NOW())
	`, evID, id, eventType, pKey, strings.TrimSpace(articleSlug), strings.TrimSpace(pagePath))

	return updated, nil
}

func (ps *PostgresStore) ResetAdStats(id string) (*model.AdBanner, error) {
	_, _ = ps.db.Exec("DELETE FROM ad_events WHERE ad_id = $1", id)
	row := ps.db.QueryRow(`
		UPDATE ad_banners
		SET impressions = 0, clicks = 0, closes = 0, updated_at = NOW()
		WHERE id = $1
		RETURNING `+adSelectCols, id)
	updated, err := scanAdBanner(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("iklan tidak ditemukan")
		}
		return nil, err
	}
	return updated, nil
}
