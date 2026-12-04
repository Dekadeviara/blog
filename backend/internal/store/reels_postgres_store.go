package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func (ps *PostgresStore) ListReels(statusFilter, authorID, category string) ([]model.Reel, error) {
	q := `
		SELECT
			r.id, r.title, r.caption, r.video_url, r.thumbnail_url, r.category, r.article_slug,
			r.author_id, r.author_name, r.author_username, r.author_avatar,
			r.status, r.review_note, r.views,
			COALESCE((SELECT COUNT(*) FROM reel_likes rl WHERE rl.reel_id = r.id), 0),
			COALESCE((SELECT COUNT(*) FROM reel_comments rc WHERE rc.reel_id = r.id), 0),
			r.created_at
		FROM reels r
		WHERE 1=1
	`
	var args []interface{}
	idx := 1

	sf := strings.ToLower(strings.TrimSpace(statusFilter))
	if sf != "" && sf != "all" {
		q += fmt.Sprintf(" AND LOWER(r.status) = $%d", idx)
		args = append(args, sf)
		idx++
	}
	if af := strings.TrimSpace(authorID); af != "" {
		q += fmt.Sprintf(" AND r.author_id = $%d", idx)
		args = append(args, af)
		idx++
	}
	cf := strings.TrimSpace(category)
	if cf != "" && strings.ToLower(cf) != "all" && strings.ToLower(cf) != "semua" {
		q += fmt.Sprintf(" AND LOWER(r.category) = LOWER($%d)", idx)
		args = append(args, cf)
		idx++
	}

	q += " ORDER BY r.created_at DESC"

	rows, err := ps.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []model.Reel
	for rows.Next() {
		var r model.Reel
		if err := rows.Scan(
			&r.ID, &r.Title, &r.Caption, &r.VideoURL, &r.ThumbnailURL, &r.Category, &r.ArticleSlug,
			&r.AuthorID, &r.AuthorName, &r.AuthorUsername, &r.AuthorAvatar,
			&r.Status, &r.ReviewNote, &r.Views, &r.Likes, &r.CommentsCount, &r.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, nil
}

func (ps *PostgresStore) GetReelByID(id string) (*model.Reel, error) {
	q := `
		SELECT
			r.id, r.title, r.caption, r.video_url, r.thumbnail_url, r.category, r.article_slug,
			r.author_id, r.author_name, r.author_username, r.author_avatar,
			r.status, r.review_note, r.views,
			COALESCE((SELECT COUNT(*) FROM reel_likes rl WHERE rl.reel_id = r.id), 0),
			COALESCE((SELECT COUNT(*) FROM reel_comments rc WHERE rc.reel_id = r.id), 0),
			r.created_at
		FROM reels r
		WHERE r.id = $1
		LIMIT 1
	`
	var r model.Reel
	err := ps.db.QueryRow(q, id).Scan(
		&r.ID, &r.Title, &r.Caption, &r.VideoURL, &r.ThumbnailURL, &r.Category, &r.ArticleSlug,
		&r.AuthorID, &r.AuthorName, &r.AuthorUsername, &r.AuthorAvatar,
		&r.Status, &r.ReviewNote, &r.Views, &r.Likes, &r.CommentsCount, &r.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("reels tidak ditemukan")
		}
		return nil, err
	}
	return &r, nil
}

func (ps *PostgresStore) CreateReel(r model.Reel) (*model.Reel, error) {
	if r.ID == "" {
		r.ID = fmt.Sprintf("reel-%d", time.Now().UnixNano())
	}
	if r.CreatedAt.IsZero() {
		r.CreatedAt = time.Now().UTC()
	}
	if r.Status == "" {
		r.Status = "published"
	}
	_, err := ps.db.Exec(`
		INSERT INTO reels (
			id, title, caption, video_url, thumbnail_url, category, article_slug,
			author_id, author_name, author_username, author_avatar, status, review_note, views, created_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
	`, r.ID, r.Title, r.Caption, r.VideoURL, r.ThumbnailURL, r.Category, r.ArticleSlug,
		r.AuthorID, r.AuthorName, r.AuthorUsername, r.AuthorAvatar, r.Status, r.ReviewNote, r.Views, r.CreatedAt)
	if err != nil {
		return nil, err
	}
	return ps.GetReelByID(r.ID)
}

func (ps *PostgresStore) seedReelsIfEmpty() error {
	var migrated int
	if err := ps.db.QueryRow(`SELECT 1 FROM schema_migrations WHERE name = 'seed_admin_dummy_reel_v1' LIMIT 1`).Scan(&migrated); err == nil && migrated == 1 {
		return nil
	}

	var count int
	if err := ps.db.QueryRow(`SELECT COUNT(*) FROM reels`).Scan(&count); err != nil {
		return err
	}
	if count == 0 {
		reel := seedDummyAdminReel()
		var uid, uname, uusername, uavatar string
		err := ps.db.QueryRow(`
			SELECT id, name, COALESCE(username, ''), COALESCE(avatar, '')
			FROM users
			WHERE role IN ('super_admin', 'admin')
			ORDER BY CASE WHEN role = 'super_admin' THEN 0 ELSE 1 END, created_at ASC
			LIMIT 1
		`).Scan(&uid, &uname, &uusername, &uavatar)
		if err == nil && uid != "" {
			reel.AuthorID = uid
			reel.AuthorName = uname
			reel.AuthorUsername = uusername
			reel.AuthorAvatar = uavatar
		}
		if _, err := ps.CreateReel(reel); err != nil {
			return err
		}
	}

	_, _ = ps.db.Exec(`INSERT INTO schema_migrations (name) VALUES ('seed_admin_dummy_reel_v1') ON CONFLICT (name) DO NOTHING`)
	return nil
}

func (ps *PostgresStore) UpdateReelStatus(id, status, reviewNote string) (*model.Reel, error) {
	res, err := ps.db.Exec(`
		UPDATE reels SET status = $2, review_note = $3 WHERE id = $1
	`, id, status, strings.TrimSpace(reviewNote))
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, errors.New("reels tidak ditemukan")
	}
	return ps.GetReelByID(id)
}

func (ps *PostgresStore) DeleteReel(id string) error {
	_, _ = ps.db.Exec(`DELETE FROM reel_likes WHERE reel_id = $1`, id)
	_, _ = ps.db.Exec(`DELETE FROM reel_comments WHERE reel_id = $1`, id)
	res, err := ps.db.Exec(`DELETE FROM reels WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return errors.New("reels tidak ditemukan")
	}
	return nil
}

func (ps *PostgresStore) IncrementReelViews(id string) error {
	_, err := ps.db.Exec(`UPDATE reels SET views = views + 1 WHERE id = $1`, id)
	return err
}

func (ps *PostgresStore) ToggleReelLike(reelID, userID string) (int, bool, error) {
	if _, err := ps.GetReelByID(reelID); err != nil {
		return 0, false, err
	}
	var exists int
	err := ps.db.QueryRow(`SELECT 1 FROM reel_likes WHERE reel_id = $1 AND user_id = $2`, reelID, userID).Scan(&exists)
	liked := false
	if err == nil {
		_, _ = ps.db.Exec(`DELETE FROM reel_likes WHERE reel_id = $1 AND user_id = $2`, reelID, userID)
	} else {
		_, _ = ps.db.Exec(`INSERT INTO reel_likes (reel_id, user_id, created_at) VALUES ($1, $2, NOW()) ON CONFLICT DO NOTHING`, reelID, userID)
		liked = true
	}
	var count int
	_ = ps.db.QueryRow(`SELECT COUNT(*) FROM reel_likes WHERE reel_id = $1`, reelID).Scan(&count)
	return count, liked, nil
}

func (ps *PostgresStore) GetLikedReelIDs(userID string) (map[string]bool, error) {
	out := make(map[string]bool)
	if strings.TrimSpace(userID) == "" {
		return out, nil
	}
	rows, err := ps.db.Query(`SELECT reel_id FROM reel_likes WHERE user_id = $1`, userID)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var rid string
		if err := rows.Scan(&rid); err == nil {
			out[rid] = true
		}
	}
	return out, nil
}

func (ps *PostgresStore) ListReelComments(reelID string) ([]model.ReelComment, error) {
	rows, err := ps.db.Query(`
		SELECT id, reel_id, user_id, user_name, user_avatar, content, created_at
		FROM reel_comments
		WHERE reel_id = $1
		ORDER BY created_at ASC
	`, reelID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []model.ReelComment
	for rows.Next() {
		var c model.ReelComment
		if err := rows.Scan(&c.ID, &c.ReelID, &c.UserID, &c.UserName, &c.UserAvatar, &c.Content, &c.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, nil
}

func (ps *PostgresStore) CreateReelComment(c model.ReelComment) (*model.ReelComment, error) {
	if _, err := ps.GetReelByID(c.ReelID); err != nil {
		return nil, err
	}
	if c.ID == "" {
		c.ID = fmt.Sprintf("rcmt-%d", time.Now().UnixNano())
	}
	if c.CreatedAt.IsZero() {
		c.CreatedAt = time.Now().UTC()
	}
	_, err := ps.db.Exec(`
		INSERT INTO reel_comments (id, reel_id, user_id, user_name, user_avatar, content, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
	`, c.ID, c.ReelID, c.UserID, c.UserName, c.UserAvatar, c.Content, c.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (ps *PostgresStore) DeleteReelComment(reelID, commentID, requesterID string, isAdmin bool) error {
	var ownerID string
	err := ps.db.QueryRow(`SELECT user_id FROM reel_comments WHERE id = $1 AND reel_id = $2`, commentID, reelID).Scan(&ownerID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("komentar tidak ditemukan")
		}
		return err
	}
	if !isAdmin && ownerID != requesterID {
		return errors.New("tidak memiliki izin menghapus komentar ini")
	}
	_, err = ps.db.Exec(`DELETE FROM reel_comments WHERE id = $1 AND reel_id = $2`, commentID, reelID)
	return err
}
