package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func (ps *PostgresStore) GetArticleByID(id string) (*model.Article, error) {
	row := ps.db.QueryRow(`SELECT `+articleSelectCols+` FROM articles WHERE id = $1 OR slug = $1 LIMIT 1`, id)
	a, err := scanArticle(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("artikel tidak ditemukan")
		}
		return nil, err
	}
	return a, nil
}

func (ps *PostgresStore) PublishDueScheduledArticles() (int, error) {
	now := time.Now().UTC()
	res, err := ps.db.Exec(`
		UPDATE articles
		SET status = 'published', published_at = scheduled_at, updated_at = $1
		WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= $1
	`, now)
	if err != nil {
		return 0, err
	}
	n, _ := res.RowsAffected()
	return int(n), nil
}

func (ps *PostgresStore) UpdateCategoryWithParent(id, name, description, parentID string) (*model.Category, error) {
	cleanName := strings.TrimSpace(name)
	if cleanName == "" {
		return nil, errors.New("nama kategori wajib diisi")
	}
	slug := slugifyCategory(cleanName)
	var oldName string
	_ = ps.db.QueryRow(`SELECT name FROM categories WHERE id = $1`, id).Scan(&oldName)

	var c model.Category
	err := ps.db.QueryRow(`
		UPDATE categories
		SET name = $2, slug = $3, description = $4, parent_id = $5
		WHERE id = $1
		RETURNING id, name, slug, description, COALESCE(parent_id, '')
	`, id, cleanName, slug, strings.TrimSpace(description), strings.TrimSpace(parentID)).Scan(&c.ID, &c.Name, &c.Slug, &c.Description, &c.ParentID)
	if err != nil {
		return nil, errors.New("kategori tidak ditemukan")
	}
	if oldName != "" && oldName != cleanName {
		_, _ = ps.db.Exec(`UPDATE articles SET category = $2 WHERE LOWER(category) = LOWER($1)`, oldName, cleanName)
	}
	return &c, nil
}

func (ps *PostgresStore) DeleteCategoryWithReplacement(id, replacementID string) error {
	var targetName, replacementName string
	if err := ps.db.QueryRow(`SELECT name FROM categories WHERE id = $1`, id).Scan(&targetName); err != nil {
		return errors.New("kategori tidak ditemukan")
	}
	if replacementID != "" && replacementID != id {
		_ = ps.db.QueryRow(`SELECT name FROM categories WHERE id = $1`, replacementID).Scan(&replacementName)
		if replacementName != "" {
			_, _ = ps.db.Exec(`UPDATE articles SET category = $2 WHERE LOWER(category) = LOWER($1)`, targetName, replacementName)
		}
	}
	_, err := ps.db.Exec(`DELETE FROM categories WHERE id = $1`, id)
	return err
}

func (ps *PostgresStore) ListTags() ([]model.Tag, error) {
	byKey := make(map[string]model.Tag)
	rows, err := ps.db.Query(`SELECT id, name, slug, description FROM tags ORDER BY name ASC`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var t model.Tag
			if rows.Scan(&t.ID, &t.Name, &t.Slug, &t.Description) == nil {
				byKey[strings.ToLower(t.Name)] = t
			}
		}
	}
	aRows, err := ps.db.Query(`SELECT tags FROM articles WHERE status <> 'trash'`)
	counts := make(map[string]int)
	if err == nil {
		defer aRows.Close()
		for aRows.Next() {
			var raw []byte
			if aRows.Scan(&raw) == nil {
				var arr []string
				_ = json.Unmarshal(raw, &arr)
				for _, tg := range arr {
					clean := strings.TrimSpace(tg)
					if clean == "" {
						continue
					}
					k := strings.ToLower(clean)
					counts[k]++
					if _, ok := byKey[k]; !ok {
						byKey[k] = model.Tag{
							ID:   "tag-" + slugifyCategory(clean),
							Name: clean,
							Slug: slugifyCategory(clean),
						}
					}
				}
			}
		}
	}
	out := make([]model.Tag, 0, len(byKey))
	for k, t := range byKey {
		t.Count = counts[k]
		out = append(out, t)
	}
	return out, nil
}

func (ps *PostgresStore) UpsertTag(name, description string) (*model.Tag, error) {
	clean := strings.TrimSpace(name)
	if clean == "" {
		return nil, errors.New("nama tag wajib diisi")
	}
	slug := slugifyCategory(clean)
	id := randomAdStoreID("tag")
	var t model.Tag
	err := ps.db.QueryRow(`
		INSERT INTO tags (id, name, slug, description)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
		RETURNING id, name, slug, description
	`, id, clean, slug, strings.TrimSpace(description)).Scan(&t.ID, &t.Name, &t.Slug, &t.Description)
	if err != nil {
		return nil, err
	}
	return &t, nil
}

func (ps *PostgresStore) DeleteTag(id string) error {
	var name string
	_ = ps.db.QueryRow(`SELECT name FROM tags WHERE id = $1 OR slug = $1`, id).Scan(&name)
	_, _ = ps.db.Exec(`DELETE FROM tags WHERE id = $1 OR slug = $1`, id)
	if name != "" {
		rows, err := ps.db.Query(`SELECT id, tags FROM articles`)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var artID string
				var raw []byte
				if rows.Scan(&artID, &raw) == nil {
					var arr []string
					_ = json.Unmarshal(raw, &arr)
					next := make([]string, 0, len(arr))
					changed := false
					for _, tg := range arr {
						if strings.EqualFold(strings.TrimSpace(tg), name) {
							changed = true
							continue
						}
						next = append(next, tg)
					}
					if changed {
						b, _ := json.Marshal(next)
						_, _ = ps.db.Exec(`UPDATE articles SET tags = $2::jsonb WHERE id = $1`, artID, string(b))
					}
				}
			}
		}
	}
	return nil
}

func (ps *PostgresStore) ListMediaAssets() ([]model.MediaAsset, error) {
	rows, err := ps.db.Query(`SELECT id, url, title, alt_text, caption, content_type, width, height, size_bytes, uploaded_by, created_at FROM media_assets ORDER BY created_at DESC LIMIT 200`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.MediaAsset, 0)
	for rows.Next() {
		var m model.MediaAsset
		if rows.Scan(&m.ID, &m.URL, &m.Title, &m.AltText, &m.Caption, &m.ContentType, &m.Width, &m.Height, &m.SizeBytes, &m.UploadedBy, &m.CreatedAt) == nil {
			out = append(out, m)
		}
	}
	return out, nil
}

func (ps *PostgresStore) CreateMediaAsset(m model.MediaAsset) (*model.MediaAsset, error) {
	if m.ID == "" {
		m.ID = randomAdStoreID("med")
	}
	if m.CreatedAt.IsZero() {
		m.CreatedAt = time.Now().UTC()
	}
	_, err := ps.db.Exec(`
		INSERT INTO media_assets (id, url, title, alt_text, caption, content_type, width, height, size_bytes, uploaded_by, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
	`, m.ID, m.URL, m.Title, m.AltText, m.Caption, m.ContentType, m.Width, m.Height, m.SizeBytes, m.UploadedBy, m.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (ps *PostgresStore) UpdateMediaAsset(id, title, altText, caption string) (*model.MediaAsset, error) {
	var m model.MediaAsset
	err := ps.db.QueryRow(`
		UPDATE media_assets SET title = $2, alt_text = $3, caption = $4
		WHERE id = $1
		RETURNING id, url, title, alt_text, caption, content_type, width, height, size_bytes, uploaded_by, created_at
	`, id, strings.TrimSpace(title), strings.TrimSpace(altText), strings.TrimSpace(caption)).Scan(
		&m.ID, &m.URL, &m.Title, &m.AltText, &m.Caption, &m.ContentType, &m.Width, &m.Height, &m.SizeBytes, &m.UploadedBy, &m.CreatedAt,
	)
	if err != nil {
		return nil, errors.New("aset media tidak ditemukan")
	}
	return &m, nil
}

func (ps *PostgresStore) ListPostRevisions(articleID string) ([]model.PostRevision, error) {
	rows, err := ps.db.Query(`
		SELECT id, article_id, version, title, slug, summary, content, category, tags, seo, edited_by, edited_by_name, note, created_at
		FROM post_revisions WHERE article_id = $1 ORDER BY version DESC LIMIT 50
	`, articleID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.PostRevision, 0)
	for rows.Next() {
		var r model.PostRevision
		var tagsRaw, seoRaw []byte
		if rows.Scan(&r.ID, &r.ArticleID, &r.Version, &r.Title, &r.Slug, &r.Summary, &r.Content, &r.Category, &tagsRaw, &seoRaw, &r.EditedBy, &r.EditedByName, &r.Note, &r.CreatedAt) == nil {
			_ = json.Unmarshal(tagsRaw, &r.Tags)
			_ = json.Unmarshal(seoRaw, &r.SEO)
			out = append(out, r)
		}
	}
	return out, nil
}

func (ps *PostgresStore) SavePostRevision(rev model.PostRevision) error {
	if rev.ID == "" {
		rev.ID = randomAdStoreID("rev")
	}
	if rev.CreatedAt.IsZero() {
		rev.CreatedAt = time.Now().UTC()
	}
	tagsB, _ := json.Marshal(rev.Tags)
	seoB, _ := json.Marshal(rev.SEO)
	_, err := ps.db.Exec(`
		INSERT INTO post_revisions (id, article_id, version, title, slug, summary, content, category, tags, seo, edited_by, edited_by_name, note, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,$14)
	`, rev.ID, rev.ArticleID, rev.Version, rev.Title, rev.Slug, rev.Summary, rev.Content, rev.Category, string(tagsB), string(seoB), rev.EditedBy, rev.EditedByName, rev.Note, rev.CreatedAt)
	return err
}

func (ps *PostgresStore) RecordSlugRedirect(r model.SlugRedirect) error {
	cleanOld := strings.Trim(strings.ToLower(strings.TrimSpace(r.OldSlug)), "/")
	if cleanOld == "" {
		return nil
	}
	_, err := ps.db.Exec(`
		INSERT INTO slug_redirects (old_slug, new_slug, article_id, target_url, created_at)
		VALUES ($1, $2, $3, $4, NOW())
		ON CONFLICT (old_slug) DO UPDATE SET new_slug = EXCLUDED.new_slug, article_id = EXCLUDED.article_id, target_url = EXCLUDED.target_url, created_at = NOW()
	`, cleanOld, strings.Trim(strings.ToLower(strings.TrimSpace(r.NewSlug)), "/"), r.ArticleID, r.TargetURL)
	return err
}

func (ps *PostgresStore) ResolveSlugRedirect(oldSlug string) (*model.SlugRedirect, error) {
	clean := strings.Trim(strings.ToLower(strings.TrimSpace(oldSlug)), "/")
	var r model.SlugRedirect
	err := ps.db.QueryRow(`SELECT old_slug, new_slug, article_id, target_url, created_at FROM slug_redirects WHERE old_slug = $1`, clean).Scan(
		&r.OldSlug, &r.NewSlug, &r.ArticleID, &r.TargetURL, &r.CreatedAt,
	)
	if err != nil {
		return nil, errors.New("redirect tidak ditemukan")
	}
	return &r, nil
}

func (ps *PostgresStore) ListSlugRedirects() ([]model.SlugRedirect, error) {
	rows, err := ps.db.Query(`SELECT old_slug, new_slug, article_id, target_url, created_at FROM slug_redirects ORDER BY created_at DESC LIMIT 200`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.SlugRedirect, 0)
	for rows.Next() {
		var r model.SlugRedirect
		if rows.Scan(&r.OldSlug, &r.NewSlug, &r.ArticleID, &r.TargetURL, &r.CreatedAt) == nil {
			out = append(out, r)
		}
	}
	return out, nil
}

func (ps *PostgresStore) CreatePreviewToken(pt model.PreviewToken) error {
	_, _ = ps.db.Exec(`DELETE FROM preview_tokens WHERE expires_at < NOW()`)
	_, err := ps.db.Exec(`
		INSERT INTO preview_tokens (token, article_id, expires_at, created_at)
		VALUES ($1, $2, $3, NOW())
	`, pt.Token, pt.ArticleID, pt.ExpiresAt)
	return err
}

func (ps *PostgresStore) GetPreviewToken(token string) (*model.PreviewToken, error) {
	var pt model.PreviewToken
	err := ps.db.QueryRow(`SELECT token, article_id, expires_at, created_at FROM preview_tokens WHERE token = $1 AND expires_at > NOW()`, token).Scan(
		&pt.Token, &pt.ArticleID, &pt.ExpiresAt, &pt.CreatedAt,
	)
	if err != nil {
		return nil, errors.New("token pratinjau tidak valid atau kedaluwarsa")
	}
	return &pt, nil
}
