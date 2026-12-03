package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"os"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

type Claims struct {
	UserID  string `json:"sub"`
	Email   string `json:"email"`
	Name    string `json:"name"`
	Role    string `json:"role"`
	TokenID string `json:"jti,omitempty"`
	Iat     int64  `json:"iat,omitempty"`
	Exp     int64  `json:"exp"`
}

var (
	ephemeralSecretOnce sync.Once
	ephemeralSecretKey  []byte
)

func secretKey() []byte {
	for _, key := range []string{"AUTH_SECRET", "JWT_SECRET"} {
		if v := strings.TrimSpace(os.Getenv(key)); v != "" {
			return []byte(v)
		}
	}
	for _, dbKey := range []string{"DATABASE_URL", "POSTGRES_URL"} {
		if dbURL := strings.TrimSpace(os.Getenv(dbKey)); dbURL != "" {
			sum := sha256.Sum256([]byte("adt-blog-jwt-v1:" + dbURL))
			return sum[:]
		}
	}
	ephemeralSecretOnce.Do(func() {
		buf := make([]byte, 32)
		if _, err := rand.Read(buf); err != nil {
			log.Fatal("AUTH_SECRET tidak diset dan gagal membuat kunci acak")
		}
		log.Println("[auth] PERINGATAN: AUTH_SECRET/JWT_SECRET belum diset; menggunakan kunci acak sementara per-proses.")
		ephemeralSecretKey = buf
	})
	return ephemeralSecretKey
}

func HashPassword(password string) (string, error) {
	if len(password) > 72 {
		return "", errors.New("password maksimal 72 karakter")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), 11)
	if err != nil {
		return "", err
	}
	return string(hash), nil
}

func VerifyPassword(password, stored string) bool {
	if strings.HasPrefix(stored, "$2a$") || strings.HasPrefix(stored, "$2b$") || strings.HasPrefix(stored, "$2y$") {
		if len(password) > 72 {
			return false
		}
		return bcrypt.CompareHashAndPassword([]byte(stored), []byte(password)) == nil
	}
	parts := strings.SplitN(stored, "$", 2)
	if len(parts) != 2 {
		return false
	}
	saltHex := parts[0]
	expectedHex := parts[1]
	sum := sha256.Sum256([]byte(saltHex + ":" + password))
	actualHex := hex.EncodeToString(sum[:])
	return subtle.ConstantTimeCompare([]byte(actualHex), []byte(expectedHex)) == 1
}

// NeedsRehash reports whether a legacy non-bcrypt password hash should be upgraded on login.
func NeedsRehash(stored string) bool {
	return stored != "" &&
		!strings.HasPrefix(stored, "$2a$") &&
		!strings.HasPrefix(stored, "$2b$") &&
		!strings.HasPrefix(stored, "$2y$")
}

func newTokenID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return hex.EncodeToString(sha256.New().Sum([]byte(time.Now().String())))[:32]
	}
	return hex.EncodeToString(b)
}

func TokenDigest(rawToken string) string {
	sum := sha256.Sum256([]byte(strings.TrimSpace(rawToken)))
	return hex.EncodeToString(sum[:])
}

func SignToken(userID, email, name, role string) (string, error) {
	now := time.Now().UTC()
	claims := Claims{
		UserID:  userID,
		Email:   email,
		Name:    name,
		Role:    role,
		TokenID: newTokenID(),
		Iat:     now.Unix(),
		Exp:     now.Add(7 * 24 * time.Hour).Unix(),
	}
	payloadBytes, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	payloadB64 := base64.RawURLEncoding.EncodeToString(payloadBytes)
	mac := hmac.New(sha256.New, secretKey())
	mac.Write([]byte(payloadB64))
	sigB64 := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return payloadB64 + "." + sigB64, nil
}

func VerifyToken(token string) (*Claims, error) {
	parts := strings.SplitN(strings.TrimSpace(token), ".", 2)
	if len(parts) != 2 {
		return nil, errors.New("token tidak valid")
	}
	payloadB64, sigB64 := parts[0], parts[1]

	mac := hmac.New(sha256.New, secretKey())
	mac.Write([]byte(payloadB64))
	expectedSig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))

	if subtle.ConstantTimeCompare([]byte(sigB64), []byte(expectedSig)) != 1 {
		return nil, errors.New("signature token tidak cocok")
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(payloadB64)
	if err != nil {
		return nil, errors.New("payload token rusak")
	}

	var claims Claims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return nil, errors.New("gagal membaca klaim token")
	}

	if time.Now().Unix() > claims.Exp {
		return nil, errors.New("sesi telah berakhir, silakan login ulang")
	}

	return &claims, nil
}
