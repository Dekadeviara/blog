package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func (fs *FileStore) followsFilePath() string {
	return filepath.Join(filepath.Dir(fs.filePath), "follows.json")
}

func (fs *FileStore) loadFollows() ([]model.FollowRelation, error) {
	p := fs.followsFilePath()
	b, err := os.ReadFile(p)
	if err != nil {
		if os.IsNotExist(err) {
			return []model.FollowRelation{}, nil
		}
		return nil, err
	}
	var rels []model.FollowRelation
	if err := json.Unmarshal(b, &rels); err != nil {
		return []model.FollowRelation{}, nil
	}
	return rels, nil
}

func (fs *FileStore) saveFollows(rels []model.FollowRelation) error {
	b, err := json.MarshalIndent(rels, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.followsFilePath(), b, 0o644)
}

func deriveDefaultUsername(u model.User) string {
	if strings.TrimSpace(u.Username) != "" {
		return strings.ToLower(strings.TrimSpace(u.Username))
	}
	base := slugifyCategory(u.Name)
	if base != "" {
		return base
	}
	if idx := strings.Index(u.Email, "@"); idx > 0 {
		return strings.ToLower(u.Email[:idx])
	}
	return u.ID
}

func (fs *FileStore) GetUserByUsernameOrID(identifier string) (*model.User, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	clean := strings.TrimSpace(strings.TrimPrefix(identifier, "@"))
	if clean == "" {
		return nil, errors.New("akun tidak ditemukan")
	}

	for _, u := range fs.users {
		if strings.EqualFold(u.ID, clean) ||
			(u.Username != "" && strings.EqualFold(u.Username, clean)) ||
			strings.EqualFold(slugifyCategory(u.Name), clean) ||
			strings.EqualFold(u.Name, clean) {
			u.PasswordHash = ""
			if u.Username == "" {
				u.Username = deriveDefaultUsername(u)
			}
			return &u, nil
		}
	}
	return nil, errors.New("akun tidak ditemukan")
}

func (fs *FileStore) FollowUser(followerID, followingID string) error {
	if followerID == "" || followingID == "" {
		return errors.New("user id tidak valid")
	}
	if followerID == followingID {
		return errors.New("tidak dapat mengikuti akun sendiri")
	}

	fs.mu.Lock()
	defer fs.mu.Unlock()

	rels, err := fs.loadFollows()
	if err != nil {
		return err
	}
	for _, r := range rels {
		if r.FollowerID == followerID && r.FollowingID == followingID {
			return nil
		}
	}
	rels = append(rels, model.FollowRelation{
		FollowerID:  followerID,
		FollowingID: followingID,
		CreatedAt:   time.Now().UTC(),
	})
	return fs.saveFollows(rels)
}

func (fs *FileStore) UnfollowUser(followerID, followingID string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	rels, err := fs.loadFollows()
	if err != nil {
		return err
	}
	next := make([]model.FollowRelation, 0, len(rels))
	for _, r := range rels {
		if !(r.FollowerID == followerID && r.FollowingID == followingID) {
			next = append(next, r)
		}
	}
	return fs.saveFollows(next)
}

func (fs *FileStore) IsFollowing(followerID, followingID string) bool {
	if followerID == "" || followingID == "" {
		return false
	}
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	rels, err := fs.loadFollows()
	if err != nil {
		return false
	}
	for _, r := range rels {
		if r.FollowerID == followerID && r.FollowingID == followingID {
			return true
		}
	}
	return false
}

func (fs *FileStore) GetFollowCounts(userID string) (int, int) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	rels, err := fs.loadFollows()
	if err != nil {
		return 0, 0
	}
	var followers, following int
	for _, r := range rels {
		if r.FollowingID == userID {
			followers++
		}
		if r.FollowerID == userID {
			following++
		}
	}
	return followers, following
}

func (fs *FileStore) ListFollowers(userID, viewerID string) ([]model.FollowUserSummary, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	rels, err := fs.loadFollows()
	if err != nil {
		return nil, err
	}
	viewerSet := map[string]bool{}
	for _, r := range rels {
		if viewerID != "" && r.FollowerID == viewerID {
			viewerSet[r.FollowingID] = true
		}
	}
	userMap := map[string]model.User{}
	for _, u := range fs.users {
		userMap[u.ID] = u
	}

	out := []model.FollowUserSummary{}
	for _, r := range rels {
		if r.FollowingID == userID {
			if u, ok := userMap[r.FollowerID]; ok {
				out = append(out, model.FollowUserSummary{
					ID:          u.ID,
					Name:        u.Name,
					Username:    deriveDefaultUsername(u),
					Role:        u.Role,
					Avatar:      u.Avatar,
					Bio:         u.Bio,
					Location:    u.Location,
					IsFollowing: viewerSet[u.ID],
				})
			}
		}
	}
	return out, nil
}

func (fs *FileStore) ListFollowing(userID, viewerID string) ([]model.FollowUserSummary, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	rels, err := fs.loadFollows()
	if err != nil {
		return nil, err
	}
	viewerSet := map[string]bool{}
	for _, r := range rels {
		if viewerID != "" && r.FollowerID == viewerID {
			viewerSet[r.FollowingID] = true
		}
	}
	userMap := map[string]model.User{}
	for _, u := range fs.users {
		userMap[u.ID] = u
	}

	out := []model.FollowUserSummary{}
	for _, r := range rels {
		if r.FollowerID == userID {
			if u, ok := userMap[r.FollowingID]; ok {
				out = append(out, model.FollowUserSummary{
					ID:          u.ID,
					Name:        u.Name,
					Username:    deriveDefaultUsername(u),
					Role:        u.Role,
					Avatar:      u.Avatar,
					Bio:         u.Bio,
					Location:    u.Location,
					IsFollowing: viewerSet[u.ID],
				})
			}
		}
	}
	return out, nil
}

func (fs *FileStore) GetGSCStateJSON() ([]byte, error) {
	p := filepath.Join(filepath.Dir(fs.filePath), "gsc_state.json")
	b, err := os.ReadFile(p)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	return b, nil
}

func (fs *FileStore) SaveGSCStateJSON(payload []byte) error {
	p := filepath.Join(filepath.Dir(fs.filePath), "gsc_state.json")
	return os.WriteFile(p, payload, 0o644)
}

func (fs *FileStore) RecordCategoryInterest(actorKey, category string, delta int) error {
	actorKey = strings.TrimSpace(actorKey)
	category = strings.TrimSpace(category)
	if actorKey == "" || category == "" {
		return nil
	}
	if delta < 1 {
		delta = 1
	}

	fs.mu.Lock()
	defer fs.mu.Unlock()

	p := filepath.Join(filepath.Dir(fs.filePath), "user_interests.json")
	data := map[string]map[string]int{}
	if b, err := os.ReadFile(p); err == nil {
		_ = json.Unmarshal(b, &data)
	}
	if data[actorKey] == nil {
		data[actorKey] = map[string]int{}
	}
	data[actorKey][category] += delta
	out, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(p, out, 0o644)
}

func (fs *FileStore) GetTopCategoryInterests(actorKey string, limit int) ([]string, error) {
	actorKey = strings.TrimSpace(actorKey)
	if actorKey == "" {
		return []string{}, nil
	}
	if limit <= 0 {
		limit = 3
	}

	fs.mu.RLock()
	defer fs.mu.RUnlock()

	p := filepath.Join(filepath.Dir(fs.filePath), "user_interests.json")
	data := map[string]map[string]int{}
	if b, err := os.ReadFile(p); err == nil {
		_ = json.Unmarshal(b, &data)
	}
	scores := data[actorKey]
	if len(scores) == 0 {
		return []string{}, nil
	}
	type kv struct {
		cat   string
		score int
	}
	list := make([]kv, 0, len(scores))
	for c, s := range scores {
		list = append(list, kv{cat: c, score: s})
	}
	for i := 0; i < len(list); i++ {
		for j := i + 1; j < len(list); j++ {
			if list[j].score > list[i].score {
				list[i], list[j] = list[j], list[i]
			}
		}
	}
	out := make([]string, 0, limit)
	for i := 0; i < len(list) && i < limit; i++ {
		out = append(out, list[i].cat)
	}
	return out, nil
}
