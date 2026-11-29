package store

import (
	"path/filepath"
	"testing"

	"blog-backend/internal/model"
)

func TestFileStoreToggleArticleLike(t *testing.T) {
	dir := t.TempDir()
	fs, err := NewFileStore(filepath.Join(dir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}
	created, err := fs.CreateArticle(model.Article{
		Title:    "Artikel Uji Like",
		Slug:     "artikel-uji-like",
		Summary:  "Ringkasan uji like",
		Content:  "Konten uji like",
		Category: "Development",
		Status:   "published",
	})
	if err != nil {
		t.Fatalf("CreateArticle failed: %v", err)
	}
	target := *created

	count, liked, err := fs.ToggleArticleLike(target.Slug, "user:u-1")
	if err != nil || !liked || count != 1 {
		t.Fatalf("expected count=1 liked=true, got count=%d liked=%v err=%v", count, liked, err)
	}

	ids, err := fs.GetLikedArticleIDs("user:u-1")
	if err != nil || !ids[target.ID] {
		t.Fatalf("expected target article ID in GetLikedArticleIDs, got %+v err=%v", ids, err)
	}

	// Reload from disk to verify persistence
	fsReloaded, err := NewFileStore(filepath.Join(dir, "articles.json"))
	if err != nil {
		t.Fatalf("reload NewFileStore failed: %v", err)
	}
	ids2, err := fsReloaded.GetLikedArticleIDs("user:u-1")
	if err != nil || !ids2[target.ID] {
		t.Fatalf("expected like to persist across reload, got %+v", ids2)
	}
	art2, err := fsReloaded.GetArticleBySlug(target.Slug)
	if err != nil || art2.Likes != 1 {
		t.Fatalf("expected reloaded article Likes=1, got %+v err=%v", art2, err)
	}

	// Toggle off
	count2, liked2, err := fsReloaded.ToggleArticleLike(target.Slug, "user:u-1")
	if err != nil || liked2 || count2 != 0 {
		t.Fatalf("expected count=0 liked=false after untoggle, got count=%d liked=%v err=%v", count2, liked2, err)
	}
}
