package app

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestNewHandlerDoesNotPanic(t *testing.T) {
	tmpDir := t.TempDir()
	_ = os.Setenv("ARTICLES_FILE", filepath.Join(tmpDir, "articles.json"))
	defer os.Unsetenv("ARTICLES_FILE")
	_ = os.Unsetenv("DATABASE_URL")
	_ = os.Unsetenv("VERCEL")

	handler := NewHandler(false)
	if handler == nil {
		t.Fatal("expected non-nil handler")
	}

	req := httptest.NewRequest(http.MethodGet, "/api/articles", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /api/articles, got %d: %s", rec.Code, rec.Body.String())
	}

	for _, path := range []string{"/sitemap.xml", "/sitemap-pages.xml", "/sitemap-legal.xml", "/sitemap-authors.xml", "/sitemap-posts-1.xml", "/sitemap.xsl", "/robots.txt"} {
		sReq := httptest.NewRequest(http.MethodGet, path, nil)
		sReq.Host = "www.sardeka.my.id"
		sRec := httptest.NewRecorder()
		handler.ServeHTTP(sRec, sReq)
		if sRec.Code != http.StatusOK {
			t.Fatalf("expected 200 on %s, got %d: %s", path, sRec.Code, sRec.Body.String())
		}
	}
}
