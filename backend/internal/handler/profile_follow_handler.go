package handler

import (
	"net/http"
	"strings"

	"blog-backend/internal/model"
)

func slugifyProfileIdentifier(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	prevDash := false
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			prevDash = false
		} else if !prevDash {
			b.WriteByte('-')
			prevDash = true
		}
	}
	return strings.Trim(b.String(), "-")
}

// GetPublicProfile returns public user profile info, follow counts, and ONLY articles authored by this user.
func (h *APIHandler) GetPublicProfile(w http.ResponseWriter, r *http.Request) {
	identifier := strings.TrimSpace(r.PathValue("identifier"))
	if identifier == "" {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Identifier profil tidak valid"})
		return
	}

	viewer, _, _ := h.extractUser(r)
	viewerID := ""
	if viewer != nil {
		viewerID = viewer.ID
	}

	allArticles, _ := h.store.ListArticles("", "")
	paywall, _ := h.store.GetPaywallSettings()
	targetUser, err := h.store.GetUserByUsernameOrID(identifier)

	if err == nil && targetUser != nil {
		var userArticles []model.Article
		totalLikes := 0
		totalViews := 0
		for _, a := range allArticles {
			if a.Status != "" && a.Status != "published" {
				continue
			}
			matchByID := a.SubmittedBy != "" && a.SubmittedBy == targetUser.ID
			matchByName := a.SubmittedBy == "" && strings.EqualFold(a.Author.Name, targetUser.Name)
			if matchByID || matchByName {
				totalLikes += a.Likes
				totalViews += a.Views
				prepareArticleForViewer(&a, viewer, paywall, false, true)
				// Public profile endpoint only needs article metadata for cards, never full HTML body
				a.Content = ""
				a.KeyPoints = nil
				userArticles = append(userArticles, a)
			}
		}

		followers, following := h.store.GetFollowCounts(targetUser.ID)
		isFollowing := viewerID != "" && viewerID != targetUser.ID && h.store.IsFollowing(viewerID, targetUser.ID)
		isSelf := viewerID != "" && viewerID == targetUser.ID
		verified := isUserVerified(targetUser, len(userArticles))
		for i := range userArticles {
			userArticles[i].Author.Verified = verified
		}

		profile := model.PublicProfile{
			ID:             targetUser.ID,
			Name:           targetUser.Name,
			Username:       targetUser.Username,
			Role:           targetUser.Role,
			Avatar:         targetUser.Avatar,
			CoverImage:     targetUser.CoverImage,
			Bio:            targetUser.Bio,
			Location:       targetUser.Location,
			Website:        targetUser.Website,
			Verified:       verified,
			CreatedAt:      targetUser.CreatedAt,
			FollowersCount: followers,
			FollowingCount: following,
			TotalArticles:  len(userArticles),
			TotalLikes:     totalLikes,
			TotalViews:     totalViews,
			IsFollowing:    isFollowing,
			IsSelf:         isSelf,
			Followable:     true,
		}
		if userArticles == nil {
			userArticles = []model.Article{}
		}
		h.writeJSON(w, http.StatusOK, map[string]interface{}{
			"profile":  profile,
			"articles": userArticles,
		})
		return
	}

	// Fallback for legacy seeded articles without a backing user account
	cleanIdent := strings.TrimPrefix(strings.ToLower(identifier), "@")
	var matchedAuthor *model.Author
	var matchedArticles []model.Article
	totalLikes := 0
	totalViews := 0

	for _, a := range allArticles {
		if a.Status != "" && a.Status != "published" {
			continue
		}
		if strings.EqualFold(a.Author.Name, identifier) || slugifyProfileIdentifier(a.Author.Name) == cleanIdent {
			if matchedAuthor == nil {
				copyA := a.Author
				matchedAuthor = &copyA
			}
			totalLikes += a.Likes
			totalViews += a.Views
			prepareArticleForViewer(&a, viewer, paywall, false, true)
			a.Content = ""
			a.KeyPoints = nil
			matchedArticles = append(matchedArticles, a)
		}
	}

	if matchedAuthor == nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Profil pengguna tidak ditemukan"})
		return
	}

	profile := model.PublicProfile{
		ID:            "author-" + slugifyProfileIdentifier(matchedAuthor.Name),
		Name:          matchedAuthor.Name,
		Username:      slugifyProfileIdentifier(matchedAuthor.Name),
		Role:          "penulis",
		Avatar:        matchedAuthor.Avatar,
		Bio:           matchedAuthor.Bio,
		TotalArticles: len(matchedArticles),
		TotalLikes:    totalLikes,
		TotalViews:    totalViews,
		Followable:    false,
	}
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"profile":  profile,
		"articles": matchedArticles,
	})
}

func (h *APIHandler) FollowUser(w http.ResponseWriter, r *http.Request) {
	viewer, code, msg := h.extractUser(r)
	if viewer == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	targetID := strings.TrimSpace(r.PathValue("id"))
	target, err := h.store.GetUserByID(targetID)
	if err != nil || target == nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Akun tujuan tidak ditemukan"})
		return
	}
	if viewer.ID == target.ID {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Tidak dapat mengikuti akun sendiri"})
		return
	}

	if err := h.store.FollowUser(viewer.ID, target.ID); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	followers, following := h.store.GetFollowCounts(target.ID)
	profileLink := "/u/" + target.ID
	if viewer.Username != "" {
		profileLink = "/u/" + viewer.Username
	} else {
		profileLink = "/u/" + viewer.ID
	}
	h.notifyUserAsync(
		target.ID,
		"follow",
		"Pengikut Baru",
		viewer.Name+" mulai mengikuti Anda.",
		profileLink,
	)

	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"isFollowing":    true,
		"followersCount": followers,
		"followingCount": following,
	})
}

func (h *APIHandler) UnfollowUser(w http.ResponseWriter, r *http.Request) {
	viewer, code, msg := h.extractUser(r)
	if viewer == nil {
		h.writeJSON(w, code, map[string]string{"error": msg})
		return
	}
	targetID := strings.TrimSpace(r.PathValue("id"))
	if err := h.store.UnfollowUser(viewer.ID, targetID); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	followers, following := h.store.GetFollowCounts(targetID)
	h.writeJSON(w, http.StatusOK, map[string]interface{}{
		"isFollowing":    false,
		"followersCount": followers,
		"followingCount": following,
	})
}

func (h *APIHandler) ListUserFollowers(w http.ResponseWriter, r *http.Request) {
	targetID := strings.TrimSpace(r.PathValue("id"))
	viewer, _, _ := h.extractUser(r)
	viewerID := ""
	if viewer != nil {
		viewerID = viewer.ID
	}
	items, err := h.store.ListFollowers(targetID, viewerID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat daftar pengikut"})
		return
	}
	h.writeJSON(w, http.StatusOK, items)
}

func (h *APIHandler) ListUserFollowing(w http.ResponseWriter, r *http.Request) {
	targetID := strings.TrimSpace(r.PathValue("id"))
	viewer, _, _ := h.extractUser(r)
	viewerID := ""
	if viewer != nil {
		viewerID = viewer.ID
	}
	items, err := h.store.ListFollowing(targetID, viewerID)
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Gagal memuat daftar mengikuti"})
		return
	}
	h.writeJSON(w, http.StatusOK, items)
}
