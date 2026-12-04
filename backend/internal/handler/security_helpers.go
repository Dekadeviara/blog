package handler

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	stdhtml "html"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"blog-backend/internal/model"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

func hashKeyPart(val string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(val))))
	return hex.EncodeToString(sum[:16])
}

var (
	blockedHTMLSubtreeTags = map[string]bool{
		"script":   true,
		"style":    true,
		"iframe":   true,
		"object":   true,
		"embed":    true,
		"applet":   true,
		"svg":      true,
		"math":     true,
		"template": true,
		"noscript": true,
		"form":     true,
		"input":    true,
		"textarea": true,
		"button":   true,
		"select":   true,
		"option":   true,
		"meta":     true,
		"link":     true,
		"base":     true,
		"title":    true,
	}
	allowedArticleTags = map[string]bool{
		"h1": true, "h2": true, "h3": true, "h4": true, "h5": true, "h6": true,
		"p": true, "br": true, "hr": true,
		"strong": true, "b": true, "em": true, "i": true, "u": true, "s": true, "del": true, "ins": true,
		"blockquote": true, "pre": true, "code": true,
		"ul": true, "ol": true, "li": true,
		"a": true, "img": true, "figure": true, "figcaption": true,
		"table": true, "thead": true, "tbody": true, "tfoot": true, "tr": true, "th": true, "td": true,
		"div": true, "span": true, "sup": true, "sub": true,
	}
	voidHTMLTags = map[string]bool{
		"br": true, "hr": true, "img": true,
	}
)

func isSafeSafeID(val string) bool {
	if len(val) == 0 || len(val) > 80 {
		return false
	}
	for _, r := range val {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

func isPositiveDigits(val string) bool {
	if len(val) == 0 || len(val) > 4 {
		return false
	}
	for _, r := range val {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func sanitizeAnchorHref(raw string) (string, bool) {
	u := strings.TrimSpace(raw)
	if u == "" {
		return "", false
	}
	// Strip ASCII control characters / tabs / newlines that browsers may ignore inside schemes
	for _, r := range u {
		if r < 0x20 || r == 0x7f {
			return "", false
		}
	}
	if strings.HasPrefix(u, "#") {
		return u, true
	}
	if strings.HasPrefix(u, "/") && !strings.HasPrefix(u, "//") {
		return u, true
	}
	parsed, err := url.Parse(u)
	if err != nil {
		return "", false
	}
	scheme := strings.ToLower(parsed.Scheme)
	switch scheme {
	case "http", "https":
		if strings.TrimSpace(parsed.Host) == "" {
			return "", false
		}
		return parsed.String(), true
	case "mailto":
		if strings.TrimSpace(parsed.Opaque) == "" {
			return "", false
		}
		return parsed.String(), true
	default:
		return "", false
	}
}

func writeSanitizedHTMLNode(buf *bytes.Buffer, n *html.Node) {
	if n == nil {
		return
	}
	switch n.Type {
	case html.TextNode:
		buf.WriteString(stdhtml.EscapeString(n.Data))
	case html.ElementNode:
		tag := strings.ToLower(strings.TrimSpace(n.Data))
		if blockedHTMLSubtreeTags[tag] {
			return
		}
		if !allowedArticleTags[tag] {
			for c := n.FirstChild; c != nil; c = c.NextSibling {
				writeSanitizedHTMLNode(buf, c)
			}
			return
		}

		// Filter attributes strictly by allow-list
		var attrs []html.Attribute
		hasTargetBlank := false
		for _, a := range n.Attr {
			if a.Namespace != "" {
				continue
			}
			key := strings.ToLower(strings.TrimSpace(a.Key))
			val := strings.TrimSpace(a.Val)
			if strings.HasPrefix(key, "on") || key == "style" || key == "srcdoc" || key == "formaction" {
				continue
			}
			switch key {
			case "class", "title":
				if val != "" && len(val) <= 300 {
					attrs = append(attrs, html.Attribute{Key: key, Val: val})
				}
			case "dir":
				if val == "ltr" || val == "rtl" || val == "auto" {
					attrs = append(attrs, html.Attribute{Key: "dir", Val: val})
				}
			case "id":
				if isSafeSafeID(val) {
					attrs = append(attrs, html.Attribute{Key: "id", Val: val})
				}
			case "href":
				if tag == "a" {
					if safeHref, ok := sanitizeAnchorHref(val); ok {
						attrs = append(attrs, html.Attribute{Key: "href", Val: safeHref})
					}
				}
			case "target":
				if tag == "a" && (val == "_blank" || val == "_self") {
					attrs = append(attrs, html.Attribute{Key: "target", Val: val})
					if val == "_blank" {
						hasTargetBlank = true
					}
				}
			case "rel":
				if tag == "a" && val != "" && len(val) <= 100 {
					attrs = append(attrs, html.Attribute{Key: "rel", Val: val})
				}
			case "src":
				if tag == "img" {
					if safeSrc, ok := sanitizeImageAssetURL(val); ok && safeSrc != "" {
						attrs = append(attrs, html.Attribute{Key: "src", Val: safeSrc})
					}
				}
			case "alt":
				if tag == "img" {
					attrs = append(attrs, html.Attribute{Key: "alt", Val: val})
				}
			case "width", "height":
				if tag == "img" && isPositiveDigits(val) {
					attrs = append(attrs, html.Attribute{Key: key, Val: val})
				}
			case "loading":
				if tag == "img" && (val == "lazy" || val == "eager") {
					attrs = append(attrs, html.Attribute{Key: "loading", Val: val})
				}
			case "colspan", "rowspan":
				if (tag == "td" || tag == "th") && isPositiveDigits(val) {
					attrs = append(attrs, html.Attribute{Key: key, Val: val})
				}
			}
		}

		if hasTargetBlank {
			relIdx := -1
			for idx, a := range attrs {
				if a.Key == "rel" {
					relIdx = idx
					break
				}
			}
			if relIdx >= 0 {
				attrs[relIdx].Val = "noopener noreferrer"
			} else {
				attrs = append(attrs, html.Attribute{Key: "rel", Val: "noopener noreferrer"})
			}
		}

		buf.WriteByte('<')
		buf.WriteString(tag)
		for _, a := range attrs {
			buf.WriteByte(' ')
			buf.WriteString(a.Key)
			buf.WriteString(`="`)
			buf.WriteString(stdhtml.EscapeString(a.Val))
			buf.WriteByte('"')
		}
		buf.WriteByte('>')

		if voidHTMLTags[tag] {
			return
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			writeSanitizedHTMLNode(buf, c)
		}
		buf.WriteString("</")
		buf.WriteString(tag)
		buf.WriteByte('>')
	default:
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			writeSanitizedHTMLNode(buf, c)
		}
	}
}

// sanitizeArticleHTML strictly enforces an HTML5 allow-list using an AST parser so XSS vectors
// (<script>, <iframe>, <svg>, on* attributes, javascript: URIs, malformed tags) are neutralized.
func sanitizeArticleHTML(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if !strings.Contains(s, "<") {
		return s
	}
	contextNode := &html.Node{
		Type:     html.ElementNode,
		DataAtom: atom.Body,
		Data:     "body",
	}
	nodes, err := html.ParseFragment(strings.NewReader(s), contextNode)
	if err != nil {
		return stdhtml.EscapeString(s)
	}
	var buf bytes.Buffer
	for _, n := range nodes {
		writeSanitizedHTMLNode(&buf, n)
	}
	return strings.TrimSpace(buf.String())
}

func stripPlainTextHTML(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" || !strings.Contains(s, "<") {
		return s
	}
	contextNode := &html.Node{
		Type:     html.ElementNode,
		DataAtom: atom.Body,
		Data:     "body",
	}
	nodes, err := html.ParseFragment(strings.NewReader(s), contextNode)
	if err != nil {
		return strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(s, "<", ""), ">", ""))
	}
	var buf strings.Builder
	var walk func(*html.Node)
	walk = func(n *html.Node) {
		if n == nil {
			return
		}
		if n.Type == html.ElementNode && blockedHTMLSubtreeTags[strings.ToLower(n.Data)] {
			return
		}
		if n.Type == html.TextNode {
			buf.WriteString(n.Data)
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	for _, n := range nodes {
		walk(n)
	}
	return strings.Join(strings.Fields(buf.String()), " ")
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
		tok := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		if tok != "" && tok != "__cookie__" && tok != "null" && tok != "undefined" {
			return tok
		}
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

func sanitizeProductVideoURL(raw string) (string, bool) {
	u := strings.TrimSpace(raw)
	if u == "" {
		return "", true
	}
	if strings.HasPrefix(u, "/api/uploads/") && !strings.Contains(u, "..") {
		return u, true
	}
	lower := strings.ToLower(u)
	if strings.HasPrefix(lower, "data:") {
		allowedPrefixes := []string{
			"data:video/mp4;base64,",
			"data:video/webm;base64,",
			"data:video/ogg;base64,",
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
