package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"blog-backend/internal/model"
)

type persistedReelsData struct {
	Reels        []model.Reel                   `json:"reels"`
	Likes        map[string]map[string]bool     `json:"likes"`
	Saves        map[string]map[string]bool     `json:"saves,omitempty"`
	Comments     map[string][]model.ReelComment `json:"comments"`
	CommentLikes map[string]map[string]bool     `json:"commentLikes,omitempty"`
}

func (fs *FileStore) loadReelsFromDisk() {
	if fs.reelsPath == "" {
		return
	}
	raw, err := os.ReadFile(fs.reelsPath)
	if err != nil {
		return
	}
	var data persistedReelsData
	if err := json.Unmarshal(raw, &data); err != nil {
		return
	}
	fs.reels = data.Reels
	if data.Likes != nil {
		fs.reelLikes = data.Likes
	}
	if data.Saves != nil {
		fs.reelSaves = data.Saves
	}
	if data.Comments != nil {
		fs.reelComments = data.Comments
	}
	if data.CommentLikes != nil {
		fs.reelCommentLikes = data.CommentLikes
	}
}

func (fs *FileStore) persistReelsLocked() {
	if fs.reelsPath == "" {
		return
	}
	_ = os.MkdirAll(filepath.Dir(fs.reelsPath), 0o755)
	payload := persistedReelsData{
		Reels:        fs.reels,
		Likes:        fs.reelLikes,
		Saves:        fs.reelSaves,
		Comments:     fs.reelComments,
		CommentLikes: fs.reelCommentLikes,
	}
	if raw, err := json.MarshalIndent(payload, "", "  "); err == nil {
		_ = os.WriteFile(fs.reelsPath, raw, 0o644)
	}
}

func (fs *FileStore) ListReels(statusFilter, authorID, category string) ([]model.Reel, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	var out []model.Reel
	sf := strings.ToLower(strings.TrimSpace(statusFilter))
	af := strings.TrimSpace(authorID)
	cf := strings.ToLower(strings.TrimSpace(category))

	for _, r := range fs.reels {
		st := strings.ToLower(strings.TrimSpace(r.Status))
		if st == "" {
			st = "published"
		}
		if sf != "" && sf != "all" && st != sf {
			continue
		}
		if af != "" && r.AuthorID != af {
			continue
		}
		if cf != "" && cf != "all" && cf != "semua" && strings.ToLower(strings.TrimSpace(r.Category)) != cf {
			continue
		}
		r.Likes = len(fs.reelLikes[r.ID])
		r.CommentsCount = len(fs.reelComments[r.ID])
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out, nil
}

func (fs *FileStore) GetReelByID(id string) (*model.Reel, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	for _, r := range fs.reels {
		if r.ID == id {
			cp := r
			cp.Likes = len(fs.reelLikes[r.ID])
			cp.CommentsCount = len(fs.reelComments[r.ID])
			return &cp, nil
		}
	}
	return nil, errors.New("reels tidak ditemukan")
}

func (fs *FileStore) CreateReel(r model.Reel) (*model.Reel, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	if r.ID == "" {
		r.ID = fmt.Sprintf("reel-%d", time.Now().UnixNano())
	}
	if r.CreatedAt.IsZero() {
		r.CreatedAt = time.Now().UTC()
	}
	if r.Status == "" {
		r.Status = "published"
	}
	fs.reels = append([]model.Reel{r}, fs.reels...)
	fs.persistReelsLocked()
	cp := r
	return &cp, nil
}

func (fs *FileStore) UpdateReelStatus(id, status, reviewNote string) (*model.Reel, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.reels {
		if fs.reels[i].ID == id {
			fs.reels[i].Status = status
			fs.reels[i].ReviewNote = strings.TrimSpace(reviewNote)
			fs.persistReelsLocked()
			cp := fs.reels[i]
			cp.Likes = len(fs.reelLikes[id])
			cp.CommentsCount = len(fs.reelComments[id])
			return &cp, nil
		}
	}
	return nil, errors.New("reels tidak ditemukan")
}

func (fs *FileStore) DeleteReel(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.reels {
		if fs.reels[i].ID == id {
			fs.reels = append(fs.reels[:i], fs.reels[i+1:]...)
			delete(fs.reelLikes, id)
			delete(fs.reelSaves, id)
			for _, c := range fs.reelComments[id] {
				delete(fs.reelCommentLikes, c.ID)
			}
			delete(fs.reelComments, id)
			fs.persistReelsLocked()
			return nil
		}
	}
	return errors.New("reels tidak ditemukan")
}

func (fs *FileStore) IncrementReelViews(id string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.reels {
		if fs.reels[i].ID == id {
			fs.reels[i].Views++
			fs.persistReelsLocked()
			return nil
		}
	}
	return nil
}

func (fs *FileStore) ToggleReelLike(reelID, userID string) (int, bool, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	foundIdx := -1
	for i := range fs.reels {
		if fs.reels[i].ID == reelID {
			foundIdx = i
			break
		}
	}
	if foundIdx == -1 {
		return 0, false, errors.New("reels tidak ditemukan")
	}
	if fs.reelLikes[reelID] == nil {
		fs.reelLikes[reelID] = make(map[string]bool)
	}
	liked := false
	if fs.reelLikes[reelID][userID] {
		delete(fs.reelLikes[reelID], userID)
	} else {
		fs.reelLikes[reelID][userID] = true
		liked = true
	}
	likes := len(fs.reelLikes[reelID])
	fs.reels[foundIdx].Likes = likes
	fs.persistReelsLocked()
	return likes, liked, nil
}

func (fs *FileStore) GetLikedReelIDs(userID string) (map[string]bool, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	out := make(map[string]bool)
	if strings.TrimSpace(userID) == "" {
		return out, nil
	}
	for reelID, users := range fs.reelLikes {
		if users[userID] {
			out[reelID] = true
		}
	}
	return out, nil
}

func (fs *FileStore) ToggleReelSave(reelID, userID string) (bool, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	found := false
	for i := range fs.reels {
		if fs.reels[i].ID == reelID {
			found = true
			break
		}
	}
	if !found {
		return false, errors.New("reels tidak ditemukan")
	}
	if fs.reelSaves[reelID] == nil {
		fs.reelSaves[reelID] = make(map[string]bool)
	}
	saved := false
	if fs.reelSaves[reelID][userID] {
		delete(fs.reelSaves[reelID], userID)
	} else {
		fs.reelSaves[reelID][userID] = true
		saved = true
	}
	fs.persistReelsLocked()
	return saved, nil
}

func (fs *FileStore) GetSavedReelIDs(userID string) (map[string]bool, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	out := make(map[string]bool)
	if strings.TrimSpace(userID) == "" {
		return out, nil
	}
	for reelID, users := range fs.reelSaves {
		if users[userID] {
			out[reelID] = true
		}
	}
	return out, nil
}

func (fs *FileStore) ListSavedReels(userID string) ([]model.Reel, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	if strings.TrimSpace(userID) == "" {
		return []model.Reel{}, nil
	}
	var out []model.Reel
	for _, r := range fs.reels {
		if fs.reelSaves[r.ID] != nil && fs.reelSaves[r.ID][userID] {
			st := strings.ToLower(strings.TrimSpace(r.Status))
			if st != "" && st != "published" && r.AuthorID != userID {
				continue
			}
			r.Likes = len(fs.reelLikes[r.ID])
			r.CommentsCount = len(fs.reelComments[r.ID])
			r.SavedByMe = true
			out = append(out, r)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out, nil
}

func (fs *FileStore) ListReelComments(reelID string) ([]model.ReelComment, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	list := fs.reelComments[reelID]
	out := make([]model.ReelComment, len(list))
	for i := range list {
		out[i] = list[i]
		out[i].Likes = len(fs.reelCommentLikes[list[i].ID])
	}
	return out, nil
}

func (fs *FileStore) CreateReelComment(c model.ReelComment) (*model.ReelComment, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	foundIdx := -1
	for i := range fs.reels {
		if fs.reels[i].ID == c.ReelID {
			foundIdx = i
			break
		}
	}
	if foundIdx == -1 {
		return nil, errors.New("reels tidak ditemukan")
	}
	if c.ID == "" {
		c.ID = fmt.Sprintf("rcmt-%d", time.Now().UnixNano())
	}
	if c.CreatedAt.IsZero() {
		c.CreatedAt = time.Now().UTC()
	}
	fs.reelComments[c.ReelID] = append(fs.reelComments[c.ReelID], c)
	fs.reels[foundIdx].CommentsCount = len(fs.reelComments[c.ReelID])
	fs.persistReelsLocked()
	cp := c
	return &cp, nil
}

func (fs *FileStore) DeleteReelComment(reelID, commentID, requesterID string, isAdmin bool) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	list := fs.reelComments[reelID]
	for i := range list {
		if list[i].ID == commentID {
			if !isAdmin && list[i].UserID != requesterID {
				return errors.New("tidak memiliki izin menghapus komentar ini")
			}
			filtered := make([]model.ReelComment, 0, len(list))
			for _, item := range list {
				if item.ID == commentID || item.ParentID == commentID {
					delete(fs.reelCommentLikes, item.ID)
					continue
				}
				filtered = append(filtered, item)
			}
			fs.reelComments[reelID] = filtered
			for j := range fs.reels {
				if fs.reels[j].ID == reelID {
					fs.reels[j].CommentsCount = len(fs.reelComments[reelID])
					break
				}
			}
			fs.persistReelsLocked()
			return nil
		}
	}
	return errors.New("komentar tidak ditemukan")
}

func (fs *FileStore) ToggleReelCommentLike(reelID, commentID, userID string) (int, bool, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	list := fs.reelComments[reelID]
	found := false
	for _, item := range list {
		if item.ID == commentID {
			found = true
			break
		}
	}
	if !found {
		return 0, false, errors.New("komentar tidak ditemukan")
	}
	if fs.reelCommentLikes[commentID] == nil {
		fs.reelCommentLikes[commentID] = make(map[string]bool)
	}
	liked := false
	if fs.reelCommentLikes[commentID][userID] {
		delete(fs.reelCommentLikes[commentID], userID)
	} else {
		fs.reelCommentLikes[commentID][userID] = true
		liked = true
	}
	likes := len(fs.reelCommentLikes[commentID])
	fs.persistReelsLocked()
	return likes, liked, nil
}

func (fs *FileStore) GetLikedReelCommentIDs(reelID, userID string) (map[string]bool, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	out := make(map[string]bool)
	if strings.TrimSpace(userID) == "" {
		return out, nil
	}
	for _, item := range fs.reelComments[reelID] {
		if fs.reelCommentLikes[item.ID] != nil && fs.reelCommentLikes[item.ID][userID] {
			out[item.ID] = true
		}
	}
	return out, nil
}
