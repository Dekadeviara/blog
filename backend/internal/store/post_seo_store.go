package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"blog-backend/internal/model"
)

type postSEOSidecarData struct {
	Tags       []model.Tag          `json:"tags"`
	Media      []model.MediaAsset   `json:"media"`
	Revisions  []model.PostRevision `json:"revisions"`
	Redirects  []model.SlugRedirect `json:"redirects"`
	Previews   []model.PreviewToken `json:"previews"`
}

func (fs *FileStore) postSEOFilePath() string {
	return filepath.Join(filepath.Dir(fs.filePath), "post_seo_meta.json")
}

func (fs *FileStore) loadPostSEOData() (postSEOSidecarData, error) {
	raw, err := os.ReadFile(fs.postSEOFilePath())
	if err != nil {
		if os.IsNotExist(err) {
			return postSEOSidecarData{}, nil
		}
		return postSEOSidecarData{}, err
	}
	var d postSEOSidecarData
	if err := json.Unmarshal(raw, &d); err != nil {
		return postSEOSidecarData{}, nil
	}
	return d, nil
}

func (fs *FileStore) savePostSEOData(d postSEOSidecarData) error {
	p := fs.postSEOFilePath()
	_ = os.MkdirAll(filepath.Dir(p), 0o755)
	b, err := json.MarshalIndent(d, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(p, b, 0o644)
}

func (fs *FileStore) GetArticleByID(id string) (*model.Article, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	for i := range fs.articles {
		if fs.articles[i].ID == id {
			cp := fs.articles[i]
			return &cp, nil
		}
	}
	return nil, errors.New("artikel tidak ditemukan")
}

func (fs *FileStore) PublishDueScheduledArticles() (int, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	now := time.Now().UTC()
	count := 0
	for i := range fs.articles {
		if fs.articles[i].Status == "scheduled" && fs.articles[i].ScheduledAt != nil && !now.Before(*fs.articles[i].ScheduledAt) {
			fs.articles[i].Status = "published"
			fs.articles[i].PublishedAt = *fs.articles[i].ScheduledAt
			fs.articles[i].UpdatedAt = &now
			count++
		}
	}
	if count > 0 {
		_ = fs.persist()
	}
	return count, nil
}

func (fs *FileStore) UpdateCategoryWithParent(id, name, description, parentID string) (*model.Category, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	cleanName := strings.TrimSpace(name)
	if cleanName == "" {
		return nil, errors.New("nama kategori wajib diisi")
	}
	for i := range fs.categories {
		if fs.categories[i].ID == id {
			oldName := fs.categories[i].Name
			fs.categories[i].Name = cleanName
			fs.categories[i].Slug = slugifyCategory(cleanName)
			fs.categories[i].Description = strings.TrimSpace(description)
			fs.categories[i].ParentID = strings.TrimSpace(parentID)
			if oldName != cleanName {
				for a := range fs.articles {
					if strings.EqualFold(fs.articles[a].Category, oldName) {
						fs.articles[a].Category = cleanName
					}
				}
				_ = fs.persist()
			}
			_ = fs.persistCategories()
			out := fs.categories[i]
			return &out, nil
		}
	}
	return nil, errors.New("kategori tidak ditemukan")
}

func (fs *FileStore) DeleteCategoryWithReplacement(id, replacementID string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	var targetName, replacementName string
	targetIdx := -1
	for i, c := range fs.categories {
		if c.ID == id {
			targetIdx = i
			targetName = c.Name
		}
		if replacementID != "" && c.ID == replacementID {
			replacementName = c.Name
		}
	}
	if targetIdx < 0 {
		return errors.New("kategori tidak ditemukan")
	}
	if replacementName != "" && replacementID != id {
		for i := range fs.articles {
			if strings.EqualFold(fs.articles[i].Category, targetName) {
				fs.articles[i].Category = replacementName
			}
		}
		_ = fs.persist()
	}
	fs.categories = append(fs.categories[:targetIdx], fs.categories[targetIdx+1:]...)
	return fs.persistCategories()
}

func (fs *FileStore) ListTags() ([]model.Tag, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	counts := make(map[string]int)
	byKey := make(map[string]model.Tag)
	for _, t := range d.Tags {
		byKey[strings.ToLower(t.Name)] = t
	}
	for _, a := range fs.articles {
		if a.Status == "trash" {
			continue
		}
		for _, tg := range a.Tags {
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
	out := make([]model.Tag, 0, len(byKey))
	for k, t := range byKey {
		t.Count = counts[k]
		out = append(out, t)
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out, nil
}

func (fs *FileStore) UpsertTag(name, description string) (*model.Tag, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := strings.TrimSpace(name)
	if clean == "" {
		return nil, errors.New("nama tag wajib diisi")
	}
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	slug := slugifyCategory(clean)
	for i := range d.Tags {
		if strings.EqualFold(d.Tags[i].Slug, slug) || strings.EqualFold(d.Tags[i].Name, clean) {
			d.Tags[i].Name = clean
			d.Tags[i].Description = strings.TrimSpace(description)
			_ = fs.savePostSEOData(d)
			out := d.Tags[i]
			return &out, nil
		}
	}
	t := model.Tag{
		ID:          randomAdStoreID("tag"),
		Name:        clean,
		Slug:        slug,
		Description: strings.TrimSpace(description),
	}
	d.Tags = append(d.Tags, t)
	if err := fs.savePostSEOData(d); err != nil {
		return nil, err
	}
	return &t, nil
}

func (fs *FileStore) DeleteTag(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return err
	}
	var removedName string
	kept := make([]model.Tag, 0, len(d.Tags))
	for _, t := range d.Tags {
		if t.ID == id || strings.EqualFold(t.Slug, id) {
			removedName = t.Name
			continue
		}
		kept = append(kept, t)
	}
	d.Tags = kept
	_ = fs.savePostSEOData(d)

	if removedName != "" {
		changed := false
		for i := range fs.articles {
			nextTags := make([]string, 0, len(fs.articles[i].Tags))
			for _, tg := range fs.articles[i].Tags {
				if strings.EqualFold(strings.TrimSpace(tg), removedName) {
					changed = true
					continue
				}
				nextTags = append(nextTags, tg)
			}
			fs.articles[i].Tags = nextTags
		}
		if changed {
			_ = fs.persist()
		}
	}
	return nil
}

func (fs *FileStore) ListMediaAssets() ([]model.MediaAsset, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	out := make([]model.MediaAsset, len(d.Media))
	copy(out, d.Media)
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out, nil
}

func (fs *FileStore) CreateMediaAsset(m model.MediaAsset) (*model.MediaAsset, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	if m.ID == "" {
		m.ID = randomAdStoreID("med")
	}
	if m.CreatedAt.IsZero() {
		m.CreatedAt = time.Now().UTC()
	}
	d.Media = append([]model.MediaAsset{m}, d.Media...)
	if err := fs.savePostSEOData(d); err != nil {
		return nil, err
	}
	return &m, nil
}

func (fs *FileStore) UpdateMediaAsset(id, title, altText, caption string) (*model.MediaAsset, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	for i := range d.Media {
		if d.Media[i].ID == id {
			d.Media[i].Title = strings.TrimSpace(title)
			d.Media[i].AltText = strings.TrimSpace(altText)
			d.Media[i].Caption = strings.TrimSpace(caption)
			_ = fs.savePostSEOData(d)
			out := d.Media[i]
			return &out, nil
		}
	}
	return nil, errors.New("aset media tidak ditemukan")
}

func (fs *FileStore) ListPostRevisions(articleID string) ([]model.PostRevision, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	out := make([]model.PostRevision, 0)
	for _, r := range d.Revisions {
		if r.ArticleID == articleID {
			out = append(out, r)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Version > out[j].Version })
	return out, nil
}

func (fs *FileStore) SavePostRevision(rev model.PostRevision) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return err
	}
	if rev.ID == "" {
		rev.ID = randomAdStoreID("rev")
	}
	if rev.CreatedAt.IsZero() {
		rev.CreatedAt = time.Now().UTC()
	}
	d.Revisions = append([]model.PostRevision{rev}, d.Revisions...)
	return fs.savePostSEOData(d)
}

func (fs *FileStore) RecordSlugRedirect(r model.SlugRedirect) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return err
	}
	cleanOld := strings.Trim(strings.ToLower(strings.TrimSpace(r.OldSlug)), "/")
	if cleanOld == "" {
		return nil
	}
	r.OldSlug = cleanOld
	if r.CreatedAt.IsZero() {
		r.CreatedAt = time.Now().UTC()
	}
	for i := range d.Redirects {
		if d.Redirects[i].OldSlug == cleanOld {
			d.Redirects[i] = r
			return fs.savePostSEOData(d)
		}
	}
	d.Redirects = append([]model.SlugRedirect{r}, d.Redirects...)
	return fs.savePostSEOData(d)
}

func (fs *FileStore) ResolveSlugRedirect(oldSlug string) (*model.SlugRedirect, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	clean := strings.Trim(strings.ToLower(strings.TrimSpace(oldSlug)), "/")
	for _, r := range d.Redirects {
		if r.OldSlug == clean {
			cp := r
			return &cp, nil
		}
	}
	return nil, errors.New("redirect tidak ditemukan")
}

func (fs *FileStore) ListSlugRedirects() ([]model.SlugRedirect, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	return d.Redirects, nil
}

func (fs *FileStore) CreatePreviewToken(pt model.PreviewToken) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	kept := make([]model.PreviewToken, 0, len(d.Previews)+1)
	for _, p := range d.Previews {
		if p.ExpiresAt.After(now) {
			kept = append(kept, p)
		}
	}
	kept = append(kept, pt)
	d.Previews = kept
	return fs.savePostSEOData(d)
}

func (fs *FileStore) GetPreviewToken(token string) (*model.PreviewToken, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	d, err := fs.loadPostSEOData()
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	for _, p := range d.Previews {
		if p.Token == token && p.ExpiresAt.After(now) {
			cp := p
			return &cp, nil
		}
	}
	return nil, errors.New("token pratinjau tidak valid atau kedaluwarsa")
}
