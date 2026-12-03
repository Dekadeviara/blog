package handler

import (
	"path/filepath"
	"testing"

	"blog-backend/internal/model"
	"blog-backend/internal/store"
)

func TestSmartInterestTrackingAndAdSelectionFallback(t *testing.T) {
	tmpDir := t.TempDir()
	fs, err := store.NewFileStore(filepath.Join(tmpDir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}

	_ = fs.RecordCategoryInterest("user:u1", "Design", 1)
	_ = fs.RecordCategoryInterest("user:u1", "Development", 5)
	_ = fs.RecordCategoryInterest("user:u1", "Product", 2)

	top, err := fs.GetTopCategoryInterests("user:u1", 2)
	if err != nil || len(top) != 2 || top[0] != "Development" || top[1] != "Product" {
		t.Fatalf("unexpected top interests: %v (err=%v)", top, err)
	}

	// 1. When only non-matching ad exists (few ads), fallback still serves it
	onlyDesign := []model.AdBanner{
		{ID: "ad-design", Title: "Design Tool", TargetCategory: "Design", Weight: 1},
	}
	picked := selectAdByRotationMode(onlyDesign, "smart_interest", top...)
	if picked == nil || picked.ID != "ad-design" {
		t.Fatalf("expected fallback to ad-design when only 1 ad exists, got %+v", picked)
	}

	// 2. When many ads exist, matching interest category (Development) is selected significantly more often
	candidates := []model.AdBanner{
		{ID: "ad-dev", Title: "Dev Cloud", TargetCategory: "Development", Weight: 1},
		{ID: "ad-design", Title: "Design Tool", TargetCategory: "Design", Weight: 1},
	}
	devHits := 0
	for i := 0; i < 200; i++ {
		p := selectAdByRotationMode(candidates, "smart_interest", top...)
		if p != nil && p.ID == "ad-dev" {
			devHits++
		}
	}
	if devHits <= 110 {
		t.Fatalf("expected Development ad to be boosted (>110/200), got %d/200", devHits)
	}
}
