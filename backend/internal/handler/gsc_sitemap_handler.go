package handler

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"blog-backend/internal/service"
)

const maxURLsPerSitemap = 50000

type xmlSitemapURL struct {
	Loc     string `xml:"loc"`
	LastMod string `xml:"lastmod,omitempty"`
}

type xmlSitemapURLSet struct {
	XMLName xml.Name        `xml:"urlset"`
	Xmlns   string          `xml:"xmlns,attr"`
	URLs    []xmlSitemapURL `xml:"url"`
}

type xmlSitemapIndexEntry struct {
	Loc     string `xml:"loc"`
	LastMod string `xml:"lastmod,omitempty"`
}

type xmlSitemapIndex struct {
	XMLName  xml.Name               `xml:"sitemapindex"`
	Xmlns    string                 `xml:"xmlns,attr"`
	Sitemaps []xmlSitemapIndexEntry `xml:"sitemap"`
}

var publicInfoPageSlugs = []string{
	"tentang-kami",
	"redaksi",
	"kontak",
	"panduan-kontributor",
	"pedoman-media-siber",
	"kebijakan-privasi",
	"syarat-ketentuan",
	"disclaimer",
}

type sitemapSnapshot struct {
	IndexXML           []byte
	PagesXML           []byte
	PostsXML           map[int][]byte
	TotalPosts         int
	LastRegeneratedAt  *time.Time
	RegenerationStatus string
	RegenerationError  string
}

type gscRuntimeState struct {
	ConnectionStatus string                   `json:"connectionStatus"`
	LastCheckedAt    *time.Time               `json:"lastCheckedAt,omitempty"`
	PermissionLevel  string                   `json:"permissionLevel,omitempty"`
	LastError        string                   `json:"lastError,omitempty"`
	SubmittedState   string                   `json:"submittedState,omitempty"`
	LastSubmittedAt  *time.Time               `json:"lastSubmittedAt,omitempty"`
	GoogleStatus     *service.GSCSitemapStatus `json:"googleStatus,omitempty"`
}

var (
	sitemapCacheMu sync.RWMutex
	sitemapCache   = sitemapSnapshot{
		PostsXML:           map[int][]byte{},
		RegenerationStatus: "idle",
	}

	gscStateMu sync.RWMutex
	gscState   = gscRuntimeState{
		ConnectionStatus: "not_checked",
	}
)

func encodeXMLValidated(v interface{}) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString(xml.Header)
	if err := xml.NewEncoder(&buf).Encode(v); err != nil {
		return nil, err
	}
	b := buf.Bytes()
	// Validate well-formed XML before activating snapshot
	dec := xml.NewDecoder(bytes.NewReader(b))
	for {
		if _, err := dec.Token(); err != nil {
			if err.Error() == "EOF" {
				break
			}
			return nil, err
		}
	}
	return b, nil
}

func (h *APIHandler) regenerateSitemapsForOrigin(origin string) (sitemapSnapshot, error) {
	_, _ = h.store.PublishDueScheduledArticles()
	articles, err := h.store.ListArticles("", "")
	if err != nil {
		sitemapCacheMu.Lock()
		sitemapCache.RegenerationStatus = "failed"
		sitemapCache.RegenerationError = err.Error()
		snap := sitemapCache
		sitemapCacheMu.Unlock()
		return snap, err
	}

	// 1. Pages sitemap
	pageURLs := []xmlSitemapURL{{Loc: origin + "/"}}
	for _, slug := range publicInfoPageSlugs {
		pageURLs = append(pageURLs, xmlSitemapURL{
			Loc: fmt.Sprintf("%s/halaman/%s", origin, slug),
		})
	}
	pagesXML, err := encodeXMLValidated(xmlSitemapURLSet{
		Xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9",
		URLs:  pageURLs,
	})
	if err != nil {
		return sitemapSnapshot{}, err
	}

	// 2. Posts sitemap (chunked at 50,000 URLs)
	var postURLs []xmlSitemapURL
	var latestPostMod time.Time
	for _, a := range articles {
		if a.Status != "published" {
			continue
		}
		selfURL := fmt.Sprintf("%s/%s/", origin, strings.Trim(a.Slug, "/"))
		if a.SEO != nil {
			if a.SEO.NoIndex {
				continue
			}
			can := strings.TrimSpace(a.SEO.CanonicalURL)
			if can != "" && strings.TrimRight(can, "/") != strings.TrimRight(selfURL, "/") {
				continue
			}
		}
		modTime := a.PublishedAt.UTC()
		if a.UpdatedAt != nil && !a.UpdatedAt.IsZero() {
			modTime = a.UpdatedAt.UTC()
		}
		if modTime.After(latestPostMod) {
			latestPostMod = modTime
		}
		postURLs = append(postURLs, xmlSitemapURL{
			Loc:     selfURL,
			LastMod: modTime.Format(time.RFC3339),
		})
	}

	postsChunks := map[int][]byte{}
	pageCount := 1
	if len(postURLs) > 0 {
		pageCount = (len(postURLs) + maxURLsPerSitemap - 1) / maxURLsPerSitemap
	}
	for p := 1; p <= pageCount; p++ {
		start := (p - 1) * maxURLsPerSitemap
		end := start + maxURLsPerSitemap
		if end > len(postURLs) {
			end = len(postURLs)
		}
		var slice []xmlSitemapURL
		if start < len(postURLs) {
			slice = postURLs[start:end]
		}
		chunkXML, err := encodeXMLValidated(xmlSitemapURLSet{
			Xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9",
			URLs:  slice,
		})
		if err != nil {
			return sitemapSnapshot{}, err
		}
		postsChunks[p] = chunkXML
	}

	// 3. Sitemap index
	indexEntries := []xmlSitemapIndexEntry{
		{Loc: origin + "/sitemap-pages.xml"},
	}
	latestStr := ""
	if !latestPostMod.IsZero() {
		latestStr = latestPostMod.Format(time.RFC3339)
	}
	for p := 1; p <= pageCount; p++ {
		indexEntries = append(indexEntries, xmlSitemapIndexEntry{
			Loc:     fmt.Sprintf("%s/sitemap-posts-%d.xml", origin, p),
			LastMod: latestStr,
		})
	}
	indexXML, err := encodeXMLValidated(xmlSitemapIndex{
		Xmlns:    "http://www.sitemaps.org/schemas/sitemap/0.9",
		Sitemaps: indexEntries,
	})
	if err != nil {
		return sitemapSnapshot{}, err
	}

	now := time.Now().UTC()
	next := sitemapSnapshot{
		IndexXML:           indexXML,
		PagesXML:           pagesXML,
		PostsXML:           postsChunks,
		TotalPosts:         len(postURLs),
		LastRegeneratedAt:  &now,
		RegenerationStatus: "success",
		RegenerationError:  "",
	}

	sitemapCacheMu.Lock()
	sitemapCache = next
	sitemapCacheMu.Unlock()

	return next, nil
}

func (h *APIHandler) ServeSitemapXML(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	snap, err := h.regenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.IndexXML
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			w.Header().Set("Content-Type", "application/xml; charset=utf-8")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(fallback)
			return
		}
		http.Error(w, "Gagal membuat sitemap index", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(snap.IndexXML)
}

func (h *APIHandler) ServeSitemapPagesXML(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	snap, err := h.regenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.PagesXML
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			w.Header().Set("Content-Type", "application/xml; charset=utf-8")
			_, _ = w.Write(fallback)
			return
		}
		http.Error(w, "Gagal membuat sitemap halaman", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write(snap.PagesXML)
}

func (h *APIHandler) ServeSitemapPostsXML(w http.ResponseWriter, r *http.Request) {
	pageStr := strings.TrimSuffix(strings.TrimSpace(r.PathValue("page")), ".xml")
	pageNum, err := strconv.Atoi(pageStr)
	if err != nil || pageNum < 1 {
		pageNum = 1
	}

	origin := requestOrigin(r)
	snap, err := h.regenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.PostsXML[pageNum]
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			w.Header().Set("Content-Type", "application/xml; charset=utf-8")
			_, _ = w.Write(fallback)
			return
		}
		http.Error(w, "Gagal membuat sitemap artikel", http.StatusInternalServerError)
		return
	}

	chunk, ok := snap.PostsXML[pageNum]
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write(chunk)
}

func (h *APIHandler) ServeRobotsTxt(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	body := fmt.Sprintf(
		"User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /super-admin\nDisallow: /api/\n\nSitemap: %s/sitemap.xml\n",
		strings.TrimRight(origin, "/"),
	)
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write([]byte(body))
}

func (h *APIHandler) AdminGetGSCStatus(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAdmin(w, r); !ok {
		return
	}

	client, cfgErr := service.NewGSCClientFromEnv()
	origin := requestOrigin(r)
	sitemapURL := strings.TrimRight(origin, "/") + "/sitemap.xml"

	sitemapCacheMu.RLock()
	snap := sitemapCache
	sitemapCacheMu.RUnlock()

	if snap.LastRegeneratedAt == nil {
		if fresh, err := h.regenerateSitemapsForOrigin(origin); err == nil {
			snap = fresh
		}
	}

	gscStateMu.RLock()
	rt := gscState
	gscStateMu.RUnlock()

	errMsg := rt.LastError
	if cfgErr != nil {
		errMsg = cfgErr.Error()
	}

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"configured":         client != nil && client.IsConfigured(),
		"siteUrl":            client.SiteURL(),
		"clientEmail":        client.ClientEmail(),
		"sitemapUrl":         sitemapURL,
		"lastRegeneratedAt":  snap.LastRegeneratedAt,
		"regenerationStatus": snap.RegenerationStatus,
		"regenerationError":  snap.RegenerationError,
		"totalIndexedPosts":  snap.TotalPosts,
		"connectionStatus":   rt.ConnectionStatus,
		"lastCheckedAt":      rt.LastCheckedAt,
		"permissionLevel":    rt.PermissionLevel,
		"submittedState":     rt.SubmittedState,
		"lastSubmittedAt":    rt.LastSubmittedAt,
		"googleStatus":       rt.GoogleStatus,
		"lastError":          errMsg,
	})
}

func (h *APIHandler) AdminRegenerateSitemap(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAdmin(w, r); !ok {
		return
	}
	origin := requestOrigin(r)
	snap, err := h.regenerateSitemapsForOrigin(origin)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error": "Regenerasi sitemap gagal; versi valid terakhir tetap dipertahankan.",
		})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":            snap.RegenerationStatus,
		"lastRegeneratedAt": snap.LastRegeneratedAt,
		"totalPosts":        snap.TotalPosts,
	})
}

func (h *APIHandler) AdminTestGSCConnection(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAdmin(w, r); !ok {
		return
	}
	client, err := service.NewGSCClientFromEnv()
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	now := time.Now().UTC()
	matched, sites, testErr := client.TestConnection(r.Context())

	gscStateMu.Lock()
	gscState.LastCheckedAt = &now
	if testErr != nil {
		gscState.ConnectionStatus = "error"
		gscState.LastError = testErr.Error()
		gscStateMu.Unlock()
		h.writeJSON(w, http.StatusBadGateway, map[string]interface{}{
			"error":          testErr.Error(),
			"visibleSites":   sites,
			"lastCheckedAt":  now,
		})
		return
	}
	gscState.ConnectionStatus = "connected"
	gscState.PermissionLevel = matched.PermissionLevel
	gscState.LastError = ""
	gscStateMu.Unlock()

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"connectionStatus": "connected",
		"siteUrl":          matched.SiteURL,
		"permissionLevel":  matched.PermissionLevel,
		"lastCheckedAt":    now,
		"visibleSites":     sites,
	})
}

func (h *APIHandler) AdminSubmitGSCSitemap(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAdmin(w, r); !ok {
		return
	}
	client, err := service.NewGSCClientFromEnv()
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	origin := requestOrigin(r)
	feedpath := strings.TrimRight(origin, "/") + "/sitemap.xml"

	if err := client.SubmitSitemap(r.Context(), feedpath); err != nil {
		gscStateMu.Lock()
		gscState.LastError = err.Error()
		gscStateMu.Unlock()
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}

	now := time.Now().UTC()
	statusObj, _ := client.GetSitemapStatus(r.Context(), feedpath)

	gscStateMu.Lock()
	gscState.SubmittedState = "Terkirim"
	gscState.LastSubmittedAt = &now
	gscState.LastError = ""
	if statusObj != nil {
		gscState.GoogleStatus = statusObj
	}
	gscStateMu.Unlock()

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"submittedState":  "Terkirim",
		"lastSubmittedAt": now,
		"sitemapUrl":      feedpath,
		"googleStatus":    statusObj,
	})
}

func (h *APIHandler) AdminRefreshGSCStatus(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAdmin(w, r); !ok {
		return
	}
	client, err := service.NewGSCClientFromEnv()
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	origin := requestOrigin(r)
	feedpath := strings.TrimRight(origin, "/") + "/sitemap.xml"

	statusObj, err := client.GetSitemapStatus(r.Context(), feedpath)
	if err != nil {
		gscStateMu.Lock()
		gscState.LastError = err.Error()
		gscStateMu.Unlock()
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}

	gscStateMu.Lock()
	gscState.GoogleStatus = statusObj
	gscState.LastError = ""
	gscStateMu.Unlock()

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"googleStatus": statusObj,
	})
}
