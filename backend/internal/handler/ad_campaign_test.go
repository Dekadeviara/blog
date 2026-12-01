package handler

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"blog-backend/internal/model"
	"blog-backend/internal/store"
)

func makeTestPNG(w, h int) []byte {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{R: 20, G: 80, B: 200, A: 255})
		}
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	return buf.Bytes()
}

func TestValidateAdCreativeBytes(t *testing.T) {
	validPNG := makeTestPNG(300, 250)
	ct, w, h, code, status, _ := validateAdCreativeBytes(validPNG, 300, 250)
	if code != "" || status != 0 || ct != "image/png" || w != 300 || h != 250 {
		t.Fatalf("expected valid 300x250 PNG, got code=%s status=%d ct=%s (%dx%d)", code, status, ct, w, h)
	}

	wrongDim := makeTestPNG(320, 100)
	_, w, h, code, status, _ = validateAdCreativeBytes(wrongDim, 300, 250)
	if code != "INVALID_DIMENSIONS" || status != http.StatusUnprocessableEntity || w != 320 || h != 100 {
		t.Fatalf("expected 422 INVALID_DIMENSIONS for 320x100, got code=%s status=%d (%dx%d)", code, status, w, h)
	}

	tooBig := make([]byte, store.MaxAdCreativeBytes+10)
	_, _, _, code, status, _ = validateAdCreativeBytes(tooBig, 300, 250)
	if code != "FILE_TOO_LARGE" || status != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413 FILE_TOO_LARGE, got code=%s status=%d", code, status)
	}

	_, _, _, code, status, _ = validateAdCreativeBytes([]byte("GIF89a\x01\x00\x01\x00"), 300, 250)
	if code != "INVALID_TYPE" || status != http.StatusUnsupportedMediaType {
		t.Fatalf("expected 415 INVALID_TYPE for GIF, got code=%s status=%d", code, status)
	}
}

func TestAdCampaignLifecycleReservationAndSingleUseImpression(t *testing.T) {
	tmpDir := t.TempDir()
	fs, err := store.NewFileStore(filepath.Join(tmpDir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}

	// Set slot capacity to 1 for testing concurrent/full slot conflict
	cat, err := fs.GetAdCatalog(true)
	if err != nil {
		t.Fatalf("GetAdCatalog failed: %v", err)
	}
	for i := range cat.Slots {
		if cat.Slots[i].ID == "in_article" {
			cat.Slots[i].MaxActiveCampaigns = 1
		}
	}
	if _, err := fs.UpdateAdCatalog(cat.Slots, cat.Packages); err != nil {
		t.Fatalf("UpdateAdCatalog failed: %v", err)
	}

	c1, err := fs.CreateAdCampaignDraft(model.AdCampaign{
		UserID:            "usr-1",
		UserName:          "Pengiklan 1",
		UserEmail:         "u1@example.com",
		CampaignName:      "Promo A",
		SlotID:            "in_article",
		SlotName:          "Tengah Artikel",
		PlacementKey:      "article_in_content",
		SlotWidth:         300,
		SlotHeight:        250,
		SpecVersion:       1,
		PackageID:         "starter_5k",
		PackageName:       "Starter",
		TargetImpressions: 2,
		DurationDays:      30,
		LockedPrice:       150000,
		TargetURL:         "https://example.com/a",
		MaterialStatus:    model.AdMaterialDraft,
		PaymentStatus:     model.AdPaymentUnpaid,
		CampaignStatus:    model.AdCampaignDraft,
	})
	if err != nil {
		t.Fatalf("CreateAdCampaignDraft c1 failed: %v", err)
	}

	if _, err := fs.AddAdMaterialVersion(model.AdMaterialVersion{
		CampaignID:  c1.ID,
		ContentType: "image/png",
		Width:       300,
		Height:      250,
		SizeBytes:   1200,
		TargetURL:   "https://example.com/a",
		Status:      "submitted",
	}, true); err != nil {
		t.Fatalf("AddAdMaterialVersion failed: %v", err)
	}
	if _, err := fs.SubmitAdCampaignForReview(c1.ID, "usr-1", "Pengiklan 1", "pembaca"); err != nil {
		t.Fatalf("SubmitAdCampaignForReview failed: %v", err)
	}
	if _, err := fs.ReviewAdCampaign(c1.ID, "approve", "Oke", "adm-1", "Admin", "super_admin"); err != nil {
		t.Fatalf("ReviewAdCampaign failed: %v", err)
	}

	now := time.Now()
	_, err = fs.CreateAdCampaignCheckout(c1.ID, "ADC-1", "snap-1", now, now.Add(30*24*time.Hour), now.Add(15*time.Minute), "usr-1", "Pengiklan 1", "pembaca")
	if err != nil {
		t.Fatalf("CreateAdCampaignCheckout c1 failed: %v", err)
	}

	// Second campaign on same full slot must hit ErrSlotFull
	c2, err := fs.CreateAdCampaignDraft(model.AdCampaign{
		UserID:            "usr-2",
		UserName:          "Pengiklan 2",
		UserEmail:         "u2@example.com",
		CampaignName:      "Promo B",
		SlotID:            "in_article",
		SlotName:          "Tengah Artikel",
		PlacementKey:      "article_in_content",
		SlotWidth:         300,
		SlotHeight:        250,
		SpecVersion:       1,
		PackageID:         "starter_5k",
		PackageName:       "Starter",
		TargetImpressions: 5000,
		DurationDays:      30,
		LockedPrice:       150000,
		TargetURL:         "https://example.com/b",
		MaterialStatus:    model.AdMaterialApproved,
		PaymentStatus:     model.AdPaymentUnpaid,
		CampaignStatus:    model.AdCampaignDraft,
	})
	if err != nil {
		t.Fatalf("CreateAdCampaignDraft c2 failed: %v", err)
	}
	if _, err := fs.CreateAdCampaignCheckout(c2.ID, "ADC-2", "snap-2", now, now.Add(30*24*time.Hour), now.Add(15*time.Minute), "usr-2", "Pengiklan 2", "pembaca"); err != store.ErrSlotFull {
		t.Fatalf("expected ErrSlotFull on full slot, got %v", err)
	}

	// Idempotent payment confirmation
	paid1, err := fs.ApplyAdCampaignPayment("ADC-1", model.AdPaymentPaid)
	if err != nil || paid1.CampaignStatus != model.AdCampaignActive {
		t.Fatalf("expected active after payment, got %+v err=%v", paid1, err)
	}
	paid2, err := fs.ApplyAdCampaignPayment("ADC-1", model.AdPaymentPaid)
	if err != nil || paid2.CampaignStatus != model.AdCampaignActive {
		t.Fatalf("idempotent payment failed: %v", err)
	}

	// Single-use impression token + quota completion at TargetImpressions=2
	tok1 := model.AdValidToken{Token: "tok-1", CampaignID: c1.ID, SlotID: "in_article", ExpiresAt: time.Now().Add(10 * time.Minute), CreatedAt: time.Now()}
	tok2 := model.AdValidToken{Token: "tok-2", CampaignID: c1.ID, SlotID: "in_article", ExpiresAt: time.Now().Add(10 * time.Minute), CreatedAt: time.Now()}
	_ = fs.IssueAdValidToken(tok1)
	_ = fs.IssueAdValidToken(tok2)

	_, counted, _ := fs.ConsumeAdValidImpression("tok-1", c1.ID)
	if !counted {
		t.Fatalf("expected tok-1 to count")
	}
	_, dupCounted, _ := fs.ConsumeAdValidImpression("tok-1", c1.ID)
	if dupCounted {
		t.Fatalf("expected duplicate tok-1 consumption to be rejected")
	}
	finalCamp, counted2, _ := fs.ConsumeAdValidImpression("tok-2", c1.ID)
	if !counted2 || finalCamp.CampaignStatus != model.AdCampaignCompleted || finalCamp.ValidImpressions != 2 {
		t.Fatalf("expected campaign completed at 2 impressions, got counted=%v status=%s imp=%d", counted2, finalCamp.CampaignStatus, finalCamp.ValidImpressions)
	}

	// Verify handler rejects unauthenticated creative access for non-public draft
	h := NewAPIHandler(fs)
	req := httptest.NewRequest(http.MethodGet, "/api/ads/creatives/missing", nil)
	req.SetPathValue("id", "missing")
	rr := httptest.NewRecorder()
	h.ServeAdCreative(rr, req)
	if rr.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for missing creative, got %d", rr.Code)
	}
}
