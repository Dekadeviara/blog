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
}
