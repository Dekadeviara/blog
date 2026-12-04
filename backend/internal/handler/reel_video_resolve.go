package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

type resolvedReelMedia struct {
	Kind         string `json:"kind"` // "video" | "fallback"
	VideoURL     string `json:"videoUrl,omitempty"`
	ThumbnailURL string `json:"thumbnailUrl,omitempty"`
	Provider     string `json:"provider,omitempty"`
}

type cachedReelMedia struct {
	value     resolvedReelMedia
	expiresAt time.Time
}

var (
	reelMediaCacheMu sync.RWMutex
	reelMediaCache   = make(map[string]cachedReelMedia)
	ogVideoRegex     = regexp.MustCompile(`(?i)<meta[^>]+(?:property|name)=["'](?:og:video:secure_url|og:video:url|og:video)["'][^>]+content=["']([^"']+)["']`)
	ogVideoRevRegex  = regexp.MustCompile(`(?i)<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:video:secure_url|og:video:url|og:video)["']`)
	xStatusRegex     = regexp.MustCompile(`^/([^/]+)/status/(\d+)`)
)

func isBlockedResolveIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	return ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() || ip.IsMulticast()
}

func isPublicResolveHost(rawHost string) bool {
	host := strings.ToLower(strings.TrimSpace(rawHost))
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return false
	}
	if ip := net.ParseIP(host); ip != nil {
		return !isBlockedResolveIP(ip)
	}
	return true
}

func newSafeReelHTTPClient(timeout time.Duration) *http.Client {
	dialer := &net.Dialer{Timeout: 5 * time.Second}
	transport := &http.Transport{
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			if !isPublicResolveHost(host) {
				return nil, errors.New("blocked private host")
			}
			ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
			if err != nil || len(ips) == 0 {
				return nil, errors.New("dns lookup failed")
			}
			for _, ipAddr := range ips {
				if isBlockedResolveIP(ipAddr.IP) {
					return nil, errors.New("blocked non-public ip")
				}
			}
			return dialer.DialContext(ctx, network, net.JoinHostPort(ips[0].IP.String(), port))
		},
	}
	return &http.Client{
		Timeout:   timeout,
		Transport: transport,
	}
}

func resolveTikTokDirectMP4(rawURL string) (resolvedReelMedia, bool) {
	client := newSafeReelHTTPClient(9 * time.Second)
	apiURL := "https://www.tikwm.com/api/?url=" + url.QueryEscape(rawURL)
	req, err := http.NewRequest(http.MethodGet, apiURL, nil)
	if err != nil {
		return resolvedReelMedia{}, false
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
	req.Header.Set("Accept", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return resolvedReelMedia{}, false
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return resolvedReelMedia{}, false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	if err != nil {
		return resolvedReelMedia{}, false
	}
	var payload struct {
		Code int `json:"code"`
		Data struct {
			Play   string `json:"play"`
			HDPlay string `json:"hdplay"`
			Cover  string `json:"cover"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil || payload.Code != 0 {
		return resolvedReelMedia{}, false
	}
	videoURL := strings.TrimSpace(payload.Data.Play)
	if videoURL == "" {
		videoURL = strings.TrimSpace(payload.Data.HDPlay)
	}
	if strings.HasPrefix(videoURL, "/") {
		videoURL = "https://www.tikwm.com" + videoURL
	}
	if !strings.HasPrefix(videoURL, "https://") && !strings.HasPrefix(videoURL, "http://") {
		return resolvedReelMedia{}, false
	}
	return resolvedReelMedia{
		Kind:         "video",
		VideoURL:     videoURL,
		ThumbnailURL: strings.TrimSpace(payload.Data.Cover),
		Provider:     "TikTok",
	}, true
}

func resolveXTwitterDirectMP4(parsed *url.URL) (resolvedReelMedia, bool) {
	matches := xStatusRegex.FindStringSubmatch(parsed.Path)
	if len(matches) < 3 {
		return resolvedReelMedia{}, false
	}
	client := newSafeReelHTTPClient(8 * time.Second)
	apiURL := "https://api.fxtwitter.com/" + url.PathEscape(matches[1]) + "/status/" + url.PathEscape(matches[2])
	req, err := http.NewRequest(http.MethodGet, apiURL, nil)
	if err != nil {
		return resolvedReelMedia{}, false
	}
	req.Header.Set("User-Agent", "sardeka-reels-resolver/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return resolvedReelMedia{}, false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return resolvedReelMedia{}, false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	if err != nil {
		return resolvedReelMedia{}, false
	}
	var payload struct {
		Code  int `json:"code"`
		Tweet struct {
			Media struct {
				Videos []struct {
					URL          string `json:"url"`
					ThumbnailURL string `json:"thumbnail_url"`
				} `json:"videos"`
			} `json:"media"`
		} `json:"tweet"`
	}
	if err := json.Unmarshal(body, &payload); err != nil || len(payload.Tweet.Media.Videos) == 0 {
		return resolvedReelMedia{}, false
	}
	v := payload.Tweet.Media.Videos[0]
	if strings.TrimSpace(v.URL) == "" {
		return resolvedReelMedia{}, false
	}
	return resolvedReelMedia{
		Kind:         "video",
		VideoURL:     strings.TrimSpace(v.URL),
		ThumbnailURL: strings.TrimSpace(v.ThumbnailURL),
		Provider:     "X",
	}, true
}

func resolveDirectOrOGVideo(rawURL string) (resolvedReelMedia, bool) {
	client := newSafeReelHTTPClient(7 * time.Second)
	req, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		return resolvedReelMedia{}, false
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,video/*;q=0.9,*/*;q=0.8")

	resp, err := client.Do(req)
	if err != nil {
		return resolvedReelMedia{}, false
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 400 {
		return resolvedReelMedia{}, false
	}

	ct := strings.ToLower(resp.Header.Get("Content-Type"))
	if strings.HasPrefix(ct, "video/") {
		finalURL := rawURL
		if resp.Request != nil && resp.Request.URL != nil {
			finalURL = resp.Request.URL.String()
		}
		return resolvedReelMedia{
			Kind:     "video",
			VideoURL: finalURL,
		}, true
	}

	if strings.Contains(ct, "text/html") {
		body, err := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
		if err != nil {
			return resolvedReelMedia{}, false
		}
		htmlStr := string(body)
		var found string
		if m := ogVideoRegex.FindStringSubmatch(htmlStr); len(m) > 1 {
			found = strings.ReplaceAll(strings.TrimSpace(m[1]), "&amp;", "&")
		} else if m := ogVideoRevRegex.FindStringSubmatch(htmlStr); len(m) > 1 {
			found = strings.ReplaceAll(strings.TrimSpace(m[1]), "&amp;", "&")
		}
		if strings.HasPrefix(found, "https://") || strings.HasPrefix(found, "http://") {
			if p, err := url.Parse(found); err == nil && isPublicResolveHost(p.Hostname()) {
				lowerPath := strings.ToLower(p.Path)
				if strings.Contains(lowerPath, ".mp4") || strings.Contains(lowerPath, ".webm") || strings.Contains(lowerPath, ".m4v") || strings.Contains(found, "mime_type=video") {
					return resolvedReelMedia{
						Kind:     "video",
						VideoURL: found,
					}, true
				}
			}
		}
	}
	return resolvedReelMedia{}, false
}

func (h *APIHandler) ResolveReelVideo(w http.ResponseWriter, r *http.Request) {
	rawURL := strings.TrimSpace(r.URL.Query().Get("url"))
	cleanURL, ok := sanitizePublicLinkURL(rawURL)
	if !ok || cleanURL == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL video tidak valid"})
		return
	}
	parsed, err := url.Parse(cleanURL)
	if err != nil || !isPublicResolveHost(parsed.Hostname()) {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Host video tidak valid"})
		return
	}

	reelMediaCacheMu.RLock()
	if cached, exists := reelMediaCache[cleanURL]; exists && time.Now().Before(cached.expiresAt) {
		reelMediaCacheMu.RUnlock()
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"data":    cached.value,
		})
		return
	}
	reelMediaCacheMu.RUnlock()

	host := strings.ToLower(strings.TrimPrefix(parsed.Hostname(), "www."))
	result := resolvedReelMedia{Kind: "fallback"}

	if host == "tiktok.com" || strings.HasSuffix(host, ".tiktok.com") {
		if res, ok := resolveTikTokDirectMP4(cleanURL); ok {
			result = res
		}
	} else if host == "x.com" || host == "twitter.com" || host == "mobile.twitter.com" {
		if res, ok := resolveXTwitterDirectMP4(parsed); ok {
			result = res
		}
	} else if host != "youtube.com" && host != "youtu.be" && host != "m.youtube.com" && host != "drive.google.com" && host != "vimeo.com" && host != "loom.com" {
		if res, ok := resolveDirectOrOGVideo(cleanURL); ok {
			result = res
		}
	}

	ttl := 20 * time.Minute
	if result.Kind == "fallback" {
		ttl = 2 * time.Minute
	}
	reelMediaCacheMu.Lock()
	if len(reelMediaCache) > 200 {
		reelMediaCache = make(map[string]cachedReelMedia)
	}
	reelMediaCache[cleanURL] = cachedReelMedia{
		value:     result,
		expiresAt: time.Now().Add(ttl),
	}
	reelMediaCacheMu.Unlock()

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    result,
	})
}
