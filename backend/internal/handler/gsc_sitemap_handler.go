package handler

import (
	"bytes"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"blog-backend/internal/model"
	"blog-backend/internal/service"
	"blog-backend/internal/store"
)

const (
	maxURLsPerSitemap = 50000
	sitemapCacheTTL   = 2 * time.Minute
)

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

var publicCompanyPageSlugs = []string{
	"tentang-kami",
	"redaksi",
	"kontak",
	"panduan-kontributor",
}

var publicLegalPageSlugs = []string{
	"pedoman-media-siber",
	"kebijakan-privasi",
	"syarat-ketentuan",
	"disclaimer",
}

type sitemapSnapshot struct {
	Origin             string
	Store              store.Store
	IndexXML           []byte
	AllXML             []byte
	PagesXML           []byte
	LegalXML           []byte
	AuthorsXML         []byte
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
	sitemapGenMu   sync.Mutex
	sitemapCache   = sitemapSnapshot{
		PostsXML:           map[int][]byte{},
		RegenerationStatus: "idle",
	}

	gscStateMu sync.RWMutex
	gscState   = gscRuntimeState{
		ConnectionStatus: "not_checked",
	}
)

func invalidateSitemapCache(targetStore store.Store) {
	sitemapCacheMu.Lock()
	if targetStore == nil || sitemapCache.Store == targetStore {
		sitemapCache = sitemapSnapshot{
			PostsXML:           map[int][]byte{},
			RegenerationStatus: "idle",
		}
	}
	sitemapCacheMu.Unlock()
}

func encodeXMLValidated(v interface{}) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString(xml.Header)
	buf.WriteString("<?xml-stylesheet type=\"text/xsl\" href=\"/sitemap.xsl\"?>\n")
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

	// 1. Pages sitemap (Beranda, Peta Situs Interaktif, & Perusahaan)
	pageURLs := []xmlSitemapURL{
		{Loc: origin + "/"},
		{Loc: origin + "/peta-situs"},
	}
	for _, slug := range publicCompanyPageSlugs {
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

	// 1b. Legal sitemap (Kebijakan & Pedoman)
	legalURLs := make([]xmlSitemapURL, 0, len(publicLegalPageSlugs))
	for _, slug := range publicLegalPageSlugs {
		legalURLs = append(legalURLs, xmlSitemapURL{
			Loc: fmt.Sprintf("%s/halaman/%s", origin, slug),
		})
	}
	legalXML, err := encodeXMLValidated(xmlSitemapURLSet{
		Xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9",
		URLs:  legalURLs,
	})
	if err != nil {
		return sitemapSnapshot{}, err
	}

	// 1c. Authors sitemap (Profil publik penulis aktif dengan username bersih, skip akun internal sistem)
	usersList, _ := h.store.ListUsers()
	userByID := make(map[string]model.User, len(usersList))
	for _, u := range usersList {
		userByID[u.ID] = u
	}
	authorSeen := map[string]bool{}
	var authorURLs []xmlSitemapURL
	for _, a := range articles {
		if a.Status != "published" {
			continue
		}
		if a.SEO != nil && a.SEO.NoIndex {
			continue
		}
		rawID := strings.TrimSpace(a.SubmittedBy)
		if rawID == "" {
			continue
		}
		if rawID == "usr-superadmin-001" || strings.HasPrefix(strings.ToLower(rawID), "usr-admin") {
			continue
		}
		u, exists := userByID[rawID]
		if !exists || u.Status == "suspended" {
			continue
		}
		ident := strings.TrimSpace(u.Username)
		if ident == "" {
			ident = slugifyProfileIdentifier(u.Name)
		}
		if ident == "" || strings.HasPrefix(strings.ToLower(ident), "usr-") {
			continue
		}
		if authorSeen[strings.ToLower(ident)] {
			continue
		}
		authorSeen[strings.ToLower(ident)] = true
		authorURLs = append(authorURLs, xmlSitemapURL{
			Loc: fmt.Sprintf("%s/u/%s", origin, url.PathEscape(ident)),
		})
	}
	authorsXML, err := encodeXMLValidated(xmlSitemapURLSet{
		Xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9",
		URLs:  authorURLs,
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
		{Loc: origin + "/sitemap-legal.xml"},
	}
	if len(authorURLs) > 0 {
		indexEntries = append(indexEntries, xmlSitemapIndexEntry{Loc: origin + "/sitemap-authors.xml"})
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

	allURLs := make([]xmlSitemapURL, 0, len(pageURLs)+len(legalURLs)+len(authorURLs)+len(postURLs))
	allURLs = append(allURLs, pageURLs...)
	allURLs = append(allURLs, legalURLs...)
	allURLs = append(allURLs, authorURLs...)
	allURLs = append(allURLs, postURLs...)
	if len(allURLs) > maxURLsPerSitemap {
		allURLs = allURLs[:maxURLsPerSitemap]
	}
	allXML, err := encodeXMLValidated(xmlSitemapURLSet{
		Xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9",
		URLs:  allURLs,
	})
	if err != nil {
		return sitemapSnapshot{}, err
	}

	now := time.Now().UTC()
	next := sitemapSnapshot{
		Origin:             origin,
		Store:              h.store,
		IndexXML:           indexXML,
		AllXML:             allXML,
		PagesXML:           pagesXML,
		LegalXML:           legalXML,
		AuthorsXML:         authorsXML,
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

func isSitemapCacheFreshLocked(origin string, st store.Store) bool {
	return sitemapCache.Store == st &&
		sitemapCache.Origin == origin &&
		sitemapCache.LastRegeneratedAt != nil &&
		time.Since(*sitemapCache.LastRegeneratedAt) < sitemapCacheTTL &&
		len(sitemapCache.IndexXML) > 0
}

func (h *APIHandler) getOrRegenerateSitemapsForOrigin(origin string) (sitemapSnapshot, error) {
	sitemapCacheMu.RLock()
	if isSitemapCacheFreshLocked(origin, h.store) {
		snap := sitemapCache
		sitemapCacheMu.RUnlock()
		return snap, nil
	}
	sitemapCacheMu.RUnlock()

	sitemapGenMu.Lock()
	defer sitemapGenMu.Unlock()

	sitemapCacheMu.RLock()
	if isSitemapCacheFreshLocked(origin, h.store) {
		snap := sitemapCache
		sitemapCacheMu.RUnlock()
		return snap, nil
	}
	sitemapCacheMu.RUnlock()

	return h.regenerateSitemapsForOrigin(origin)
}

func writeSitemapXMLResponse(w http.ResponseWriter, r *http.Request, payload []byte) {
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400")
	w.Header().Set("CDN-Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400")
	w.Header().Set("Vercel-CDN-Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write(payload)
	}
}

func (h *APIHandler) ServeSitemapXML(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	snap, err := h.getOrRegenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.IndexXML
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			writeSitemapXMLResponse(w, r, fallback)
			return
		}
		http.Error(w, "Gagal membuat sitemap index", http.StatusInternalServerError)
		return
	}
	writeSitemapXMLResponse(w, r, snap.IndexXML)
}

func (h *APIHandler) ServeSitemapAllXML(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	snap, err := h.getOrRegenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.AllXML
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			writeSitemapXMLResponse(w, r, fallback)
			return
		}
		http.Error(w, "Gagal membuat sitemap lengkap", http.StatusInternalServerError)
		return
	}
	writeSitemapXMLResponse(w, r, snap.AllXML)
}

func (h *APIHandler) ServeSitemapPagesXML(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	snap, err := h.getOrRegenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.PagesXML
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			writeSitemapXMLResponse(w, r, fallback)
			return
		}
		http.Error(w, "Gagal membuat sitemap halaman", http.StatusInternalServerError)
		return
	}
	writeSitemapXMLResponse(w, r, snap.PagesXML)
}

func (h *APIHandler) ServeSitemapLegalXML(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	snap, err := h.getOrRegenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.LegalXML
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			writeSitemapXMLResponse(w, r, fallback)
			return
		}
		http.Error(w, "Gagal membuat sitemap legal", http.StatusInternalServerError)
		return
	}
	writeSitemapXMLResponse(w, r, snap.LegalXML)
}

func (h *APIHandler) ServeSitemapAuthorsXML(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	snap, err := h.getOrRegenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.AuthorsXML
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			writeSitemapXMLResponse(w, r, fallback)
			return
		}
		http.Error(w, "Gagal membuat sitemap penulis", http.StatusInternalServerError)
		return
	}
	writeSitemapXMLResponse(w, r, snap.AuthorsXML)
}

func (h *APIHandler) ServeSitemapXSL(w http.ResponseWriter, r *http.Request) {
	xsl := `<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="2.0"
  xmlns:html="http://www.w3.org/TR/REC-html40"
  xmlns:sitemap="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html xmlns="http://www.w3.org/1999/xhtml" lang="id">
      <head>
        <title>XML Sitemap — ADT Blog</title>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style type="text/css">
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #101828; background: #F9FAFB; margin: 0; padding: 32px 16px; }
          .wrap { max-width: 980px; margin: 0 auto; background: #FFFFFF; border: 1px solid #EAECF0; border-radius: 20px; overflow: hidden; box-shadow: 0 1px 3px rgba(16,24,40,0.06); }
          .head { padding: 28px 32px; background: linear-gradient(135deg, #0C111D 0%, #1D2939 60%, #0044ff 100%); color: #FFFFFF; }
          .brand { font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.8; margin-bottom: 6px; }
          .head h1 { margin: 0; font-size: 22px; font-weight: 800; }
          .head p { margin: 8px 0 0; font-size: 13px; line-height: 1.6; color: #E2E8F0; }
          .head a { color: #93C5FD; text-decoration: underline; font-weight: 600; }
          .meta { padding: 14px 32px; background: #F8FAFC; border-bottom: 1px solid #EAECF0; font-size: 13px; color: #475467; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
          .meta strong { color: #101828; }
          table { width: 100%; border-collapse: collapse; }
          th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #667085; padding: 12px 32px; border-bottom: 1px solid #EAECF0; background: #FFFFFF; }
          td { padding: 13px 32px; border-bottom: 1px solid #F2F4F7; font-size: 13px; }
          tr:hover td { background: #F9FAFB; }
          td a { color: #0044ff; text-decoration: none; font-weight: 600; word-break: break-all; }
          td a:hover { text-decoration: underline; }
          .date { color: #667085; white-space: nowrap; font-family: ui-monospace, monospace; font-size: 12px; }
          .foot { padding: 16px 32px; font-size: 12px; color: #667085; background: #F9FAFB; }
          @media (max-width: 640px) { .head, .meta, th, td, .foot { padding-left: 16px; padding-right: 16px; } }
        </style>
      </head>
      <body>
        <div class="wrap">
          <div class="head">
            <div class="brand">ADT Blog · AplikasiDagang.net</div>
            <xsl:choose>
              <xsl:when test="sitemap:sitemapindex">
                <h1>XML Sitemap Index</h1>
              </xsl:when>
              <xsl:otherwise>
                <h1>XML Sitemap</h1>
              </xsl:otherwise>
            </xsl:choose>
            <p>
              Indeks resmi halaman publik sesuai standar <a href="https://www.sitemaps.org/" target="_blank" rel="noreferrer">sitemaps.org</a>.
              Untuk direktori hierarki interaktif dan pencarian URL, buka <a href="/peta-situs">Peta Situs Interaktif</a>.
            </p>
          </div>
          <xsl:if test="sitemap:sitemapindex">
            <div class="meta">
              <span>File XML Sitemap Index ini memuat <strong><xsl:value-of select="count(sitemap:sitemapindex/sitemap:sitemap)"/> sub-sitemap</strong>.</span>
              <span>Klik sub-sitemap di bawah untuk melihat daftar URL-nya.</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Sub-Sitemap</th>
                  <th>Last Modified</th>
                </tr>
              </thead>
              <tbody>
                <xsl:for-each select="sitemap:sitemapindex/sitemap:sitemap">
                  <tr>
                    <td><a href="{sitemap:loc}"><xsl:value-of select="sitemap:loc"/></a></td>
                    <td class="date"><xsl:value-of select="sitemap:lastmod"/></td>
                  </tr>
                </xsl:for-each>
              </tbody>
            </table>
          </xsl:if>
          <xsl:if test="sitemap:urlset">
            <div class="meta">
              <span>Sub-sitemap ini memuat <strong><xsl:value-of select="count(sitemap:urlset/sitemap:url)"/> URL</strong>.</span>
              <a href="/sitemap.xml">&#8592; Kembali ke Sitemap Index</a>
            </div>
            <table>
              <thead>
                <tr>
                  <th>URL</th>
                  <th>Last Modified</th>
                </tr>
              </thead>
              <tbody>
                <xsl:for-each select="sitemap:urlset/sitemap:url">
                  <tr>
                    <td><a href="{sitemap:loc}"><xsl:value-of select="sitemap:loc"/></a></td>
                    <td class="date"><xsl:value-of select="sitemap:lastmod"/></td>
                  </tr>
                </xsl:for-each>
              </tbody>
            </table>
          </xsl:if>
          <div class="foot">
            Portal Publikasi &amp; Inovasi — AplikasiDagang.net (sardeka.my.id)
          </div>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>`
	w.Header().Set("Content-Type", "text/xsl; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write([]byte(xsl))
}

func (h *APIHandler) ServeSitemapPostsXML(w http.ResponseWriter, r *http.Request) {
	pageStr := strings.TrimSuffix(strings.TrimSpace(r.PathValue("page")), ".xml")
	pageNum, err := strconv.Atoi(pageStr)
	if err != nil || pageNum < 1 {
		pageNum = 1
	}

	origin := requestOrigin(r)
	snap, err := h.getOrRegenerateSitemapsForOrigin(origin)
	if err != nil {
		sitemapCacheMu.RLock()
		fallback := sitemapCache.PostsXML[pageNum]
		sitemapCacheMu.RUnlock()
		if len(fallback) > 0 {
			writeSitemapXMLResponse(w, r, fallback)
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
	writeSitemapXMLResponse(w, r, chunk)
}

func (h *APIHandler) ServeRobotsTxt(w http.ResponseWriter, r *http.Request) {
	origin := requestOrigin(r)
	body := fmt.Sprintf(
		"User-agent: *\nAllow: /\nAllow: /api/articles\nAllow: /api/categories\nAllow: /api/cms\nAllow: /api/brand/favicon\nAllow: /api/manifest.webmanifest\nAllow: /api/hero-settings\nAllow: /api/seo/resolve\nAllow: /api/uploads/\nAllow: /api/profiles/\nAllow: /api/reels\nAllow: /api/tags\nAllow: /api/ads/active\nAllow: /api/ads/creatives/\nDisallow: /admin\nDisallow: /super-admin\nDisallow: /dashboard\nDisallow: /api/\n\nSitemap: %s/sitemap.xml\n",
		strings.TrimRight(origin, "/"),
	)
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600, s-maxage=3600")
	w.Header().Set("CDN-Cache-Control", "public, s-maxage=3600")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write([]byte(body))
	}
}

func (h *APIHandler) loadPersistedGSCState() gscRuntimeState {
	gscStateMu.Lock()
	defer gscStateMu.Unlock()

	if gscState.LastCheckedAt == nil && gscState.LastSubmittedAt == nil {
		if raw, err := h.store.GetGSCStateJSON(); err == nil && len(raw) > 0 {
			var loaded gscRuntimeState
			if json.Unmarshal(raw, &loaded) == nil && loaded.ConnectionStatus != "" {
				gscState = loaded
			}
		}
	}
	return gscState
}

func (h *APIHandler) persistGSCStateLocked() {
	if b, err := json.Marshal(gscState); err == nil {
		_ = h.store.SaveGSCStateJSON(b)
	}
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

	rt := h.loadPersistedGSCState()

	// Auto-hydrate from live Google API if cold/uninitialized and credentials exist
	if client != nil && client.IsConfigured() && rt.ConnectionStatus == "not_checked" {
		now := time.Now().UTC()
		matched, _, testErr := client.TestConnection(r.Context())
		statusObj, _ := client.GetSitemapStatus(r.Context(), sitemapURL)
		gscStateMu.Lock()
		gscState.LastCheckedAt = &now
		if testErr == nil && matched != nil {
			gscState.ConnectionStatus = "connected"
			gscState.PermissionLevel = matched.PermissionLevel
			gscState.LastError = ""
		} else if testErr != nil {
			gscState.ConnectionStatus = "error"
			gscState.LastError = testErr.Error()
		}
		if statusObj != nil {
			gscState.GoogleStatus = statusObj
			gscState.SubmittedState = "Terkirim"
		}
		h.persistGSCStateLocked()
		rt = gscState
		gscStateMu.Unlock()
	}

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
		h.persistGSCStateLocked()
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
	h.persistGSCStateLocked()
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
		h.persistGSCStateLocked()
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
	h.persistGSCStateLocked()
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
		h.persistGSCStateLocked()
		gscStateMu.Unlock()
		h.writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}

	gscStateMu.Lock()
	gscState.GoogleStatus = statusObj
	if statusObj != nil {
		gscState.SubmittedState = "Terkirim"
	}
	gscState.LastError = ""
	h.persistGSCStateLocked()
	gscStateMu.Unlock()

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"googleStatus": statusObj,
	})
}
