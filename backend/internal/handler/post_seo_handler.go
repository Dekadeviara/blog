package handler

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"net"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"blog-backend/internal/model"
)

var htmlTagStripRe = regexp.MustCompile(`<[^>]*>`)

func randomSEOHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func stripHTMLAndMarkdown(s string) string {
	clean := htmlTagStripRe.ReplaceAllString(s, " ")
	clean = strings.ReplaceAll(clean, "#", " ")
	clean = strings.ReplaceAll(clean, "*", " ")
	clean = strings.ReplaceAll(clean, "`", " ")
	clean = strings.Join(strings.Fields(clean), " ")
	return strings.TrimSpace(clean)
}

func isSafePublicOriginHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "" || strings.ContainsAny(h, "/\\ \t\r\n@?#") {
		return false
	}
	hostname := h
	if parsedHost, _, err := net.SplitHostPort(h); err == nil {
		hostname = parsedHost
	}
	if hostname == "www.sardeka.my.id" || hostname == "sardeka.my.id" || strings.HasSuffix(hostname, ".vercel.app") {
		return true
	}
	if os.Getenv("VERCEL") == "" && (hostname == "localhost" || hostname == "127.0.0.1") {
		return true
	}
	for _, envKey := range []string{"SITE_URL", "VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL"} {
		if v := strings.TrimSpace(os.Getenv(envKey)); v != "" {
			v = strings.TrimPrefix(strings.TrimPrefix(strings.ToLower(v), "https://"), "http://")
			v = strings.TrimRight(v, "/")
			if v != "" && h == v {
				return true
			}
		}
	}
	return false
}

func requestOrigin(r *http.Request) string {
	trustProxy := os.Getenv("VERCEL") != "" || strings.EqualFold(strings.TrimSpace(os.Getenv("TRUST_PROXY")), "true")
	host := strings.TrimSpace(r.Host)
	if trustProxy {
		if h := strings.TrimSpace(r.Header.Get("X-Forwarded-Host")); h != "" {
			host = strings.TrimSpace(strings.Split(h, ",")[0])
		}
	}
	if !isSafePublicOriginHost(host) {
		host = "www.sardeka.my.id"
	} else if strings.EqualFold(host, "sardeka.my.id") {
		host = "www.sardeka.my.id"
	}

	proto := "https"
	if os.Getenv("VERCEL") == "" && (strings.HasPrefix(strings.ToLower(host), "localhost") || strings.HasPrefix(strings.ToLower(host), "127.0.0.1")) {
		if r.TLS == nil {
			proto = "http"
		}
		if trustProxy {
			if p := strings.ToLower(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto"))); p == "http" || p == "https" {
				proto = p
			}
		}
	}
	return fmt.Sprintf("%s://%s", proto, host)
}

func (h *APIHandler) buildEffectiveSEO(a *model.Article, siteName, logoURL, origin string) map[string]interface{} {
	selfURL := fmt.Sprintf("%s/%s/", origin, strings.Trim(a.Slug, "/"))
	seo := model.PostSEO{SchemaType: "BlogPosting"}
	if a.SEO != nil {
		seo = *a.SEO
	}
	if seo.SchemaType == "" {
		seo.SchemaType = "BlogPosting"
	}
	effTitle := strings.TrimSpace(seo.SEOTitle)
	if effTitle == "" {
		effTitle = fmt.Sprintf("%s — %s", a.Title, siteName)
	}
	effDesc := strings.TrimSpace(seo.MetaDescription)
	if effDesc == "" {
		effDesc = strings.TrimSpace(a.Summary)
	}
	if effDesc == "" {
		plain := stripHTMLAndMarkdown(a.Content)
		runes := []rune(plain)
		if len(runes) > 160 {
			effDesc = strings.TrimSpace(string(runes[:157])) + "..."
		} else {
			effDesc = plain
		}
	}
	canonical := strings.TrimSpace(seo.CanonicalURL)
	if canonical == "" {
		canonical = selfURL
	}
	ogTitle := strings.TrimSpace(seo.OGTitle)
	if ogTitle == "" {
		ogTitle = effTitle
	}
	ogDesc := strings.TrimSpace(seo.OGDescription)
	if ogDesc == "" {
		ogDesc = effDesc
	}
	ogImage := strings.TrimSpace(seo.OGImage)
	if ogImage == "" {
		ogImage = strings.TrimSpace(a.CoverImage)
	}
	if strings.HasPrefix(ogImage, "/") {
		ogImage = origin + ogImage
	}
	robots := "index, follow"
	if seo.NoIndex || a.Status != "published" {
		robots = "noindex, nofollow"
	}
	jsonLD := map[string]interface{}{
		"@context": "https://schema.org",
		"@type":    seo.SchemaType,
		"headline": a.Title,
		"description": effDesc,
		"image":    ogImage,
		"author": map[string]interface{}{
			"@type": "Person",
			"name":  a.Author.Name,
		},
		"publisher": map[string]interface{}{
			"@type": "Organization",
			"name":  siteName,
			"url":   origin + "/",
			"logo": map[string]interface{}{
				"@type": "ImageObject",
				"url":   logoURL,
			},
		},
		"datePublished":    a.PublishedAt.UTC().Format(time.RFC3339),
		"mainEntityOfPage": canonical,
	}
	if a.UpdatedAt != nil {
		jsonLD["dateModified"] = a.UpdatedAt.UTC().Format(time.RFC3339)
	}

	return map[string]interface{}{
		"title":       effTitle,
		"description": effDesc,
		"canonical":   canonical,
		"selfUrl":     selfURL,
		"robots":      robots,
		"ogTitle":     ogTitle,
		"ogDesc":      ogDesc,
		"ogImage":     ogImage,
		"jsonLd":      jsonLD,
	}
}

func (h *APIHandler) PublishScheduledArticlesWorker(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	n, err := h.store.PublishDueScheduledArticles()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":        true,
		"publishedCount": n,
	})
}

func (h *APIHandler) AdminBulkArticlesAction(w http.ResponseWriter, r *http.Request) {
	admin, ok := h.requirePermission(w, r, "articles:manage")
	if !ok {
		return
	}
	var req struct {
		IDs    []string `json:"ids"`
		Action string   `json:"action"` // "publish" | "draft" | "trash" | "restore" | "delete_permanent"
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.IDs) == 0 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Pilih minimal satu artikel dan aksi yang valid"})
		return
	}
	processed := 0
	for _, id := range req.IDs {
		cur, err := h.store.GetArticleByID(id)
		if err != nil {
			continue
		}
		switch req.Action {
		case "publish":
			cur.Status = "published"
			if cur.PublishedAt.IsZero() {
				cur.PublishedAt = time.Now().UTC()
			}
			_, err = h.store.UpdateArticle(cur.ID, *cur)
		case "draft", "restore":
			cur.Status = "draft"
			_, err = h.store.UpdateArticle(cur.ID, *cur)
		case "trash":
			cur.Status = "trash"
			_, err = h.store.UpdateArticle(cur.ID, *cur)
		case "delete_permanent":
			err = h.store.DeleteArticle(cur.ID)
		default:
			h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Aksi massal tidak dikenali"})
			return
		}
		if err == nil {
			processed++
			if req.Action != "delete_permanent" {
				var seoVal model.PostSEO
				if cur.SEO != nil {
					seoVal = *cur.SEO
				}
				_ = h.store.SavePostRevision(model.PostRevision{
					ArticleID:    cur.ID,
					Version:      cur.Version + 1,
					Title:        cur.Title,
					Slug:         cur.Slug,
					Summary:      cur.Summary,
					Content:      cur.Content,
					Category:     cur.Category,
					Tags:         cur.Tags,
					SEO:          seoVal,
					EditedBy:     admin.ID,
					EditedByName: admin.Name,
					Note:         "Aksi massal: " + req.Action,
				})
			}
		}
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"processed": processed,
	})
}

func (h *APIHandler) ListArticleRevisions(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	art, err := h.store.GetArticleByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	isMgr := isAdminRole(user.Role) || h.hasPermission(user.Role, "articles:manage")
	if !isMgr && art.SubmittedBy != user.ID {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses ditolak"})
		return
	}
	revs, err := h.store.ListPostRevisions(art.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	for i := range revs {
		revs[i].Content = sanitizeArticleHTML(revs[i].Content)
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    revs,
	})
}

func (h *APIHandler) CreateArticlePreviewToken(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	art, err := h.store.GetArticleByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	isMgr := isAdminRole(user.Role) || h.hasPermission(user.Role, "articles:manage")
	if !isMgr && art.SubmittedBy != user.ID {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akses ditolak"})
		return
	}
	tok := "prv-" + randomSEOHex(16)
	if err := h.store.CreatePreviewToken(model.PreviewToken{
		Token:     tok,
		ArticleID: art.ID,
		ExpiresAt: time.Now().UTC().Add(24 * time.Hour),
	}); err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":    true,
		"token":      tok,
		"previewUrl": fmt.Sprintf("/%s/?previewToken=%s", art.Slug, tok),
	})
}

func (h *APIHandler) AdminUpdateCategory(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	var req struct {
		Name        string `json:"name"`
		Description string `json:"description"`
		ParentID    string `json:"parentId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload kategori tidak valid"})
		return
	}
	cat, err := h.store.UpdateCategoryWithParent(id, req.Name, req.Description, req.ParentID)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true, "data": cat})
}

func (h *APIHandler) AdminDeleteCategoryWithMove(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	replacementID := strings.TrimSpace(r.URL.Query().Get("replacementId"))
	if err := h.store.DeleteCategoryWithReplacement(id, replacementID); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) ListPublicTags(w http.ResponseWriter, r *http.Request) {
	tags, err := h.store.ListTags()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true, "data": tags})
}

func (h *APIHandler) AdminUpsertTag(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	var req struct {
		Name        string `json:"name"`
		Description string `json:"description"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format tag tidak valid"})
		return
	}
	tag, err := h.store.UpsertTag(req.Name, req.Description)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true, "data": tag})
}

func (h *APIHandler) AdminDeleteTag(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	if err := h.store.DeleteTag(id); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) ListMediaLibrary(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	items, err := h.store.ListMediaAssets()
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true, "data": items})
}

func (h *APIHandler) RegisterMediaAsset(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	var req model.MediaAsset
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload media tidak valid"})
		return
	}
	if cleanURL, ok := sanitizeImageAssetURL(req.URL); !ok || cleanURL == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL gambar media tidak valid"})
		return
	} else {
		req.URL = cleanURL
	}
	req.UploadedBy = user.ID
	created, err := h.store.CreateMediaAsset(req)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{"success": true, "data": created})
}

func (h *APIHandler) UpdateMediaAssetMeta(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	var req struct {
		Title   string `json:"title"`
		AltText string `json:"altText"`
		Caption string `json:"caption"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format metadata media tidak valid"})
		return
	}
	updated, err := h.store.UpdateMediaAsset(id, req.Title, req.AltText, req.Caption)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true, "data": updated})
}

func (h *APIHandler) ResolveArticleSEOOrRedirect(w http.ResponseWriter, r *http.Request) {
	_, _ = h.store.PublishDueScheduledArticles()
	slug := strings.Trim(strings.TrimSpace(r.URL.Query().Get("slug")), "/")
	if slug == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "slug wajib diisi"})
		return
	}
	origin := requestOrigin(r)
	cmsCfg, _ := h.store.GetSiteCMS()
	siteName, logoURL := resolveSiteBrandSEO(cmsCfg, origin)

	if art, err := h.store.GetArticleBySlug(slug); err == nil && art != nil && art.Status == "published" {
		meta := h.buildEffectiveSEO(art, siteName, logoURL, origin)
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"status": 200,
			"seo":    meta,
		})
		return
	}

	if redir, rErr := h.store.ResolveSlugRedirect(slug); rErr == nil && redir != nil {
		if targetArt, aErr := h.store.GetArticleBySlug(redir.NewSlug); aErr == nil && targetArt != nil && targetArt.Status == "published" {
			h.writeJSON(w, http.StatusOK, map[string]interface{}{
				"status":      301,
				"redirectTo":  fmt.Sprintf("/%s/", targetArt.Slug),
				"targetSlug":  targetArt.Slug,
			})
			return
		}
	}

	h.writeJSON(w, http.StatusNotFound, map[string]interface{}{
		"status": 404,
		"error":  "Artikel tidak ditemukan atau belum terbit",
	})
}

func (h *APIHandler) ListAndManageRedirects(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
			return
		}
		list, err := h.store.ListSlugRedirects()
		if err != nil {
			h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true, "data": list})
		return
	}
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	var req model.SlugRedirect
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload redirect tidak valid"})
		return
	}
	if err := h.store.RecordSlugRedirect(req); err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{"success": true})
}

// ServeSSRArticleMeta renders initial HTML with full SEO tags, OG/X card, and JSON-LD (or 301 / 404).
func (h *APIHandler) ServeSSRArticleMeta(w http.ResponseWriter, r *http.Request) {
	_, _ = h.store.PublishDueScheduledArticles()
	slug := strings.Trim(strings.TrimSpace(r.URL.Query().Get("slug")), "/")
	if slug == "" {
		http.NotFound(w, r)
		return
	}
	origin := requestOrigin(r)
	cmsCfg, _ := h.store.GetSiteCMS()
	siteName, logoURL := resolveSiteBrandSEO(cmsCfg, origin)

	art, err := h.store.GetArticleBySlug(slug)
	if err != nil || art == nil || art.Status != "published" {
		if redir, rErr := h.store.ResolveSlugRedirect(slug); rErr == nil && redir != nil {
			if targetArt, aErr := h.store.GetArticleBySlug(redir.NewSlug); aErr == nil && targetArt != nil && targetArt.Status == "published" {
				http.Redirect(w, r, fmt.Sprintf("/%s/", targetArt.Slug), http.StatusMovedPermanently)
				return
			}
		}
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		http.NotFound(w, r)
		return
	}

	meta := h.buildEffectiveSEO(art, siteName, logoURL, origin)
	jsonLDB, _ := json.Marshal(meta["jsonLd"])
	titleEsc := html.EscapeString(fmt.Sprint(meta["title"]))
	descEsc := html.EscapeString(fmt.Sprint(meta["description"]))
	canonEsc := html.EscapeString(fmt.Sprint(meta["canonical"]))
	robotsEsc := html.EscapeString(fmt.Sprint(meta["robots"]))
	ogTitleEsc := html.EscapeString(fmt.Sprint(meta["ogTitle"]))
	ogDescEsc := html.EscapeString(fmt.Sprint(meta["ogDesc"]))
	ogImgEsc := html.EscapeString(fmt.Sprint(meta["ogImage"]))

	htmlDoc := fmt.Sprintf(`<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <link rel="icon" href="/favicon.ico?v=6" />
  <link rel="shortcut icon" href="/favicon.ico?v=6" />
  <link rel="icon" type="image/png" sizes="384x384" href="/favicon.png?v=6" />
  <link rel="apple-touch-icon" href="/favicon.png?v=6" />
  <title>%s</title>
  <meta name="description" content="%s" />
  <meta name="robots" content="%s" />
  <link rel="canonical" href="%s" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="%s" />
  <meta property="og:description" content="%s" />
  <meta property="og:url" content="%s" />
  <meta property="og:image" content="%s" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="%s" />
  <meta name="twitter:description" content="%s" />
  <meta name="twitter:image" content="%s" />
  <script type="application/ld+json">%s</script>
</head>
<body>
  <article>
    <h1>%s</h1>
    <p>%s</p>
  </article>
</body>
</html>`,
		titleEsc, descEsc, robotsEsc, canonEsc,
		ogTitleEsc, ogDescEsc, canonEsc, ogImgEsc,
		ogTitleEsc, ogDescEsc, ogImgEsc,
		string(jsonLDB),
		html.EscapeString(art.Title),
		html.EscapeString(art.Summary),
	)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=120")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(htmlDoc))
}
