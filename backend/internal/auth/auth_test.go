package auth

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"
)

func TestHashAndVerifyPasswordBcryptAndLegacy(t *testing.T) {
	hash, err := HashPassword("RahasiaSuper99!")
	if err != nil {
		t.Fatalf("HashPassword returned error: %v", err)
	}
	if !strings.HasPrefix(hash, "$2") {
		t.Fatalf("expected bcrypt hash prefix, got %q", hash)
	}
	if NeedsRehash(hash) {
		t.Fatalf("bcrypt hash should not need rehash")
	}
	if !VerifyPassword("RahasiaSuper99!", hash) {
		t.Fatalf("expected bcrypt password to verify")
	}
	if VerifyPassword("salah", hash) {
		t.Fatalf("expected wrong password to fail")
	}

	// Legacy salt$sha256 backwards compatibility
	salt := "deadbeef"
	sum := sha256.Sum256([]byte(salt + ":LegacyPass123"))
	legacyStored := salt + "$" + hex.EncodeToString(sum[:])
	if !NeedsRehash(legacyStored) {
		t.Fatalf("legacy sha256 hash should be flagged for rehash")
	}
	if !VerifyPassword("LegacyPass123", legacyStored) {
		t.Fatalf("expected legacy hash to verify cleanly")
	}
}

func TestSignAndVerifyTokenIncludesTokenID(t *testing.T) {
	tok, err := SignToken("usr-1", "test@example.com", "Test", "pembaca")
	if err != nil {
		t.Fatalf("SignToken failed: %v", err)
	}
	claims, err := VerifyToken(tok)
	if err != nil {
		t.Fatalf("VerifyToken failed: %v", err)
	}
	if claims.UserID != "usr-1" || claims.TokenID == "" || claims.Iat <= 0 {
		t.Fatalf("unexpected claims: %+v", claims)
	}
	tampered := tok[:len(tok)-2] + "aa"
	if _, err := VerifyToken(tampered); err == nil {
		t.Fatalf("expected tampered token to be rejected")
	}
}
