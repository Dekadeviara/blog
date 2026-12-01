package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func (ps *PostgresStore) ensureAdCatalogSeeded() error {
	var slotCount int
	if err := ps.db.QueryRow(`SELECT COUNT(*) FROM ad_slots`).Scan(&slotCount); err == nil && slotCount == 0 {
		for _, s := range DefaultAdCatalogSlots() {
			_, _ = ps.db.Exec(`
				INSERT INTO ad_slots (id, name, placement_key, location_desc, device_scope, width, height, price_multiplier_pct, max_active_campaigns, spec_version, enabled, sort_order)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
				ON CONFLICT (id) DO NOTHING
			`, s.ID, s.Name, s.PlacementKey, s.LocationDesc, s.DeviceScope, s.Width, s.Height, s.PriceMultiplierPct, s.MaxActiveCampaigns, s.SpecVersion, s.Enabled, s.SortOrder)
		}
	}
	var pkgCount int
	if err := ps.db.QueryRow(`SELECT COUNT(*) FROM ad_packages`).Scan(&pkgCount); err == nil && pkgCount == 0 {
		for _, p := range DefaultAdCatalogPackages() {
			_, _ = ps.db.Exec(`
				INSERT INTO ad_packages (id, name, target_impressions, base_price, duration_days, enabled, sort_order)
				VALUES ($1,$2,$3,$4,$5,$6,$7)
				ON CONFLICT (id) DO NOTHING
			`, p.ID, p.Name, p.TargetImpressions, p.BasePrice, p.DurationDays, p.Enabled, p.SortOrder)
		}
	}
	return nil
}

func (ps *PostgresStore) GetAdCatalog(includeDisabled bool) (*model.AdCatalogResponse, error) {
	_ = ps.ensureAdCatalogSeeded()
	slotQuery := `SELECT id, name, placement_key, location_desc, device_scope, width, height, price_multiplier_pct, max_active_campaigns, spec_version, enabled, sort_order FROM ad_slots`
	if !includeDisabled {
		slotQuery += ` WHERE enabled = TRUE`
	}
	slotQuery += ` ORDER BY sort_order ASC, id ASC`

	rows, err := ps.db.Query(slotQuery)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	slots := make([]model.AdCatalogSlot, 0)
	for rows.Next() {
		var s model.AdCatalogSlot
		if err := rows.Scan(&s.ID, &s.Name, &s.PlacementKey, &s.LocationDesc, &s.DeviceScope, &s.Width, &s.Height, &s.PriceMultiplierPct, &s.MaxActiveCampaigns, &s.SpecVersion, &s.Enabled, &s.SortOrder); err == nil {
			slots = append(slots, s)
		}
	}

	pkgQuery := `SELECT id, name, target_impressions, base_price, duration_days, enabled, sort_order FROM ad_packages`
	if !includeDisabled {
		pkgQuery += ` WHERE enabled = TRUE`
	}
	pkgQuery += ` ORDER BY sort_order ASC, id ASC`
	pRows, err := ps.db.Query(pkgQuery)
	if err != nil {
		return nil, err
	}
	defer pRows.Close()
	pkgs := make([]model.AdCatalogPackage, 0)
	for pRows.Next() {
		var p model.AdCatalogPackage
		if err := pRows.Scan(&p.ID, &p.Name, &p.TargetImpressions, &p.BasePrice, &p.DurationDays, &p.Enabled, &p.SortOrder); err == nil {
			pkgs = append(pkgs, p)
		}
	}

	return &model.AdCatalogResponse{
		Slots:        slots,
		Packages:     pkgs,
		MaxFileBytes: MaxAdCreativeBytes,
		AllowedTypes: []string{"image/jpeg", "image/png", "image/webp"},
	}, nil
}

func (ps *PostgresStore) UpdateAdCatalog(slots []model.AdCatalogSlot, packages []model.AdCatalogPackage) (*model.AdCatalogResponse, error) {
	_ = ps.ensureAdCatalogSeeded()
	tx, err := ps.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	for _, s := range slots {
		_, err := tx.Exec(`
			INSERT INTO ad_slots (id, name, placement_key, location_desc, device_scope, width, height, price_multiplier_pct, max_active_campaigns, spec_version, enabled, sort_order)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
			ON CONFLICT (id) DO UPDATE SET
				name = EXCLUDED.name,
				placement_key = EXCLUDED.placement_key,
				location_desc = EXCLUDED.location_desc,
				device_scope = EXCLUDED.device_scope,
				width = EXCLUDED.width,
				height = EXCLUDED.height,
				price_multiplier_pct = EXCLUDED.price_multiplier_pct,
				max_active_campaigns = EXCLUDED.max_active_campaigns,
				spec_version = EXCLUDED.spec_version,
				enabled = EXCLUDED.enabled,
				sort_order = EXCLUDED.sort_order
		`, s.ID, s.Name, s.PlacementKey, s.LocationDesc, s.DeviceScope, s.Width, s.Height, s.PriceMultiplierPct, s.MaxActiveCampaigns, s.SpecVersion, s.Enabled, s.SortOrder)
		if err != nil {
			return nil, err
		}
	}
	for _, p := range packages {
		_, err := tx.Exec(`
			INSERT INTO ad_packages (id, name, target_impressions, base_price, duration_days, enabled, sort_order)
			VALUES ($1,$2,$3,$4,$5,$6,$7)
			ON CONFLICT (id) DO UPDATE SET
				name = EXCLUDED.name,
				target_impressions = EXCLUDED.target_impressions,
				base_price = EXCLUDED.base_price,
				duration_days = EXCLUDED.duration_days,
				enabled = EXCLUDED.enabled,
				sort_order = EXCLUDED.sort_order
		`, p.ID, p.Name, p.TargetImpressions, p.BasePrice, p.DurationDays, p.Enabled, p.SortOrder)
		if err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return ps.GetAdCatalog(true)
}

func scanAdCampaignRow(scanner interface {
	Scan(dest ...interface{}) error
}) (model.AdCampaign, error) {
	var c model.AdCampaign
	var reviewedAt, paidAt, payExp, schedStart, schedEnd sql.NullTime
	err := scanner.Scan(
		&c.ID, &c.UserID, &c.UserName, &c.UserEmail, &c.CampaignName,
		&c.SlotID, &c.SlotName, &c.PlacementKey, &c.SlotWidth, &c.SlotHeight, &c.SpecVersion,
		&c.PackageID, &c.PackageName, &c.TargetImpressions, &c.DurationDays, &c.LockedPrice,
		&c.TargetURL, &c.ActiveMaterialID, &c.ActiveImageURL, &c.MaterialVersion,
		&c.MaterialStatus, &c.PaymentStatus, &c.CampaignStatus, &c.ReviewNote, &c.ReviewedBy, &reviewedAt,
		&c.OrderID, &c.SnapToken, &paidAt, &payExp, &schedStart, &schedEnd, &c.ExtendedOnce,
		&c.ValidImpressions, &c.ValidClicks, &c.PauseReason, &c.CreatedAt, &c.UpdatedAt,
	)
	if reviewedAt.Valid {
		t := reviewedAt.Time
		c.ReviewedAt = &t
	}
	if paidAt.Valid {
		t := paidAt.Time
		c.PaidAt = &t
	}
	if payExp.Valid {
		t := payExp.Time
		c.PaymentExpiresAt = &t
	}
	if schedStart.Valid {
		t := schedStart.Time
		c.ScheduleStart = &t
	}
	if schedEnd.Valid {
		t := schedEnd.Time
		c.ScheduleEnd = &t
	}
	return c, err
}

const adCampaignSelectCols = `id, user_id, user_name, user_email, campaign_name, slot_id, slot_name, placement_key, slot_width, slot_height, spec_version, package_id, package_name, target_impressions, duration_days, locked_price, target_url, active_material_id, active_image_url, material_version, material_status, payment_status, campaign_status, review_note, reviewed_by, reviewed_at, order_id, snap_token, paid_at, payment_expires_at, schedule_start, schedule_end, extended_once, valid_impressions, valid_clicks, pause_reason, created_at, updated_at`

func (ps *PostgresStore) syncPostgresAdCampaignLifecycles() {
	now := time.Now()
	_, _ = ps.db.Exec(`
		UPDATE ad_campaigns
		SET campaign_status = 'active', updated_at = $1
		WHERE campaign_status = 'scheduled'
		  AND payment_status = 'paid'
		  AND material_status = 'approved'
		  AND schedule_start IS NOT NULL
		  AND schedule_start <= $1
	`, now)
	_, _ = ps.db.Exec(`
		UPDATE ad_campaigns
		SET campaign_status = 'completed', updated_at = $1
		WHERE campaign_status = 'active'
		  AND target_impressions > 0
		  AND valid_impressions >= target_impressions
	`, now)
	_, _ = ps.db.Exec(`
		UPDATE ad_campaigns
		SET campaign_status = 'under_delivered', updated_at = $1
		WHERE campaign_status = 'active'
		  AND schedule_end IS NOT NULL
		  AND schedule_end < $1
		  AND valid_impressions < target_impressions
	`, now)
}

func (ps *PostgresStore) insertAdAuditLog(execer interface {
	Exec(query string, args ...interface{}) (sql.Result, error)
}, campaignID, actorID, actorName, actorRole, action, note string) {
	_, _ = execer.Exec(`
		INSERT INTO ad_audit_logs (id, campaign_id, actor_id, actor_name, actor_role, action, note, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
	`, randomAdStoreID("adl"), campaignID, actorID, actorName, actorRole, action, note)
}

func (ps *PostgresStore) CreateAdCampaignDraft(c model.AdCampaign) (*model.AdCampaign, error) {
	if c.ID == "" {
		c.ID = randomAdStoreID("cmp")
	}
	now := time.Now()
	c.CreatedAt = now
	c.UpdatedAt = now
	_, err := ps.db.Exec(`
		INSERT INTO ad_campaigns (`+adCampaignSelectCols+`)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38)
	`, c.ID, c.UserID, c.UserName, c.UserEmail, c.CampaignName,
		c.SlotID, c.SlotName, c.PlacementKey, c.SlotWidth, c.SlotHeight, c.SpecVersion,
		c.PackageID, c.PackageName, c.TargetImpressions, c.DurationDays, c.LockedPrice,
		c.TargetURL, c.ActiveMaterialID, c.ActiveImageURL, c.MaterialVersion,
		c.MaterialStatus, c.PaymentStatus, c.CampaignStatus, c.ReviewNote, c.ReviewedBy, c.ReviewedAt,
		c.OrderID, c.SnapToken, c.PaidAt, c.PaymentExpiresAt, c.ScheduleStart, c.ScheduleEnd, c.ExtendedOnce,
		c.ValidImpressions, c.ValidClicks, c.PauseReason, c.CreatedAt, c.UpdatedAt)
	if err != nil {
		return nil, err
	}
	ps.insertAdAuditLog(ps.db, c.ID, c.UserID, c.UserName, "user", "draft_created", fmt.Sprintf("Draf kampanye dibuat (%s · %s)", c.SlotName, c.PackageName))
	return &c, nil
}

func (ps *PostgresStore) UpdateAdCampaignDraft(id string, c model.AdCampaign) (*model.AdCampaign, error) {
	c.UpdatedAt = time.Now()
	res, err := ps.db.Exec(`
		UPDATE ad_campaigns SET
			campaign_name=$2, slot_id=$3, slot_name=$4, placement_key=$5, slot_width=$6, slot_height=$7, spec_version=$8,
			package_id=$9, package_name=$10, target_impressions=$11, duration_days=$12, locked_price=$13,
			target_url=$14, active_material_id=$15, active_image_url=$16, material_version=$17,
			material_status=$18, updated_at=$19
		WHERE id=$1
	`, id, c.CampaignName, c.SlotID, c.SlotName, c.PlacementKey, c.SlotWidth, c.SlotHeight, c.SpecVersion,
		c.PackageID, c.PackageName, c.TargetImpressions, c.DurationDays, c.LockedPrice,
		c.TargetURL, c.ActiveMaterialID, c.ActiveImageURL, c.MaterialVersion, c.MaterialStatus, c.UpdatedAt)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, errors.New("kampanye iklan tidak ditemukan")
	}
	return ps.GetAdCampaignByID(id)
}

func (ps *PostgresStore) GetAdCampaignByID(id string) (*model.AdCampaign, error) {
	ps.syncPostgresAdCampaignLifecycles()
	row := ps.db.QueryRow(`SELECT `+adCampaignSelectCols+` FROM ad_campaigns WHERE id = $1`, id)
	c, err := scanAdCampaignRow(row)
	if err != nil {
		return nil, errors.New("kampanye iklan tidak ditemukan")
	}
	return &c, nil
}

func (ps *PostgresStore) GetAdCampaignByOrderID(orderID string) (*model.AdCampaign, error) {
	row := ps.db.QueryRow(`SELECT `+adCampaignSelectCols+` FROM ad_campaigns WHERE order_id = $1`, orderID)
	c, err := scanAdCampaignRow(row)
	if err != nil {
		return nil, errors.New("order kampanye iklan tidak ditemukan")
	}
	return &c, nil
}

func (ps *PostgresStore) GetAdCampaignDetail(id string) (*model.AdCampaignDetail, error) {
	c, err := ps.GetAdCampaignByID(id)
	if err != nil {
		return nil, err
	}
	mRows, err := ps.db.Query(`
		SELECT id, campaign_id, version, image_url, content_type, width, height, size_bytes, target_url, status, review_note, reviewed_by, reviewed_by_name, reviewed_at, created_at
		FROM ad_material_versions WHERE campaign_id = $1 ORDER BY version DESC
	`, id)
	if err != nil {
		return nil, err
	}
	defer mRows.Close()
	mats := make([]model.AdMaterialVersion, 0)
	for mRows.Next() {
		var m model.AdMaterialVersion
		var revAt sql.NullTime
		if err := mRows.Scan(&m.ID, &m.CampaignID, &m.Version, &m.ImageURL, &m.ContentType, &m.Width, &m.Height, &m.SizeBytes, &m.TargetURL, &m.Status, &m.ReviewNote, &m.ReviewedBy, &m.ReviewedByName, &revAt, &m.CreatedAt); err == nil {
			if revAt.Valid {
				t := revAt.Time
				m.ReviewedAt = &t
			}
			mats = append(mats, m)
		}
	}
	lRows, _ := ps.db.Query(`
		SELECT id, campaign_id, actor_id, actor_name, actor_role, action, note, created_at
		FROM ad_audit_logs WHERE campaign_id = $1 ORDER BY created_at DESC LIMIT 50
	`, id)
	logs := make([]model.AdAuditLog, 0)
	if lRows != nil {
		defer lRows.Close()
		for lRows.Next() {
			var l model.AdAuditLog
			if err := lRows.Scan(&l.ID, &l.CampaignID, &l.ActorID, &l.ActorName, &l.ActorRole, &l.Action, &l.Note, &l.CreatedAt); err == nil {
				logs = append(logs, l)
			}
		}
	}
	return &model.AdCampaignDetail{Campaign: *c, Materials: mats, AuditLogs: logs}, nil
}

func (ps *PostgresStore) ListAdCampaignsByUser(userID string) ([]model.AdCampaign, error) {
	ps.syncPostgresAdCampaignLifecycles()
	rows, err := ps.db.Query(`SELECT `+adCampaignSelectCols+` FROM ad_campaigns WHERE user_id = $1 ORDER BY created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.AdCampaign, 0)
	for rows.Next() {
		if c, err := scanAdCampaignRow(rows); err == nil {
			out = append(out, c)
		}
	}
	return out, nil
}

func (ps *PostgresStore) ListAllAdCampaigns() ([]model.AdCampaign, []model.AdAuditLog, []model.AdReservation, error) {
	ps.syncPostgresAdCampaignLifecycles()
	rows, err := ps.db.Query(`SELECT ` + adCampaignSelectCols + ` FROM ad_campaigns ORDER BY created_at DESC`)
	if err != nil {
		return nil, nil, nil, err
	}
	defer rows.Close()
	campaigns := make([]model.AdCampaign, 0)
	for rows.Next() {
		if c, err := scanAdCampaignRow(rows); err == nil {
			campaigns = append(campaigns, c)
		}
	}
	lRows, _ := ps.db.Query(`SELECT id, campaign_id, actor_id, actor_name, actor_role, action, note, created_at FROM ad_audit_logs ORDER BY created_at DESC LIMIT 200`)
	logs := make([]model.AdAuditLog, 0)
	if lRows != nil {
		defer lRows.Close()
		for lRows.Next() {
			var l model.AdAuditLog
			if err := lRows.Scan(&l.ID, &l.CampaignID, &l.ActorID, &l.ActorName, &l.ActorRole, &l.Action, &l.Note, &l.CreatedAt); err == nil {
				logs = append(logs, l)
			}
		}
	}
	rRows, _ := ps.db.Query(`SELECT id, campaign_id, slot_id, order_id, status, start_at, end_at, expires_at, created_at FROM ad_reservations ORDER BY created_at DESC LIMIT 200`)
	reservations := make([]model.AdReservation, 0)
	if rRows != nil {
		defer rRows.Close()
		for rRows.Next() {
			var r model.AdReservation
			var exp sql.NullTime
			if err := rRows.Scan(&r.ID, &r.CampaignID, &r.SlotID, &r.OrderID, &r.Status, &r.StartAt, &r.EndAt, &exp, &r.CreatedAt); err == nil {
				if exp.Valid {
					t := exp.Time
					r.ExpiresAt = &t
				}
				reservations = append(reservations, r)
			}
		}
	}
	return campaigns, logs, reservations, nil
}

func (ps *PostgresStore) AddAdMaterialVersion(m model.AdMaterialVersion, updateCampaign bool) (*model.AdMaterialVersion, error) {
	tx, err := ps.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var maxVer int
	_ = tx.QueryRow(`SELECT COALESCE(MAX(version), 0) FROM ad_material_versions WHERE campaign_id = $1`, m.CampaignID).Scan(&maxVer)
	_, _ = tx.Exec(`UPDATE ad_material_versions SET status = 'superseded' WHERE campaign_id = $1 AND status = 'submitted'`, m.CampaignID)

	if m.ID == "" {
		m.ID = randomAdStoreID("mat")
	}
	m.Version = maxVer + 1
	m.CreatedAt = time.Now()
	if m.ImageURL == "" {
		m.ImageURL = "/api/ads/creatives/" + m.ID
	}

	_, err = tx.Exec(`
		INSERT INTO ad_material_versions (id, campaign_id, version, image_url, image_data, content_type, width, height, size_bytes, target_url, status, review_note, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
	`, m.ID, m.CampaignID, m.Version, m.ImageURL, m.ImageData, m.ContentType, m.Width, m.Height, m.SizeBytes, m.TargetURL, m.Status, m.ReviewNote, m.CreatedAt)
	if err != nil {
		return nil, err
	}

	if updateCampaign {
		_, err = tx.Exec(`
			UPDATE ad_campaigns
			SET active_material_id = $2,
			    active_image_url = $3,
			    material_version = $4,
			    target_url = $5,
			    material_status = CASE WHEN material_status = 'needs_revision' THEN 'draft' ELSE material_status END,
			    updated_at = NOW()
			WHERE id = $1
		`, m.CampaignID, m.ID, m.ImageURL, m.Version, m.TargetURL)
		if err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &m, nil
}

func (ps *PostgresStore) GetAdMaterialByID(id string) (*model.AdMaterialVersion, error) {
	var m model.AdMaterialVersion
	var revAt sql.NullTime
	err := ps.db.QueryRow(`
		SELECT id, campaign_id, version, image_url, image_data, content_type, width, height, size_bytes, target_url, status, review_note, reviewed_by, reviewed_by_name, reviewed_at, created_at
		FROM ad_material_versions WHERE id = $1
	`, id).Scan(&m.ID, &m.CampaignID, &m.Version, &m.ImageURL, &m.ImageData, &m.ContentType, &m.Width, &m.Height, &m.SizeBytes, &m.TargetURL, &m.Status, &m.ReviewNote, &m.ReviewedBy, &m.ReviewedByName, &revAt, &m.CreatedAt)
	if err != nil {
		return nil, errors.New("materi iklan tidak ditemukan")
	}
	if revAt.Valid {
		t := revAt.Time
		m.ReviewedAt = &t
	}
	return &m, nil
}

func (ps *PostgresStore) SubmitAdCampaignForReview(id, actorID, actorName, actorRole string) (*model.AdCampaign, error) {
	res, err := ps.db.Exec(`
		UPDATE ad_campaigns SET material_status = 'pending_review', review_note = '', updated_at = NOW()
		WHERE id = $1
	`, id)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, errors.New("kampanye iklan tidak ditemukan")
	}
	c, err := ps.GetAdCampaignByID(id)
	if err != nil {
		return nil, err
	}
	ps.insertAdAuditLog(ps.db, id, actorID, actorName, actorRole, "submitted_for_review", fmt.Sprintf("Materi v%d dikirim untuk review Admin", c.MaterialVersion))
	return c, nil
}

func (ps *PostgresStore) ReviewAdCampaign(id, decision, note, adminID, adminName, adminRole string) (*model.AdCampaign, error) {
	var matStatus, campMatStatus, action string
	switch decision {
	case "approve":
		campMatStatus = model.AdMaterialApproved
		matStatus = "approved"
		action = "material_approved"
	case "revision":
		campMatStatus = model.AdMaterialNeedsRevision
		matStatus = "revision_requested"
		action = "revision_requested"
	case "reject":
		campMatStatus = model.AdMaterialRejected
		matStatus = "rejected"
		action = "material_rejected"
	default:
		return nil, errors.New("keputusan review tidak valid")
	}
	cleanNote := strings.TrimSpace(note)
	now := time.Now()
	tx, err := ps.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var activeMatID string
	err = tx.QueryRow(`
		UPDATE ad_campaigns
		SET material_status = $2, review_note = $3, reviewed_by = $4, reviewed_at = $5, updated_at = $5
		WHERE id = $1
		RETURNING active_material_id
	`, id, campMatStatus, cleanNote, adminID, now).Scan(&activeMatID)
	if err != nil {
		return nil, errors.New("kampanye iklan tidak ditemukan")
	}
	if activeMatID != "" {
		_, _ = tx.Exec(`
			UPDATE ad_material_versions
			SET status = $2, review_note = $3, reviewed_by = $4, reviewed_by_name = $5, reviewed_at = $6
			WHERE id = $1
		`, activeMatID, matStatus, cleanNote, adminID, adminName, now)
	}
	ps.insertAdAuditLog(tx, id, adminID, adminName, adminRole, action, cleanNote)
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return ps.GetAdCampaignByID(id)
}

func (ps *PostgresStore) CreateAdCampaignCheckout(id, orderID, snapToken string, scheduleStart, scheduleEnd, payExpires time.Time, actorID, actorName, actorRole string) (*model.AdCampaign, error) {
	tx, err := ps.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var slotID string
	var lockedPrice int64
	if err := tx.QueryRow(`SELECT slot_id, locked_price FROM ad_campaigns WHERE id = $1 FOR UPDATE`, id).Scan(&slotID, &lockedPrice); err != nil {
		return nil, errors.New("kampanye iklan tidak ditemukan")
	}

	// Serialize concurrent checkout reservations on the same slot
	_, _ = tx.Exec(`SELECT pg_advisory_xact_lock(hashtext($1))`, slotID)
	now := time.Now()
	_, _ = tx.Exec(`UPDATE ad_reservations SET status = 'expired' WHERE slot_id = $1 AND status = 'held' AND expires_at IS NOT NULL AND expires_at < $2`, slotID, now)

	maxCap := 3
	_ = tx.QueryRow(`SELECT COALESCE(max_active_campaigns, 3) FROM ad_slots WHERE id = $1`, slotID).Scan(&maxCap)
	if maxCap <= 0 {
		maxCap = 3
	}

	var overlapCount int
	if err := tx.QueryRow(`
		SELECT COUNT(*) FROM ad_reservations
		WHERE slot_id = $1
		  AND campaign_id <> $2
		  AND status IN ('confirmed', 'held')
		  AND start_at < $4
		  AND end_at > $3
	`, slotID, id, scheduleStart, scheduleEnd).Scan(&overlapCount); err != nil {
		return nil, err
	}
	if overlapCount >= maxCap {
		return nil, ErrSlotFull
	}

	_, _ = tx.Exec(`UPDATE ad_reservations SET status = 'released' WHERE campaign_id = $1 AND status = 'held'`, id)
	_, err = tx.Exec(`
		INSERT INTO ad_reservations (id, campaign_id, slot_id, order_id, status, start_at, end_at, expires_at, created_at)
		VALUES ($1,$2,$3,$4,'held',$5,$6,$7,$8)
	`, randomAdStoreID("res"), id, slotID, orderID, scheduleStart, scheduleEnd, payExpires, now)
	if err != nil {
		return nil, err
	}

	_, err = tx.Exec(`
		UPDATE ad_campaigns
		SET order_id = $2, snap_token = $3, payment_status = 'pending', payment_expires_at = $4,
		    schedule_start = $5, schedule_end = $6, updated_at = $7
		WHERE id = $1
	`, id, orderID, snapToken, payExpires, scheduleStart, scheduleEnd, now)
	if err != nil {
		return nil, err
	}

	ps.insertAdAuditLog(tx, id, actorID, actorName, actorRole, "checkout_created", fmt.Sprintf("Order %s dibuat · Rp %d", orderID, lockedPrice))
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return ps.GetAdCampaignByID(id)
}

func (ps *PostgresStore) ApplyAdCampaignPayment(orderID, paymentStatus string) (*model.AdCampaign, error) {
	tx, err := ps.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	row := tx.QueryRow(`SELECT `+adCampaignSelectCols+` FROM ad_campaigns WHERE order_id = $1 FOR UPDATE`, orderID)
	c, err := scanAdCampaignRow(row)
	if err != nil {
		return nil, errors.New("order kampanye iklan tidak ditemukan")
	}
	if c.PaymentStatus == model.AdPaymentPaid && paymentStatus == model.AdPaymentPaid {
		_ = tx.Commit()
		return &c, nil
	}
	now := time.Now()
	nextCampStatus := c.CampaignStatus
	var paidAt *time.Time
	if paymentStatus == model.AdPaymentPaid {
		paidAt = &now
		_, _ = tx.Exec(`UPDATE ad_reservations SET status = 'confirmed', expires_at = NULL WHERE order_id = $1`, orderID)
		if c.MaterialStatus == model.AdMaterialApproved {
			if c.ScheduleStart != nil && now.Before(*c.ScheduleStart) {
				nextCampStatus = model.AdCampaignScheduled
			} else {
				nextCampStatus = model.AdCampaignActive
			}
		}
		ps.insertAdAuditLog(tx, c.ID, "midtrans", "Midtrans Gateway", "system", "payment_paid", fmt.Sprintf("Pembayaran %s lunas · status kampanye: %s", orderID, nextCampStatus))
	} else if paymentStatus == model.AdPaymentFailed || paymentStatus == model.AdPaymentExpired {
		_, _ = tx.Exec(`UPDATE ad_reservations SET status = 'released' WHERE order_id = $1 AND status = 'held'`, orderID)
		ps.insertAdAuditLog(tx, c.ID, "midtrans", "Midtrans Gateway", "system", "payment_"+paymentStatus, fmt.Sprintf("Pembayaran %s %s, reservasi dilepas", orderID, paymentStatus))
	}

	_, err = tx.Exec(`
		UPDATE ad_campaigns
		SET payment_status = $2, campaign_status = $3, paid_at = COALESCE($4, paid_at), updated_at = $5
		WHERE id = $1
	`, c.ID, paymentStatus, nextCampStatus, paidAt, now)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return ps.GetAdCampaignByID(c.ID)
}

func (ps *PostgresStore) AdminUpdateAdCampaign(id string, req model.AdCampaignAdminActionRequest, adminID, adminName, adminRole string) (*model.AdCampaign, error) {
	c, err := ps.GetAdCampaignByID(id)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	switch req.Action {
	case "pause":
		_, err = ps.db.Exec(`UPDATE ad_campaigns SET campaign_status = 'paused', pause_reason = $2, updated_at = $3 WHERE id = $1`, id, strings.TrimSpace(req.Reason), now)
	case "resume":
		if c.PaymentStatus != model.AdPaymentPaid || c.MaterialStatus != model.AdMaterialApproved {
			return nil, errors.New("kampanye belum lunas atau materi belum disetujui")
		}
		next := model.AdCampaignActive
		if c.ScheduleStart != nil && now.Before(*c.ScheduleStart) {
			next = model.AdCampaignScheduled
		}
		_, err = ps.db.Exec(`UPDATE ad_campaigns SET campaign_status = $2, pause_reason = '', updated_at = $3 WHERE id = $1`, id, next, now)
	case "mark_under_delivered":
		_, err = ps.db.Exec(`UPDATE ad_campaigns SET campaign_status = 'under_delivered', pause_reason = $2, updated_at = $3 WHERE id = $1`, id, strings.TrimSpace(req.Reason), now)
	case "complete":
		_, err = ps.db.Exec(`UPDATE ad_campaigns SET campaign_status = 'completed', updated_at = $2 WHERE id = $1`, id, now)
	case "extend":
		_, err = ps.db.Exec(`
			UPDATE ad_campaigns
			SET schedule_end = COALESCE(schedule_end, $2) + INTERVAL '14 days',
			    extended_once = TRUE,
			    campaign_status = CASE WHEN payment_status='paid' AND material_status='approved' THEN 'active' ELSE campaign_status END,
			    updated_at = $2
			WHERE id = $1
		`, id, now)
	case "reschedule":
		if t, pErr := time.Parse(time.RFC3339, req.ScheduleStart); pErr == nil {
			_, _ = ps.db.Exec(`UPDATE ad_campaigns SET schedule_start = $2, updated_at = $3 WHERE id = $1`, id, t, now)
		}
		if t, pErr := time.Parse(time.RFC3339, req.ScheduleEnd); pErr == nil {
			_, _ = ps.db.Exec(`UPDATE ad_campaigns SET schedule_end = $2, updated_at = $3 WHERE id = $1`, id, t, now)
		}
	default:
		return nil, errors.New("aksi kampanye tidak dikenali")
	}
	if err != nil {
		return nil, err
	}
	ps.insertAdAuditLog(ps.db, id, adminID, adminName, adminRole, "admin_"+req.Action, strings.TrimSpace(req.Reason))
	return ps.GetAdCampaignByID(id)
}

func (ps *PostgresStore) ExtendAdCampaignOnce(id, userID, userName, userRole string) (*model.AdCampaign, error) {
	c, err := ps.GetAdCampaignByID(id)
	if err != nil {
		return nil, err
	}
	if c.UserID != userID {
		return nil, errors.New("akses ditolak")
	}
	if c.ExtendedOnce {
		return nil, errors.New("perpanjangan 14 hari hanya bisa dilakukan 1 kali")
	}
	if c.ValidImpressions >= c.TargetImpressions {
		return nil, errors.New("kuota impresi kampanye sudah terpenuhi")
	}
	now := time.Now()
	base := now
	if c.ScheduleEnd != nil && c.ScheduleEnd.After(now) {
		base = *c.ScheduleEnd
	}
	nextEnd := base.Add(14 * 24 * time.Hour)
	_, err = ps.db.Exec(`
		UPDATE ad_campaigns
		SET schedule_end = $2, extended_once = TRUE,
		    campaign_status = CASE WHEN payment_status='paid' AND material_status='approved' THEN 'active' ELSE campaign_status END,
		    updated_at = $3
		WHERE id = $1
	`, id, nextEnd, now)
	if err != nil {
		return nil, err
	}
	ps.insertAdAuditLog(ps.db, id, userID, userName, userRole, "extended_14d", "Masa tayang diperpanjang 14 hari karena sisa kuota impresi masih ada")
	return ps.GetAdCampaignByID(id)
}

func (ps *PostgresStore) ListServableAdCampaigns(placementKey string) ([]model.AdCampaign, error) {
	ps.syncPostgresAdCampaignLifecycles()
	query := `SELECT ` + adCampaignSelectCols + ` FROM ad_campaigns WHERE campaign_status = 'active' AND payment_status = 'paid' AND material_status = 'approved' AND valid_impressions < target_impressions`
	args := make([]interface{}, 0, 1)
	if placementKey != "" {
		query += ` AND placement_key = $1`
		args = append(args, placementKey)
	}
	query += ` ORDER BY updated_at ASC`
	rows, err := ps.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.AdCampaign, 0)
	for rows.Next() {
		if c, err := scanAdCampaignRow(rows); err == nil {
			out = append(out, c)
		}
	}
	return out, nil
}

func (ps *PostgresStore) IssueAdValidToken(token model.AdValidToken) error {
	_, _ = ps.db.Exec(`DELETE FROM ad_valid_tokens WHERE expires_at < NOW() OR consumed = TRUE`)
	_, err := ps.db.Exec(`
		INSERT INTO ad_valid_tokens (token, campaign_id, slot_id, article_slug, viewer_key, consumed, expires_at, created_at)
		VALUES ($1,$2,$3,$4,$5,FALSE,$6,$7)
	`, token.Token, token.CampaignID, token.SlotID, token.ArticleSlug, token.ViewerKey, token.ExpiresAt, token.CreatedAt)
	return err
}

func (ps *PostgresStore) ConsumeAdValidImpression(token, campaignID string) (*model.AdCampaign, bool, error) {
	tx, err := ps.db.Begin()
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()

	var consumed bool
	var exp time.Time
	var tokCampID string
	err = tx.QueryRow(`SELECT campaign_id, consumed, expires_at FROM ad_valid_tokens WHERE token = $1 FOR UPDATE`, token).Scan(&tokCampID, &consumed, &exp)
	if err != nil || consumed || tokCampID != campaignID || time.Now().After(exp) {
		return nil, false, nil
	}
	_, _ = tx.Exec(`UPDATE ad_valid_tokens SET consumed = TRUE WHERE token = $1`, token)

	res, err := tx.Exec(`
		UPDATE ad_campaigns
		SET valid_impressions = valid_impressions + 1,
		    campaign_status = CASE WHEN valid_impressions + 1 >= target_impressions THEN 'completed' ELSE campaign_status END,
		    updated_at = NOW()
		WHERE id = $1
		  AND campaign_status = 'active'
		  AND valid_impressions < target_impressions
	`, campaignID)
	if err != nil {
		return nil, false, err
	}
	n, _ := res.RowsAffected()
	if err := tx.Commit(); err != nil {
		return nil, false, err
	}
	c, gErr := ps.GetAdCampaignByID(campaignID)
	if gErr != nil {
		return nil, false, gErr
	}
	return c, n > 0, nil
}

func (ps *PostgresStore) RecordAdValidClick(campaignID string) (*model.AdCampaign, error) {
	_, err := ps.db.Exec(`UPDATE ad_campaigns SET valid_clicks = valid_clicks + 1, updated_at = NOW() WHERE id = $1`, campaignID)
	if err != nil {
		return nil, err
	}
	return ps.GetAdCampaignByID(campaignID)
}
