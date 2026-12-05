package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"blog-backend/internal/model"
)

func (h *APIHandler) notifyUserAsync(userID, notifType, title, message, link string) {
	uid := strings.TrimSpace(userID)
	n := model.Notification{
		UserID:  uid,
		Type:    notifType,
		Title:   title,
		Message: message,
		Link:    link,
	}
	if uid == "" || strings.TrimSpace(title) == "" || n.IsSuppressed() {
		return
	}
	go func() {
		_ = h.store.CreateNotification(n)
	}()
}

// notifyUsersByPermission notifies all active users whose role holds the given RBAC permission (or super_admin).
func (h *APIHandler) notifyUsersByPermission(perm, excludeUserID, notifType, title, message, link string) {
	base := model.Notification{
		Type:    notifType,
		Title:   title,
		Message: message,
		Link:    link,
	}
	if base.IsSuppressed() {
		return
	}
	go func() {
		users, err := h.store.ListUsers()
		if err != nil {
			return
		}
		for _, u := range users {
			if u.Status != "" && u.Status != "active" {
				continue
			}
			if excludeUserID != "" && u.ID == excludeUserID {
				continue
			}
			if u.Role == "super_admin" || (perm != "" && h.hasPermission(u.Role, perm)) {
				n := base
				n.UserID = u.ID
				_ = h.store.CreateNotification(n)
			}
		}
	}()
}

func (h *APIHandler) ListArticleComments(w http.ResponseWriter, r *http.Request) {
	slug := strings.TrimSpace(r.PathValue("slug"))
	if slug == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Slug artikel wajib diisi"})
		return
	}
	comments, err := h.store.ListArticleComments(slug)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if art, aErr := h.store.GetArticleBySlug(slug); aErr == nil && art != nil && art.SubmittedBy != "" {
		for i := range comments {
			if comments[i].UserID == art.SubmittedBy {
				comments[i].IsAuthor = true
			}
		}
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    comments,
	})
}

func (h *APIHandler) CreateArticleComment(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	slug := strings.TrimSpace(r.PathValue("slug"))
	if slug == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Slug artikel wajib diisi"})
		return
	}

	article, err := h.store.GetArticleBySlug(slug)
	if err != nil || article == nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Artikel tidak ditemukan"})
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
	content := strings.TrimSpace(req.Content)
	if content == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Isi komentar tidak boleh kosong"})
		return
	}
	if len([]rune(content)) > 2000 {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Komentar maksimal 2000 karakter"})
		return
	}

	// Find parent comment owner before creating if replying
	var parentAuthorID string
	if strings.TrimSpace(req.ParentID) != "" {
		if allComments, cErr := h.store.ListArticleComments(article.Slug); cErr == nil {
			for _, existing := range allComments {
				if existing.ID == strings.TrimSpace(req.ParentID) {
					parentAuthorID = existing.UserID
					break
				}
			}
		}
	}

	created, err := h.store.CreateArticleComment(model.ArticleComment{
		ArticleID:  article.ID,
		Slug:       article.Slug,
		ParentID:   strings.TrimSpace(req.ParentID),
		UserID:     user.ID,
		UserName:   user.Name,
		UserAvatar: user.Avatar,
		UserRole:   user.Role,
		Content:    content,
	})
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if article.SubmittedBy != "" && article.SubmittedBy == user.ID {
		created.IsAuthor = true
	}

	commentLink := fmt.Sprintf("/%s/#komentar", article.Slug)
	snippet := content
	if len([]rune(snippet)) > 80 {
		snippet = string([]rune(snippet)[:80]) + "..."
	}

	// Notify parent comment owner if this is a reply
	if parentAuthorID != "" && parentAuthorID != user.ID {
		h.notifyUserAsync(
			parentAuthorID,
			"comment_reply",
			fmt.Sprintf("%s membalas komentar Anda", user.Name),
			fmt.Sprintf("Di \"%s\": %s", article.Title, snippet),
			commentLink,
		)
	}

	// Notify article author if different from commenter and parent owner
	if article.SubmittedBy != "" && article.SubmittedBy != user.ID && article.SubmittedBy != parentAuthorID {
		h.notifyUserAsync(
			article.SubmittedBy,
			"article_comment",
			fmt.Sprintf("%s berkomentar di artikel Anda", user.Name),
			fmt.Sprintf("Di \"%s\": %s", article.Title, snippet),
			commentLink,
		)
	}

	h.writeJSON(w, http.StatusCreated, map[string]interface{}{
		"success": true,
		"data":    created,
	})
}

func (h *APIHandler) DeleteArticleComment(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID komentar wajib diisi"})
		return
	}
	isModerator := isAdminRole(user.Role) || h.hasPermission(user.Role, "articles:manage")
	if err := h.store.DeleteArticleComment(id, user.ID, isModerator); err != nil {
		status := http.StatusBadRequest
		if strings.Contains(strings.ToLower(err.Error()), "tidak ditemukan") {
			status = http.StatusNotFound
		} else if strings.Contains(strings.ToLower(err.Error()), "tidak berhak") {
			status = http.StatusForbidden
		}
		h.writeJSON(w, status, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) ListMyNotifications(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	list, unread, err := h.store.ListUserNotifications(user.ID, 40)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":     true,
		"unreadCount": unread,
		"data":        list,
	})
}

func (h *APIHandler) MarkNotificationRead(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if err := h.store.MarkNotificationRead(user.ID, id); err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) MarkAllNotificationsRead(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if err := h.store.MarkAllNotificationsRead(user.ID); err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func (h *APIHandler) AdminGetTrafficAnalytics(w http.ResponseWriter, r *http.Request) {
	user, code, msg := h.extractUser(r)
	if user == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	if !isAdminRole(user.Role) && !h.hasPermission(user.Role, "articles:manage") && !h.hasPermission(user.Role, "ads:manage") {
		h.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Forbidden"})
		return
	}
	days := 28
	if raw := strings.TrimSpace(r.URL.Query().Get("days")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil {
			days = parsed
		}
	}
	summary, err := h.store.GetTrafficAnalytics(days)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"data":    summary,
	})
}
