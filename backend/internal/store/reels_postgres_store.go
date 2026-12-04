package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func marshalReelStringList(items []string) string {
	if len(items) == 0 {
		return "[]"
	}
	b, err := json.Marshal(items)
	if err != nil {
		return "[]"
	}
	return string(b)
}

func unmarshalReelStringList(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	var out []string
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		return nil
	}
	return out
}

func (ps *PostgresStore) ListReels(statusFilter, authorID, category string) ([]model.Reel, error) {
	q := `
		SELECT
			r.id, r.title, r.caption, r.video_url, r.thumbnail_url, r.category,
			COALESCE(r.hashtags::text, '[]'), COALESCE(r.tags::text, '[]'), r.article_slug,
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
		var hashtagsRaw, tagsRaw string
		if err := rows.Scan(
			&r.ID, &r.Title, &r.Caption, &r.VideoURL, &r.ThumbnailURL, &r.Category,
			&hashtagsRaw, &tagsRaw, &r.ArticleSlug,
			&r.AuthorID, &r.AuthorName, &r.AuthorUsername, &r.AuthorAvatar,
			&r.Status, &r.ReviewNote, &r.Views, &r.Likes, &r.CommentsCount, &r.CreatedAt,
		); err != nil {
			return nil, err
		}
		r.Hashtags = unmarshalReelStringList(hashtagsRaw)
		r.Tags = unmarshalReelStringList(tagsRaw)
		out = append(out, r)
	}
	return out, nil
}

func (ps *PostgresStore) GetReelByID(id string) (*model.Reel, error) {
	q := `
		SELECT
			r.id, r.title, r.caption, r.video_url, r.thumbnail_url, r.category,
			COALESCE(r.hashtags::text, '[]'), COALESCE(r.tags::text, '[]'), r.article_slug,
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
	var hashtagsRaw, tagsRaw string
	err := ps.db.QueryRow(q, id).Scan(
		&r.ID, &r.Title, &r.Caption, &r.VideoURL, &r.ThumbnailURL, &r.Category,
		&hashtagsRaw, &tagsRaw, &r.ArticleSlug,
		&r.AuthorID, &r.AuthorName, &r.AuthorUsername, &r.AuthorAvatar,
		&r.Status, &r.ReviewNote, &r.Views, &r.Likes, &r.CommentsCount, &r.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("reels tidak ditemukan")
		}
		return nil, err
	}
	r.Hashtags = unmarshalReelStringList(hashtagsRaw)
	r.Tags = unmarshalReelStringList(tagsRaw)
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
			id, title, caption, video_url, thumbnail_url, category, hashtags, tags, article_slug,
			author_id, author_name, author_username, author_avatar, status, review_note, views, created_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17)
	`, r.ID, r.Title, r.Caption, r.VideoURL, r.ThumbnailURL, r.Category,
		marshalReelStringList(r.Hashtags), marshalReelStringList(r.Tags), r.ArticleSlug,
		r.AuthorID, r.AuthorName, r.AuthorUsername, r.AuthorAvatar, r.Status, r.ReviewNote, r.Views, r.CreatedAt)
	if err != nil {
		return nil, err
	}
	return ps.GetReelByID(r.ID)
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
	_, _ = ps.db.Exec(`DELETE FROM reel_saves WHERE reel_id = $1`, id)
	_, _ = ps.db.Exec(`DELETE FROM reel_comment_likes WHERE comment_id IN (SELECT id FROM reel_comments WHERE reel_id = $1)`, id)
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

func (ps *PostgresStore) ToggleReelSave(reelID, userID string) (bool, error) {
	if _, err := ps.GetReelByID(reelID); err != nil {
		return false, err
	}
	var exists int
	err := ps.db.QueryRow(`SELECT 1 FROM reel_saves WHERE reel_id = $1 AND user_id = $2`, reelID, userID).Scan(&exists)
	saved := false
	if err == nil {
		_, _ = ps.db.Exec(`DELETE FROM reel_saves WHERE reel_id = $1 AND user_id = $2`, reelID, userID)
	} else {
		_, _ = ps.db.Exec(`INSERT INTO reel_saves (reel_id, user_id, created_at) VALUES ($1, $2, NOW()) ON CONFLICT DO NOTHING`, reelID, userID)
		saved = true
	}
	return saved, nil
}

func (ps *PostgresStore) GetSavedReelIDs(userID string) (map[string]bool, error) {
	out := make(map[string]bool)
	if strings.TrimSpace(userID) == "" {
		return out, nil
	}
	rows, err := ps.db.Query(`SELECT reel_id FROM reel_saves WHERE user_id = $1`, userID)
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

func (ps *PostgresStore) ListSavedReels(userID string) ([]model.Reel, error) {
	if strings.TrimSpace(userID) == "" {
		return []model.Reel{}, nil
	}
	q := `
		SELECT
			r.id, r.title, r.caption, r.video_url, r.thumbnail_url, r.category,
			COALESCE(r.hashtags::text, '[]'), COALESCE(r.tags::text, '[]'), r.article_slug,
			r.author_id, r.author_name, r.author_username, r.author_avatar,
			r.status, r.review_note, r.views,
			COALESCE((SELECT COUNT(*) FROM reel_likes rl WHERE rl.reel_id = r.id), 0),
			COALESCE((SELECT COUNT(*) FROM reel_comments rc WHERE rc.reel_id = r.id), 0),
			r.created_at
		FROM reel_saves rs
		JOIN reels r ON r.id = rs.reel_id
		WHERE rs.user_id = $1
		  AND (LOWER(r.status) = 'published' OR r.author_id = $1)
		ORDER BY rs.created_at DESC
	`
	rows, err := ps.db.Query(q, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []model.Reel
	for rows.Next() {
		var r model.Reel
		var hashtagsRaw, tagsRaw string
		if err := rows.Scan(
			&r.ID, &r.Title, &r.Caption, &r.VideoURL, &r.ThumbnailURL, &r.Category,
			&hashtagsRaw, &tagsRaw, &r.ArticleSlug,
			&r.AuthorID, &r.AuthorName, &r.AuthorUsername, &r.AuthorAvatar,
			&r.Status, &r.ReviewNote, &r.Views, &r.Likes, &r.CommentsCount, &r.CreatedAt,
		); err != nil {
			return nil, err
		}
		r.Hashtags = unmarshalReelStringList(hashtagsRaw)
		r.Tags = unmarshalReelStringList(tagsRaw)
		r.SavedByMe = true
		out = append(out, r)
	}
	return out, nil
}

func (ps *PostgresStore) ListReelComments(reelID string) ([]model.ReelComment, error) {
	rows, err := ps.db.Query(`
		SELECT
			rc.id, rc.reel_id, rc.parent_id, rc.user_id, rc.user_name, rc.user_avatar, rc.content,
			COALESCE((SELECT COUNT(*) FROM reel_comment_likes rcl WHERE rcl.comment_id = rc.id), 0),
			rc.created_at
		FROM reel_comments rc
		WHERE rc.reel_id = $1
		ORDER BY rc.created_at ASC
	`, reelID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []model.ReelComment
	for rows.Next() {
		var c model.ReelComment
		if err := rows.Scan(&c.ID, &c.ReelID, &c.ParentID, &c.UserID, &c.UserName, &c.UserAvatar, &c.Content, &c.Likes, &c.CreatedAt); err != nil {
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
		INSERT INTO reel_comments (id, reel_id, parent_id, user_id, user_name, user_avatar, content, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
	`, c.ID, c.ReelID, c.ParentID, c.UserID, c.UserName, c.UserAvatar, c.Content, c.CreatedAt)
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
	_, _ = ps.db.Exec(`DELETE FROM reel_comment_likes WHERE comment_id IN (SELECT id FROM reel_comments WHERE id = $1 OR parent_id = $1)`, commentID)
	_, err = ps.db.Exec(`DELETE FROM reel_comments WHERE reel_id = $2 AND (id = $1 OR parent_id = $1)`, commentID, reelID)
	return err
}

func (ps *PostgresStore) ToggleReelCommentLike(reelID, commentID, userID string) (int, bool, error) {
	var existsComment int
	if err := ps.db.QueryRow(`SELECT 1 FROM reel_comments WHERE id = $1 AND reel_id = $2`, commentID, reelID).Scan(&existsComment); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return 0, false, errors.New("komentar tidak ditemukan")
		}
		return 0, false, err
	}
	var exists int
	err := ps.db.QueryRow(`SELECT 1 FROM reel_comment_likes WHERE comment_id = $1 AND user_id = $2`, commentID, userID).Scan(&exists)
	liked := false
	if err == nil {
		_, _ = ps.db.Exec(`DELETE FROM reel_comment_likes WHERE comment_id = $1 AND user_id = $2`, commentID, userID)
	} else {
		_, _ = ps.db.Exec(`INSERT INTO reel_comment_likes (comment_id, user_id, created_at) VALUES ($1, $2, NOW()) ON CONFLICT DO NOTHING`, commentID, userID)
		liked = true
	}
	var count int
	_ = ps.db.QueryRow(`SELECT COUNT(*) FROM reel_comment_likes WHERE comment_id = $1`, commentID).Scan(&count)
	return count, liked, nil
}

func (ps *PostgresStore) GetLikedReelCommentIDs(reelID, userID string) (map[string]bool, error) {
	out := make(map[string]bool)
	if strings.TrimSpace(userID) == "" {
		return out, nil
	}
	rows, err := ps.db.Query(`
		SELECT rcl.comment_id
		FROM reel_comment_likes rcl
		JOIN reel_comments rc ON rc.id = rcl.comment_id
		WHERE rc.reel_id = $1 AND rcl.user_id = $2
	`, reelID, userID)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var cid string
		if err := rows.Scan(&cid); err == nil {
			out[cid] = true
		}
	}
	return out, nil
}
