package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"blog-backend/internal/auth"
	"blog-backend/internal/model"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
)

type PostgresStore struct {
	db *sql.DB
}

func NewPostgresStore(connStr string) (*PostgresStore, error) {
	cfg, err := pgx.ParseConfig(connStr)
	if err != nil {
		return nil, fmt.Errorf("gagal memparse koneksi postgres: %w", err)
	}
	// Gunakan SimpleProtocol agar aman 100% di belakang PgBouncer / Supavisor transaction pooler
	// (mencegah error "unnamed prepared statement does not exist (26000)").
	cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	db := stdlib.OpenDB(*cfg)

	db.SetMaxOpenConns(3)
	db.SetMaxIdleConns(1)
	db.SetConnMaxLifetime(2 * time.Minute)
	db.SetConnMaxIdleTime(30 * time.Second)

	var pingErr error
	for attempt := 1; attempt <= 4; attempt++ {
		if pingErr = db.Ping(); pingErr == nil {
			break
		}
		if attempt < 4 {
			time.Sleep(time.Duration(attempt) * 500 * time.Millisecond)
		}
	}
	if pingErr != nil {
		_ = db.Close()
		return nil, fmt.Errorf("gagal ping postgres setelah 3 percobaan: %w", pingErr)
	}

	ps := &PostgresStore{db: db}
	const currentSchemaBootstrapKey = "schema_bootstrapped_20261205_v11"
	var bootstrapped int
	if err := ps.db.QueryRow(`SELECT 1 FROM schema_migrations WHERE name = $1 LIMIT 1`, currentSchemaBootstrapKey).Scan(&bootstrapped); err == nil && bootstrapped == 1 {
		return ps, nil
	}

	if err := ps.migrate(); err != nil {
		return nil, fmt.Errorf("gagal migrasi skema tabel: %w", err)
	}

	if err := ps.ensureReelsV2AndCleanupOnce(); err != nil {
		return nil, fmt.Errorf("gagal migrasi reels v2: %w", err)
	}

	if err := ps.ensureReelsV3TagsOnce(); err != nil {
		return nil, fmt.Errorf("gagal migrasi reels v3: %w", err)
	}

	if err := ps.cleanupNoisyNotificationsOnce(); err != nil {
		return nil, fmt.Errorf("gagal bersihkan notifikasi spam: %w", err)
	}

	if err := ps.resetProductionSeedOnce(); err != nil {
		return nil, fmt.Errorf("gagal reset seed produksi: %w", err)
	}

	_ = ps.cleanupPentestArtifactsOnce()

	if err := ps.seedIfEmpty(); err != nil {
		return nil, fmt.Errorf("gagal seeding artikel awal: %w", err)
	}

	if err := ps.seedUsersIfEmpty(); err != nil {
		return nil, fmt.Errorf("gagal seeding user awal: %w", err)
	}

	if err := ps.seedCategoriesIfEmpty(); err != nil {
		return nil, fmt.Errorf("gagal seeding kategori awal: %w", err)
	}

	if err := ps.ensureCategorySampleArticlesOnce(); err != nil {
		return nil, fmt.Errorf("gagal mengisi artikel per kategori: %w", err)
	}

	if err := ps.ensureLandingLeaderboardSlotsOnce(); err != nil {
		return nil, fmt.Errorf("gagal migrasi slot leaderboard beranda: %w", err)
	}

	if err := ps.seedRBACIfEmpty(); err != nil {
		return nil, fmt.Errorf("gagal seeding RBAC awal: %w", err)
	}

	if err := ps.seedAdsIfEmpty(); err != nil {
		return nil, fmt.Errorf("gagal seeding iklan awal: %w", err)
	}

	_, _ = ps.db.Exec(`INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, currentSchemaBootstrapKey)

	return ps, nil
}

// resetProductionSeedOnce clears legacy demo data exactly once on Vercel production
// so only admin/super_admin accounts and the 5 super_admin articles remain.
func (ps *PostgresStore) resetProductionSeedOnce() error {
	if os.Getenv("VERCEL") == "" {
		return nil
	}
	var inserted string
	err := ps.db.QueryRow(`
		INSERT INTO schema_migrations (name)
		VALUES ('clean_empty_production_v2')
		ON CONFLICT (name) DO NOTHING
		RETURNING name
	`).Scan(&inserted)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		return err
	}

	_, err = ps.db.Exec(`
		TRUNCATE TABLE articles, users, ad_banners, ads, subscribers, article_likes, membership_orders RESTART IDENTITY CASCADE
	`)
	return err
}

// cleanupPentestArtifactsOnce removes leftover non-production pentest accounts/articles once on Vercel.
func (ps *PostgresStore) cleanupPentestArtifactsOnce() error {
	if os.Getenv("VERCEL") == "" {
		return nil
	}
	var inserted string
	err := ps.db.QueryRow(`
		INSERT INTO schema_migrations (name)
		VALUES ('cleanup_pentest_rifqy_20261203')
		ON CONFLICT (name) DO NOTHING
		RETURNING name
	`).Scan(&inserted)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		return err
	}

	_, _ = ps.db.Exec(`
		DELETE FROM preview_tokens
		WHERE token = 'prv-13bed023ba833f546bd0584ea7a9e7a5'
		   OR article_id = 'art-1796284242696957311'
		   OR article_id IN (SELECT id FROM articles WHERE LOWER(slug) = 'pentest-uji-oleh-rifqy-ganteng')
	`)
	_, _ = ps.db.Exec(`
		DELETE FROM post_revisions
		WHERE article_id = 'art-1796284242696957311'
		   OR article_id IN (SELECT id FROM articles WHERE LOWER(slug) = 'pentest-uji-oleh-rifqy-ganteng')
	`)
	_, _ = ps.db.Exec(`
		DELETE FROM notifications
		WHERE message ILIKE '%pentest-uji-oleh-rifqy-ganteng%'
		   OR message ILIKE '%Pentest Uji oleh RIFQY GANTENG%'
		   OR user_id IN (SELECT id FROM users WHERE LOWER(email) IN ('pentest1796283159@example.com', 'pentest21796283908@example.com'))
	`)
	_, _ = ps.db.Exec(`
		DELETE FROM articles
		WHERE id = 'art-1796284242696957311'
		   OR LOWER(slug) = 'pentest-uji-oleh-rifqy-ganteng'
		   OR content ILIKE '%HACKED BY RIFQY GANTENG%'
	`)
	_, _ = ps.db.Exec(`
		DELETE FROM users
		WHERE LOWER(email) IN ('pentest1796283159@example.com', 'pentest21796283908@example.com')
	`)
	return nil
}

func (ps *PostgresStore) ensureReelsV2AndCleanupOnce() error {
	const migrationKey = "reels_v2_cleanup_20261204_v1"
	var done int
	if err := ps.db.QueryRow(`SELECT 1 FROM schema_migrations WHERE name = $1 LIMIT 1`, migrationKey).Scan(&done); err == nil && done == 1 {
		return nil
	}

	stmts := []string{
		`CREATE TABLE IF NOT EXISTS reel_saves (
			reel_id VARCHAR(64) NOT NULL,
			user_id VARCHAR(64) NOT NULL,
			created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
			PRIMARY KEY (reel_id, user_id)
		)`,
		`CREATE INDEX IF NOT EXISTS idx_reel_saves_user ON reel_saves(user_id, created_at DESC)`,
		`ALTER TABLE reel_comments ADD COLUMN IF NOT EXISTS parent_id VARCHAR(64) NOT NULL DEFAULT ''`,
		`CREATE TABLE IF NOT EXISTS reel_comment_likes (
			comment_id VARCHAR(64) NOT NULL,
			user_id VARCHAR(64) NOT NULL,
			created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
			PRIMARY KEY (comment_id, user_id)
		)`,
		`DELETE FROM reel_comment_likes WHERE comment_id IN (SELECT id FROM reel_comments WHERE reel_id IN (SELECT id FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id'))`,
		`DELETE FROM reel_comments WHERE reel_id IN (SELECT id FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id')`,
		`DELETE FROM reel_likes WHERE reel_id IN (SELECT id FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id')`,
		`DELETE FROM reel_saves WHERE reel_id IN (SELECT id FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id')`,
		`DELETE FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id'`,
	}
	for _, stmt := range stmts {
		if _, err := ps.db.Exec(stmt); err != nil {
			return err
		}
	}
	_, err := ps.db.Exec(`INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, migrationKey)
	return err
}

func (ps *PostgresStore) ensureReelsV3TagsOnce() error {
	const migrationKey = "reels_v3_tags_20261204"
	var done int
	if err := ps.db.QueryRow(`SELECT 1 FROM schema_migrations WHERE name = $1 LIMIT 1`, migrationKey).Scan(&done); err == nil && done == 1 {
		return nil
	}

	stmts := []string{
		`ALTER TABLE reels ADD COLUMN IF NOT EXISTS hashtags JSONB NOT NULL DEFAULT '[]'::jsonb`,
		`ALTER TABLE reels ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb`,
		`UPDATE reels SET status = 'published' WHERE status = 'pending'`,
	}
	for _, stmt := range stmts {
		if _, err := ps.db.Exec(stmt); err != nil {
			return err
		}
	}
	_, err := ps.db.Exec(`INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, migrationKey)
	return err
}

func (ps *PostgresStore) cleanupNoisyNotificationsOnce() error {
	const migrationKey = "notifications_cleanup_noise_20261205_v1"
	var done int
	if err := ps.db.QueryRow(`SELECT 1 FROM schema_migrations WHERE name = $1 LIMIT 1`, migrationKey).Scan(&done); err == nil && done == 1 {
		return nil
	}

	_, err := ps.db.Exec(`
		DELETE FROM notifications
		WHERE LOWER(type) IN ('like', 'article_like', 'follow', 'reel_pending', 'reel_approved', 'reel_rejected', 'reel_comment', 'reel_reply')
		   OR LOWER(link) = '/reels'
		   OR LOWER(link) LIKE '/reels/%'
		   OR title ILIKE '%Reels baru menunggu moderasi%'
		   OR title ILIKE '%menyukai Reels%'
		   OR title ILIKE '%mengomentari Reels%'
	`)
	if err != nil {
		return err
	}
	_, err = ps.db.Exec(`INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, migrationKey)
	return err
}

func (ps *PostgresStore) ensureCategorySampleArticlesOnce() error {
	const migrationKey = "seed_five_articles_per_category_20261205_v1"
	var done int
	if err := ps.db.QueryRow(`SELECT 1 FROM schema_migrations WHERE name = $1 LIMIT 1`, migrationKey).Scan(&done); err == nil && done == 1 {
		return nil
	}

	for _, art := range categorySampleArticlesSeed() {
		var exists int
		if err := ps.db.QueryRow(`SELECT 1 FROM articles WHERE slug = $1 LIMIT 1`, art.Slug).Scan(&exists); err == nil && exists == 1 {
			continue
		}
		var count int
		_ = ps.db.QueryRow(`
			SELECT COUNT(*)
			FROM articles
			WHERE COALESCE(NULLIF(status, ''), 'published') = 'published'
			  AND LOWER(category) = LOWER($1)
		`, art.Category).Scan(&count)
		if count >= 5 {
			continue
		}
		if _, err := ps.CreateArticle(art); err != nil {
			return err
		}
	}

	_, err := ps.db.Exec(`INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, migrationKey)
	return err
}

func (ps *PostgresStore) ensureLandingLeaderboardSlotsOnce() error {
	const migrationKey = "ad_slots_landing_leaderboard_20261205_v1"
	var done int
	if err := ps.db.QueryRow(`SELECT 1 FROM schema_migrations WHERE name = $1 LIMIT 1`, migrationKey).Scan(&done); err == nil && done == 1 {
		return nil
	}
	_ = ps.ensureAdCatalogSeeded()
	for _, s := range DefaultAdCatalogSlots() {
		if s.ID != "home_below_nav" && s.ID != "home_after_categories" {
			continue
		}
		if _, err := ps.db.Exec(`
			INSERT INTO ad_slots (id, name, placement_key, location_desc, device_scope, width, height, price_multiplier_pct, max_active_campaigns, spec_version, enabled, sort_order)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
			ON CONFLICT (id) DO NOTHING
		`, s.ID, s.Name, s.PlacementKey, s.LocationDesc, s.DeviceScope, s.Width, s.Height, s.PriceMultiplierPct, s.MaxActiveCampaigns, s.SpecVersion, s.Enabled, s.SortOrder); err != nil {
			return err
		}
	}
	_, err := ps.db.Exec(`INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, migrationKey)
	return err
}

func (ps *PostgresStore) migrate() error {
	query := `
	CREATE TABLE IF NOT EXISTS articles (
		id VARCHAR(64) PRIMARY KEY,
		title VARCHAR(255) NOT NULL,
		slug VARCHAR(255) UNIQUE NOT NULL,
		summary TEXT NOT NULL,
		content TEXT NOT NULL,
		category VARCHAR(100) NOT NULL,
		author_name VARCHAR(100) NOT NULL,
		author_role VARCHAR(100) NOT NULL,
		author_avatar TEXT NOT NULL,
		author_bio TEXT NOT NULL,
		cover_image TEXT NOT NULL,
		read_time VARCHAR(50) NOT NULL,
		views INT DEFAULT 0,
		key_points JSONB DEFAULT '[]'::jsonb,
		tags JSONB DEFAULT '[]'::jsonb,
		featured BOOLEAN DEFAULT FALSE,
		published_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE INDEX IF NOT EXISTS idx_articles_slug ON articles(slug);
	CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category);
	CREATE INDEX IF NOT EXISTS idx_articles_published_at ON articles(published_at DESC);

	CREATE TABLE IF NOT EXISTS users (
		id VARCHAR(64) PRIMARY KEY,
		name VARCHAR(120) NOT NULL,
		email VARCHAR(160) UNIQUE NOT NULL,
		password_hash TEXT NOT NULL,
		role VARCHAR(32) NOT NULL DEFAULT 'pembaca',
		status VARCHAR(32) NOT NULL DEFAULT 'active',
		avatar TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		last_login_at TIMESTAMP WITH TIME ZONE
	);

	CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

	ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(80) NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN IF NOT EXISTS cover_image TEXT NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN IF NOT EXISTS location VARCHAR(120) NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN IF NOT EXISTS website TEXT NOT NULL DEFAULT '';

	CREATE TABLE IF NOT EXISTS user_follows (
		follower_id VARCHAR(64) NOT NULL,
		following_id VARCHAR(64) NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		PRIMARY KEY (follower_id, following_id)
	);
	CREATE INDEX IF NOT EXISTS idx_user_follows_following ON user_follows(following_id);

	CREATE TABLE IF NOT EXISTS gsc_state (
		id VARCHAR(32) PRIMARY KEY,
		payload TEXT NOT NULL DEFAULT '{}',
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS user_interests (
		actor_key VARCHAR(128) NOT NULL,
		category VARCHAR(120) NOT NULL,
		score INTEGER NOT NULL DEFAULT 0,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		PRIMARY KEY (actor_key, category)
	);

	CREATE TABLE IF NOT EXISTS subscribers (
		id VARCHAR(64) PRIMARY KEY,
		email VARCHAR(160) UNIQUE NOT NULL,
		source VARCHAR(50) NOT NULL DEFAULT 'web',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS categories (
		id VARCHAR(64) PRIMARY KEY,
		name VARCHAR(100) UNIQUE NOT NULL,
		slug VARCHAR(120) UNIQUE NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS role_permissions (
		role VARCHAR(32) PRIMARY KEY,
		permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS schema_migrations (
		name VARCHAR(120) PRIMARY KEY,
		applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS site_settings (
		key VARCHAR(64) PRIMARY KEY,
		value JSONB NOT NULL,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS settings (
		key VARCHAR(64) PRIMARY KEY,
		value TEXT NOT NULL,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	ALTER TABLE settings ALTER COLUMN key TYPE VARCHAR(64);

	INSERT INTO settings (key, value) VALUES
		('free_article_limit', '10'),
		('enable_paywall', 'true'),
		('midtrans_is_production', 'false'),
		('ad_rotation_mode', 'weighted')
	ON CONFLICT (key) DO NOTHING;

	CREATE TABLE IF NOT EXISTS ads (
		id VARCHAR(64) PRIMARY KEY,
		sponsor_name VARCHAR(150) NOT NULL,
		pic_name VARCHAR(100) NOT NULL,
		email VARCHAR(150) NOT NULL,
		whatsapp VARCHAR(50) NOT NULL,
		title VARCHAR(200) NOT NULL,
		description TEXT DEFAULT '',
		image_url TEXT NOT NULL,
		target_url TEXT NOT NULL,
		placement VARCHAR(50) DEFAULT 'in-article',
		package_name VARCHAR(50) NOT NULL,
		price BIGINT NOT NULL,
		weight INT DEFAULT 1,
		max_impressions INT DEFAULT 5000,
		impressions INT DEFAULT 0,
		clicks INT DEFAULT 0,
		status VARCHAR(30) DEFAULT 'pending',
		payment_status VARCHAR(30) DEFAULT 'unpaid',
		order_id VARCHAR(64) UNIQUE,
		snap_token TEXT DEFAULT '',
		secret_token VARCHAR(64) UNIQUE NOT NULL,
		start_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		end_date TIMESTAMP WITH TIME ZONE,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE INDEX IF NOT EXISTS idx_ads_active_placement ON ads(status, placement);
	CREATE INDEX IF NOT EXISTS idx_ads_secret_token ON ads(secret_token);

	CREATE TABLE IF NOT EXISTS ad_banners (
		id VARCHAR(64) PRIMARY KEY,
		title VARCHAR(255) NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		image_url TEXT NOT NULL,
		target_url TEXT NOT NULL,
		open_new_tab BOOLEAN NOT NULL DEFAULT TRUE,
		cta_text VARCHAR(120) NOT NULL DEFAULT 'Kunjungi Link',
		placements JSONB NOT NULL DEFAULT '["landing_popup"]'::jsonb,
		size_preset VARCHAR(64) NOT NULL DEFAULT 'large_85',
		desktop_width VARCHAR(64) NOT NULL DEFAULT '88vw',
		desktop_height VARCHAR(64) NOT NULL DEFAULT '82vh',
		alignment VARCHAR(32) NOT NULL DEFAULT 'center',
		object_fit VARCHAR(32) NOT NULL DEFAULT 'cover',
		frequency VARCHAR(32) NOT NULL DEFAULT 'once_per_session',
		middle_after_paragraph INT NOT NULL DEFAULT 2,
		target_category VARCHAR(120) NOT NULL DEFAULT '',
		priority INT NOT NULL DEFAULT 50,
		is_active BOOLEAN NOT NULL DEFAULT TRUE,
		impressions INT NOT NULL DEFAULT 0,
		clicks INT NOT NULL DEFAULT 0,
		closes INT NOT NULL DEFAULT 0,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS ad_events (
		id VARCHAR(64) PRIMARY KEY,
		ad_id VARCHAR(64) NOT NULL,
		event_type VARCHAR(32) NOT NULL,
		placement VARCHAR(64) NOT NULL DEFAULT '',
		article_slug VARCHAR(255) NOT NULL DEFAULT '',
		page_path VARCHAR(255) NOT NULL DEFAULT '',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_ad_events_ad_id ON ad_events(ad_id);

	ALTER TABLE articles ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'published';
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS submitted_by VARCHAR(64) NOT NULL DEFAULT '';
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS review_note TEXT NOT NULL DEFAULT '';
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS series_slug VARCHAR(160) NOT NULL DEFAULT '';
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS series_title VARCHAR(255) NOT NULL DEFAULT '';
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS series_order INT NOT NULL DEFAULT 0;
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS is_paid BOOLEAN NOT NULL DEFAULT FALSE;
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS likes INT NOT NULL DEFAULT 0;
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS product_video_url TEXT NOT NULL DEFAULT '';
	CREATE TABLE IF NOT EXISTS article_likes (
		article_id VARCHAR(64) NOT NULL,
		actor_key VARCHAR(120) NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		PRIMARY KEY (article_id, actor_key)
	);
	CREATE INDEX IF NOT EXISTS idx_article_likes_actor ON article_likes(actor_key);
	ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_tier VARCHAR(32) NOT NULL DEFAULT 'free';
	ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMP WITH TIME ZONE;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT FALSE;
	CREATE TABLE IF NOT EXISTS reels (
		id VARCHAR(64) PRIMARY KEY,
		title VARCHAR(255) NOT NULL DEFAULT '',
		caption TEXT NOT NULL DEFAULT '',
		video_url TEXT NOT NULL,
		thumbnail_url TEXT NOT NULL DEFAULT '',
		category VARCHAR(120) NOT NULL DEFAULT 'Umum',
		article_slug VARCHAR(255) NOT NULL DEFAULT '',
		author_id VARCHAR(64) NOT NULL,
		author_name VARCHAR(150) NOT NULL DEFAULT '',
		author_username VARCHAR(80) NOT NULL DEFAULT '',
		author_avatar TEXT NOT NULL DEFAULT '',
		status VARCHAR(32) NOT NULL DEFAULT 'published',
		review_note TEXT NOT NULL DEFAULT '',
		views INT NOT NULL DEFAULT 0,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_reels_status_created ON reels(status, created_at DESC);
	CREATE INDEX IF NOT EXISTS idx_reels_author ON reels(author_id);
	CREATE TABLE IF NOT EXISTS reel_likes (
		reel_id VARCHAR(64) NOT NULL,
		user_id VARCHAR(64) NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		PRIMARY KEY (reel_id, user_id)
	);
	CREATE TABLE IF NOT EXISTS reel_saves (
		reel_id VARCHAR(64) NOT NULL,
		user_id VARCHAR(64) NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		PRIMARY KEY (reel_id, user_id)
	);
	CREATE INDEX IF NOT EXISTS idx_reel_saves_user ON reel_saves(user_id, created_at DESC);
	CREATE TABLE IF NOT EXISTS reel_comments (
		id VARCHAR(64) PRIMARY KEY,
		reel_id VARCHAR(64) NOT NULL,
		parent_id VARCHAR(64) NOT NULL DEFAULT '',
		user_id VARCHAR(64) NOT NULL,
		user_name VARCHAR(150) NOT NULL DEFAULT '',
		user_avatar TEXT NOT NULL DEFAULT '',
		content TEXT NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);
	ALTER TABLE reel_comments ADD COLUMN IF NOT EXISTS parent_id VARCHAR(64) NOT NULL DEFAULT '';
	CREATE INDEX IF NOT EXISTS idx_reel_comments_reel ON reel_comments(reel_id, created_at ASC);
	CREATE TABLE IF NOT EXISTS reel_comment_likes (
		comment_id VARCHAR(64) NOT NULL,
		user_id VARCHAR(64) NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
		PRIMARY KEY (comment_id, user_id)
	);
	DELETE FROM reel_comment_likes WHERE comment_id IN (SELECT id FROM reel_comments WHERE reel_id IN (SELECT id FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id'));
	DELETE FROM reel_comments WHERE reel_id IN (SELECT id FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id');
	DELETE FROM reel_likes WHERE reel_id IN (SELECT id FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id');
	DELETE FROM reel_saves WHERE reel_id IN (SELECT id FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id');
	DELETE FROM reels WHERE id = 'reel-seed-admin-001' OR title = 'Selamat Datang di Kanal Reels sardeka.my.id';
	CREATE TABLE IF NOT EXISTS membership_orders (
		id VARCHAR(64) PRIMARY KEY,
		user_id VARCHAR(64) NOT NULL,
		user_name VARCHAR(150) NOT NULL DEFAULT '',
		user_email VARCHAR(200) NOT NULL DEFAULT '',
		plan_id VARCHAR(64) NOT NULL,
		plan_name VARCHAR(150) NOT NULL,
		duration_days INT NOT NULL DEFAULT 30,
		amount BIGINT NOT NULL DEFAULT 0,
		payment_status VARCHAR(32) NOT NULL DEFAULT 'unpaid',
		order_id VARCHAR(120) UNIQUE NOT NULL,
		snap_token TEXT NOT NULL DEFAULT '',
		paid_at TIMESTAMP WITH TIME ZONE,
		expires_at TIMESTAMP WITH TIME ZONE,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_membership_orders_user_id ON membership_orders(user_id);
	CREATE INDEX IF NOT EXISTS idx_membership_orders_order_id ON membership_orders(order_id);
	ALTER TABLE ads ADD COLUMN IF NOT EXISTS submitted_by VARCHAR(64) NOT NULL DEFAULT '';
	CREATE INDEX IF NOT EXISTS idx_ads_submitted_by ON ads(submitted_by);
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS open_on_close BOOLEAN NOT NULL DEFAULT FALSE;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS mobile_image_url TEXT NOT NULL DEFAULT '';
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS use_custom_position BOOLEAN NOT NULL DEFAULT FALSE;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS canvas_x DOUBLE PRECISION NOT NULL DEFAULT 50;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS canvas_y DOUBLE PRECISION NOT NULL DEFAULT 50;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS aspect_ratio VARCHAR(32) NOT NULL DEFAULT 'free';
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS popup_backdrop BOOLEAN NOT NULL DEFAULT TRUE;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS target_article_slugs JSONB NOT NULL DEFAULT '[]'::jsonb;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS sponsor_name VARCHAR(150) NOT NULL DEFAULT '';
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS weight INT NOT NULL DEFAULT 1;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS max_impressions INT NOT NULL DEFAULT 0;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS start_date TIMESTAMP WITH TIME ZONE;
	ALTER TABLE ad_banners ADD COLUMN IF NOT EXISTS end_date TIMESTAMP WITH TIME ZONE;
	CREATE INDEX IF NOT EXISTS idx_ad_banners_active_weight ON ad_banners(is_active, weight, max_impressions);
	CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status);
	CREATE INDEX IF NOT EXISTS idx_articles_series_slug ON articles(series_slug, series_order);

	CREATE TABLE IF NOT EXISTS article_comments (
		id VARCHAR(64) PRIMARY KEY,
		article_id VARCHAR(64) NOT NULL,
		slug VARCHAR(255) NOT NULL,
		parent_id VARCHAR(64) NOT NULL DEFAULT '',
		user_id VARCHAR(64) NOT NULL,
		user_name VARCHAR(150) NOT NULL,
		user_avatar TEXT NOT NULL DEFAULT '',
		user_role VARCHAR(50) NOT NULL DEFAULT 'pembaca',
		content TEXT NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_article_comments_slug ON article_comments(slug, created_at);

	CREATE TABLE IF NOT EXISTS notifications (
		id VARCHAR(64) PRIMARY KEY,
		user_id VARCHAR(64) NOT NULL,
		type VARCHAR(64) NOT NULL DEFAULT '',
		title VARCHAR(255) NOT NULL,
		message TEXT NOT NULL DEFAULT '',
		link TEXT NOT NULL DEFAULT '',
		is_read BOOLEAN NOT NULL DEFAULT FALSE,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);

	CREATE TABLE IF NOT EXISTS traffic_daily (
		date VARCHAR(10) PRIMARY KEY,
		views BIGINT NOT NULL DEFAULT 0,
		ad_impressions BIGINT NOT NULL DEFAULT 0,
		ad_clicks BIGINT NOT NULL DEFAULT 0
	);

	CREATE TABLE IF NOT EXISTS security_rate_limits (
		rl_key VARCHAR(255) PRIMARY KEY,
		attempts INT NOT NULL DEFAULT 0,
		window_reset TIMESTAMP WITH TIME ZONE NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_security_rate_limits_reset ON security_rate_limits(window_reset);

	CREATE TABLE IF NOT EXISTS revoked_tokens (
		token_key VARCHAR(255) PRIMARY KEY,
		expires_at TIMESTAMP WITH TIME ZONE NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens(expires_at);

	CREATE TABLE IF NOT EXISTS ad_slots (
		id VARCHAR(64) PRIMARY KEY,
		name VARCHAR(120) NOT NULL,
		placement_key VARCHAR(80) NOT NULL,
		location_desc VARCHAR(255) NOT NULL DEFAULT '',
		device_scope VARCHAR(32) NOT NULL DEFAULT 'desktop_mobile',
		width INTEGER NOT NULL,
		height INTEGER NOT NULL,
		price_multiplier_pct INTEGER NOT NULL DEFAULT 100,
		max_active_campaigns INTEGER NOT NULL DEFAULT 3,
		spec_version INTEGER NOT NULL DEFAULT 1,
		enabled BOOLEAN NOT NULL DEFAULT FALSE,
		sort_order INTEGER NOT NULL DEFAULT 0
	);

	CREATE TABLE IF NOT EXISTS ad_packages (
		id VARCHAR(64) PRIMARY KEY,
		name VARCHAR(120) NOT NULL,
		target_impressions INTEGER NOT NULL,
		base_price BIGINT NOT NULL,
		duration_days INTEGER NOT NULL DEFAULT 30,
		enabled BOOLEAN NOT NULL DEFAULT FALSE,
		sort_order INTEGER NOT NULL DEFAULT 0
	);

	CREATE TABLE IF NOT EXISTS ad_campaigns (
		id VARCHAR(64) PRIMARY KEY,
		user_id VARCHAR(64) NOT NULL,
		user_name VARCHAR(255) NOT NULL DEFAULT '',
		user_email VARCHAR(255) NOT NULL DEFAULT '',
		campaign_name VARCHAR(255) NOT NULL,
		slot_id VARCHAR(64) NOT NULL,
		slot_name VARCHAR(120) NOT NULL DEFAULT '',
		placement_key VARCHAR(80) NOT NULL DEFAULT '',
		slot_width INTEGER NOT NULL DEFAULT 300,
		slot_height INTEGER NOT NULL DEFAULT 250,
		spec_version INTEGER NOT NULL DEFAULT 1,
		package_id VARCHAR(64) NOT NULL,
		package_name VARCHAR(120) NOT NULL DEFAULT '',
		target_impressions INTEGER NOT NULL DEFAULT 5000,
		duration_days INTEGER NOT NULL DEFAULT 30,
		locked_price BIGINT NOT NULL DEFAULT 0,
		target_url TEXT NOT NULL DEFAULT '',
		active_material_id VARCHAR(64) NOT NULL DEFAULT '',
		active_image_url TEXT NOT NULL DEFAULT '',
		material_version INTEGER NOT NULL DEFAULT 0,
		material_status VARCHAR(32) NOT NULL DEFAULT 'draft',
		payment_status VARCHAR(32) NOT NULL DEFAULT 'unpaid',
		campaign_status VARCHAR(32) NOT NULL DEFAULT 'draft',
		review_note TEXT NOT NULL DEFAULT '',
		reviewed_by VARCHAR(64) NOT NULL DEFAULT '',
		reviewed_at TIMESTAMP WITH TIME ZONE,
		order_id VARCHAR(128) NOT NULL DEFAULT '',
		snap_token TEXT NOT NULL DEFAULT '',
		paid_at TIMESTAMP WITH TIME ZONE,
		payment_expires_at TIMESTAMP WITH TIME ZONE,
		schedule_start TIMESTAMP WITH TIME ZONE,
		schedule_end TIMESTAMP WITH TIME ZONE,
		extended_once BOOLEAN NOT NULL DEFAULT FALSE,
		valid_impressions INTEGER NOT NULL DEFAULT 0,
		valid_clicks INTEGER NOT NULL DEFAULT 0,
		pause_reason TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
		updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_ad_campaigns_user ON ad_campaigns(user_id);
	CREATE INDEX IF NOT EXISTS idx_ad_campaigns_order ON ad_campaigns(order_id);
	CREATE INDEX IF NOT EXISTS idx_ad_campaigns_status ON ad_campaigns(campaign_status, placement_key);

	CREATE TABLE IF NOT EXISTS ad_material_versions (
		id VARCHAR(64) PRIMARY KEY,
		campaign_id VARCHAR(64) NOT NULL,
		version INTEGER NOT NULL,
		image_url TEXT NOT NULL DEFAULT '',
		image_data TEXT NOT NULL DEFAULT '',
		content_type VARCHAR(64) NOT NULL DEFAULT '',
		width INTEGER NOT NULL DEFAULT 0,
		height INTEGER NOT NULL DEFAULT 0,
		size_bytes INTEGER NOT NULL DEFAULT 0,
		target_url TEXT NOT NULL DEFAULT '',
		status VARCHAR(32) NOT NULL DEFAULT 'submitted',
		review_note TEXT NOT NULL DEFAULT '',
		reviewed_by VARCHAR(64) NOT NULL DEFAULT '',
		reviewed_by_name VARCHAR(255) NOT NULL DEFAULT '',
		reviewed_at TIMESTAMP WITH TIME ZONE,
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_ad_materials_campaign ON ad_material_versions(campaign_id);

	CREATE TABLE IF NOT EXISTS ad_reservations (
		id VARCHAR(64) PRIMARY KEY,
		campaign_id VARCHAR(64) NOT NULL,
		slot_id VARCHAR(64) NOT NULL,
		order_id VARCHAR(128) NOT NULL DEFAULT '',
		status VARCHAR(32) NOT NULL DEFAULT 'held',
		start_at TIMESTAMP WITH TIME ZONE NOT NULL,
		end_at TIMESTAMP WITH TIME ZONE NOT NULL,
		expires_at TIMESTAMP WITH TIME ZONE,
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_ad_reservations_slot ON ad_reservations(slot_id, status);

	CREATE TABLE IF NOT EXISTS ad_valid_tokens (
		token VARCHAR(128) PRIMARY KEY,
		campaign_id VARCHAR(64) NOT NULL,
		slot_id VARCHAR(64) NOT NULL,
		article_slug VARCHAR(255) NOT NULL DEFAULT '',
		viewer_key VARCHAR(128) NOT NULL DEFAULT '',
		consumed BOOLEAN NOT NULL DEFAULT FALSE,
		expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS ad_audit_logs (
		id VARCHAR(64) PRIMARY KEY,
		campaign_id VARCHAR(64) NOT NULL,
		actor_id VARCHAR(64) NOT NULL DEFAULT '',
		actor_name VARCHAR(255) NOT NULL DEFAULT '',
		actor_role VARCHAR(64) NOT NULL DEFAULT '',
		action VARCHAR(64) NOT NULL,
		note TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_ad_audit_campaign ON ad_audit_logs(campaign_id);

	ALTER TABLE articles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMP WITH TIME ZONE;
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS cover_alt TEXT NOT NULL DEFAULT '';
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS cover_caption TEXT NOT NULL DEFAULT '';
	ALTER TABLE articles ADD COLUMN IF NOT EXISTS seo_json JSONB;
	ALTER TABLE categories ADD COLUMN IF NOT EXISTS parent_id VARCHAR(64) NOT NULL DEFAULT '';

	CREATE TABLE IF NOT EXISTS tags (
		id VARCHAR(64) PRIMARY KEY,
		name VARCHAR(120) NOT NULL,
		slug VARCHAR(120) UNIQUE NOT NULL,
		description TEXT NOT NULL DEFAULT ''
	);

	CREATE TABLE IF NOT EXISTS media_assets (
		id VARCHAR(64) PRIMARY KEY,
		url TEXT NOT NULL,
		title VARCHAR(255) NOT NULL DEFAULT '',
		alt_text TEXT NOT NULL DEFAULT '',
		caption TEXT NOT NULL DEFAULT '',
		content_type VARCHAR(64) NOT NULL DEFAULT '',
		width INTEGER NOT NULL DEFAULT 0,
		height INTEGER NOT NULL DEFAULT 0,
		size_bytes INTEGER NOT NULL DEFAULT 0,
		uploaded_by VARCHAR(64) NOT NULL DEFAULT '',
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS post_revisions (
		id VARCHAR(64) PRIMARY KEY,
		article_id VARCHAR(64) NOT NULL,
		version INTEGER NOT NULL,
		title TEXT NOT NULL,
		slug VARCHAR(255) NOT NULL,
		summary TEXT NOT NULL DEFAULT '',
		content TEXT NOT NULL DEFAULT '',
		category VARCHAR(120) NOT NULL DEFAULT '',
		tags JSONB NOT NULL DEFAULT '[]'::jsonb,
		seo JSONB,
		edited_by VARCHAR(64) NOT NULL DEFAULT '',
		edited_by_name VARCHAR(255) NOT NULL DEFAULT '',
		note TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_post_revisions_article ON post_revisions(article_id, version DESC);

	CREATE TABLE IF NOT EXISTS slug_redirects (
		old_slug VARCHAR(255) PRIMARY KEY,
		new_slug VARCHAR(255) NOT NULL DEFAULT '',
		article_id VARCHAR(64) NOT NULL DEFAULT '',
		target_url TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS preview_tokens (
		token VARCHAR(128) PRIMARY KEY,
		article_id VARCHAR(64) NOT NULL,
		expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
	);
	`
	_, err := ps.db.Exec(query)
	if err != nil {
		return err
	}
	_, _ = ps.db.Exec(`
		UPDATE articles SET category = 'Development' WHERE category = 'Teknologi & Inovasi';
		UPDATE articles SET category = 'Product' WHERE category = 'Studi Kasus';
		UPDATE articles SET category = 'Customer Support' WHERE category = 'Insight Bisnis';
		UPDATE articles SET category = 'Design' WHERE category = 'Kabar Perusahaan';
		UPDATE articles SET status = 'published' WHERE status IS NULL OR status = '';
		UPDATE users SET role = 'super_admin' WHERE LOWER(email) = 'admin@gmail.com' AND role = 'admin';
		UPDATE users SET role = 'admin' WHERE role = 'editor';
		UPDATE users SET role = 'penulis' WHERE role = 'author';
		UPDATE users SET role = 'pembaca' WHERE role = 'member';
		UPDATE role_permissions SET permissions = '["articles:create"]'::jsonb WHERE role = 'pembaca' AND permissions = '[]'::jsonb;
		WITH ins AS (
			INSERT INTO schema_migrations (name)
			VALUES ('grant_ads_manage_to_admin_v1')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE role_permissions
		SET permissions = permissions || '["ads:manage"]'::jsonb
		FROM ins
		WHERE role_permissions.role IN ('super_admin', 'admin')
		  AND NOT (role_permissions.permissions ? 'ads:manage');

		WITH upd_adt AS (
			INSERT INTO schema_migrations (name)
			VALUES ('refresh_adt_seed_ads_v2')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE ad_banners
		SET
			title = CASE
				WHEN id = 'ad-dagang-landing-popup' THEN 'PT Aplikasi Dagang Teknologi — Jasa Pembuatan Website & Software'
				ELSE 'Aplikasi Dagang Teknologi — Jasa Pembuatan Website & Aplikasi Custom'
			END,
			description = CASE
				WHEN id = 'ad-dagang-landing-popup' THEN 'Jasa pembuatan website company profile, toko online, aplikasi custom, SEO & server VPS untuk UMKM hingga perusahaan.'
				ELSE 'Dipercaya 500+ perusahaan di seluruh Indonesia. Konsultasikan website & sistem bisnis Anda sekarang.'
			END,
			image_url = CASE
				WHEN id = 'ad-dagang-landing-popup' THEN '/ads/aplikasi-dagang-popup.webp'
				ELSE '/ads/aplikasi-dagang-banner.webp'
			END,
			cta_text = CASE
				WHEN id = 'ad-dagang-landing-popup' THEN 'Kunjungi aplikasidagang.co.id'
				ELSE 'Lihat Layanan'
			END,
			object_fit = 'contain',
			desktop_width = CASE WHEN id = 'ad-dagang-landing-popup' THEN '86vw' ELSE desktop_width END
		FROM upd_adt
		WHERE ad_banners.id IN ('ad-dagang-landing-popup', 'ad-dagang-article-banner');

		WITH upd_freq AS (
			INSERT INTO schema_migrations (name)
			VALUES ('set_landing_popup_always_v3')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE ad_banners
		SET frequency = 'always'
		FROM upd_freq
		WHERE ad_banners.id = 'ad-dagang-landing-popup';

		WITH upd_landing AS (
			INSERT INTO schema_migrations (name)
			VALUES ('use_real_landing_page_v4')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE ad_banners
		SET
			image_url = '/ads/aplikasi-dagang-landing.webp',
			description = 'Tampilan langsung landing page resmi aplikasidagang.co.id.',
			object_fit = 'contain'
		FROM upd_landing
		WHERE ad_banners.id = 'ad-dagang-landing-popup';

		WITH upd_ooc AS (
			INSERT INTO schema_migrations (name)
			VALUES ('enable_open_on_close_v5')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE ad_banners
		SET open_on_close = TRUE
		FROM upd_ooc
		WHERE ad_banners.id = 'ad-dagang-landing-popup';

		WITH upd_fit AS (
			INSERT INTO schema_migrations (name)
			VALUES ('fit_landing_popup_frame_v6')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE ad_banners
		SET
			size_preset = 'compact_landing',
			desktop_width = '920px',
			desktop_height = 'auto',
			object_fit = 'cover'
		FROM upd_fit
		WHERE ad_banners.id = 'ad-dagang-landing-popup';

		WITH upd_mob AS (
			INSERT INTO schema_migrations (name)
			VALUES ('set_mobile_landing_image_v7')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE ad_banners
		SET mobile_image_url = '/ads/aplikasi-dagang-landing-mobile.webp'
		FROM upd_mob
		WHERE ad_banners.id = 'ad-dagang-landing-popup';

		WITH upd_prio AS (
			INSERT INTO schema_migrations (name)
			VALUES ('lower_seed_ad_priority_v8')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE ad_banners
		SET priority = 50
		FROM upd_prio
		WHERE ad_banners.id IN ('ad-dagang-landing-popup', 'ad-dagang-article-banner');

		WITH upd_popup_freq AS (
			INSERT INTO schema_migrations (name)
			VALUES ('set_landing_popup_once_per_session_v9')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE ad_banners
		SET frequency = 'once_per_session'
		FROM upd_popup_freq
		WHERE (ad_banners.id = 'ad-dagang-landing-popup' OR ad_banners.placements ? 'landing_popup')
			AND ad_banners.frequency = 'always';

		WITH sync_profiles AS (
			INSERT INTO schema_migrations (name)
			VALUES ('sync_article_author_profiles_v10')
			ON CONFLICT (name) DO NOTHING
			RETURNING name
		)
		UPDATE articles
		SET
			author_name = CASE WHEN u.name <> '' THEN u.name ELSE articles.author_name END,
			author_avatar = CASE WHEN u.avatar <> '' THEN u.avatar ELSE articles.author_avatar END
		FROM users u, sync_profiles
		WHERE articles.submitted_by = u.id;
	`)
	return err
}

func demoSeriesArticles() []model.Article {
	now := time.Now().UTC()
	seriesSlug := "panduan-membangun-bisnis-saas"
	seriesTitle := "Panduan Lengkap Membangun Bisnis SaaS dari Nol hingga Profit"

	chapters := []struct {
		id       string
		order    int
		isPaid   bool
		title    string
		slug     string
		summary  string
		readTime string
		views    int
		cover    string
		content  string
	}{
		{
			id:       "art-series-saas-1",
			order:    1,
			isPaid:   false,
			title:    "Part 1: Validasi Masalah & Menemukan Niche SaaS yang Benar-Benar Dibayar",
			slug:     "panduan-bisnis-saas-part-1",
			summary:  "Langkah pertama membangun SaaS bukan menulis kode, melainkan memvalidasi apakah masalah target pasar cukup mahal untuk diselesaikan lewat software berlangganan.",
			readTime: "6 min read",
			views:    1840,
			cover:    "https://images.unsplash.com/photo-1553877522-43269d4ea984?auto=format&fit=crop&w=1200&q=80",
			content: `Banyak founder teknis terjebak membangun produk selama enam bulan sebelum berbicara dengan satu pun calon pelanggan berbayar. Akibatnya, ketika aplikasi akhirnya dirilis, pasar ternyata tidak menganggap masalah tersebut cukup mendesak untuk dibayar setiap bulan.

Di part pembuka series ini, kita membedah metode validasi 14 hari tanpa menulis backend produksi. Fokus utamanya adalah memisahkan antara keluhan sopan ("ide ini bagus") dengan komitmen nyata ("kapan saya bisa pakai dan bayar?").

## 1. Mengidentifikasi Masalah Berbiaya Tinggi
Software B2B maupun prosumer mudah terjual jika ia menyentuh salah satu dari tiga pemicu utama: menghemat jam kerja tim secara langsung, mempercepat masuknya omzet, atau mencegah kebocoran biaya operasional akibat human error.

Cari proses yang saat ini masih dijalankan memakai kombinasi spreadsheet raksasa, chat WhatsApp yang tercecer, dan rekap manual setiap akhir pekan. Semakin berulang dan membosankan alur kerjanya, semakin kuat alasan bisnis membayar biaya langganan bulanan.

## 2. Teknik Wawancara 5 Pertanyaan Inti
Alih-alih melakukan demo fitur khayalan, tanyakan bagaimana mereka menyelesaikan pekerjaan itu minggu lalu, berapa lama waktu yang terbuang, dan alat apa saja yang sudah pernah dicoba lalu ditinggalkan.

Setelah mengantongi minimal 10 wawancara konsisten, rangkum satu kalimat proposisi nilai yang spesifik untuk satu segmen industri sebelum melangkah ke perancangan MVP di Part 2.`,
		},
		{
			id:       "art-series-saas-2",
			order:    2,
			isPaid:   false,
			title:    "Part 2: Merancang MVP Ramping yang Siap Dipakai Pelanggan Pertama",
			slug:     "panduan-bisnis-saas-part-2",
			summary:  "Cara memangkas 80% fitur tidak penting agar produk versi pertama bisa rilis dalam hitungan minggu tanpa mengorbankan keandalan alur inti.",
			readTime: "7 min read",
			views:    1420,
			cover:    "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1200&q=80",
			content: `Setelah validasi masalah di Part 1 terasa cukup kuat, tantangan berikutnya adalah menjaga lingkup MVP tetap tajam. Musuh terbesar SaaS tahap awal bukan kekurangan fitur, melainkan kerumitan berlebih yang menunda peluncuran.

MVP yang sehat cukup menyelesaikan satu alur kerja end-to-end dengan hasil yang dapat dipercaya pengguna. Modul tambahan seperti analitik lanjutan, kustomisasi tema, atau integrasi pihak ketiga bisa menyusul setelah ada pengguna aktif harian.

## Menentukan Batas Tegas Fitur Inti
Tuliskan seluruh ide fitur di papan tulis, lalu coret semua item yang masih bisa ditangani sementara secara manual di belakang layar oleh tim Anda sendiri. Pendekatan concierge ini membuat aplikasi lebih cepat live sekaligus memberi Anda wawasan perilaku user yang autentik.

Pastikan fondasi autentikasi, isolasi data antar-tenant, serta mekanisme ekspor laporan dasar sudah rapi sejak awal agar pengguna merasa aman menaruh data operasional mereka.

## Checklist Kesiapan Rilis Pilot
Uji skenario terpenting bersama tiga pengguna percontohan sambil mengamati layar mereka tanpa banyak memberi petunjuk. Setiap kali mereka ragu menekan tombol, catat sebagai utang UX yang harus dirapikan sebelum masuk ke strategi monetisasi di Part 3.`,
		},
		{
			id:       "art-series-saas-3",
			order:    3,
			isPaid:   true,
			title:    "Part 3: Strategi Pricing Tier, Value Metric & Paywall yang Mengonversi",
			slug:     "panduan-bisnis-saas-part-3",
			summary:  "Membahas arsitektur paket harga Starter, Pro, dan Enterprise, memilih value metric yang tumbuh bersama pelanggan, serta menaikkan konversi trial ke berbayar.",
			readTime: "8 min read",
			views:    1190,
			cover:    "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=1200&q=80",
			content: `Menentukan harga terlalu murah di awal adalah kesalahan klasik yang membuat bisnis SaaS sulit mendanai akuisisi pelanggan baru dan dukungan teknis. Harga bukan sekadar penjumlahan biaya server, melainkan cerminan nilai bisnis yang Anda hematkan bagi klien.

Pada chapter berbayar pertama ini, kita menyusun kerangka penentuan harga berbasis value metric agar pendapatan rata-rata per akun ikut bertumbuh seiring berkembangnya bisnis pelanggan Anda.

## Memilih Value Metric yang Adil dan Skalabel
Hindari membatasi terlalu banyak fitur kecil pada paket pemula jika batas tersebut justru menghalangi pelanggan merasakan momen "aha". Sebaliknya, ikatkan kenaikan paket pada kapasitas pemakaian nyata seperti jumlah proyek aktif, kuota otomasi bulanan, atau jumlah anggota tim.

Gunakan tiga tingkatan utama dengan penekanan visual pada paket tengah sebagai pilihan paling masuk akal bagi perusahaan yang sedang bertumbuh.

## Psikologi Anchor dan Penagihan Tahunan
Menampilkan opsi tagihan tahunan dengan diskon dua bulan gratis secara default mampu menjaga arus kas di muka sekaligus menekan tingkat churn jangka pendek secara signifikan.`,
		},
		{
			id:       "art-series-saas-4",
			order:    4,
			isPaid:   true,
			title:    "Part 4: Arsitektur Multi-Tenant Database & Isolasi Data Skala Produksi",
			slug:     "panduan-bisnis-saas-part-4",
			summary:  "Perbandingan row-level tenant isolation vs schema-per-tenant di PostgreSQL, indeks komposit wajib, dan pencegahan kebocoran data lintas organisasi.",
			readTime: "9 min read",
			views:    980,
			cover:    "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=1200&q=80",
			content: `Ketika satu aplikasi mulai dipakai puluhan hingga ratusan perusahaan sekaligus, kebersihan isolasi data antar-tenant menjadi syarat mutlak keamanan dan kepercayaan klien korporasi.

Satu kesalahan query yang lupa menyertakan filter organisasi bisa berakibat fatal bagi reputasi produk Anda. Di Part 4 ini, kita membedah pola arsitektur PostgreSQL yang paling seimbang antara kemudahan migrasi dan keamanan akses.

## Row-Level Security sebagai Sabuk Pengaman Ganda
Selain menyuntikkan klausa organization_id di lapisan repository Go atau Node.js, mengaktifkan Postgres Row-Level Security memastikan database sendiri menolak membaca baris milik tenant lain bila konteks sesi tidak disetel dengan benar.

Pastikan seluruh indeks utama diawali oleh kolom tenant_id terlebih dahulu agar performa query tetap konsisten cepat ketika tabel tumbuh mencapai jutaan baris.

## Audit Trail & Strategi Backup Per-Tenant
Simpan log perubahan sensitif lengkap dengan aktor, timestamp UTC, serta payload ringkas agar tim support bisa melakukan investigasi insiden atau pemulihan data spesifik satu klien tanpa memutar balik seluruh server.`,
		},
		{
			id:       "art-series-saas-5",
			order:    5,
			isPaid:   true,
			title:    "Part 5: Sistem Billing Otomatis, Webhook Payment Gateway & Dunning Churn",
			slug:     "panduan-bisnis-saas-part-5",
			summary:  "Membangun state machine langganan yang tahan race-condition webhook, rekonsiliasi invoice, dan alur penyelamatan gagal bayar otomatis.",
			readTime: "8 min read",
			views:    865,
			cover:    "https://images.unsplash.com/photo-1563013544-824ae1b704d3?auto=format&fit=crop&w=1200&q=80",
			content: `Integrasi pembayaran berulang tampak sederhana di dokumentasi payment gateway, namun di dunia nyata penuh dengan skenario tepi: webhook datang dua kali, keterlambatan settlement bank lokal, hingga upgrade paket di tengah siklus tagihan.

Jika status langganan hanya disimpan sebagai boolean biasa, tim Anda akan sering menghadapi komplain pelanggan yang sudah membayar tetapi akunnya masih terkunci.

## State Machine Langganan & Idempotency Key
Modelkan status langganan secara eksplisit menjadi trialing, active, past_due, paused, dan canceled. Setiap webhook yang masuk wajib diverifikasi tanda tangan kriptografinya lalu dicatat event ID-nya agar pemrosesan ulang tidak menimbulkan perpanjangan ganda.

Berikan masa tenggang tiga hingga tujuh hari pada status past_due sambil mengirimkan pengingat bertahap sebelum akses fitur berbayar benar-benar dibatasi.

## Menyelamatkan Involuntary Churn lewat Smart Retry
Hampir sepertiga pembatalan SaaS terjadi bukan karena pelanggan membenci produk, melainkan kartu kedaluwarsa atau saldo e-wallet kurang. Penjadwalan ulang penagihan yang dipadukan tautan satu-klik perbarui metode bayar sering mengembalikan separuh pendapatan berisiko tersebut.`,
		},
		{
			id:       "art-series-saas-6",
			order:    6,
			isPaid:   true,
			title:    "Part 6: Mesin Pertumbuhan Organik, SEO Programatik & Product-Led Onboarding",
			slug:     "panduan-bisnis-saas-part-6",
			summary:  "Mengubah halaman fitur, kalkulator gratis, dan alur onboarding 5 menit pertama menjadi saluran akuisisi berbiaya rendah yang konsisten.",
			readTime: "7 min read",
			views:    740,
			cover:    "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80",
			content: `Mengandalkan iklan berbayar sejak hari pertama sering kali membuat biaya akuisisi membengkak sebelum retensi produk benar-benar terbukti. Mesin pertumbuhan yang tahan banting menggabungkan konten edukatif berniat beli tinggi dengan pengalaman onboarding yang langsung memberi hasil cepat.

Di Part 6 ini, kita memetakan corong akuisisi yang tetap bekerja setiap hari bahkan saat anggaran iklan sedang ditekan.

## Membuat Template Siap Pakai di Dalam Aplikasi
Pengguna baru enggan menatap kanvas kosong setelah mendaftar. Sediakan tiga hingga lima template spesifik sesuai industri mereka sehingga dalam dua menit pertama mereka sudah melihat simulasi dashboard berisi contoh data relevan.

Checklist setup awal maksimal cukup berisi tiga langkah konkret dengan indikator progres yang memuaskan saat terselesaikan.

## Artikel Berseries dan Micro-Tools untuk Akuisisi Search
Panduan mendalam yang terhubung rapi antar-part serta kalkulator gratis terkait masalah niche Anda terbukti mendatangkan trafik pencari solusi yang siap mencoba produk tanpa rasa dipaksa berjualan.`,
		},
		{
			id:       "art-series-saas-7",
			order:    7,
			isPaid:   true,
			title:    "Part 7: Metrik MRR, Retensi Cohort & Menyiapkan SaaS Menuju Skala Profit",
			slug:     "panduan-bisnis-saas-part-7",
			summary:  "Membaca kesehatan bisnis lewat Net Revenue Retention, payback period CAC, dan efisiensi operasional tim ramping hingga menembus profitabilitas stabil.",
			readTime: "9 min read",
			views:    690,
			cover:    "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
			content: `Pertumbuhan jumlah pendaftar baru akan selalu terasa menipu bila pelanggan lama diam-diam berhenti berlangganan di bulan ketiga. Pada part penutup ini, kita merangkum papan instrumen metrik yang wajib dipantau founder setiap Senin pagi.

Bisnis SaaS yang sehat bukan diukur dari seberapa ramai media sosial membahas peluncurannya, melainkan dari kurva cohort pelanggan yang mendatar tinggi serta arus kas bersih yang positif.

## Membaca Net Revenue Retention di Atas 100%
Ketika ekspansi penggunaan dari pelanggan setia mampu menutupi bahkan melampaui kehilangan omzet akibat churn, bisnis Anda memasuki fase compounding. Perhatikan fitur apa yang paling sering memicu upgrade paket secara sukarela dan pertegas pemicunya di dalam produk.

Pisahkan selalu pelacakan Net Dollar Retention untuk segmen UKM vs korporasi agar rata-rata gabungan tidak mengaburkan masalah di salah satu segmen.

## Menjaga Tim Tetap Ramping Saat Skala Membesar
Otomasi deployment, dokumentasi self-service yang jelas, serta pemantauan error proaktif membuat rasio pelanggan per anggota tim support tetap tinggi sehingga margin laba bersih terjaga sehat dalam jangka panjang.`,
		},
	}

	out := make([]model.Article, 0, len(chapters))
	for i, ch := range chapters {
		out = append(out, model.Article{
			ID:       ch.id,
			Title:    ch.title,
			Slug:     ch.slug,
			Summary:  ch.summary,
			Content:  ch.content,
			Category: "Business Growth",
			Author: model.Author{
				Name:   "Raka Pratama",
				Role:   "SaaS Strategist",
				Avatar: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=256&q=80",
				Bio:    "Praktisi produk digital & arsitektur SaaS B2B.",
			},
			CoverImage:  ch.cover,
			ReadTime:    ch.readTime,
			Views:       ch.views,
			KeyPoints:   []string{},
			Tags:        []string{"SaaS", "Business Growth", "Monetisasi"},
			Featured:    ch.order == 1,
			Status:      "published",
			SeriesSlug:  seriesSlug,
			SeriesTitle: seriesTitle,
			SeriesOrder: ch.order,
			IsPaid:      ch.isPaid,
			PublishedAt: now.Add(time.Duration(-(7-i)*24) * time.Hour),
		})
	}
	return out
}

func (ps *PostgresStore) seedDemoSeriesIfNeeded() error {
	var existing int
	if err := ps.db.QueryRow(`SELECT COUNT(*) FROM articles WHERE series_slug = 'panduan-membangun-bisnis-saas'`).Scan(&existing); err == nil && existing > 0 {
		return nil
	}

	for _, art := range demoSeriesArticles() {
		keyPointsJSON, _ := json.Marshal(art.KeyPoints)
		tagsJSON, _ := json.Marshal(art.Tags)
		_, err := ps.db.Exec(`
			INSERT INTO articles (
				id, title, slug, summary, content, category,
				author_name, author_role, author_avatar, author_bio,
				cover_image, read_time, views, key_points, tags, featured,
				status, submitted_by, review_note,
				series_slug, series_title, series_order, is_paid, published_at
			) VALUES (
				$1, $2, $3, $4, $5, $6,
				$7, $8, $9, $10,
				$11, $12, $13, $14, $15, $16,
				'published', '', '',
				$17, $18, $19, $20, $21
			)
			ON CONFLICT (slug) DO UPDATE SET
				series_slug = EXCLUDED.series_slug,
				series_title = EXCLUDED.series_title,
				series_order = EXCLUDED.series_order,
				is_paid = EXCLUDED.is_paid
		`,
			art.ID, art.Title, art.Slug, art.Summary, art.Content, art.Category,
			art.Author.Name, art.Author.Role, art.Author.Avatar, art.Author.Bio,
			art.CoverImage, art.ReadTime, art.Views, string(keyPointsJSON), string(tagsJSON), art.Featured,
			art.SeriesSlug, art.SeriesTitle, art.SeriesOrder, art.IsPaid, art.PublishedAt,
		)
		if err != nil {
			return fmt.Errorf("seed demo series part %d: %w", art.SeriesOrder, err)
		}
	}
	return nil
}

func (ps *PostgresStore) seedUsersIfEmpty() error {
	var count int
	if err := ps.db.QueryRow("SELECT COUNT(*) FROM users").Scan(&count); err != nil {
		return err
	}
	if count == 0 {
		for _, u := range seedDefaultUsers() {
			_, err := ps.db.Exec(`
				INSERT INTO users (id, name, email, password_hash, role, status, avatar, created_at)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
				ON CONFLICT (email) DO NOTHING
			`, u.ID, u.Name, u.Email, u.PasswordHash, u.Role, u.Status, u.Avatar, u.CreatedAt)
			if err != nil {
				return err
			}
		}
		return nil
	}

	// Ensure default admin@gmail.com only seeds when explicitly permitted (not with static password on empty prod DB)
	var adminExists int
	if err := ps.db.QueryRow("SELECT COUNT(*) FROM users WHERE LOWER(email) = 'admin@gmail.com'").Scan(&adminExists); err == nil && adminExists == 0 && count == 0 {
		adminHash, _ := auth.HashPassword(initialAdminSeedPassword())
		_, err := ps.db.Exec(`
			INSERT INTO users (id, name, email, password_hash, role, status, avatar, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (email) DO NOTHING
		`, "usr-admin-001", "Super Admin Polindra", "admin@gmail.com", adminHash, "super_admin", "active", "https://images.unsplash.com/photo-1560250097-0b93528c311a?q=80&w=200&auto=format&fit=crop", time.Now())
		if err != nil {
			return err
		}
	}
	return nil
}

func (ps *PostgresStore) seedCategoriesIfEmpty() error {
	var count int
	if err := ps.db.QueryRow("SELECT COUNT(*) FROM categories").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	for i, c := range defaultCategories() {
		_, err := ps.db.Exec(`
			INSERT INTO categories (id, name, slug, description, created_at)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (name) DO NOTHING
		`, c.ID, c.Name, c.Slug, c.Description, time.Now().Add(time.Duration(i)*time.Millisecond))
		if err != nil {
			return err
		}
	}
	return nil
}

func (ps *PostgresStore) seedRBACIfEmpty() error {
	var count int
	if err := ps.db.QueryRow("SELECT COUNT(*) FROM role_permissions").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	defaults := DefaultRBACMatrix()
	for role, perms := range defaults {
		permsJSON, _ := json.Marshal(perms)
		if _, err := ps.db.Exec(`
			INSERT INTO role_permissions (role, permissions, updated_at)
			VALUES ($1, $2, NOW())
			ON CONFLICT (role) DO NOTHING
		`, role, string(permsJSON)); err != nil {
			return err
		}
	}
	return nil
}

func (ps *PostgresStore) seedIfEmpty() error {
	var count int
	if err := ps.db.QueryRow("SELECT COUNT(*) FROM articles").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	data, err := os.ReadFile("data/articles.json")
	if err == nil {
		var fileArticles []model.Article
		if err := json.Unmarshal(data, &fileArticles); err == nil && len(fileArticles) > 0 {
			for _, art := range fileArticles {
				if _, err := ps.CreateArticle(art); err != nil {
					log.Printf("Peringatan insert artikel %s: %v", art.Slug, err)
				}
			}
			return nil
		}
	}

	initialArticles := seedArticles()
	for _, art := range initialArticles {
		if _, err := ps.CreateArticle(art); err != nil {
			return err
		}
	}
	return nil
}

func scanArticle(scanner interface{ Scan(...interface{}) error }) (*model.Article, error) {
	var a model.Article
	var keyPointsJSON, tagsJSON, seoJSON []byte
	var updatedAt, scheduledAt sql.NullTime
	err := scanner.Scan(
		&a.ID, &a.Title, &a.Slug, &a.Summary, &a.Content, &a.Category,
		&a.Author.Name, &a.Author.Role, &a.Author.Avatar, &a.Author.Bio,
		&a.CoverImage, &a.ReadTime, &a.Views, &a.Likes, &keyPointsJSON, &tagsJSON, &a.Featured,
		&a.Status, &a.SubmittedBy, &a.ReviewNote, &a.SeriesSlug, &a.SeriesTitle, &a.SeriesOrder, &a.IsPaid, &a.PublishedAt,
		&updatedAt, &scheduledAt, &a.Version, &a.CoverAlt, &a.CoverCaption, &a.ProductVideoURL, &seoJSON,
	)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(keyPointsJSON, &a.KeyPoints)
	_ = json.Unmarshal(tagsJSON, &a.Tags)
	if len(seoJSON) > 0 && string(seoJSON) != "null" {
		var seo model.PostSEO
		if err := json.Unmarshal(seoJSON, &seo); err == nil {
			a.SEO = &seo
		}
	}
	if updatedAt.Valid {
		t := updatedAt.Time
		a.UpdatedAt = &t
	}
	if scheduledAt.Valid {
		t := scheduledAt.Time
		a.ScheduledAt = &t
	}
	if a.Version < 1 {
		a.Version = 1
	}
	a.Status = effectiveArticleStatus(a.Status)
	return &a, nil
}

const articleSelectCols = `
	id, title, slug, summary, content, category,
	author_name, author_role, author_avatar, author_bio,
	cover_image, read_time, views, likes, key_points, tags, featured,
	status, submitted_by, review_note, series_slug, series_title, series_order, is_paid, published_at,
	updated_at, scheduled_at, COALESCE(version, 1), COALESCE(cover_alt, ''), COALESCE(cover_caption, ''), COALESCE(product_video_url, ''), seo_json
`

func (ps *PostgresStore) ListArticles(query, category string) ([]model.Article, error) {
	sqlQuery := `SELECT ` + articleSelectCols + ` FROM articles WHERE status = 'published'`
	var args []interface{}
	argIdx := 1

	q := strings.TrimSpace(query)
	if q != "" {
		sqlQuery += fmt.Sprintf(" AND (LOWER(title) LIKE $%d OR LOWER(summary) LIKE $%d OR LOWER(content) LIKE $%d OR LOWER(category) LIKE $%d OR LOWER(tags::text) LIKE $%d)", argIdx, argIdx, argIdx, argIdx, argIdx)
		args = append(args, "%"+strings.ToLower(q)+"%")
		argIdx++
	}

	cat := strings.TrimSpace(category)
	if cat != "" && strings.ToLower(cat) != "semua" && strings.ToLower(cat) != "view all" && strings.ToLower(cat) != "all" {
		sqlQuery += fmt.Sprintf(" AND LOWER(category) = LOWER($%d)", argIdx)
		args = append(args, cat)
		argIdx++
	}

	sqlQuery += " ORDER BY published_at DESC"

	rows, err := ps.db.Query(sqlQuery, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var articles []model.Article
	for rows.Next() {
		a, err := scanArticle(rows)
		if err != nil {
			return nil, err
		}
		articles = append(articles, *a)
	}

	return articles, nil
}

func (ps *PostgresStore) ListAllArticles(statusFilter string) ([]model.Article, error) {
	sqlQuery := `SELECT ` + articleSelectCols + ` FROM articles WHERE 1=1`
	var args []interface{}
	filter := strings.ToLower(strings.TrimSpace(statusFilter))
	if filter != "" && filter != "all" {
		sqlQuery += " AND status = $1"
		args = append(args, filter)
	}
	sqlQuery += " ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, published_at DESC"

	rows, err := ps.db.Query(sqlQuery, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var articles []model.Article
	for rows.Next() {
		a, err := scanArticle(rows)
		if err != nil {
			return nil, err
		}
		articles = append(articles, *a)
	}
	return articles, nil
}

func (ps *PostgresStore) ListUserArticles(userID string) ([]model.Article, error) {
	rows, err := ps.db.Query(`SELECT `+articleSelectCols+` FROM articles WHERE submitted_by = $1 ORDER BY published_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var articles []model.Article
	for rows.Next() {
		a, err := scanArticle(rows)
		if err != nil {
			return nil, err
		}
		articles = append(articles, *a)
	}
	return articles, nil
}

func (ps *PostgresStore) GetArticleBySlug(slug string) (*model.Article, error) {
	row := ps.db.QueryRow(`SELECT `+articleSelectCols+` FROM articles WHERE slug = $1 AND status = 'published' LIMIT 1`, slug)
	a, err := scanArticle(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("artikel tidak ditemukan")
		}
		return nil, err
	}
	return a, nil
}

func (ps *PostgresStore) IncrementViews(slug string) error {
	query := "UPDATE articles SET views = views + 1 WHERE slug = $1"
	_, err := ps.db.Exec(query, slug)
	if err == nil {
		_ = ps.RecordTrafficHit("views", 1)
	}
	return err
}

func (ps *PostgresStore) ToggleArticleLike(slug, actorKey string) (int, bool, error) {
	cleanSlug := strings.TrimSpace(slug)
	cleanActor := strings.TrimSpace(actorKey)
	if cleanActor == "" {
		return 0, false, errors.New("identitas pengunjung wajib diisi")
	}

	var articleID string
	err := ps.db.QueryRow(`SELECT id FROM articles WHERE slug = $1 AND status = 'published' LIMIT 1`, cleanSlug).Scan(&articleID)
	if err != nil {
		return 0, false, errors.New("artikel tidak ditemukan")
	}

	res, err := ps.db.Exec(`DELETE FROM article_likes WHERE article_id = $1 AND actor_key = $2`, articleID, cleanActor)
	if err != nil {
		return 0, false, err
	}
	removed, _ := res.RowsAffected()
	likedNow := removed == 0
	if likedNow {
		_, err = ps.db.Exec(
			`INSERT INTO article_likes (article_id, actor_key, created_at) VALUES ($1, $2, NOW()) ON CONFLICT DO NOTHING`,
			articleID, cleanActor,
		)
		if err != nil {
			return 0, false, err
		}
	}

	var count int
	err = ps.db.QueryRow(`
		UPDATE articles
		SET likes = (SELECT COUNT(*) FROM article_likes WHERE article_id = $1)
		WHERE id = $1
		RETURNING likes
	`, articleID).Scan(&count)
	if err != nil {
		return 0, likedNow, err
	}
	return count, likedNow, nil
}

func (ps *PostgresStore) GetLikedArticleIDs(actorKey string) (map[string]bool, error) {
	out := make(map[string]bool)
	cleanActor := strings.TrimSpace(actorKey)
	if cleanActor == "" {
		return out, nil
	}
	rows, err := ps.db.Query(`SELECT article_id FROM article_likes WHERE actor_key = $1`, cleanActor)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var artID string
		if err := rows.Scan(&artID); err == nil && artID != "" {
			out[artID] = true
		}
	}
	if err := rows.Err(); err != nil {
		return out, err
	}
	return out, nil
}

func (ps *PostgresStore) CreateArticle(article model.Article) (*model.Article, error) {
	if article.ID == "" {
		article.ID = fmt.Sprintf("art-%d", time.Now().UnixNano())
	}
	if article.Slug == "" {
		article.Slug = slugifyCategory(article.Title)
	}
	if article.Slug == "" {
		article.Slug = fmt.Sprintf("artikel-%d", time.Now().UnixNano())
	}
	var slugExists int
	if err := ps.db.QueryRow("SELECT COUNT(*) FROM articles WHERE slug = $1", article.Slug).Scan(&slugExists); err == nil && slugExists > 0 {
		article.Slug = fmt.Sprintf("%s-%d", article.Slug, time.Now().Unix()%100000)
	}
	article.Status = effectiveArticleStatus(article.Status)
	if article.PublishedAt.IsZero() {
		article.PublishedAt = time.Now()
	}
	article.SeriesTitle = strings.TrimSpace(article.SeriesTitle)
	if article.SeriesTitle != "" && strings.TrimSpace(article.SeriesSlug) == "" {
		article.SeriesSlug = slugifyCategory(article.SeriesTitle)
	}
	if article.SeriesSlug != "" && article.SeriesOrder < 1 {
		article.SeriesOrder = 1
	}

	keyPointsJSON, err := json.Marshal(article.KeyPoints)
	if err != nil {
		keyPointsJSON = []byte("[]")
	}

	tagsJSON, err := json.Marshal(article.Tags)
	if err != nil {
		tagsJSON = []byte("[]")
	}
	var seoJSON interface{}
	if article.SEO != nil {
		if b, sErr := json.Marshal(article.SEO); sErr == nil {
			seoJSON = string(b)
		}
	}
	now := time.Now().UTC()
	if article.Version < 1 {
		article.Version = 1
	}

	query := `
		INSERT INTO articles (
			id, title, slug, summary, content, category,
			author_name, author_role, author_avatar, author_bio,
			cover_image, read_time, views, key_points, tags, featured,
			status, submitted_by, review_note, series_slug, series_title, series_order, is_paid, published_at,
			updated_at, scheduled_at, version, cover_alt, cover_caption, product_video_url, seo_json
		) VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, $8, $9, $10,
			$11, $12, $13, $14, $15, $16,
			$17, $18, $19, $20, $21, $22, $23, $24,
			$25, $26, $27, $28, $29, $30, $31::jsonb
		)
	`

	_, err = ps.db.Exec(
		query,
		article.ID, article.Title, article.Slug, article.Summary, article.Content, article.Category,
		article.Author.Name, article.Author.Role, article.Author.Avatar, article.Author.Bio,
		article.CoverImage, article.ReadTime, article.Views, string(keyPointsJSON), string(tagsJSON), article.Featured,
		article.Status, article.SubmittedBy, article.ReviewNote, article.SeriesSlug, article.SeriesTitle, article.SeriesOrder, article.IsPaid, article.PublishedAt,
		now, article.ScheduledAt, article.Version, article.CoverAlt, article.CoverCaption, article.ProductVideoURL, seoJSON,
	)
	if err != nil {
		return nil, fmt.Errorf("gagal insert artikel ke postgres: %w", err)
	}

	return &article, nil
}

func (ps *PostgresStore) ListCategories() ([]model.Category, error) {
	countRows, err := ps.db.Query(`SELECT LOWER(category), COUNT(*) FROM articles WHERE status = 'published' GROUP BY LOWER(category)`)
	if err != nil {
		return nil, err
	}
	defer countRows.Close()

	counts := make(map[string]int)
	total := 0
	for countRows.Next() {
		var cat string
		var count int
		if err := countRows.Scan(&cat, &count); err == nil {
			counts[cat] = count
			total += count
		}
	}
	if err := countRows.Err(); err != nil {
		return nil, err
	}

	catRows, err := ps.db.Query(`SELECT id, name, slug, description, COALESCE(parent_id, '') FROM categories ORDER BY created_at ASC, name ASC`)
	if err != nil {
		return nil, err
	}
	defer catRows.Close()

	categories := []model.Category{
		{ID: "all", Name: "View all", Slug: "view-all", Description: "All articles and updates", Count: total},
	}

	for catRows.Next() {
		var c model.Category
		if err := catRows.Scan(&c.ID, &c.Name, &c.Slug, &c.Description, &c.ParentID); err != nil {
			return nil, err
		}
		c.Count = counts[strings.ToLower(c.Name)]
		categories = append(categories, c)
	}
	if err := catRows.Err(); err != nil {
		return nil, err
	}

	return categories, nil
}

func (ps *PostgresStore) CreateCategory(name, description string) (*model.Category, error) {
	cleanName := strings.TrimSpace(name)
	cleanDesc := strings.TrimSpace(description)
	slug := slugifyCategory(cleanName)
	if cleanName == "" || slug == "" {
		return nil, errors.New("nama kategori wajib diisi")
	}
	if strings.EqualFold(cleanName, "view all") || strings.EqualFold(cleanName, "semua") {
		return nil, errors.New("nama kategori tersebut tidak diperbolehkan")
	}

	var existing int
	if err := ps.db.QueryRow("SELECT COUNT(*) FROM categories WHERE LOWER(name) = LOWER($1) OR slug = $2", cleanName, slug).Scan(&existing); err == nil && existing > 0 {
		return nil, errors.New("kategori tersebut sudah ada")
	}

	cat := model.Category{
		ID:          fmt.Sprintf("cat-%d", time.Now().UnixNano()),
		Name:        cleanName,
		Slug:        slug,
		Description: cleanDesc,
	}
	_, err := ps.db.Exec(`
		INSERT INTO categories (id, name, slug, description, created_at)
		VALUES ($1, $2, $3, $4, $5)
	`, cat.ID, cat.Name, cat.Slug, cat.Description, time.Now())
	if err != nil {
		return nil, fmt.Errorf("gagal menambahkan kategori: %w", err)
	}
	return &cat, nil
}

func (ps *PostgresStore) DeleteCategory(id string) error {
	if id == "all" {
		return errors.New("kategori utama tidak dapat dihapus")
	}
	res, err := ps.db.Exec("DELETE FROM categories WHERE id = $1", id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return errors.New("kategori tidak ditemukan")
	}
	return nil
}

func (ps *PostgresStore) GetStats() (map[string]interface{}, error) {
	var totalArticles, totalViews int
	err := ps.db.QueryRow("SELECT COUNT(*), COALESCE(SUM(views), 0) FROM articles WHERE status = 'published'").Scan(&totalArticles, &totalViews)
	if err != nil {
		return nil, err
	}

	var pendingArticles, totalUsers, activeUsers, totalSubscribers, totalCategories int
	_ = ps.db.QueryRow("SELECT COUNT(*) FROM articles WHERE status = 'pending'").Scan(&pendingArticles)
	_ = ps.db.QueryRow("SELECT COUNT(*) FROM users").Scan(&totalUsers)
	_ = ps.db.QueryRow("SELECT COUNT(*) FROM users WHERE status = 'active'").Scan(&activeUsers)
	_ = ps.db.QueryRow("SELECT COUNT(*) FROM subscribers").Scan(&totalSubscribers)
	_ = ps.db.QueryRow("SELECT COUNT(*) FROM categories").Scan(&totalCategories)

	return map[string]interface{}{
		"totalArticles":    totalArticles,
		"pendingArticles":  pendingArticles,
		"totalViews":       totalViews,
		"categories":       totalCategories,
		"totalUsers":       totalUsers,
		"activeUsers":      activeUsers,
		"totalSubscribers": totalSubscribers,
	}, nil
}

func (ps *PostgresStore) UpdateArticle(id string, article model.Article) (*model.Article, error) {
	tagsJSON, err := json.Marshal(article.Tags)
	if err != nil {
		tagsJSON = []byte("[]")
	}

	seriesTitle := strings.TrimSpace(article.SeriesTitle)
	seriesSlug := strings.TrimSpace(article.SeriesSlug)
	seriesOrder := article.SeriesOrder
	if seriesTitle != "" {
		if seriesSlug == "" {
			seriesSlug = slugifyCategory(seriesTitle)
		}
		if seriesOrder < 1 {
			seriesOrder = 1
		}
	} else {
		seriesSlug = ""
		seriesOrder = 0
	}

	var seoJSON interface{}
	if article.SEO != nil {
		if b, sErr := json.Marshal(article.SEO); sErr == nil {
			seoJSON = string(b)
		}
	}
	cleanSlug := strings.TrimSpace(article.Slug)
	if cleanSlug != "" {
		cleanSlug = slugifyCategory(cleanSlug)
	}

	query := `
		UPDATE articles
		SET
			title = COALESCE(NULLIF($2, ''), title),
			slug = COALESCE(NULLIF($15, ''), slug),
			summary = COALESCE(NULLIF($3, ''), summary),
			content = COALESCE(NULLIF($4, ''), content),
			category = COALESCE(NULLIF($5, ''), category),
			cover_image = COALESCE(NULLIF($6, ''), cover_image),
			read_time = COALESCE(NULLIF($7, ''), read_time),
			tags = CASE WHEN $8::jsonb IS NOT NULL THEN $8::jsonb ELSE tags END,
			featured = $9,
			status = COALESCE(NULLIF($10, ''), status),
			series_slug = $11,
			series_title = $12,
			series_order = $13,
			is_paid = $14,
			scheduled_at = $16,
			cover_alt = $17,
			cover_caption = $18,
			product_video_url = $20,
			seo_json = COALESCE($19::jsonb, seo_json),
			version = COALESCE(version, 1) + 1,
			updated_at = NOW()
		WHERE id = $1 OR slug = $1
		RETURNING ` + articleSelectCols + `
	`
	row := ps.db.QueryRow(query, id, article.Title, article.Summary, article.Content, article.Category, article.CoverImage, article.ReadTime, string(tagsJSON), article.Featured, article.Status, seriesSlug, seriesTitle, seriesOrder, article.IsPaid, cleanSlug, article.ScheduledAt, article.CoverAlt, article.CoverCaption, seoJSON, article.ProductVideoURL)
	a, err := scanArticle(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("artikel tidak ditemukan")
		}
		return nil, err
	}
	return a, nil
}

func (ps *PostgresStore) ReviewArticle(id, status, reviewNote string) (*model.Article, error) {
	nextStatus := effectiveArticleStatus(status)
	row := ps.db.QueryRow(`
		UPDATE articles
		SET status = $2, review_note = $3
		WHERE id = $1 OR slug = $1
		RETURNING `+articleSelectCols,
		id, nextStatus, strings.TrimSpace(reviewNote),
	)
	a, err := scanArticle(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("artikel tidak ditemukan")
		}
		return nil, err
	}
	return a, nil
}

func (ps *PostgresStore) DeleteArticle(id string) error {
	res, err := ps.db.Exec("DELETE FROM articles WHERE id = $1 OR slug = $1", id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return errors.New("artikel tidak ditemukan")
	}
	return nil
}

func scanUser(scanner interface{ Scan(...interface{}) error }) (*model.User, error) {
	var u model.User
	var lastLogin sql.NullTime
	var subExpiresAt sql.NullTime
	err := scanner.Scan(&u.ID, &u.Name, &u.Email, &u.PasswordHash, &u.Role, &u.Status, &u.SubscriptionTier, &subExpiresAt, &u.Avatar, &u.CoverImage, &u.Username, &u.Bio, &u.Location, &u.Website, &u.Verified, &u.CreatedAt, &lastLogin)
	if err != nil {
		return nil, err
	}
	u.SubscriptionTier = NormalizeSubscriptionTier(u.SubscriptionTier)
	if subExpiresAt.Valid {
		t := subExpiresAt.Time
		u.SubscriptionExpiresAt = &t
		if u.SubscriptionTier == "premium" && t.Before(time.Now().UTC()) {
			u.SubscriptionTier = "free"
		}
	}
	if lastLogin.Valid {
		t := lastLogin.Time
		u.LastLoginAt = &t
	}
	return &u, nil
}

func (ps *PostgresStore) ListUsers() ([]model.User, error) {
	rows, err := ps.db.Query(`
		SELECT id, name, email, password_hash, role, status, subscription_tier, subscription_expires_at, avatar, cover_image, username, bio, location, website, COALESCE(verified, FALSE), created_at, last_login_at
		FROM users
		ORDER BY created_at DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var users []model.User
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		users = append(users, *u)
	}
	return users, nil
}

func (ps *PostgresStore) GetUserByEmail(email string) (*model.User, error) {
	q := `
		SELECT id, name, email, password_hash, role, status, subscription_tier, subscription_expires_at, avatar, cover_image, username, bio, location, website, COALESCE(verified, FALSE), created_at, last_login_at
		FROM users
		WHERE LOWER(email) = LOWER($1)
		LIMIT 1
	`
	trimmed := strings.TrimSpace(email)
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
		u, err := scanUser(ps.db.QueryRow(q, trimmed))
		if err == nil {
			return u, nil
		}
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("akun tidak ditemukan")
		}
		lastErr = err
		time.Sleep(50 * time.Millisecond)
	}
	return nil, lastErr
}

func (ps *PostgresStore) GetUserByID(id string) (*model.User, error) {
	q := `
		SELECT id, name, email, password_hash, role, status, subscription_tier, subscription_expires_at, avatar, cover_image, username, bio, location, website, COALESCE(verified, FALSE), created_at, last_login_at
		FROM users
		WHERE id = $1
		LIMIT 1
	`
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
		u, err := scanUser(ps.db.QueryRow(q, id))
		if err == nil {
			return u, nil
		}
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("akun tidak ditemukan")
		}
		lastErr = err
		time.Sleep(50 * time.Millisecond)
	}
	return nil, lastErr
}

func (ps *PostgresStore) CreateUser(user model.User) (*model.User, error) {
	email := strings.ToLower(strings.TrimSpace(user.Email))
	if _, err := ps.GetUserByEmail(email); err == nil {
		return nil, errors.New("email sudah terdaftar")
	}

	if user.ID == "" {
		user.ID = fmt.Sprintf("usr-%d", time.Now().UnixNano())
	}
	known, _ := ps.GetRBACMatrix()
	user.Email = email
	user.Role = normalizeRoleForMatrix(user.Role, known)
	user.SubscriptionTier = NormalizeSubscriptionTier(user.SubscriptionTier)
	if user.Status == "" {
		user.Status = "active"
	}
	if user.Avatar == "" {
		user.Avatar = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop"
	}
	if user.CreatedAt.IsZero() {
		user.CreatedAt = time.Now()
	}

	_, err := ps.db.Exec(`
		INSERT INTO users (id, name, email, password_hash, role, status, subscription_tier, avatar, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
	`, user.ID, user.Name, user.Email, user.PasswordHash, user.Role, user.Status, user.SubscriptionTier, user.Avatar, user.CreatedAt)
	if err != nil {
		return nil, fmt.Errorf("gagal membuat akun: %w", err)
	}
	return &user, nil
}

func (ps *PostgresStore) UpdateUser(id string, updates model.UserUpdate) (*model.User, error) {
	existing, err := ps.GetUserByID(id)
	if err != nil {
		return nil, err
	}

	name := existing.Name
	if updates.Name != nil && strings.TrimSpace(*updates.Name) != "" {
		name = strings.TrimSpace(*updates.Name)
	}
	email := existing.Email
	if updates.Email != nil && strings.TrimSpace(*updates.Email) != "" {
		newEmail := strings.ToLower(strings.TrimSpace(*updates.Email))
		if newEmail != existing.Email {
			if _, err := ps.GetUserByEmail(newEmail); err == nil {
				return nil, errors.New("email sudah digunakan akun lain")
			}
		}
		email = newEmail
	}
	role := existing.Role
	if updates.Role != nil && *updates.Role != "" {
		known, _ := ps.GetRBACMatrix()
		role = normalizeRoleForMatrix(*updates.Role, known)
	}
	status := existing.Status
	if updates.Status != nil && *updates.Status != "" {
		status = *updates.Status
	}
	subTier := existing.SubscriptionTier
	subExp := existing.SubscriptionExpiresAt
	if updates.SubscriptionTier != nil && *updates.SubscriptionTier != "" {
		subTier = NormalizeSubscriptionTier(*updates.SubscriptionTier)
		if subTier == "free" {
			subExp = nil
		}
	}
	if updates.ClearSubscriptionExp {
		subExp = nil
	} else if updates.SubscriptionExpiresAt != nil {
		t := *updates.SubscriptionExpiresAt
		subExp = &t
	}
	avatar := existing.Avatar
	if updates.Avatar != nil && strings.TrimSpace(*updates.Avatar) != "" {
		avatar = strings.TrimSpace(*updates.Avatar)
	}
	coverImage := existing.CoverImage
	if updates.CoverImage != nil {
		coverImage = strings.TrimSpace(*updates.CoverImage)
	}
	username := existing.Username
	if updates.Username != nil {
		uname := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(*updates.Username), "@"))
		if uname != "" && !strings.EqualFold(uname, existing.Username) {
			var clashID string
			if err := ps.db.QueryRow(`SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id <> $2 LIMIT 1`, uname, id).Scan(&clashID); err == nil && clashID != "" {
				return nil, errors.New("username sudah digunakan akun lain")
			}
		}
		username = uname
	}
	bio := existing.Bio
	if updates.Bio != nil {
		bio = strings.TrimSpace(*updates.Bio)
	}
	location := existing.Location
	if updates.Location != nil {
		location = strings.TrimSpace(*updates.Location)
	}
	website := existing.Website
	if updates.Website != nil {
		website = strings.TrimSpace(*updates.Website)
	}
	pwHash := existing.PasswordHash
	if updates.PasswordHash != nil && *updates.PasswordHash != "" {
		pwHash = *updates.PasswordHash
	}
	verified := existing.Verified
	if updates.Verified != nil {
		verified = *updates.Verified
	}

	_, err = ps.db.Exec(`
		UPDATE users
		SET name = $2, email = $3, role = $4, status = $5, subscription_tier = $6, subscription_expires_at = $7, password_hash = $8, avatar = $9, cover_image = $10, username = $11, bio = $12, location = $13, website = $14, verified = $15
		WHERE id = $1
	`, id, name, email, role, status, subTier, subExp, pwHash, avatar, coverImage, username, bio, location, website, verified)
	if err != nil {
		return nil, err
	}
	_, _ = ps.db.Exec(`
		UPDATE articles
		SET
			author_name = CASE WHEN $2 <> '' THEN $2 ELSE author_name END,
			author_avatar = CASE WHEN $3 <> '' THEN $3 ELSE author_avatar END
		WHERE submitted_by = $1
	`, id, name, avatar)
	return ps.GetUserByID(id)
}

func (ps *PostgresStore) DeleteUser(id string) error {
	res, err := ps.db.Exec("DELETE FROM users WHERE id = $1", id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return errors.New("akun tidak ditemukan")
	}
	return nil
}

func (ps *PostgresStore) TouchUserLogin(id string) error {
	_, err := ps.db.Exec("UPDATE users SET last_login_at = NOW() WHERE id = $1", id)
	return err
}

func (ps *PostgresStore) ListSubscribers() ([]model.Subscriber, error) {
	rows, err := ps.db.Query(`
		SELECT id, email, source, created_at
		FROM subscribers
		ORDER BY created_at DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var subs []model.Subscriber
	for rows.Next() {
		var s model.Subscriber
		if err := rows.Scan(&s.ID, &s.Email, &s.Source, &s.CreatedAt); err != nil {
			return nil, err
		}
		subs = append(subs, s)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return subs, nil
}

func (ps *PostgresStore) CreateSubscriber(email, source string) (*model.Subscriber, error) {
	clean := strings.ToLower(strings.TrimSpace(email))
	if source == "" {
		source = "web"
	}
	id := fmt.Sprintf("sub-%d", time.Now().UnixNano())
	now := time.Now()
	_, err := ps.db.Exec(`
		INSERT INTO subscribers (id, email, source, created_at)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (email) DO NOTHING
	`, id, clean, source, now)
	if err != nil {
		return nil, err
	}
	return &model.Subscriber{
		ID:        id,
		Email:     clean,
		Source:    source,
		CreatedAt: now,
	}, nil
}

func (ps *PostgresStore) DeleteSubscriber(id string) error {
	res, err := ps.db.Exec("DELETE FROM subscribers WHERE id = $1", id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return errors.New("subscriber tidak ditemukan")
	}
	return nil
}

func (ps *PostgresStore) GetRBACMatrix() (model.RolePermissionsMap, error) {
	rows, err := ps.db.Query("SELECT role, permissions FROM role_permissions")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	raw := make(model.RolePermissionsMap)
	for rows.Next() {
		var role string
		var permsJSON []byte
		if err := rows.Scan(&role, &permsJSON); err != nil {
			return nil, err
		}
		var perms []string
		_ = json.Unmarshal(permsJSON, &perms)
		raw[role] = perms
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return sanitizeRBACMatrix(raw), nil
}

func (ps *PostgresStore) UpdateRolePermissions(matrix model.RolePermissionsMap) (model.RolePermissionsMap, error) {
	clean := sanitizeRBACMatrix(matrix)
	rows, err := ps.db.Query("SELECT role FROM role_permissions")
	if err == nil {
		var toDelete []string
		for rows.Next() {
			var existingRole string
			if scanErr := rows.Scan(&existingRole); scanErr == nil {
				if _, ok := clean[existingRole]; !ok {
					toDelete = append(toDelete, existingRole)
				}
			}
		}
		rows.Close()
		for _, delRole := range toDelete {
			_, _ = ps.db.Exec("DELETE FROM role_permissions WHERE role = $1", delRole)
		}
	}
	for role, perms := range clean {
		permsJSON, err := json.Marshal(perms)
		if err != nil {
			return nil, err
		}
		if _, err := ps.db.Exec(`
			INSERT INTO role_permissions (role, permissions, updated_at)
			VALUES ($1, $2, NOW())
			ON CONFLICT (role) DO UPDATE SET
				permissions = EXCLUDED.permissions,
				updated_at = NOW()
		`, role, string(permsJSON)); err != nil {
			return nil, err
		}
	}
	return clean, nil
}

func (ps *PostgresStore) ListSeriesArticles(seriesSlug string) ([]model.Article, error) {
	rows, err := ps.db.Query(`
		SELECT `+articleSelectCols+`
		FROM articles
		WHERE LOWER(series_slug) = LOWER($1) AND status = 'published'
		ORDER BY series_order ASC, published_at ASC
	`, strings.TrimSpace(seriesSlug))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []model.Article
	for rows.Next() {
		a, err := scanArticle(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, *a)
	}
	return list, nil
}

func (ps *PostgresStore) BulkUpdateSeries(req model.BulkSeriesUpdate) ([]model.Article, error) {
	slug := strings.TrimSpace(req.SeriesSlug)
	title := strings.TrimSpace(req.SeriesTitle)
	if slug == "" && title != "" {
		slug = slugifyCategory(title)
	}

	if len(req.Parts) > 0 {
		for _, p := range req.Parts {
			order := p.SeriesOrder
			if order < 1 {
				order = 1
			}
			_, err := ps.db.Exec(`
				UPDATE articles
				SET
					series_slug = COALESCE(NULLIF($2, ''), series_slug),
					series_title = COALESCE(NULLIF($3, ''), series_title),
					series_order = $4,
					is_paid = $5
				WHERE id = $1
			`, p.ID, slug, title, order, p.IsPaid)
			if err != nil {
				return nil, err
			}
		}
	} else if slug != "" && req.FreeUpToPart != nil {
		_, err := ps.db.Exec(`
			UPDATE articles
			SET
				series_title = COALESCE(NULLIF($2, ''), series_title),
				is_paid = (series_order > $3)
			WHERE LOWER(series_slug) = LOWER($1)
		`, slug, title, *req.FreeUpToPart)
		if err != nil {
			return nil, err
		}
	}

	return ps.ListSeriesArticles(slug)
}

func (ps *PostgresStore) GetHeroSettings() (*model.HeroBannerSettings, error) {
	var raw []byte
	err := ps.db.QueryRow(`SELECT value FROM site_settings WHERE key = 'hero_banner'`).Scan(&raw)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			def := defaultHeroSettings()
			return &def, nil
		}
		return nil, err
	}
	var loaded model.HeroBannerSettings
	if err := json.Unmarshal(raw, &loaded); err != nil {
		def := defaultHeroSettings()
		return &def, nil
	}
	clean := normalizeHeroSettings(loaded)
	return &clean, nil
}

func (ps *PostgresStore) UpdateHeroSettings(settings model.HeroBannerSettings) (*model.HeroBannerSettings, error) {
	clean := normalizeHeroSettings(settings)
	raw, err := json.Marshal(clean)
	if err != nil {
		return nil, err
	}
	_, err = ps.db.Exec(`
		INSERT INTO site_settings (key, value, updated_at)
		VALUES ('hero_banner', $1, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, string(raw))
	if err != nil {
		return nil, err
	}
	return &clean, nil
}

func (ps *PostgresStore) GetPaywallSettings() (*model.PaywallSettings, error) {
	out := defaultPaywallSettings()

	var limitStr, enabledStr, vidEnabledStr, vidMaxMBStr string
	if err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = 'free_article_limit'`).Scan(&limitStr); err == nil {
		if n, convErr := strconv.Atoi(strings.TrimSpace(limitStr)); convErr == nil {
			out.FreeLimit = n
		}
	}
	if err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = 'enable_paywall'`).Scan(&enabledStr); err == nil {
		v := strings.ToLower(strings.TrimSpace(enabledStr))
		out.Enabled = v == "true" || v == "1" || v == "yes"
	}
	if err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = 'video_folder_enabled'`).Scan(&vidEnabledStr); err == nil {
		v := strings.ToLower(strings.TrimSpace(vidEnabledStr))
		enabled := v == "true" || v == "1" || v == "yes"
		out.VideoFolderEnabled = &enabled
	}
	if err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = 'video_max_size_mb'`).Scan(&vidMaxMBStr); err == nil {
		if f, convErr := strconv.ParseFloat(strings.TrimSpace(vidMaxMBStr), 64); convErr == nil {
			out.VideoMaxSizeMB = f
		}
	}

	clean := normalizePaywallSettings(out)
	return &clean, nil
}

func (ps *PostgresStore) UpdatePaywallSettings(settings model.PaywallSettings) (*model.PaywallSettings, error) {
	clean := normalizePaywallSettings(settings)
	enabledVal := "false"
	if clean.Enabled {
		enabledVal = "true"
	}
	vidEnabledVal := "true"
	if clean.VideoFolderEnabled != nil && !*clean.VideoFolderEnabled {
		vidEnabledVal = "false"
	}
	vidMaxStr := strconv.FormatFloat(clean.VideoMaxSizeMB, 'f', 1, 64)

	if _, err := ps.db.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES
			('free_article_limit', $1, NOW()),
			('enable_paywall', $2, NOW()),
			('video_folder_enabled', $3, NOW()),
			('video_max_size_mb', $4, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, strconv.Itoa(clean.FreeLimit), enabledVal, vidEnabledVal, vidMaxStr); err != nil {
		return nil, err
	}
	return &clean, nil
}

func (ps *PostgresStore) GetAdRotationMode() (string, error) {
	var raw string
	err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = 'ad_rotation_mode'`).Scan(&raw)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "weighted", nil
		}
		return "weighted", err
	}
	return NormalizeAdRotationMode(raw), nil
}

func (ps *PostgresStore) UpdateAdRotationMode(mode string) (string, error) {
	clean := NormalizeAdRotationMode(mode)
	_, err := ps.db.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES ('ad_rotation_mode', $1, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, clean)
	if err != nil {
		return "", err
	}
	return clean, nil
}

func (ps *PostgresStore) GetMidtransSettings() (*model.MidtransSettings, error) {
	out := defaultMidtransSettings()
	rows, err := ps.db.Query(`
		SELECT key, value FROM settings
		WHERE key IN (
			'midtrans_merchant_id',
			'midtrans_client_key',
			'midtrans_server_key',
			'midtrans_is_production',
			'ad_rotation_mode',
			'google_client_id',
			'google_login_enabled'
		)
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			continue
		}
		v = strings.TrimSpace(v)
		switch k {
		case "midtrans_merchant_id":
			if v != "" {
				out.MerchantID = v
			}
		case "midtrans_client_key":
			if v != "" {
				out.ClientKey = v
			}
		case "midtrans_server_key":
			if v != "" {
				out.ServerKey = v
			}
		case "midtrans_is_production":
			low := strings.ToLower(v)
			out.IsProduction = low == "true" || low == "1" || low == "yes"
		case "ad_rotation_mode":
			out.AdRotationMode = NormalizeAdRotationMode(v)
		case "google_client_id":
			if v != "" {
				out.GoogleClientID = v
			}
		case "google_login_enabled":
			low := strings.ToLower(v)
			out.GoogleLoginEnabled = low == "true" || low == "1" || low == "yes"
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return &out, nil
}

func (ps *PostgresStore) UpdateMidtransSettings(cfg model.MidtransSettings) (*model.MidtransSettings, error) {
	clean := normalizeMidtransSettings(cfg)
	prodVal := "false"
	if clean.IsProduction {
		prodVal = "true"
	}
	googleEnabledVal := "false"
	if clean.GoogleLoginEnabled {
		googleEnabledVal = "true"
	}
	_, err := ps.db.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES
			('midtrans_merchant_id', $1, NOW()),
			('midtrans_client_key', $2, NOW()),
			('midtrans_server_key', $3, NOW()),
			('midtrans_is_production', $4, NOW()),
			('ad_rotation_mode', $5, NOW()),
			('google_client_id', $6, NOW()),
			('google_login_enabled', $7, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, clean.MerchantID, clean.ClientKey, clean.ServerKey, prodVal, clean.AdRotationMode, clean.GoogleClientID, googleEnabledVal)
	if err != nil {
		return nil, err
	}
	return &clean, nil
}

const sponsorAdSelectCols = `
	id, sponsor_name, pic_name, email, whatsapp,
	title, COALESCE(description, ''), image_url, target_url,
	placement, package_name, price, weight, max_impressions,
	impressions, clicks, status, payment_status,
	COALESCE(order_id, ''), COALESCE(snap_token, ''), secret_token, COALESCE(submitted_by, ''),
	start_date, end_date, created_at
`

func scanSponsorAd(scanner interface{ Scan(dest ...any) error }) (*model.SponsorAd, error) {
	var ad model.SponsorAd
	var endDate sql.NullTime
	err := scanner.Scan(
		&ad.ID, &ad.SponsorName, &ad.PicName, &ad.Email, &ad.Whatsapp,
		&ad.Title, &ad.Description, &ad.ImageURL, &ad.TargetURL,
		&ad.Placement, &ad.PackageName, &ad.Price, &ad.Weight, &ad.MaxImpressions,
		&ad.Impressions, &ad.Clicks, &ad.Status, &ad.PaymentStatus,
		&ad.OrderID, &ad.SnapToken, &ad.SecretToken, &ad.SubmittedBy,
		&ad.StartDate, &endDate, &ad.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if endDate.Valid {
		t := endDate.Time
		ad.EndDate = &t
	}
	return &ad, nil
}

func (ps *PostgresStore) CreateSponsorAd(ad model.SponsorAd) (*model.SponsorAd, error) {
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

	_, err := ps.db.Exec(`
		INSERT INTO ads (
			id, sponsor_name, pic_name, email, whatsapp,
			title, description, image_url, target_url,
			placement, package_name, price, weight, max_impressions,
			impressions, clicks, status, payment_status,
			order_id, snap_token, secret_token, submitted_by, start_date, end_date, created_at
		) VALUES (
			$1, $2, $3, $4, $5,
			$6, $7, $8, $9,
			$10, $11, $12, $13, $14,
			$15, $16, $17, $18,
			$19, $20, $21, $22, $23, $24, $25
		)
	`,
		ad.ID, ad.SponsorName, ad.PicName, ad.Email, ad.Whatsapp,
		ad.Title, ad.Description, ad.ImageURL, ad.TargetURL,
		ad.Placement, ad.PackageName, ad.Price, ad.Weight, ad.MaxImpressions,
		ad.Impressions, ad.Clicks, ad.Status, ad.PaymentStatus,
		ad.OrderID, ad.SnapToken, ad.SecretToken, strings.TrimSpace(ad.SubmittedBy), ad.StartDate, ad.EndDate, ad.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &ad, nil
}

func (ps *PostgresStore) ListSponsorAds(activeOnly bool) ([]model.SponsorAd, error) {
	q := `SELECT ` + sponsorAdSelectCols + ` FROM ads`
	if activeOnly {
		q += ` WHERE status = 'active' AND (start_date IS NULL OR start_date <= NOW()) AND (end_date IS NULL OR end_date >= NOW()) AND (max_impressions <= 0 OR impressions < max_impressions)`
	}
	q += ` ORDER BY created_at DESC`

	rows, err := ps.db.Query(q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.SponsorAd, 0)
	for rows.Next() {
		ad, err := scanSponsorAd(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *ad)
	}
	return out, nil
}

func (ps *PostgresStore) ListSponsorAdsByUser(userID string) ([]model.SponsorAd, error) {
	rows, err := ps.db.Query(`SELECT `+sponsorAdSelectCols+` FROM ads WHERE submitted_by = $1 ORDER BY created_at DESC`, strings.TrimSpace(userID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.SponsorAd, 0)
	for rows.Next() {
		ad, err := scanSponsorAd(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *ad)
	}
	return out, nil
}

func (ps *PostgresStore) GetSponsorAdByID(id string) (*model.SponsorAd, error) {
	row := ps.db.QueryRow(`SELECT `+sponsorAdSelectCols+` FROM ads WHERE id = $1`, strings.TrimSpace(id))
	ad, err := scanSponsorAd(row)
	if err != nil {
		return nil, errors.New("iklan sponsor tidak ditemukan")
	}
	return ad, nil
}

func (ps *PostgresStore) GetSponsorAdByOrderID(orderID string) (*model.SponsorAd, error) {
	row := ps.db.QueryRow(`SELECT `+sponsorAdSelectCols+` FROM ads WHERE order_id = $1`, strings.TrimSpace(orderID))
	ad, err := scanSponsorAd(row)
	if err != nil {
		return nil, errors.New("order iklan tidak ditemukan")
	}
	return ad, nil
}

func (ps *PostgresStore) GetSponsorAdBySecretToken(token string) (*model.SponsorAd, error) {
	key := strings.TrimSpace(token)
	row := ps.db.QueryRow(`SELECT `+sponsorAdSelectCols+` FROM ads WHERE secret_token = $1 OR UPPER(order_id) = UPPER($1) LIMIT 1`, key)
	ad, err := scanSponsorAd(row)
	if err != nil {
		return nil, errors.New("laporan iklan tidak ditemukan atau kode token/order tidak valid")
	}
	return ad, nil
}

func (ps *PostgresStore) RecoverSponsorAds(email, whatsapp string) ([]model.SponsorAd, error) {
	targetEmail := strings.ToLower(strings.TrimSpace(email))
	targetPhone := NormalizeSponsorPhone(whatsapp)
	if targetEmail == "" || len(targetPhone) < 8 {
		return nil, errors.New("email dan nomor WhatsApp wajib diisi dengan benar")
	}
	rows, err := ps.db.Query(
		`SELECT `+sponsorAdSelectCols+` FROM ads WHERE LOWER(TRIM(email)) = LOWER(TRIM($1)) ORDER BY created_at DESC`,
		targetEmail,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.SponsorAd, 0)
	for rows.Next() {
		ad, err := scanSponsorAd(rows)
		if err != nil {
			return nil, err
		}
		if NormalizeSponsorPhone(ad.Whatsapp) == targetPhone {
			out = append(out, *ad)
		}
	}
	return out, nil
}

func (ps *PostgresStore) UpdateSponsorAdPayment(orderIDOrID, paymentStatus, status string) (*model.SponsorAd, error) {
	key := strings.TrimSpace(orderIDOrID)
	pay := strings.TrimSpace(paymentStatus)
	st := strings.TrimSpace(status)
	isActive := st == "active"
	row := ps.db.QueryRow(`
		UPDATE ads
		SET
			payment_status = $2,
			status = $3,
			start_date = CASE WHEN $4 THEN NOW() ELSE start_date END,
			end_date = CASE WHEN $4 AND end_date IS NULL THEN NOW() + INTERVAL '30 days' ELSE end_date END
		WHERE id = $1 OR order_id = $1
		RETURNING `+sponsorAdSelectCols,
		key, pay, st, isActive,
	)
	ad, err := scanSponsorAd(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("iklan sponsor tidak ditemukan")
		}
		return nil, err
	}
	return ad, nil
}

func (ps *PostgresStore) UpdateSponsorAdStatus(id string, req model.SponsorAdStatusUpdate) (*model.SponsorAd, error) {
	existing, err := ps.GetSponsorAdByID(id)
	if err != nil {
		return nil, err
	}
	nextStatus := existing.Status
	nextPayment := existing.PaymentStatus
	nextWeight := existing.Weight
	nextMaxImp := existing.MaxImpressions

	if req.Status != nil && strings.TrimSpace(*req.Status) != "" {
		nextStatus = strings.ToLower(strings.TrimSpace(*req.Status))
	}
	if req.PaymentStatus != nil && strings.TrimSpace(*req.PaymentStatus) != "" {
		nextPayment = strings.ToLower(strings.TrimSpace(*req.PaymentStatus))
	}
	if req.Weight != nil && *req.Weight >= 1 {
		nextWeight = *req.Weight
	}
	if req.MaxImpressions != nil && *req.MaxImpressions >= 0 {
		nextMaxImp = *req.MaxImpressions
	}

	row := ps.db.QueryRow(`
		UPDATE ads
		SET
			status = $2,
			payment_status = $3,
			weight = $4,
			max_impressions = $5
		WHERE id = $1
		RETURNING `+sponsorAdSelectCols,
		existing.ID, nextStatus, nextPayment, nextWeight, nextMaxImp,
	)
	ad, err := scanSponsorAd(row)
	if err != nil {
		return nil, err
	}
	return ad, nil
}

func (ps *PostgresStore) IncrementSponsorAdImpression(id string) error {
	_, err := ps.db.Exec(`
		UPDATE ads
		SET
			impressions = impressions + 1,
			status = CASE WHEN max_impressions > 0 AND impressions + 1 >= max_impressions THEN 'completed' ELSE status END
		WHERE id = $1
	`, strings.TrimSpace(id))
	if err == nil {
		_ = ps.RecordTrafficHit("adImpressions", 1)
	}
	return err
}

func (ps *PostgresStore) IncrementSponsorAdClick(id string) (*model.SponsorAd, error) {
	row := ps.db.QueryRow(`
		UPDATE ads
		SET clicks = clicks + 1
		WHERE id = $1
		RETURNING `+sponsorAdSelectCols,
		strings.TrimSpace(id),
	)
	ad, err := scanSponsorAd(row)
	if err != nil {
		return nil, errors.New("iklan sponsor tidak ditemukan")
	}
	_ = ps.RecordTrafficHit("adClicks", 1)
	return ad, nil
}

const membershipOrderSelectCols = `
	id, user_id, user_name, user_email, plan_id, plan_name, duration_days,
	amount, payment_status, order_id, snap_token, paid_at, expires_at, created_at
`

func scanMembershipOrder(scanner interface{ Scan(dest ...any) error }) (*model.MembershipOrder, error) {
	var o model.MembershipOrder
	var paidAt sql.NullTime
	var expiresAt sql.NullTime
	err := scanner.Scan(
		&o.ID, &o.UserID, &o.UserName, &o.UserEmail, &o.PlanID, &o.PlanName, &o.DurationDays,
		&o.Amount, &o.PaymentStatus, &o.OrderID, &o.SnapToken, &paidAt, &expiresAt, &o.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if paidAt.Valid {
		t := paidAt.Time
		o.PaidAt = &t
	}
	if expiresAt.Valid {
		t := expiresAt.Time
		o.ExpiresAt = &t
	}
	return &o, nil
}

func (ps *PostgresStore) GetMembershipPlans() ([]model.MembershipPlan, error) {
	var raw string
	err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = 'membership_plans' LIMIT 1`).Scan(&raw)
	if err != nil || strings.TrimSpace(raw) == "" {
		return DefaultMembershipPlans(), nil
	}
	var parsed []model.MembershipPlan
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return DefaultMembershipPlans(), nil
	}
	return NormalizeMembershipPlans(parsed), nil
}

func (ps *PostgresStore) UpdateMembershipPlans(plans []model.MembershipPlan) ([]model.MembershipPlan, error) {
	clean := NormalizeMembershipPlans(plans)
	raw, err := json.Marshal(clean)
	if err != nil {
		return nil, err
	}
	_, err = ps.db.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES ('membership_plans', $1, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, string(raw))
	if err != nil {
		return nil, err
	}
	return clean, nil
}

func (ps *PostgresStore) GetSponsorAdPackages() ([]model.SponsorAdPackage, error) {
	var raw string
	err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = 'sponsor_ad_packages' LIMIT 1`).Scan(&raw)
	if err != nil || strings.TrimSpace(raw) == "" {
		return DefaultSponsorAdPackages(), nil
	}
	var parsed []model.SponsorAdPackage
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return DefaultSponsorAdPackages(), nil
	}
	return NormalizeSponsorAdPackages(parsed), nil
}

func (ps *PostgresStore) UpdateSponsorAdPackages(pkgs []model.SponsorAdPackage) ([]model.SponsorAdPackage, error) {
	clean := NormalizeSponsorAdPackages(pkgs)
	raw, err := json.Marshal(clean)
	if err != nil {
		return nil, err
	}
	_, err = ps.db.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES ('sponsor_ad_packages', $1, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, string(raw))
	if err != nil {
		return nil, err
	}
	return clean, nil
}

func (ps *PostgresStore) CreateMembershipOrder(order model.MembershipOrder) (*model.MembershipOrder, error) {
	now := time.Now().UTC()
	if strings.TrimSpace(order.ID) == "" {
		order.ID = fmt.Sprintf("mord-%d", now.UnixNano())
	}
	if order.CreatedAt.IsZero() {
		order.CreatedAt = now
	}
	_, err := ps.db.Exec(`
		INSERT INTO membership_orders (
			id, user_id, user_name, user_email, plan_id, plan_name, duration_days,
			amount, payment_status, order_id, snap_token, paid_at, expires_at, created_at
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7,
			$8, $9, $10, $11, $12, $13, $14
		)
	`,
		order.ID, order.UserID, order.UserName, order.UserEmail, order.PlanID, order.PlanName, order.DurationDays,
		order.Amount, order.PaymentStatus, order.OrderID, order.SnapToken, order.PaidAt, order.ExpiresAt, order.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &order, nil
}

func (ps *PostgresStore) ListMembershipOrders() ([]model.MembershipOrder, error) {
	rows, err := ps.db.Query(`SELECT ` + membershipOrderSelectCols + ` FROM membership_orders ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.MembershipOrder, 0)
	for rows.Next() {
		o, err := scanMembershipOrder(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *o)
	}
	return out, nil
}

func (ps *PostgresStore) ListMembershipOrdersByUser(userID string) ([]model.MembershipOrder, error) {
	rows, err := ps.db.Query(
		`SELECT `+membershipOrderSelectCols+` FROM membership_orders WHERE user_id = $1 ORDER BY created_at DESC`,
		strings.TrimSpace(userID),
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.MembershipOrder, 0)
	for rows.Next() {
		o, err := scanMembershipOrder(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *o)
	}
	return out, nil
}

func (ps *PostgresStore) GetMembershipOrderByID(id string) (*model.MembershipOrder, error) {
	key := strings.TrimSpace(id)
	row := ps.db.QueryRow(
		`SELECT `+membershipOrderSelectCols+` FROM membership_orders WHERE id = $1 OR UPPER(order_id) = UPPER($1) LIMIT 1`,
		key,
	)
	o, err := scanMembershipOrder(row)
	if err != nil {
		return nil, errors.New("transaksi membership tidak ditemukan")
	}
	return o, nil
}

func (ps *PostgresStore) UpdateMembershipOrderPayment(orderIDOrID, paymentStatus string) (*model.MembershipOrder, *model.User, error) {
	existing, err := ps.GetMembershipOrderByID(orderIDOrID)
	if err != nil {
		return nil, nil, err
	}
	pay := strings.ToLower(strings.TrimSpace(paymentStatus))
	wasPaid := existing.PaymentStatus == "paid"
	paidAt := existing.PaidAt
	expAt := existing.ExpiresAt
	now := time.Now().UTC()

	var updatedUser *model.User
	if pay == "paid" && !wasPaid {
		paidAt = &now
		user, uErr := ps.GetUserByID(existing.UserID)
		if uErr == nil && user != nil {
			expAt = computeExtendedExpiry(user.SubscriptionTier, user.SubscriptionExpiresAt, existing.DurationDays)
			prem := "premium"
			upd := model.UserUpdate{
				SubscriptionTier: &prem,
			}
			if expAt != nil {
				upd.SubscriptionExpiresAt = expAt
			} else {
				upd.ClearSubscriptionExp = true
			}
			updatedUser, _ = ps.UpdateUser(user.ID, upd)
		}
	} else if existing.UserID != "" {
		updatedUser, _ = ps.GetUserByID(existing.UserID)
	}

	row := ps.db.QueryRow(`
		UPDATE membership_orders
		SET payment_status = $2, paid_at = $3, expires_at = $4
		WHERE id = $1
		RETURNING `+membershipOrderSelectCols,
		existing.ID, pay, paidAt, expAt,
	)
	order, err := scanMembershipOrder(row)
	if err != nil {
		return nil, updatedUser, err
	}
	return order, updatedUser, nil
}

func (ps *PostgresStore) getRevenueShareState() (model.RevenueShareState, error) {
	var raw []byte
	err := ps.db.QueryRow(`SELECT value FROM site_settings WHERE key = 'revenue_share_state'`).Scan(&raw)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return defaultRevenueShareState(), nil
		}
		return defaultRevenueShareState(), err
	}
	var state model.RevenueShareState
	if err := json.Unmarshal(raw, &state); err != nil {
		return defaultRevenueShareState(), nil
	}
	return normalizeRevenueShareState(state), nil
}

func (ps *PostgresStore) saveRevenueShareState(state model.RevenueShareState) error {
	clean := normalizeRevenueShareState(state)
	raw, err := json.Marshal(clean)
	if err != nil {
		return err
	}
	_, err = ps.db.Exec(`
		INSERT INTO site_settings (key, value, updated_at)
		VALUES ('revenue_share_state', $1::jsonb, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, string(raw))
	return err
}

func (ps *PostgresStore) GetRevenueShareSettings() (*model.RevenueShareSettings, error) {
	state, err := ps.getRevenueShareState()
	if err != nil {
		return nil, err
	}
	s := NormalizeRevenueShareSettings(state.Settings)
	return &s, nil
}

func (ps *PostgresStore) UpdateRevenueShareSettings(cfg model.RevenueShareSettings) (*model.RevenueShareSettings, error) {
	state, err := ps.getRevenueShareState()
	if err != nil {
		return nil, err
	}
	clean := NormalizeRevenueShareSettings(cfg)
	state.Settings = clean
	if err := ps.saveRevenueShareState(state); err != nil {
		return nil, err
	}
	return &clean, nil
}

func (ps *PostgresStore) RecordPaidArticleValidView(slug, viewerID string) (bool, error) {
	if strings.TrimSpace(viewerID) == "" {
		return false, nil
	}
	state, err := ps.getRevenueShareState()
	if err != nil || !state.Settings.Enabled {
		return false, err
	}
	art, err := ps.GetArticleBySlug(slug)
	if err != nil || art == nil || !art.IsPaid || art.Status != "published" || strings.TrimSpace(art.SubmittedBy) == "" {
		return false, nil
	}
	if art.SubmittedBy == viewerID {
		return false, nil
	}

	now := time.Now()
	month := now.Format("2006-01")
	day := now.Format("2006-01-02")
	key := fmt.Sprintf("%s|%s|%s|%s", month, art.ID, viewerID, day)
	if _, exists := state.SeenKeys[key]; exists {
		return false, nil
	}

	pruneOldSeenKeys(state.SeenKeys)
	state.SeenKeys[key] = day
	if state.MonthlyRead[month] == nil {
		state.MonthlyRead[month] = make(map[string]int64)
	}
	state.MonthlyRead[month][art.SubmittedBy]++
	if err := ps.saveRevenueShareState(state); err != nil {
		return false, err
	}
	return true, nil
}

func (ps *PostgresStore) GetAdminRevenueShareOverview(month string) (*model.RevenueShareMonthPreview, []model.MonthlySettlement, []model.CreatorPayout, error) {
	state, err := ps.getRevenueShareState()
	if err != nil {
		return nil, nil, nil, err
	}
	orders, _ := ps.ListMembershipOrders()
	users, _ := ps.ListUsers()
	preview := buildMonthPreview(state, orders, users, month)

	settlements := append([]model.MonthlySettlement{}, state.Settlements...)
	sort.Slice(settlements, func(i, j int) bool {
		return settlements[i].Month > settlements[j].Month
	})
	payouts := append([]model.CreatorPayout{}, state.Payouts...)
	sort.Slice(payouts, func(i, j int) bool {
		return payouts[i].CreatedAt.After(payouts[j].CreatedAt)
	})
	return &preview, settlements, payouts, nil
}

func (ps *PostgresStore) FinalizeMonthlyRevenueShare(month, adminID string) (*model.MonthlySettlement, error) {
	state, err := ps.getRevenueShareState()
	if err != nil {
		return nil, err
	}
	m := normalizeMonthString(month)
	for _, s := range state.Settlements {
		if s.Month == m {
			return nil, fmt.Errorf("bulan %s sudah pernah ditutup buku", m)
		}
	}
	orders, _ := ps.ListMembershipOrders()
	users, _ := ps.ListUsers()
	preview := buildMonthPreview(state, orders, users, m)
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
	state.Settlements = append(state.Settlements, settlement)
	if err := ps.saveRevenueShareState(state); err != nil {
		return nil, err
	}
	return &settlement, nil
}

func (ps *PostgresStore) GetCreatorRevenueSummary(userID string) (*model.CreatorRevenueSummary, error) {
	state, err := ps.getRevenueShareState()
	if err != nil {
		return nil, err
	}
	orders, _ := ps.ListMembershipOrders()
	users, _ := ps.ListUsers()
	summary := buildCreatorSummary(state, orders, users, userID)
	return &summary, nil
}

func (ps *PostgresStore) CreateCreatorPayout(user model.User, amount int64, bankName, accountNo, accountName string) (*model.CreatorPayout, error) {
	state, err := ps.getRevenueShareState()
	if err != nil {
		return nil, err
	}
	orders, _ := ps.ListMembershipOrders()
	users, _ := ps.ListUsers()
	summary := buildCreatorSummary(state, orders, users, user.ID)
	payout, err := buildNewCreatorPayout(user, summary, amount, bankName, accountNo, accountName)
	if err != nil {
		return nil, err
	}
	state.Payouts = append(state.Payouts, payout)
	if err := ps.saveRevenueShareState(state); err != nil {
		return nil, err
	}
	return &payout, nil
}

func (ps *PostgresStore) ProcessCreatorPayout(id, status, note string) (*model.CreatorPayout, error) {
	state, err := ps.getRevenueShareState()
	if err != nil {
		return nil, err
	}
	st := strings.ToLower(strings.TrimSpace(status))
	if st != "paid" && st != "rejected" {
		return nil, errors.New("status payout harus 'paid' atau 'rejected'")
	}
	for i := range state.Payouts {
		if state.Payouts[i].ID == id {
			now := time.Now().UTC()
			state.Payouts[i].Status = st
			state.Payouts[i].Note = strings.TrimSpace(note)
			state.Payouts[i].ProcessedAt = &now
			if err := ps.saveRevenueShareState(state); err != nil {
				return nil, err
			}
			cp := state.Payouts[i]
			return &cp, nil
		}
	}
	return nil, errors.New("data penarikan tidak ditemukan")
}

func (ps *PostgresStore) GetSiteCMS() (*model.SiteCMSConfig, error) {
	var raw []byte
	err := ps.db.QueryRow(`SELECT value FROM site_settings WHERE key = 'site_cms_config'`).Scan(&raw)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			def := DefaultSiteCMSConfig()
			return &def, nil
		}
		return nil, err
	}
	var loaded model.SiteCMSConfig
	if err := json.Unmarshal(raw, &loaded); err != nil {
		def := DefaultSiteCMSConfig()
		return &def, nil
	}
	clean := NormalizeSiteCMSConfig(loaded)
	return &clean, nil
}

func (ps *PostgresStore) UpdateSiteCMS(cfg model.SiteCMSConfig) (*model.SiteCMSConfig, error) {
	clean := NormalizeSiteCMSConfig(cfg)
	raw, err := json.Marshal(clean)
	if err != nil {
		return nil, err
	}
	_, err = ps.db.Exec(`
		INSERT INTO site_settings (key, value, updated_at)
		VALUES ('site_cms_config', $1::jsonb, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, string(raw))
	if err != nil {
		return nil, err
	}
	return &clean, nil
}

func (ps *PostgresStore) ResetSiteCMS(section string) (*model.SiteCMSConfig, error) {
	cur, err := ps.GetSiteCMS()
	if err != nil || cur == nil {
		d := DefaultSiteCMSConfig()
		cur = &d
	}
	def := DefaultSiteCMSConfig()
	next := *cur
	switch strings.ToLower(strings.TrimSpace(section)) {
	case "brand":
		next.Brand = def.Brand
	case "navbar":
		next.Navbar = def.Navbar
	case "landing":
		next.Landing = def.Landing
	case "auth":
		next.Auth = def.Auth
	case "footer":
		next.Footer = def.Footer
	case "infopages", "info_pages", "info":
		next.InfoPages = def.InfoPages
	default:
		next = def
	}
	return ps.UpdateSiteCMS(next)
}

func (ps *PostgresStore) ListArticleComments(slug string) ([]model.ArticleComment, error) {
	rows, err := ps.db.Query(`
		SELECT id, article_id, slug, parent_id, user_id, user_name, user_avatar, user_role, content, created_at
		FROM article_comments
		WHERE slug = $1
		ORDER BY created_at ASC
	`, strings.TrimSpace(slug))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.ArticleComment, 0)
	for rows.Next() {
		var c model.ArticleComment
		if err := rows.Scan(
			&c.ID, &c.ArticleID, &c.Slug, &c.ParentID,
			&c.UserID, &c.UserName, &c.UserAvatar, &c.UserRole,
			&c.Content, &c.CreatedAt,
		); err != nil {
			continue
		}
		out = append(out, c)
	}
	return out, nil
}

func (ps *PostgresStore) CreateArticleComment(comment model.ArticleComment) (*model.ArticleComment, error) {
	content := strings.TrimSpace(comment.Content)
	if content == "" {
		return nil, errors.New("komentar tidak boleh kosong")
	}

	parentID := strings.TrimSpace(comment.ParentID)
	if parentID != "" {
		var grandParentID string
		err := ps.db.QueryRow(
			`SELECT parent_id FROM article_comments WHERE id = $1 AND slug = $2`,
			parentID, comment.Slug,
		).Scan(&grandParentID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, errors.New("komentar induk tidak ditemukan")
			}
			return nil, err
		}
		if grandParentID != "" {
			parentID = grandParentID
		}
	}

	now := time.Now().UTC()
	created := model.ArticleComment{
		ID:         fmt.Sprintf("cmt-%d", now.UnixNano()),
		ArticleID:  comment.ArticleID,
		Slug:       comment.Slug,
		ParentID:   parentID,
		UserID:     comment.UserID,
		UserName:   comment.UserName,
		UserAvatar: comment.UserAvatar,
		UserRole:   comment.UserRole,
		Content:    content,
		CreatedAt:  now,
	}
	_, err := ps.db.Exec(`
		INSERT INTO article_comments (id, article_id, slug, parent_id, user_id, user_name, user_avatar, user_role, content, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
	`, created.ID, created.ArticleID, created.Slug, created.ParentID,
		created.UserID, created.UserName, created.UserAvatar, created.UserRole,
		created.Content, created.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &created, nil
}

func (ps *PostgresStore) DeleteArticleComment(id, requesterID string, isAdmin bool) error {
	var ownerID string
	err := ps.db.QueryRow(`SELECT user_id FROM article_comments WHERE id = $1`, id).Scan(&ownerID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("komentar tidak ditemukan")
		}
		return err
	}
	if !isAdmin && ownerID != requesterID {
		return errors.New("anda tidak berhak menghapus komentar ini")
	}
	_, err = ps.db.Exec(`DELETE FROM article_comments WHERE id = $1 OR parent_id = $1`, id)
	return err
}

func (ps *PostgresStore) CreateNotification(n model.Notification) error {
	if n.IsSuppressed() || strings.TrimSpace(n.UserID) == "" || strings.TrimSpace(n.Title) == "" {
		return nil
	}
	now := time.Now().UTC()
	id := fmt.Sprintf("ntf-%d", now.UnixNano())
	_, err := ps.db.Exec(`
		INSERT INTO notifications (id, user_id, type, title, message, link, is_read, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)
	`, id, strings.TrimSpace(n.UserID), strings.TrimSpace(n.Type),
		strings.TrimSpace(n.Title), strings.TrimSpace(n.Message), strings.TrimSpace(n.Link), now)
	return err
}

func (ps *PostgresStore) ListUserNotifications(userID string, limit int) ([]model.Notification, int, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	var unread int
	_ = ps.db.QueryRow(`SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND is_read = FALSE`, userID).Scan(&unread)

	rows, err := ps.db.Query(`
		SELECT id, user_id, type, title, message, link, is_read, created_at
		FROM notifications
		WHERE user_id = $1
		ORDER BY created_at DESC
		LIMIT $2
	`, userID, limit)
	if err != nil {
		return nil, unread, err
	}
	defer rows.Close()

	out := make([]model.Notification, 0)
	for rows.Next() {
		var n model.Notification
		if err := rows.Scan(&n.ID, &n.UserID, &n.Type, &n.Title, &n.Message, &n.Link, &n.IsRead, &n.CreatedAt); err != nil {
			continue
		}
		out = append(out, n)
	}
	return out, unread, nil
}

func (ps *PostgresStore) MarkNotificationRead(userID, notifID string) error {
	res, err := ps.db.Exec(`
		UPDATE notifications SET is_read = TRUE
		WHERE id = $1 AND user_id = $2
	`, notifID, userID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return errors.New("notifikasi tidak ditemukan")
	}
	return nil
}

func (ps *PostgresStore) MarkAllNotificationsRead(userID string) error {
	_, err := ps.db.Exec(`
		UPDATE notifications SET is_read = TRUE
		WHERE user_id = $1 AND is_read = FALSE
	`, userID)
	return err
}

func (ps *PostgresStore) RecordTrafficHit(metric string, delta int64) error {
	if delta <= 0 {
		return nil
	}
	col := ""
	switch metric {
	case "views":
		col = "views"
	case "adImpressions":
		col = "ad_impressions"
	case "adClicks":
		col = "ad_clicks"
	default:
		return nil
	}
	key := trafficDateKey(time.Now())
	query := fmt.Sprintf(`
		INSERT INTO traffic_daily (date, %s)
		VALUES ($1, $2)
		ON CONFLICT (date) DO UPDATE SET %s = traffic_daily.%s + EXCLUDED.%s
	`, col, col, col, col)
	_, err := ps.db.Exec(query, key, delta)
	return err
}

func (ps *PostgresStore) GetTrafficAnalytics(days int) (*model.TrafficAnalyticsSummary, error) {
	d := normalizeTrafficDays(days)
	var totalViewsAll int64
	_ = ps.db.QueryRow(`SELECT COALESCE(SUM(views), 0) FROM articles WHERE status = 'published' OR status = ''`).Scan(&totalViewsAll)

	byDate := make(map[string]model.TrafficDayPoint)
	rows, err := ps.db.Query(`
		SELECT date, views, ad_impressions, ad_clicks
		FROM traffic_daily
		WHERE date >= TO_CHAR((NOW() AT TIME ZONE 'Asia/Jakarta') - ($1::int * INTERVAL '1 day'), 'YYYY-MM-DD')
	`, d*2+2)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var pt model.TrafficDayPoint
			if err := rows.Scan(&pt.Date, &pt.Views, &pt.AdImpressions, &pt.AdClicks); err == nil {
				byDate[pt.Date] = pt
			}
		}
	}

	// Merge historical ad_events counts for dates prior to traffic_daily table creation
	evRows, evErr := ps.db.Query(`
		SELECT
			TO_CHAR(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS d,
			COUNT(*) FILTER (WHERE event_type = 'impression') AS imps,
			COUNT(*) FILTER (WHERE event_type = 'click') AS clks
		FROM ad_events
		WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day')
		GROUP BY d
	`, d*2+2)
	if evErr == nil {
		defer evRows.Close()
		for evRows.Next() {
			var dKey string
			var imps, clks int64
			if err := evRows.Scan(&dKey, &imps, &clks); err == nil {
				pt := byDate[dKey]
				pt.Date = dKey
				if imps > pt.AdImpressions {
					pt.AdImpressions = imps
				}
				if clks > pt.AdClicks {
					pt.AdClicks = clks
				}
				byDate[dKey] = pt
			}
		}
	}

	return buildTrafficAnalyticsFromMap(d, totalViewsAll, byDate), nil
}
