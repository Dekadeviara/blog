package store

import (
	"errors"
	"strings"

	"blog-backend/internal/model"
)

func (ps *PostgresStore) GetUserByUsernameOrID(identifier string) (*model.User, error) {
	clean := strings.TrimSpace(strings.TrimPrefix(identifier, "@"))
	if clean == "" {
		return nil, errors.New("akun tidak ditemukan")
	}

	q := `
		SELECT id, name, email, password_hash, role, status, subscription_tier, subscription_expires_at, avatar, cover_image, username, bio, location, website, COALESCE(verified, FALSE), created_at, last_login_at
		FROM users
		WHERE LOWER(id) = LOWER($1) OR (username <> '' AND LOWER(username) = LOWER($1)) OR LOWER(name) = LOWER($1)
		LIMIT 1
	`
	if u, err := scanUser(ps.db.QueryRow(q, clean)); err == nil {
		u.PasswordHash = ""
		if u.Username == "" {
			u.Username = deriveDefaultUsername(*u)
		}
		return u, nil
	}

	// Fallback: match slugified name across users
	users, err := ps.ListUsers()
	if err != nil {
		return nil, errors.New("akun tidak ditemukan")
	}
	for _, u := range users {
		if strings.EqualFold(slugifyCategory(u.Name), clean) {
			u.PasswordHash = ""
			if u.Username == "" {
				u.Username = deriveDefaultUsername(u)
			}
			copyU := u
			return &copyU, nil
		}
	}
	return nil, errors.New("akun tidak ditemukan")
}

func (ps *PostgresStore) FollowUser(followerID, followingID string) error {
	if followerID == "" || followingID == "" {
		return errors.New("user id tidak valid")
	}
	if followerID == followingID {
		return errors.New("tidak dapat mengikuti akun sendiri")
	}
	_, err := ps.db.Exec(`
		INSERT INTO user_follows (follower_id, following_id, created_at)
		VALUES ($1, $2, NOW())
		ON CONFLICT (follower_id, following_id) DO NOTHING
	`, followerID, followingID)
	return err
}

func (ps *PostgresStore) UnfollowUser(followerID, followingID string) error {
	_, err := ps.db.Exec(`DELETE FROM user_follows WHERE follower_id = $1 AND following_id = $2`, followerID, followingID)
	return err
}

func (ps *PostgresStore) IsFollowing(followerID, followingID string) bool {
	if followerID == "" || followingID == "" {
		return false
	}
	var exists int
	err := ps.db.QueryRow(`SELECT 1 FROM user_follows WHERE follower_id = $1 AND following_id = $2 LIMIT 1`, followerID, followingID).Scan(&exists)
	return err == nil && exists == 1
}

func (ps *PostgresStore) GetFollowCounts(userID string) (int, int) {
	var followers, following int
	_ = ps.db.QueryRow(`SELECT COUNT(*) FROM user_follows WHERE following_id = $1`, userID).Scan(&followers)
	_ = ps.db.QueryRow(`SELECT COUNT(*) FROM user_follows WHERE follower_id = $1`, userID).Scan(&following)
	return followers, following
}

func (ps *PostgresStore) ListFollowers(userID, viewerID string) ([]model.FollowUserSummary, error) {
	rows, err := ps.db.Query(`
		SELECT u.id, u.name, u.username, u.role, u.avatar, u.bio, u.location,
			EXISTS(SELECT 1 FROM user_follows vf WHERE vf.follower_id = $2 AND vf.following_id = u.id) AS is_following
		FROM user_follows f
		JOIN users u ON u.id = f.follower_id
		WHERE f.following_id = $1
		ORDER BY f.created_at DESC
	`, userID, viewerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []model.FollowUserSummary{}
	for rows.Next() {
		var s model.FollowUserSummary
		if err := rows.Scan(&s.ID, &s.Name, &s.Username, &s.Role, &s.Avatar, &s.Bio, &s.Location, &s.IsFollowing); err != nil {
			return nil, err
		}
		if s.Username == "" {
			s.Username = slugifyCategory(s.Name)
		}
		out = append(out, s)
	}
	return out, nil
}

func (ps *PostgresStore) ListFollowing(userID, viewerID string) ([]model.FollowUserSummary, error) {
	rows, err := ps.db.Query(`
		SELECT u.id, u.name, u.username, u.role, u.avatar, u.bio, u.location,
			EXISTS(SELECT 1 FROM user_follows vf WHERE vf.follower_id = $2 AND vf.following_id = u.id) AS is_following
		FROM user_follows f
		JOIN users u ON u.id = f.following_id
		WHERE f.follower_id = $1
		ORDER BY f.created_at DESC
	`, userID, viewerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []model.FollowUserSummary{}
	for rows.Next() {
		var s model.FollowUserSummary
		if err := rows.Scan(&s.ID, &s.Name, &s.Username, &s.Role, &s.Avatar, &s.Bio, &s.Location, &s.IsFollowing); err != nil {
			return nil, err
		}
		if s.Username == "" {
			s.Username = slugifyCategory(s.Name)
		}
		out = append(out, s)
	}
	return out, nil
}

func (ps *PostgresStore) GetGSCStateJSON() ([]byte, error) {
	var raw string
	err := ps.db.QueryRow(`SELECT payload FROM gsc_state WHERE id = 'default' LIMIT 1`).Scan(&raw)
	if err != nil {
		return nil, nil
	}
	return []byte(raw), nil
}

func (ps *PostgresStore) SaveGSCStateJSON(payload []byte) error {
	_, err := ps.db.Exec(`
		INSERT INTO gsc_state (id, payload, updated_at)
		VALUES ('default', $1, NOW())
		ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
	`, string(payload))
	return err
}

func (ps *PostgresStore) RecordCategoryInterest(actorKey, category string, delta int) error {
	actorKey = strings.TrimSpace(actorKey)
	category = strings.TrimSpace(category)
	if actorKey == "" || category == "" {
		return nil
	}
	if delta < 1 {
		delta = 1
	}
	_, err := ps.db.Exec(`
		INSERT INTO user_interests (actor_key, category, score, updated_at)
		VALUES ($1, $2, $3, NOW())
		ON CONFLICT (actor_key, category)
		DO UPDATE SET score = user_interests.score + EXCLUDED.score, updated_at = NOW()
	`, actorKey, category, delta)
	return err
}

func (ps *PostgresStore) GetTopCategoryInterests(actorKey string, limit int) ([]string, error) {
	actorKey = strings.TrimSpace(actorKey)
	if actorKey == "" {
		return []string{}, nil
	}
	if limit <= 0 {
		limit = 3
	}
	rows, err := ps.db.Query(`
		SELECT category
		FROM user_interests
		WHERE actor_key = $1
		ORDER BY score DESC, updated_at DESC
		LIMIT $2
	`, actorKey, limit)
	if err != nil {
		return []string{}, err
	}
	defer rows.Close()

	out := []string{}
	for rows.Next() {
		var cat string
		if err := rows.Scan(&cat); err == nil && cat != "" {
			out = append(out, cat)
		}
	}
	return out, nil
}
