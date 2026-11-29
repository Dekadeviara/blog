package store

import (
	"path/filepath"
	"testing"

	"blog-backend/internal/model"
)

func TestFileStoreRecoverSponsorAds(t *testing.T) {
	dir := t.TempDir()
	fs, err := NewFileStore(filepath.Join(dir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}

	_, err = fs.CreateSponsorAd(model.SponsorAd{
		SponsorName: "PT Uji Coba",
		PicName:     "Budi",
		Email:       "Budi@Brand.co.id",
		Whatsapp:    "+62 812-3456-7890",
		Title:       "Promo Produk",
		ImageURL:    "/api/uploads/test.webp",
		TargetURL:   "https://brand.co.id",
		Placement:   "article_middle",
		PackageName: "Starter (Silver)",
		OrderID:     "SPONSOR-TEST-001",
		SecretToken: "rpt_test_001",
		Status:      "active",
	})
	if err != nil {
		t.Fatalf("CreateSponsorAd failed: %v", err)
	}

	// Should match normalized 0812... against +62 812-3456-7890 and case-insensitive email.
	found, err := fs.RecoverSponsorAds("budi@brand.co.id", "081234567890")
	if err != nil {
		t.Fatalf("RecoverSponsorAds returned error: %v", err)
	}
	if len(found) != 1 || found[0].OrderID != "SPONSOR-TEST-001" {
		t.Fatalf("expected 1 matched ad SPONSOR-TEST-001, got %+v", found)
	}

	// Should NOT match if only email matches and whatsapp differs.
	mismatch, err := fs.RecoverSponsorAds("budi@brand.co.id", "089999999999")
	if err != nil {
		t.Fatalf("RecoverSponsorAds mismatch returned error: %v", err)
	}
	if len(mismatch) != 0 {
		t.Fatalf("expected 0 ads on whatsapp mismatch, got %d", len(mismatch))
	}
}
