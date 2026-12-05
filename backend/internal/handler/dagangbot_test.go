package handler

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"blog-backend/internal/auth"
	"blog-backend/internal/model"
	"blog-backend/internal/store"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestDagangBotTokenAndArticleCreation(t *testing.T) {
	tmpDir := t.TempDir()
	fs, err := store.NewFileStore(filepath.Join(tmpDir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}
	h := NewAPIHandler(fs)

	admin, err := fs.CreateUser(model.User{
		Name:         "Super Admin",
		Email:        "superadmin@dagangbot.test",
		PasswordHash: "hashed",
		Role:         "super_admin",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}
	adminJWT, err := auth.SignToken(admin.ID, admin.Email, admin.Name, admin.Role)
	if err != nil {
		t.Fatalf("SignToken failed: %v", err)
	}

	// 1. Generate Blog API Token
	genReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/token/generate", nil)
	genReq.Header.Set("Authorization", "Bearer "+adminJWT)
	genRec := httptest.NewRecorder()
	h.AdminGenerateDagangBotToken(genRec, genReq)
	if genRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on token generate, got %d (%s)", genRec.Code, genRec.Body.String())
	}

	var genResp struct {
		Success bool                  `json:"success"`
		Data    model.DagangBotConfig `json:"data"`
	}
	if err := json.Unmarshal(genRec.Body.Bytes(), &genResp); err != nil {
		t.Fatalf("unmarshal generate response: %v", err)
	}
	if !strings.HasPrefix(genResp.Data.BlogAPIToken, "dbot_live_") {
		t.Fatalf("expected dbot_live_ prefix, got %q", genResp.Data.BlogAPIToken)
	}
	token := genResp.Data.BlogAPIToken

	// 2. Save Dagang Bot API Key, SiteProfile & Keywords
	updBody := `{"dagangBotApiKey":"dg_secret_12345","dagangBotEndpointUrl":"https://api.dagangbot.com/v1/ai","defaultAuthorName":"Tim Dagang Bot","defaultStatus":"published","autoPublishAllowed":true,"siteProfile":{"siteName":"Sardeka","niche":"Bisnis & AI"},"keywords":[{"id":"k1","keyword":"otomasi toko","category":"Otomasi","status":"pending"}]}`
	updReq := httptest.NewRequest(http.MethodPut, "/api/admin/integrations/dagangbot", strings.NewReader(updBody))
	updReq.Header.Set("Authorization", "Bearer "+adminJWT)
	updRec := httptest.NewRecorder()
	h.AdminUpdateDagangBotIntegration(updRec, updReq)
	if updRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on config update, got %d (%s)", updRec.Code, updRec.Body.String())
	}

	// 3. Reject unauthorized inbound article request
	badReq := httptest.NewRequest(http.MethodPost, "/api/integrations/dagangbot/articles", strings.NewReader(`{"title":"Test","content":"Body"}`))
	badReq.Header.Set("Authorization", "Bearer wrong-token")
	badRec := httptest.NewRecorder()
	h.DagangBotCreateArticle(badRec, badReq)
	if badRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on wrong token, got %d", badRec.Code)
	}

	// 4. Create article via Dagang Bot token with new category
	artPayload, _ := json.Marshal(map[string]interface{}{
		"title":    "Tips Jualan Otomatis dengan Dagang Bot",
		"summary":  "Ringkasan singkat artikel otomatis.",
		"content":  "<p>Isi artikel otomatis dari Dagang Bot.</p>",
		"category": "Otomasi Bisnis",
		"tags":     []string{"DagangBot", "AI"},
		"status":   "published",
	})
	artReq := httptest.NewRequest(http.MethodPost, "/api/integrations/dagangbot/articles", bytes.NewReader(artPayload))
	artReq.Header.Set("X-DagangBot-Token", token)
	artRec := httptest.NewRecorder()
	h.DagangBotCreateArticle(artRec, artReq)
	if artRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 on valid Dagang Bot article, got %d (%s)", artRec.Code, artRec.Body.String())
	}

	// 5. Bulk JSON Import (scheduled queue)
	impBody := `{"mode":"scheduled","intervalHours":12,"articles":[{"title":"Artikel Queue 1","content":"<p>Isi 1</p>","category":"SEO"},{"title":"Artikel Queue 2","content":"<p>Isi 2</p>","category":"SEO"}]}`
	impReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/import", strings.NewReader(impBody))
	impReq.Header.Set("Authorization", "Bearer "+adminJWT)
	impRec := httptest.NewRecorder()
	h.AdminImportDagangBotArticles(impRec, impReq)
	if impRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 on bulk import, got %d (%s)", impRec.Code, impRec.Body.String())
	}

	// 6. Revoke token and verify subsequent request is rejected
	revReq := httptest.NewRequest(http.MethodDelete, "/api/admin/integrations/dagangbot/token", nil)
	revReq.Header.Set("Authorization", "Bearer "+adminJWT)
	revRec := httptest.NewRecorder()
	h.AdminRevokeDagangBotToken(revRec, revReq)
	if revRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on revoke, got %d", revRec.Code)
	}

	afterRevReq := httptest.NewRequest(http.MethodPost, "/api/integrations/dagangbot/articles", bytes.NewReader(artPayload))
	afterRevReq.Header.Set("Authorization", "Bearer "+token)
	afterRevRec := httptest.NewRecorder()
	h.DagangBotCreateArticle(afterRevRec, afterRevReq)
	if afterRevRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 after revoke, got %d", afterRevRec.Code)
	}

	logs, err := fs.ListDagangBotLogs(20)
	if err != nil {
		t.Fatalf("ListDagangBotLogs failed: %v", err)
	}
	if len(logs) < 5 {
		t.Fatalf("expected at least 5 logs, got %d", len(logs))
	}
}
func TestDagangBotOverwriteDraftsAndAIExecute(t *testing.T) {
	tmpDir := t.TempDir()
	fs, err := store.NewFileStore(filepath.Join(tmpDir, "articles.json"))
	if err != nil {
		t.Fatalf("NewFileStore failed: %v", err)
	}
	h := NewAPIHandler(fs)

	admin, err := fs.CreateUser(model.User{
		Name:         "Super Admin",
		Email:        "superadmin2@dagangbot.test",
		PasswordHash: "hashed",
		Role:         "super_admin",
		Status:       "active",
	})
	if err != nil {
		t.Fatalf("CreateUser failed: %v", err)
	}
	adminJWT, err := auth.SignToken(admin.ID, admin.Email, admin.Name, admin.Role)
	if err != nil {
		t.Fatalf("SignToken failed: %v", err)
	}

	// Create 1 draft and 1 published article
	_, err = fs.CreateArticle(model.Article{
		ID:       "art-draft-lama",
		Title:    "Draft Lama",
		Slug:     "draft-lama",
		Content:  "<p>Konten lama</p>",
		Category: "SEO",
		Status:   "draft",
	})
	if err != nil {
		t.Fatalf("CreateArticle draft failed: %v", err)
	}
	_, err = fs.CreateArticle(model.Article{
		ID:       "art-sudah-terbit",
		Title:    "Sudah Terbit",
		Slug:     "sudah-terbit",
		Content:  "<p>Konten asli terbit</p>",
		Category: "SEO",
		Status:   "published",
	})
	if err != nil {
		t.Fatalf("CreateArticle published failed: %v", err)
	}

	// Import with overwriteDrafts: true
	impBody := `{"mode":"draft","overwriteDrafts":true,"articles":[{"title":"Draft Lama","slug":"draft-lama","content":"<p>Konten baru overwrite</p>","category":"SEO"},{"title":"Sudah Terbit","slug":"sudah-terbit","content":"<p>Tidak boleh menimpa</p>","category":"SEO"}]}`
	impReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/import", strings.NewReader(impBody))
	impReq.Header.Set("Authorization", "Bearer "+adminJWT)
	impRec := httptest.NewRecorder()
	h.AdminImportDagangBotArticles(impRec, impReq)
	if impRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 on overwrite import, got %d (%s)", impRec.Code, impRec.Body.String())
	}

	var impResp struct {
		Success      bool `json:"success"`
		UpdatedCount int  `json:"updatedCount"`
		SkippedCount int  `json:"skippedCount"`
	}
	if err := json.Unmarshal(impRec.Body.Bytes(), &impResp); err != nil {
		t.Fatalf("unmarshal import response: %v", err)
	}
	if impResp.UpdatedCount != 1 || impResp.SkippedCount != 1 {
		t.Fatalf("expected updatedCount=1, skippedCount=1, got %+v", impResp)
	}

	allArts, _ := fs.ListAllArticles("")
	for _, a := range allArts {
		if a.Slug == "draft-lama" && !strings.Contains(a.Content, "Konten baru overwrite") {
			t.Fatalf("expected draft-lama content to be overwritten, got %q", a.Content)
		}
		if a.Slug == "sudah-terbit" && !strings.Contains(a.Content, "Konten asli terbit") {
			t.Fatalf("expected sudah-terbit content to remain untouched, got %q", a.Content)
		}
	}

	// Mock AI HTTP transport (avoids opening TCP socket in sandboxed test envs)
	var lastModelSeen string
	modelsStatus := http.StatusOK
	h.dagangBotHTTPClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			if strings.Contains(r.URL.Host, "anthropic.com") {
				if r.Header.Get("x-api-key") != "sk-ant-test" || r.Header.Get("anthropic-version") == "" {
					return &http.Response{
						StatusCode: http.StatusUnauthorized,
						Body:       io.NopCloser(strings.NewReader(`{"error":{"message":"invalid x-api-key"}}`)),
						Header:     make(http.Header),
					}, nil
				}
				return &http.Response{
					StatusCode: http.StatusOK,
					Body:       io.NopCloser(strings.NewReader(`{"content":[{"type":"text","text":"Hasil Claude SEO"}]}`)),
					Header:     http.Header{"Content-Type": []string{"application/json"}},
				}, nil
			}
			if r.Header.Get("Authorization") != "Bearer sk-test-key" {
				return &http.Response{
					StatusCode: http.StatusUnauthorized,
					Body:       io.NopCloser(strings.NewReader(`{"error":{"message":"API Key AI Gateway tidak valid"}}`)),
					Header:     make(http.Header),
				}, nil
			}
			if strings.HasSuffix(r.URL.Path, "/models") && r.Method == http.MethodGet {
				if modelsStatus != http.StatusOK {
					return &http.Response{
						StatusCode: modelsStatus,
						Body:       io.NopCloser(strings.NewReader(`{"error":"not found"}`)),
						Header:     make(http.Header),
					}, nil
				}
				return &http.Response{
					StatusCode: http.StatusOK,
					Body:       io.NopCloser(strings.NewReader(`{"data":[{"id":"conversational-v1"},{"id":"gpt-4o-mini"}]}`)),
					Header:     http.Header{"Content-Type": []string{"application/json"}},
				}, nil
			}
			var upstreamBody struct {
				Model string `json:"model"`
			}
			rawBody, _ := io.ReadAll(r.Body)
			_ = json.Unmarshal(rawBody, &upstreamBody)
			lastModelSeen = upstreamBody.Model
			hdr := make(http.Header)
			hdr.Set("Content-Type", "application/json")
			hdr.Set("X-DagangBot-Balance-After", "15000")
			return &http.Response{
				StatusCode: http.StatusOK,
				Body:       io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":"Hasil AI SEO"}}]}`)),
				Header:     hdr,
			}, nil
		}),
	}

	// Save mock AI endpoint + key + model
	cfgBody, _ := json.Marshal(map[string]interface{}{
		"textProvider":         "dagangbot",
		"dagangBotApiKey":      "sk-test-key",
		"dagangBotEndpointUrl": "https://mock-ai.dagangbot.test/api/v1/ai",
		"dagangBotModel":       "conversational-v1",
		"showSaldo":            true,
		"minWordsTofu":         900,
	})
	cfgReq := httptest.NewRequest(http.MethodPut, "/api/admin/integrations/dagangbot", bytes.NewReader(cfgBody))
	cfgReq.Header.Set("Authorization", "Bearer "+adminJWT)
	cfgRec := httptest.NewRecorder()
	h.AdminUpdateDagangBotIntegration(cfgRec, cfgReq)
	if cfgRec.Code != http.StatusOK {
		t.Fatalf("expected 200 saving AI config, got %d", cfgRec.Code)
	}

	// Test connection against /models
	testReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/test", strings.NewReader(`{}`))
	testReq.Header.Set("Authorization", "Bearer "+adminJWT)
	testRec := httptest.NewRecorder()
	h.AdminTestDagangBotConnection(testRec, testReq)
	if testRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on test connection, got %d (%s)", testRec.Code, testRec.Body.String())
	}
	if !strings.Contains(testRec.Body.String(), "conversational-v1") {
		t.Fatalf("expected discovered models in test response, got %s", testRec.Body.String())
	}

	// Test connection fallback to /chat/completions when /models returns 404
	modelsStatus = http.StatusNotFound
	fallbackReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/test", strings.NewReader(`{}`))
	fallbackReq.Header.Set("Authorization", "Bearer "+adminJWT)
	fallbackRec := httptest.NewRecorder()
	h.AdminTestDagangBotConnection(fallbackRec, fallbackReq)
	if fallbackRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on test fallback, got %d (%s)", fallbackRec.Code, fallbackRec.Body.String())
	}
	if lastModelSeen != "conversational-v1" {
		t.Fatalf("expected configured model conversational-v1 in probe, got %q", lastModelSeen)
	}

	// Test invalid key surfaces upstream error cleanly
	badTestReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/test", strings.NewReader(`{"dagangBotApiKey":"wrong-key"}`))
	badTestReq.Header.Set("Authorization", "Bearer "+adminJWT)
	badTestRec := httptest.NewRecorder()
	h.AdminTestDagangBotConnection(badTestRec, badTestReq)
	if badTestRec.Code != http.StatusBadGateway || !strings.Contains(badTestRec.Body.String(), "API Key AI Gateway tidak valid") {
		t.Fatalf("expected 502 with upstream error message, got %d (%s)", badTestRec.Code, badTestRec.Body.String())
	}

	// Execute AI proxy uses configured model and syncs X-DagangBot-Balance-After
	lastModelSeen = ""
	aiReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/ai-execute", strings.NewReader(`{"task":"analyze_site","prompt":"Analisa website"}`))
	aiReq.Header.Set("Authorization", "Bearer "+adminJWT)
	aiRec := httptest.NewRecorder()
	h.AdminExecuteDagangBotAI(aiRec, aiReq)
	if aiRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on ai-execute, got %d (%s)", aiRec.Code, aiRec.Body.String())
	}
	if lastModelSeen != "conversational-v1" {
		t.Fatalf("expected ai-execute to use configured model conversational-v1, got %q", lastModelSeen)
	}
	if !strings.Contains(aiRec.Body.String(), "Hasil AI SEO") || !strings.Contains(aiRec.Body.String(), "15000") {
		t.Fatalf("expected AI output and synced balance 15000, got %s", aiRec.Body.String())
	}

	// Test Anthropic Claude provider draft test + execution
	claudeTestReq := httptest.NewRequest(http.MethodPost, "/api/admin/integrations/dagangbot/test", strings.NewReader(`{"textProvider":"claude","claudeApiKey":"sk-ant-test","claudeModel":"claude-3-5-sonnet-latest"}`))
	claudeTestReq.Header.Set("Authorization", "Bearer "+adminJWT)
	claudeTestRec := httptest.NewRecorder()
	h.AdminTestDagangBotConnection(claudeTestRec, claudeTestReq)
	if claudeTestRec.Code != http.StatusOK || !strings.Contains(claudeTestRec.Body.String(), "claude-3-5-sonnet-latest") {
		t.Fatalf("expected 200 testing Claude provider, got %d (%s)", claudeTestRec.Code, claudeTestRec.Body.String())
	}
}


