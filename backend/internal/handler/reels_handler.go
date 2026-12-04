package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"blog-backend/internal/model"
)

func (h *APIHandler) hydrateReelsForViewer(reels []model.Reel, viewer *model.User) {
	if len(reels) == 0 {
		return
	}
	users, _ := h.store.ListUsers()
	userByID := make(map[string]model.User, len(users))
	for _, u := range users {
		userByID[u.ID] = u
	}

	var likedMap map[string]bool
	var savedMap map[string]bool
	if viewer != nil {
		likedMap, _ = h.store.GetLikedReelIDs(viewer.ID)
		savedMap, _ = h.store.GetSavedReelIDs(viewer.ID)
	}

	for i := range reels {
		if u, ok := userByID[reels[i].AuthorID]; ok {
			reels[i].AuthorName = u.Name
			if u.Avatar != "" {
				reels[i].AuthorAvatar = u.Avatar
			}
			if u.Username != "" {
				reels[i].AuthorUsername = u.Username
			}
			reels[i].AuthorVerified = isUserVerified(&u, 0)
		}
		if viewer != nil {
			if likedMap != nil && likedMap[reels[i].ID] {
				reels[i].LikedByMe = true
			}
			if savedMap != nil && savedMap[reels[i].ID] {
				reels[i].SavedByMe = true
			}
			if reels[i].AuthorID != "" && reels[i].AuthorID != viewer.ID {
				reels[i].IsFollowing = h.store.IsFollowing(viewer.ID, reels[i].AuthorID)
			}
		}
	}
}

func (h *APIHandler) ListReels(w http.ResponseWriter, r *http.Request) {
	viewer, _, _ := h.extractUser(r)
	authorID := strings.TrimSpace(r.URL.Query().Get("authorId"))
	category := strings.TrimSpace(r.URL.Query().Get("category"))

	statusFilter := "published"
	if authorID != "" && viewer != nil && viewer.ID == authorID {
		statusFilter = ""
	}
	reels, err := h.store.ListReels(statusFilter, authorID, category)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat daftar Reels"})
		return
	}
	if reels == nil {
		reels = []model.Reel{}
	}
	h.hydrateReelsForViewer(reels, viewer)

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    reels,
	})
}

func (h *APIHandler) CreateReel(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": "Silakan masuk ke akun untuk membuat Reels: " + msg})
		return
	}
	if user.Status == "suspended" {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Akun Anda sedang dinonaktifkan"})
		return
	}

	var req struct {
		Title        string   `json:"title"`
		Caption      string   `json:"caption"`
		VideoURL     string   `json:"videoUrl"`
		ThumbnailURL string   `json:"thumbnailUrl"`
		Category     string   `json:"category"`
		Hashtags     []string `json:"hashtags"`
		Tags         []string `json:"tags"`
		ArticleSlug  string   `json:"articleSlug"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}

	cleanVideo, ok := sanitizeProductVideoURL(req.VideoURL)
	if !ok {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL video Reels tidak valid"})
		return
	}
	if cleanVideo == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Link atau file video Reels wajib diisi"})
		return
	}

	title := stripPlainTextHTML(strings.TrimSpace(req.Title))
	caption := stripPlainTextHTML(strings.TrimSpace(req.Caption))
	if title == "" {
		title = caption
		if len(title) > 80 {
			title = title[:80] + "..."
		}
	}
	if title == "" {
		title = "Reels"
	}

	category := stripPlainTextHTML(strings.TrimSpace(req.Category))
	if category == "" {
		category = "Umum"
	}

	hashtags := normalizeReelTokens(req.Hashtags, '#')
	for _, word := range strings.Fields(caption) {
		if strings.HasPrefix(word, "#") && len(word) > 1 {
			hashtags = appendUniqueReelToken(hashtags, strings.TrimPrefix(word, "#"), '#')
		}
	}
	tags := normalizeReelTokens(req.Tags, '@')

	created, err := h.store.CreateReel(model.Reel{
		Title:          title,
		Caption:        caption,
		VideoURL:       cleanVideo,
		ThumbnailURL:   strings.TrimSpace(req.ThumbnailURL),
		Category:       category,
		Hashtags:       hashtags,
		Tags:           tags,
		ArticleSlug:    strings.TrimSpace(req.ArticleSlug),
		AuthorID:       user.ID,
		AuthorName:     user.Name,
		AuthorUsername: user.Username,
		AuthorAvatar:   user.Avatar,
		Status:         "published",
	})
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal menyimpan Reels"})
		return
	}

	list := []model.Reel{*created}
	h.hydrateReelsForViewer(list, user)

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    list[0],
	})
}

func normalizeReelTokens(raw []string, prefix byte) []string {
	var out []string
	for _, item := range raw {
		out = appendUniqueReelToken(out, item, prefix)
	}
	return out
}

func appendUniqueReelToken(list []string, raw string, prefix byte) []string {
	clean := stripPlainTextHTML(strings.TrimSpace(raw))
	clean = strings.TrimLeft(clean, "#@")
	clean = strings.TrimRight(clean, ".,!?;:")
	if clean == "" || len(list) >= 15 {
		return list
	}
	if len(clean) > 40 {
		clean = clean[:40]
	}
	formatted := string(prefix) + clean
	if prefix == '#' {
		formatted = "#" + strings.ToLower(clean)
	}
	for _, existing := range list {
		if strings.EqualFold(existing, formatted) {
			return list
		}
	}
	return append(list, formatted)
}

func (h *APIHandler) DeleteReel(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := r.PathValue("id")
	reel, err := h.store.GetReelByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Reels tidak ditemukan"})
		return
	}
	isMgr := isAdminRole(user.Role) || h.hasPermission(user.Role, "articles:manage")
	if !isMgr && reel.AuthorID != user.ID {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Tidak memiliki izin menghapus Reels ini"})
		return
	}
	if err := h.store.DeleteReel(id); err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal menghapus Reels"})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) IncrementReelView(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_ = h.store.IncrementReelViews(id)
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) ToggleReelLike(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": "Silakan masuk untuk menyukai Reels: " + msg})
		return
	}
	id := r.PathValue("id")
	reel, err := h.store.GetReelByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Reels tidak ditemukan"})
		return
	}
	likes, liked, err := h.store.ToggleReelLike(id, user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memperbarui suka"})
		return
	}
	if liked && reel.AuthorID != "" && reel.AuthorID != user.ID {
		h.notifyUserAsync(
			reel.AuthorID,
			"like",
			fmt.Sprintf("%s menyukai Reels Anda", user.Name),
			fmt.Sprintf("\"%s\"", reel.Title),
			fmt.Sprintf("/reels/%s", reel.ID),
		)
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"likes": likes,
			"liked": liked,
		},
	})
}

func (h *APIHandler) ToggleReelSave(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": "Silakan masuk untuk menyimpan Reels: " + msg})
		return
	}
	id := r.PathValue("id")
	saved, err := h.store.ToggleReelSave(id, user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"saved": saved,
		},
	})
}

func (h *APIHandler) ListSavedReels(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": "Silakan masuk untuk melihat Reels tersimpan: " + msg})
		return
	}
	reels, err := h.store.ListSavedReels(user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat Reels tersimpan"})
		return
	}
	if reels == nil {
		reels = []model.Reel{}
	}
	h.hydrateReelsForViewer(reels, user)
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    reels,
	})
}

func (h *APIHandler) ListReelComments(w http.ResponseWriter, r *http.Request) {
	viewer, _, _ := h.extractUser(r)
	id := r.PathValue("id")
	comments, err := h.store.ListReelComments(id)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat komentar Reels"})
		return
	}
	if comments == nil {
		comments = []model.ReelComment{}
	}
	users, _ := h.store.ListUsers()
	userByID := make(map[string]model.User, len(users))
	for _, u := range users {
		userByID[u.ID] = u
	}
	var likedCommentMap map[string]bool
	if viewer != nil {
		likedCommentMap, _ = h.store.GetLikedReelCommentIDs(id, viewer.ID)
	}
	for i := range comments {
		if u, ok := userByID[comments[i].UserID]; ok {
			comments[i].UserName = u.Name
			if u.Avatar != "" {
				comments[i].UserAvatar = u.Avatar
			}
			comments[i].UserVerified = isUserVerified(&u, 0)
		}
		if likedCommentMap != nil && likedCommentMap[comments[i].ID] {
			comments[i].LikedByMe = true
		}
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    comments,
	})
}

func (h *APIHandler) CreateReelComment(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": "Silakan masuk untuk berkomentar: " + msg})
		return
	}
	id := r.PathValue("id")
	reel, err := h.store.GetReelByID(id)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Reels tidak ditemukan"})
		return
	}
	var req struct {
		Content  string `json:"content"`
		ParentID string `json:"parentId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format komentar tidak valid"})
		return
	}
	content := stripPlainTextHTML(strings.TrimSpace(req.Content))
	if content == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Komentar tidak boleh kosong"})
		return
	}
	if len(content) > 600 {
		content = content[:600]
	}
	parentID := strings.TrimSpace(req.ParentID)
	var parentAuthorID string
	if parentID != "" {
		existing, _ := h.store.ListReelComments(id)
		foundParent := false
		for _, item := range existing {
			if item.ID == parentID {
				foundParent = true
				parentAuthorID = item.UserID
				if item.ParentID != "" {
					parentID = item.ParentID
				}
				break
			}
		}
		if !foundParent {
			parentID = ""
		}
	}
	created, err := h.store.CreateReelComment(model.ReelComment{
		ReelID:       id,
		ParentID:     parentID,
		UserID:       user.ID,
		UserName:     user.Name,
		UserAvatar:   user.Avatar,
		UserVerified: isUserVerified(user, 0),
		Content:      content,
	})
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal mengirim komentar"})
		return
	}
	if parentAuthorID != "" && parentAuthorID != user.ID {
		h.notifyUserAsync(
			parentAuthorID,
			"comment",
			fmt.Sprintf("%s membalas komentar Anda", user.Name),
			content,
			fmt.Sprintf("/reels/%s", reel.ID),
		)
	} else if reel.AuthorID != "" && reel.AuthorID != user.ID {
		h.notifyUserAsync(
			reel.AuthorID,
			"comment",
			fmt.Sprintf("%s mengomentari Reels Anda", user.Name),
			content,
			fmt.Sprintf("/reels/%s", reel.ID),
		)
	}
	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    created,
	})
}

func (h *APIHandler) ToggleReelCommentLike(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": "Silakan masuk untuk menyukai komentar: " + msg})
		return
	}
	reelID := r.PathValue("id")
	commentID := r.PathValue("commentId")
	likes, liked, err := h.store.ToggleReelCommentLike(reelID, commentID, user.ID)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data": map[string]interface{}{
			"likes": likes,
			"liked": liked,
		},
	})
}

func (h *APIHandler) DeleteReelComment(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	reelID := r.PathValue("id")
	commentID := r.PathValue("commentId")
	isAdmin := isAdminRole(user.Role) || h.hasPermission(user.Role, "articles:manage")
	if err := h.store.DeleteReelComment(reelID, commentID, user.ID, isAdmin); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) AdminListReels(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	reels, err := h.store.ListReels(status, "", "")
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat daftar Reels"})
		return
	}
	if reels == nil {
		reels = []model.Reel{}
	}
	h.hydrateReelsForViewer(reels, nil)
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    reels,
	})
}

func (h *APIHandler) AdminReviewReel(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requirePermission(w, r, "articles:manage"); !ok {
		return
	}
	id := r.PathValue("id")
	var req struct {
		Status     string `json:"status"`
		ReviewNote string `json:"reviewNote"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Format data tidak valid"})
		return
	}
	if req.Status != "published" && req.Status != "rejected" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Status moderasi tidak valid"})
		return
	}
	updated, err := h.store.UpdateReelStatus(id, req.Status, req.ReviewNote)
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    updated,
	})
}
