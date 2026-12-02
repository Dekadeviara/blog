package service

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

type gscServiceAccount struct {
	ClientEmail string `json:"client_email"`
	PrivateKey  string `json:"private_key"`
	TokenURI    string `json:"token_uri"`
}

type GSCSiteEntry struct {
	SiteURL         string `json:"siteUrl"`
	PermissionLevel string `json:"permissionLevel"`
}

type GSCSitemapContent struct {
	Type      string `json:"type"`
	Submitted string `json:"submitted"`
	Indexed   string `json:"indexed"`
}

type GSCSitemapStatus struct {
	Path           string              `json:"path"`
	LastSubmitted  string              `json:"lastSubmitted,omitempty"`
	LastDownloaded string              `json:"lastDownloaded,omitempty"`
	IsPending      bool                `json:"isPending"`
	Errors         string              `json:"errors,omitempty"`
	Warnings       string              `json:"warnings,omitempty"`
	Contents       []GSCSitemapContent `json:"contents,omitempty"`
}

type GSCClient struct {
	mu          sync.Mutex
	sa          *gscServiceAccount
	siteURL     string
	accessToken string
	tokenExpiry time.Time
	httpClient  *http.Client
}

func NewGSCClientFromEnv() (*GSCClient, error) {
	siteURL := strings.TrimSpace(os.Getenv("GSC_SITE_URL"))
	if siteURL == "" {
		siteURL = "sc-domain:sardeka.my.id"
	}

	rawJSON := strings.TrimSpace(os.Getenv("GSC_SERVICE_ACCOUNT_JSON"))
	if rawJSON == "" {
		if b64 := strings.TrimSpace(os.Getenv("GSC_SERVICE_ACCOUNT_JSON_BASE64")); b64 != "" {
			if decoded, err := base64.StdEncoding.DecodeString(b64); err == nil {
				rawJSON = string(decoded)
			}
		}
	}
	if rawJSON == "" {
		if filePath := strings.TrimSpace(os.Getenv("GSC_SERVICE_ACCOUNT_FILE")); filePath != "" {
			if b, err := os.ReadFile(filePath); err == nil {
				rawJSON = string(b)
			}
		}
	}

	if rawJSON == "" {
		return &GSCClient{
			siteURL:    siteURL,
			httpClient: &http.Client{Timeout: 12 * time.Second},
		}, nil
	}

	var sa gscServiceAccount
	if err := json.Unmarshal([]byte(rawJSON), &sa); err != nil {
		return nil, fmt.Errorf("konfigurasi GSC_SERVICE_ACCOUNT_JSON tidak valid")
	}
	if strings.TrimSpace(sa.ClientEmail) == "" || strings.TrimSpace(sa.PrivateKey) == "" {
		return nil, fmt.Errorf("client_email atau private_key Service Account kosong")
	}
	if strings.TrimSpace(sa.TokenURI) == "" {
		sa.TokenURI = "https://oauth2.googleapis.com/token"
	}

	return &GSCClient{
		sa:         &sa,
		siteURL:    siteURL,
		httpClient: &http.Client{Timeout: 12 * time.Second},
	}, nil
}

func (c *GSCClient) IsConfigured() bool {
	return c != nil && c.sa != nil
}

func (c *GSCClient) SiteURL() string {
	if c == nil {
		return ""
	}
	return c.siteURL
}

func (c *GSCClient) ClientEmail() string {
	if c == nil || c.sa == nil {
		return ""
	}
	return c.sa.ClientEmail
}

func (c *GSCClient) getAccessToken(ctx context.Context) (string, error) {
	if !c.IsConfigured() {
		return "", errors.New("Service Account GSC belum dikonfigurasi di server (GSC_SERVICE_ACCOUNT_JSON)")
	}

	c.mu.Lock()
	if c.accessToken != "" && time.Now().UTC().Add(60*time.Second).Before(c.tokenExpiry) {
		tok := c.accessToken
		c.mu.Unlock()
		return tok, nil
	}
	c.mu.Unlock()

	block, _ := pem.Decode([]byte(c.sa.PrivateKey))
	if block == nil {
		return "", errors.New("format private_key Service Account bukan PEM valid")
	}
	keyAny, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return "", errors.New("gagal mem-parsing private_key PKCS8 Service Account")
	}
	rsaKey, ok := keyAny.(*rsa.PrivateKey)
	if !ok {
		return "", errors.New("private_key Service Account bukan RSA")
	}

	now := time.Now().UTC()
	headerJSON, _ := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT"})
	claimsJSON, _ := json.Marshal(map[string]interface{}{
		"iss":   c.sa.ClientEmail,
		"scope": "https://www.googleapis.com/auth/webmasters",
		"aud":   c.sa.TokenURI,
		"iat":   now.Unix(),
		"exp":   now.Add(55 * time.Minute).Unix(),
	})

	signingInput := base64.RawURLEncoding.EncodeToString(headerJSON) + "." + base64.RawURLEncoding.EncodeToString(claimsJSON)
	h := sha256.Sum256([]byte(signingInput))
	sig, err := rsa.SignPKCS1v15(rand.Reader, rsaKey, crypto.SHA256, h[:])
	if err != nil {
		return "", errors.New("gagal menandatangani JWT Service Account")
	}
	assertion := signingInput + "." + base64.RawURLEncoding.EncodeToString(sig)

	form := url.Values{}
	form.Set("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer")
	form.Set("assertion", assertion)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.sa.TokenURI, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("gagal menghubungi Google OAuth: %w", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 32*1024))
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("Google OAuth menolak kredensial (%d)", resp.StatusCode)
	}

	var tokResp struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.Unmarshal(body, &tokResp); err != nil || tokResp.AccessToken == "" {
		return "", errors.New("respons token Google OAuth tidak valid")
	}

	c.mu.Lock()
	c.accessToken = tokResp.AccessToken
	c.tokenExpiry = now.Add(time.Duration(tokResp.ExpiresIn) * time.Second)
	c.mu.Unlock()

	return tokResp.AccessToken, nil
}

func (c *GSCClient) doRequestWithRetry(ctx context.Context, method, endpoint string) ([]byte, int, error) {
	token, err := c.getAccessToken(ctx)
	if err != nil {
		return nil, 0, err
	}

	var lastBody []byte
	var lastStatus int
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			select {
			case <-ctx.Done():
				return nil, lastStatus, ctx.Err()
			case <-time.After(time.Duration(attempt) * 800 * time.Millisecond):
			}
		}
		req, err := http.NewRequestWithContext(ctx, method, endpoint, nil)
		if err != nil {
			return nil, 0, err
		}
		req.Header.Set("Authorization", "Bearer "+token)

		resp, err := c.httpClient.Do(req)
		if err != nil {
			if attempt == 2 {
				return nil, 0, err
			}
			continue
		}
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 128*1024))
		resp.Body.Close()
		lastBody = b
		lastStatus = resp.StatusCode

		if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500 {
			continue
		}
		return b, resp.StatusCode, nil
	}
	return lastBody, lastStatus, fmt.Errorf("Google Search Console API mengembalikan status %d", lastStatus)
}

func (c *GSCClient) TestConnection(ctx context.Context) (*GSCSiteEntry, []GSCSiteEntry, error) {
	body, status, err := c.doRequestWithRetry(ctx, http.MethodGet, "https://www.googleapis.com/webmasters/v3/sites")
	if err != nil {
		return nil, nil, err
	}
	if status == http.StatusForbidden {
		return nil, nil, errors.New("HTTP 403: Periksa izin Service Account di Google Search Console (Settings -> Users and permissions) dan pastikan Search Console API aktif")
	}
	if status < 200 || status >= 300 {
		return nil, nil, fmt.Errorf("GSC sites.list gagal dengan status HTTP %d", status)
	}

	var parsed struct {
		SiteEntry []GSCSiteEntry `json:"siteEntry"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, nil, errors.New("gagal membaca daftar properti GSC")
	}

	for _, entry := range parsed.SiteEntry {
		if strings.EqualFold(entry.SiteURL, c.siteURL) {
			copyEntry := entry
			return &copyEntry, parsed.SiteEntry, nil
		}
	}
	return nil, parsed.SiteEntry, fmt.Errorf("properti %q tidak ditemukan di akun Service Account (%d properti terlihat)", c.siteURL, len(parsed.SiteEntry))
}

func (c *GSCClient) SubmitSitemap(ctx context.Context, feedpath string) error {
	endpoint := fmt.Sprintf(
		"https://www.googleapis.com/webmasters/v3/sites/%s/sitemaps/%s",
		url.PathEscape(c.siteURL),
		url.PathEscape(feedpath),
	)
	_, status, err := c.doRequestWithRetry(ctx, http.MethodPut, endpoint)
	if err != nil {
		return err
	}
	if status == http.StatusForbidden {
		return errors.New("HTTP 403: Service Account membutuhkan izin Full di Google Search Console untuk submit sitemap")
	}
	if status < 200 || status >= 300 {
		return fmt.Errorf("submit sitemap ke GSC gagal (HTTP %d)", status)
	}
	return nil
}

func (c *GSCClient) GetSitemapStatus(ctx context.Context, feedpath string) (*GSCSitemapStatus, error) {
	endpoint := fmt.Sprintf(
		"https://www.googleapis.com/webmasters/v3/sites/%s/sitemaps/%s",
		url.PathEscape(c.siteURL),
		url.PathEscape(feedpath),
	)
	body, status, err := c.doRequestWithRetry(ctx, http.MethodGet, endpoint)
	if err != nil {
		return nil, err
	}
	if status == http.StatusNotFound {
		return nil, errors.New("sitemap belum pernah dikirim atau belum tercatat di GSC (HTTP 404)")
	}
	if status == http.StatusForbidden {
		return nil, errors.New("HTTP 403: Periksa izin properti & aktivasi Search Console API")
	}
	if status < 200 || status >= 300 {
		return nil, fmt.Errorf("gagal membaca status sitemap GSC (HTTP %d)", status)
	}

	var st GSCSitemapStatus
	if err := json.Unmarshal(body, &st); err != nil {
		return nil, errors.New("respons status sitemap GSC tidak valid")
	}
	return &st, nil
}
