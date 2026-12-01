package store

import (
	"path/filepath"
	"testing"
	"time"
)

func TestFileStoreRateLimitAndRevocation(t *testing.T) {
	fs, err := NewFileStore(filepath.Join(t.TempDir(), "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}

	key := "rl:login:test"
	for i := 1; i <= 3; i++ {
		allowed, _, err := fs.CheckRateLimit(key, 3, time.Minute)
		if err != nil || !allowed {
			t.Fatalf("attempt %d should be allowed (allowed=%v, err=%v)", i, allowed, err)
		}
	}
	allowed, retrySec, err := fs.CheckRateLimit(key, 3, time.Minute)
	if err != nil || allowed || retrySec <= 0 {
		t.Fatalf("4th attempt should be rate limited (allowed=%v, retry=%d, err=%v)", allowed, retrySec, err)
	}
	if err := fs.ResetRateLimit(key); err != nil {
		t.Fatalf("ResetRateLimit failed: %v", err)
	}
	if allowedAfter, _, _ := fs.CheckRateLimit(key, 3, time.Minute); !allowedAfter {
		t.Fatalf("expected attempt to pass after ResetRateLimit")
	}

	if err := fs.RevokeToken("jti:abc", time.Now().UTC().Add(time.Minute)); err != nil {
		t.Fatalf("RevokeToken failed: %v", err)
	}
	if rev, err := fs.IsTokenRevoked("jti:abc"); err != nil || !rev {
		t.Fatalf("expected token to be revoked (rev=%v, err=%v)", rev, err)
	}
	if rev, _ := fs.IsTokenRevoked("jti:other"); rev {
		t.Fatalf("expected non-revoked token to return false")
	}
}
