package handler

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"blog-backend/internal/auth"
	"blog-backend/internal/model"
	"blog-backend/internal/service"
	"blog-backend/internal/store"
)

func newTestHandler(t *testing.T) (*APIHandler, store.Store) {
	t.Helper()
	fs, err := store.NewFileStore(filepath.Join(t.TempDir(), "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}
	return NewAPIHandler(fs), fs
}

func TestPaymentSimulationBlockedOnProductionOrVercel(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("Pass12345")
	u, err := st.CreateUser(model.User{
		Name:         "Reader",
		Email:        "reader@example.com",
		PasswordHash: pwHash,
		Role:         "pembaca",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}
	tok, _ := auth.SignToken(u.ID, u.Email, u.Name, u.Role)

	// Enable Vercel flag without ENABLE_SIMULATE_PAY
	t.Setenv("VERCEL", "1")
	t.Setenv("ENABLE_SIMULATE_PAY", "")

	order, err := st.CreateMembershipOrder(model.MembershipOrder{
		ID:            "mord-test-1",
		UserID:        u.ID,
		UserName:      u.Name,
		UserEmail:     u.Email,
		PlanID:        "weekly",
		PlanName:      "Pass 7 Hari",
		DurationDays:  7,
		Amount:        5000,
		PaymentStatus: "unpaid",
		OrderID:       "MEM-TEST-1",
		CreatedAt:     time.Now().UTC(),
	})
	if err != nil {
		t.Fatalf("CreateMembershipOrder failed: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/membership/simulate-pay/"+order.ID, bytes.NewBufferString("{}"))
	req.SetPathValue("id", order.ID)
	req.Header.Set("Authorization", "Bearer "+tok)
	rr := httptest.NewRecorder()
	h.SimulatePayMembershipOrder(rr, req)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden on Vercel simulate-pay, got %d (%s)", rr.Code, rr.Body.String())
	}

	// Empty webhook signature must be rejected
	mc := service.NewMidtransClient(st)
	if mc.VerifySignature("ORD-1", "200", "5000.00", "") {
		t.Fatalf("expected VerifySignature with empty signature to return false")
	}
}

func TestPaidArticleServerSideRedaction(t *testing.T) {
	h, st := newTestHandler(t)
	created, err := st.CreateArticle(model.Article{
		Title:       "Artikel Eksklusif Berbayar",
		Slug:        "artikel-eksklusif-test",
		Summary:     "Ringkasan singkat",
		Content:     "Paragraf pembuka yang cukup panjang sebagai teaser awal artikel ini untuk menggoda pembaca.\n\nParagraf rahasia kedua yang hanya boleh dibaca oleh member berbayar dengan strategi lengkap dan detail rahasia.",
		Category:    "Product",
		Author:      model.Author{Name: "Redaksi"},
		Status:      "published",
		SubmittedBy: "usr-author-999",
		KeyPoints:   []string{"Rahasia 1", "Rahasia 2"},
		IsPaid:      true,
	})
	if err != nil {
		t.Fatalf("CreateArticle failed: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/articles/"+created.Slug, nil)
	req.SetPathValue("slug", created.Slug)
	rr := httptest.NewRecorder()
	h.GetArticleBySlug(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", rr.Code)
	}

	var parsed struct {
		Data model.Article `json:"data"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("unmarshal response failed: %v", err)
	}
	if !parsed.Data.IsLocked || parsed.Data.LockedReason != "paid" {
		t.Fatalf("expected locked paid article, got isLocked=%v reason=%s", parsed.Data.IsLocked, parsed.Data.LockedReason)
	}
	if strings.Contains(parsed.Data.Content, "Paragraf rahasia kedua") {
		t.Fatalf("locked response leaked full paid paragraph: %q", parsed.Data.Content)
	}
	if len(parsed.Data.KeyPoints) > 0 {
		t.Fatalf("expected keyPoints redacted on locked article, got %v", parsed.Data.KeyPoints)
	}
	if parsed.Data.SubmittedBy != "" {
		t.Fatalf("expected submittedBy redacted for anonymous viewer, got %q", parsed.Data.SubmittedBy)
	}
}

func TestLoginRateLimitAndUploadAndStatsAuth(t *testing.T) {
	h, st := newTestHandler(t)
	pwHash, _ := auth.HashPassword("StrongPass1!")
	_, _ = st.CreateUser(model.User{
		Name:         "Target",
		Email:        "target@example.com",
		PasswordHash: pwHash,
		Role:         "pembaca",
		Status:       "active",
	})

	for i := 0; i < 7; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"email":"target@example.com","password":"wrong"}`))
		req.RemoteAddr = "203.0.113.10:1234"
		rr := httptest.NewRecorder()
		h.Login(rr, req)
		if rr.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d expected 401, got %d", i+1, rr.Code)
		}
	}
	req8 := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"email":"target@example.com","password":"wrong"}`))
	req8.RemoteAddr = "203.0.113.10:1234"
	rr8 := httptest.NewRecorder()
	h.Login(rr8, req8)
	if rr8.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 Too Many Requests after threshold, got %d", rr8.Code)
	}

	// Upload without auth must return 401
	upReq := httptest.NewRequest(http.MethodPost, "/api/uploads/image", nil)
	upRR := httptest.NewRecorder()
	h.UploadImage(upRR, upReq)
	if upRR.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on unauthenticated upload, got %d", upRR.Code)
	}

	// Stats without auth must return 401
	stReq := httptest.NewRequest(http.MethodGet, "/api/stats", nil)
	stRR := httptest.NewRecorder()
	h.GetStats(stRR, stReq)
	if stRR.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on unauthenticated /api/stats, got %d", stRR.Code)
	}
}
