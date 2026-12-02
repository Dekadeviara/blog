package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"blog-backend/internal/model"
	"blog-backend/internal/store"
)

func TestPublicProfileAndFollowLifecycle(t *testing.T) {
	tmpDir := t.TempDir()
	fs, err := store.NewFileStore(filepath.Join(tmpDir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}
	h := NewAPIHandler(fs)

	u1, err := fs.CreateUser(model.User{
		ID:       "user-1",
		Name:     "Sardeka Writer",
		Email:    "writer@sardeka.my.id",
		Username: "sardekawriter",
		Bio:      "Menulis teknologi & bisnis.",
		Location: "Indramayu, Jawa Barat",
		Website:  "https://sardeka.my.id",
		Role:     "penulis",
		Status:   "active",
	})
	if err != nil {
		t.Fatalf("CreateUser u1 failed: %v", err)
	}
	u2, err := fs.CreateUser(model.User{
		ID:     "user-2",
		Name:   "Pembaca Setia",
		Email:  "reader@sardeka.my.id",
		Role:   "pembaca",
		Status: "active",
	})
	if err != nil {
		t.Fatalf("CreateUser u2 failed: %v", err)
	}

	// Article by u1 and article by someone else
	_, _ = fs.CreateArticle(model.Article{
		ID:          "art-u1",
		Title:       "Artikel Milik Sardeka",
		Slug:        "artikel-milik-sardeka",
		Content:     "<p>Konten u1</p>",
		Category:    "Technology",
		Status:      "published",
		SubmittedBy: u1.ID,
		Likes:       12,
		Author:      model.Author{Name: u1.Name},
	})
	_, _ = fs.CreateArticle(model.Article{
		ID:          "art-other",
		Title:       "Artikel Orang Lain",
		Slug:        "artikel-orang-lain",
		Content:     "<p>Konten lain</p>",
		Category:    "Technology",
		Status:      "published",
		SubmittedBy: u2.ID,
		Author:      model.Author{Name: u2.Name},
	})

	if err := fs.FollowUser(u2.ID, u1.ID); err != nil {
		t.Fatalf("FollowUser failed: %v", err)
	}
	if !fs.IsFollowing(u2.ID, u1.ID) {
		t.Fatalf("expected u2 to follow u1")
	}

	req := httptest.NewRequest(http.MethodGet, "/api/profiles/sardekawriter", nil)
	req.SetPathValue("identifier", "sardekawriter")
	rec := httptest.NewRecorder()
	h.GetPublicProfile(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 public profile, got %d: %s", rec.Code, rec.Body.String())
	}

	var resp struct {
		Profile  model.PublicProfile `json:"profile"`
		Articles []model.Article     `json:"articles"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode profile failed: %v", err)
	}
	if resp.Profile.FollowersCount != 1 || resp.Profile.TotalArticles != 1 || resp.Profile.TotalLikes != 12 {
		t.Fatalf("unexpected profile stats: %+v", resp.Profile)
	}
	if len(resp.Articles) != 1 || resp.Articles[0].ID != "art-u1" {
		t.Fatalf("expected only u1 articles, got %+v", resp.Articles)
	}

	if err := fs.UnfollowUser(u2.ID, u1.ID); err != nil {
		t.Fatalf("UnfollowUser failed: %v", err)
	}
	if fs.IsFollowing(u2.ID, u1.ID) {
		t.Fatalf("expected u2 to no longer follow u1")
	}
}
