package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"blog-backend/internal/model"
	"blog-backend/internal/store"
)

func TestScheduledPublishingAndSitemapAndRedirects(t *testing.T) {
	tmpDir := t.TempDir()
	fs, err := store.NewFileStore(filepath.Join(tmpDir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}
	h := NewAPIHandler(fs)

	past := time.Now().UTC().Add(-5 * time.Minute)
	future := time.Now().UTC().Add(2 * time.Hour)

	dueArticle := model.Article{
		ID:          "art-due",
		Title:       "Artikel Terjadwal Jatuh Tempo",
		Slug:        "artikel-terjadwal-jatuh-tempo",
		Summary:     "Ringkasan artikel terjadwal.",
		Content:     "<h2>Bagian Pertama</h2><p>Isi artikel cukup panjang untuk uji coba.</p>",
		Category:    "Technology",
		Status:      "scheduled",
		ScheduledAt: &past,
		Version:     1,
		PublishedAt: past,
		UpdatedAt:   &past,
		Author:      model.Author{Name: "Redaksi"},
		SEO: &model.PostSEO{
			FocusKeyphrase:  "artikel terjadwal",
			SEOTitle:        "Artikel Terjadwal | ADT",
			MetaDescription: "Deskripsi meta artikel terjadwal.",
			SchemaType:      "BlogPosting",
		},
	}
	if _, err := fs.CreateArticle(dueArticle); err != nil {
		t.Fatalf("CreateArticle due failed: %v", err)
	}

	futureArticle := model.Article{
		ID:          "art-future",
		Title:       "Artikel Masa Depan",
		Slug:        "artikel-masa-depan",
		Summary:     "Belum waktunya terbit.",
		Content:     "<p>Draft terjadwal masa depan.</p>",
		Category:    "Technology",
		Status:      "scheduled",
		ScheduledAt: &future,
		Version:     1,
		PublishedAt: future,
		UpdatedAt:   &future,
		Author:      model.Author{Name: "Redaksi"},
	}
	if _, err := fs.CreateArticle(futureArticle); err != nil {
		t.Fatalf("CreateArticle future failed: %v", err)
	}

	noindexArticle := model.Article{
		ID:          "art-noindex",
		Title:       "Artikel Noindex",
		Slug:        "artikel-noindex",
		Summary:     "Jangan masuk sitemap.",
		Content:     "<p>Konten privat.</p>",
		Category:    "Technology",
		Status:      "published",
		Version:     1,
		PublishedAt: past,
		UpdatedAt:   &past,
		Author:      model.Author{Name: "Redaksi"},
		SEO:         &model.PostSEO{NoIndex: true},
	}
	if _, err := fs.CreateArticle(noindexArticle); err != nil {
		t.Fatalf("CreateArticle noindex failed: %v", err)
	}

	count, err := fs.PublishDueScheduledArticles()
	if err != nil {
		t.Fatalf("PublishDueScheduledArticles failed: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 scheduled article published, got %d", count)
	}

	gotDue, err := fs.GetArticleByID("art-due")
	if err != nil || gotDue.Status != "published" {
		t.Fatalf("expected art-due to be published, got err=%v status=%v", err, gotDue)
	}
	gotFuture, err := fs.GetArticleByID("art-future")
	if err != nil || gotFuture.Status != "scheduled" {
		t.Fatalf("expected art-future to stay scheduled, got err=%v status=%v", err, gotFuture)
	}

	// Sitemap index must point to sitemap-pages.xml and sitemap-posts-1.xml
	req := httptest.NewRequest(http.MethodGet, "/api/sitemap.xml", nil)
	req.Host = "www.sardeka.my.id"
	rec := httptest.NewRecorder()
	h.ServeSitemapXML(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 sitemap index, got %d", rec.Code)
	}
	indexBody := rec.Body.String()
	if !strings.Contains(indexBody, "sitemap-pages.xml") || !strings.Contains(indexBody, "sitemap-posts-1.xml") {
		t.Fatalf("expected sitemap index to reference sub-sitemaps, got:\n%s", indexBody)
	}

	// Posts sitemap must include art-due, exclude art-future and art-noindex
	postsReq := httptest.NewRequest(http.MethodGet, "/api/sitemap-posts-1.xml", nil)
	postsReq.Host = "www.sardeka.my.id"
	postsReq.SetPathValue("page", "1")
	postsRec := httptest.NewRecorder()
	h.ServeSitemapPostsXML(postsRec, postsReq)
	if postsRec.Code != http.StatusOK {
		t.Fatalf("expected 200 posts sitemap, got %d", postsRec.Code)
	}
	body := postsRec.Body.String()
	if !strings.Contains(body, "artikel-terjadwal-jatuh-tempo") {
		t.Fatalf("expected sitemap to contain published due article")
	}
	if strings.Contains(body, "artikel-masa-depan") || strings.Contains(body, "artikel-noindex") {
		t.Fatalf("expected sitemap to exclude scheduled/noindex articles, got:\n%s", body)
	}

	// Robots.txt must reference production sitemap index
	robotsReq := httptest.NewRequest(http.MethodGet, "/api/robots.txt", nil)
	robotsReq.Host = "www.sardeka.my.id"
	robotsRec := httptest.NewRecorder()
	h.ServeRobotsTxt(robotsRec, robotsReq)
	robotsBody := robotsRec.Body.String()
	if robotsRec.Code != http.StatusOK ||
		!strings.Contains(robotsBody, "Sitemap: https://www.sardeka.my.id/sitemap.xml") ||
		!strings.Contains(robotsBody, "Allow: /api/brand/favicon") ||
		!strings.Contains(robotsBody, "Allow: /api/articles") ||
		!strings.Contains(robotsBody, "Disallow: /api/") {
		t.Fatalf("unexpected robots.txt: %d %s", robotsRec.Code, robotsBody)
	}

	// Spoofed Host / X-Forwarded-Host / X-Forwarded-Proto must never poison sitemap URLs
	spoofReq := httptest.NewRequest(http.MethodGet, "/api/sitemap.xml", nil)
	spoofReq.Host = "evil.attacker.test"
	spoofReq.Header.Set("X-Forwarded-Host", "evil.attacker.test")
	spoofReq.Header.Set("X-Forwarded-Proto", "http")
	spoofRec := httptest.NewRecorder()
	h.ServeSitemapXML(spoofRec, spoofReq)
	if spoofRec.Code != http.StatusOK || strings.Contains(spoofRec.Body.String(), "evil.attacker.test") || !strings.Contains(spoofRec.Body.String(), "https://www.sardeka.my.id/sitemap-pages.xml") {
		t.Fatalf("expected canonical www.sardeka.my.id on spoofed host, got: %s", spoofRec.Body.String())
	}

	// Slug redirect 301 vs 404
	if err := fs.RecordSlugRedirect(model.SlugRedirect{
		OldSlug:   "slug-lama-seo",
		NewSlug:   gotDue.Slug,
		ArticleID: gotDue.ID,
	}); err != nil {
		t.Fatalf("RecordSlugRedirect failed: %v", err)
	}
	resolveReq := httptest.NewRequest(http.MethodGet, "/api/seo/resolve?slug=slug-lama-seo", nil)
	resolveRec := httptest.NewRecorder()
	h.ResolveArticleSEOOrRedirect(resolveRec, resolveReq)
	if resolveRec.Code != http.StatusOK {
		t.Fatalf("expected 200 JSON resolve, got %d", resolveRec.Code)
	}
	var payload map[string]interface{}
	if err := json.Unmarshal(resolveRec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode resolve failed: %v", err)
	}
	if int(payload["status"].(float64)) != http.StatusMovedPermanently || payload["redirectTo"] != "/"+gotDue.Slug+"/" {
		t.Fatalf("expected 301 redirect to /%s/, got %+v", gotDue.Slug, payload)
	}

	// Unpublished/missing slug -> 404
	missingReq := httptest.NewRequest(http.MethodGet, "/api/seo/resolve?slug=artikel-masa-depan", nil)
	missingRec := httptest.NewRecorder()
	h.ResolveArticleSEOOrRedirect(missingRec, missingReq)
	if missingRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for scheduled article resolve, got %d", missingRec.Code)
	}
}

func TestVersionIncrementAndCategoryMoveOnDelete(t *testing.T) {
	tmpDir := t.TempDir()
	fs, err := store.NewFileStore(filepath.Join(tmpDir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}

	catA, err := fs.CreateCategory("Kategori Lama", "Deskripsi A")
	if err != nil {
		t.Fatalf("CreateCategory A failed: %v", err)
	}
	time.Sleep(5 * time.Millisecond)
	catB, err := fs.CreateCategory("Kategori Baru", "Deskripsi B")
	if err != nil {
		t.Fatalf("CreateCategory B failed: %v", err)
	}

	art := model.Article{
		ID:       "art-v1",
		Title:    "Artikel Versi",
		Slug:     "artikel-versi",
		Content:  "<p>Konten awal</p>",
		Category: catA.Name,
		Status:   "draft",
		Version:  1,
		Author:   model.Author{Name: "Tester"},
	}
	if _, err := fs.CreateArticle(art); err != nil {
		t.Fatalf("CreateArticle failed: %v", err)
	}

	art.Title = "Artikel Versi 2"
	if _, err := fs.UpdateArticle("art-v1", art); err != nil {
		t.Fatalf("UpdateArticle failed: %v", err)
	}
	updated, err := fs.GetArticleByID("art-v1")
	if err != nil || updated.Version != 2 {
		t.Fatalf("expected version 2 after update, got err=%v version=%v", err, updated)
	}

	if err := fs.DeleteCategoryWithReplacement(catA.ID, catB.ID); err != nil {
		t.Fatalf("DeleteCategoryWithReplacement failed: %v", err)
	}
	moved, err := fs.GetArticleByID("art-v1")
	if err != nil || moved.Category != catB.Name {
		t.Fatalf("expected article category moved to %q, got err=%v cat=%q", catB.Name, err, moved.Category)
	}
}
