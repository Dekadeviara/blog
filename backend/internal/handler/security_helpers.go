package handler

import (
	"crypto/sha256"
	"encoding/hex"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func hashKeyPart(val string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(val))))
	return hex.EncodeToString(sum[:16])
}

var (
	reDangerousTagBlocks = []*regexp.Regexp{
		regexp.MustCompile(`(?is)<\s*script\b[^>]*>.*?<\s*/\s*script\s*>`),
		regexp.MustCompile(`(?is)<\s*iframe\b[^>]*>.*?<\s*/\s*iframe\s*>`),
		regexp.MustCompile(`(?is)<\s*object\b[^>]*>.*?<\s*/\s*object\s*>`),
		regexp.MustCompile(`(?is)<\s*embed\b[^>]*>.*?<\s*/\s*embed\s*>`),
		regexp.MustCompile(`(?is)<\s*form\b[^>]*>.*?<\s*/\s*form\s*>`),
		regexp.MustCompile(`(?is)<\s*style\b[^>]*>.*?<\s*/\s*style\s*>`),
	}
	reDangerousVoidTag  = regexp.MustCompile(`(?is)<\s*(?:script|iframe|object|embed|meta|link|base)\b[^>]*/?>`)
	reInlineEventAttr   = regexp.MustCompile(`(?is)\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)`)
	reDangerousURIAttr  = regexp.MustCompile(`(?is)\s+(?:href|src|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text/html)[^"]*"|'\s*(?:javascript|vbscript|data:text/html)[^']*')`)
)

// sanitizeArticleHTML strips script/iframe/object/embed tags, inline event handlers, and javascript: URIs.
func sanitizeArticleHTML(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	for _, re := range reDangerousTagBlocks {
		s = re.ReplaceAllString(s, "")
	}
	s = reDangerousVoidTag.ReplaceAllString(s, "")
	s = reInlineEventAttr.ReplaceAllString(s, "")
	s = reDangerousURIAttr.ReplaceAllString(s, "")
	return s
}

func maskSecretValue(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if len(s) <= 8 {
		return "••••••••"
	}
	return s[:4] + "••••••••" + s[len(s)-4:]
}

func isTrustedProxyEnv() bool {
	return os.Getenv("VERCEL") != "" || strings.EqualFold(strings.TrimSpace(os.Getenv("TRUST_PROXY")), "true")
}

func extractClientIP(r *http.Request) string {
	if isTrustedProxyEnv() {
		for _, hdr := range []string{"X-Vercel-Forwarded-For", "X-Real-Ip", "X-Forwarded-For"} {
			if raw := strings.TrimSpace(r.Header.Get(hdr)); raw != "" {
				first := strings.TrimSpace(strings.Split(raw, ",")[0])
				if parsed := net.ParseIP(first); parsed != nil {
					return parsed.String()
				}
				if host, _, err := net.SplitHostPort(first); err == nil {
					if parsed := net.ParseIP(host); parsed != nil {
						return parsed.String()
					}
				}
			}
		}
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil {
		if parsed := net.ParseIP(host); parsed != nil {
			return parsed.String()
		}
		return host
	}
	return strings.TrimSpace(r.RemoteAddr)
}

func (h *APIHandler) enforceRateLimit(w http.ResponseWriter, key string, limit int, window time.Duration, errMsg string) bool {
	allowed, retryAfter, err := h.store.CheckRateLimit(key, limit, window)
	if err != nil {
		// Do not break availability if DB transient error occurs during counter write
		return true
	}
	if !allowed {
		if retryAfter < 1 {
			retryAfter = 1
		}
		w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
		if strings.TrimSpace(errMsg) == "" {
			errMsg = "Terlalu banyak percobaan. Silakan tunggu beberapa saat sebelum mencoba lagi."
		}
		h.writeJSON(w, http.StatusTooManyRequests, map[string]interface{}{
			"error":      errMsg,
			"retryAfter": retryAfter,
		})
		return false
	}
	return true
}

func rawTokenFromRequest(r *http.Request) string {
	authHeader := r.Header.Get("Authorization")
	if strings.HasPrefix(authHeader, "Bearer ") {
		return strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
	}
	if c, err := r.Cookie("auth_token"); err == nil && c.Value != "" {
		return strings.TrimSpace(c.Value)
	}
	if c, err := r.Cookie("token"); err == nil && c.Value != "" {
		return strings.TrimSpace(c.Value)
	}
	return ""
}

func userHasActivePremium(u *model.User) bool {
	if u == nil {
		return false
	}
	if isAdminRole(u.Role) {
		return true
	}
	if !strings.EqualFold(u.SubscriptionTier, "premium") {
		return false
	}
	if u.SubscriptionExpiresAt != nil && u.SubscriptionExpiresAt.Before(time.Now().UTC()) {
		return false
	}
	return true
}

func isDemoPaymentAllowed(cfg *model.MidtransSettings) bool {
	if cfg != nil && cfg.IsProduction {
		return false
	}
	if os.Getenv("VERCEL") != "" {
		return strings.EqualFold(strings.TrimSpace(os.Getenv("ENABLE_SIMULATE_PAY")), "true")
	}
	return true
}

func sanitizePublicLinkURL(raw string) (string, bool) {
	u := strings.TrimSpace(raw)
	if u == "" {
		return "", true
	}
	parsed, err := url.Parse(u)
	if err != nil {
		return "", false
	}
	scheme := strings.ToLower(parsed.Scheme)
	if (scheme != "http" && scheme != "https") || strings.TrimSpace(parsed.Host) == "" {
		return "", false
	}
	return parsed.String(), true
}

func sanitizeImageAssetURL(raw string) (string, bool) {
	u := strings.TrimSpace(raw)
	if u == "" {
		return "", true
	}
	if strings.HasPrefix(u, "/") && !strings.HasPrefix(u, "//") {
		return u, true
	}
	lower := strings.ToLower(u)
	if strings.HasPrefix(lower, "data:") {
		allowedPrefixes := []string{
			"data:image/png;base64,",
			"data:image/jpeg;base64,",
			"data:image/jpg;base64,",
			"data:image/webp;base64,",
			"data:image/gif;base64,",
		}
		for _, pref := range allowedPrefixes {
			if strings.HasPrefix(lower, pref) {
				return u, true
			}
		}
		return "", false
	}
	return sanitizePublicLinkURL(u)
}

func truncateLockedPreview(content string) string {
	normalized := strings.TrimSpace(strings.ReplaceAll(content, "\r\n", "\n"))
	if normalized == "" {
		return ""
	}
	totalRunes := len([]rune(normalized))
	if totalRunes < 120 {
		return ""
	}
	maxPreview := totalRunes * 40 / 100
	if maxPreview > 260 {
		maxPreview = 260
	}
	if maxPreview < 48 {
		return ""
	}

	var firstPara string
	for _, block := range strings.Split(normalized, "\n\n") {
		b := strings.TrimSpace(block)
		if b == "" || strings.HasPrefix(b, "#") || b == "---" || strings.HasPrefix(b, ">") {
			continue
		}
		firstPara = b
		break
	}
	if firstPara == "" {
		firstPara = normalized
	}
	runes := []rune(firstPara)
	if len(runes) > maxPreview {
		return strings.TrimSpace(string(runes[:maxPreview])) + "..."
	}
	return firstPara
}
