package store

import (
	"math"
	"strings"
	"time"
)

type rateLimitEntry struct {
	attempts    int
	windowReset time.Time
}

func (fs *FileStore) CheckRateLimit(key string, limit int, window time.Duration) (bool, int, error) {
	k := strings.TrimSpace(key)
	if k == "" || limit <= 0 || window <= 0 {
		return true, 0, nil
	}

	fs.mu.Lock()
	defer fs.mu.Unlock()

	if fs.rateLimits == nil {
		fs.rateLimits = make(map[string]*rateLimitEntry)
	}
	now := time.Now().UTC()

	// Lazy prune when map grows
	if len(fs.rateLimits) > 1000 {
		for rk, rv := range fs.rateLimits {
			if rv == nil || !rv.windowReset.After(now) {
				delete(fs.rateLimits, rk)
			}
		}
	}

	entry, ok := fs.rateLimits[k]
	if !ok || entry == nil || !entry.windowReset.After(now) {
		fs.rateLimits[k] = &rateLimitEntry{
			attempts:    1,
			windowReset: now.Add(window),
		}
		return true, 0, nil
	}

	entry.attempts++
	if entry.attempts > limit {
		retrySec := int(math.Ceil(entry.windowReset.Sub(now).Seconds()))
		if retrySec < 1 {
			retrySec = 1
		}
		return false, retrySec, nil
	}
	return true, 0, nil
}

func (fs *FileStore) ResetRateLimit(key string) error {
	k := strings.TrimSpace(key)
	if k == "" {
		return nil
	}
	fs.mu.Lock()
	defer fs.mu.Unlock()
	if fs.rateLimits != nil {
		delete(fs.rateLimits, k)
	}
	return nil
}

func (fs *FileStore) RevokeToken(tokenKey string, expiresAt time.Time) error {
	k := strings.TrimSpace(tokenKey)
	if k == "" {
		return nil
	}
	if expiresAt.IsZero() {
		expiresAt = time.Now().UTC().Add(7 * 24 * time.Hour)
	}
	fs.mu.Lock()
	defer fs.mu.Unlock()
	if fs.revokedTokens == nil {
		fs.revokedTokens = make(map[string]time.Time)
	}
	now := time.Now().UTC()
	for tk, exp := range fs.revokedTokens {
		if !exp.After(now) {
			delete(fs.revokedTokens, tk)
		}
	}
	fs.revokedTokens[k] = expiresAt.UTC()
	return nil
}

func (fs *FileStore) IsTokenRevoked(tokenKey string) (bool, error) {
	k := strings.TrimSpace(tokenKey)
	if k == "" {
		return false, nil
	}
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	if fs.revokedTokens == nil {
		return false, nil
	}
	exp, ok := fs.revokedTokens[k]
	if !ok {
		return false, nil
	}
	return exp.After(time.Now().UTC()), nil
}

func (ps *PostgresStore) CheckRateLimit(key string, limit int, window time.Duration) (bool, int, error) {
	k := strings.TrimSpace(key)
	if k == "" || limit <= 0 || window <= 0 {
		return true, 0, nil
	}
	now := time.Now().UTC()
	nextReset := now.Add(window)

	var attempts int
	var windowReset time.Time
	err := ps.db.QueryRow(`
		INSERT INTO security_rate_limits (rl_key, attempts, window_reset)
		VALUES ($1, 1, $2)
		ON CONFLICT (rl_key) DO UPDATE SET
			attempts = CASE
				WHEN security_rate_limits.window_reset <= NOW() THEN 1
				ELSE security_rate_limits.attempts + 1
			END,
			window_reset = CASE
				WHEN security_rate_limits.window_reset <= NOW() THEN EXCLUDED.window_reset
				ELSE security_rate_limits.window_reset
			END
		RETURNING attempts, window_reset
	`, k, nextReset).Scan(&attempts, &windowReset)
	if err != nil {
		return true, 0, err
	}

	// Best-effort cleanup of stale rate-limit windows when counter restarts
	if attempts == 1 {
		go func() {
			_, _ = ps.db.Exec(`DELETE FROM security_rate_limits WHERE window_reset < NOW() - INTERVAL '1 hour'`)
		}()
	}

	if attempts > limit {
		retrySec := int(math.Ceil(time.Until(windowReset).Seconds()))
		if retrySec < 1 {
			retrySec = 1
		}
		return false, retrySec, nil
	}
	return true, 0, nil
}

func (ps *PostgresStore) ResetRateLimit(key string) error {
	k := strings.TrimSpace(key)
	if k == "" {
		return nil
	}
	_, err := ps.db.Exec(`DELETE FROM security_rate_limits WHERE rl_key = $1`, k)
	return err
}

func (ps *PostgresStore) RevokeToken(tokenKey string, expiresAt time.Time) error {
	k := strings.TrimSpace(tokenKey)
	if k == "" {
		return nil
	}
	if expiresAt.IsZero() {
		expiresAt = time.Now().UTC().Add(7 * 24 * time.Hour)
	}
	_, err := ps.db.Exec(`
		INSERT INTO revoked_tokens (token_key, expires_at)
		VALUES ($1, $2)
		ON CONFLICT (token_key) DO UPDATE SET expires_at = GREATEST(revoked_tokens.expires_at, EXCLUDED.expires_at)
	`, k, expiresAt.UTC())
	if err == nil {
		go func() {
			_, _ = ps.db.Exec(`DELETE FROM revoked_tokens WHERE expires_at < NOW()`)
		}()
	}
	return err
}

func (ps *PostgresStore) IsTokenRevoked(tokenKey string) (bool, error) {
	k := strings.TrimSpace(tokenKey)
	if k == "" {
		return false, nil
	}
	var count int
	err := ps.db.QueryRow(`
		SELECT COUNT(*) FROM revoked_tokens WHERE token_key = $1 AND expires_at > NOW()
	`, k).Scan(&count)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}
