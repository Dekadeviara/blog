package store

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"blog-backend/internal/model"
)

const maxDagangBotLogs = 50

func normalizeDagangBotConfig(cfg model.DagangBotConfig) model.DagangBotConfig {
	cfg.BlogAPIToken = strings.TrimSpace(cfg.BlogAPIToken)
	cfg.BlogTokenCreatedAt = strings.TrimSpace(cfg.BlogTokenCreatedAt)
	cfg.BlogTokenLastUsedAt = strings.TrimSpace(cfg.BlogTokenLastUsedAt)
	cfg.DagangBotAPIKey = strings.TrimSpace(cfg.DagangBotAPIKey)
	cfg.DagangBotEndpointURL = strings.TrimSpace(cfg.DagangBotEndpointURL)
	cfg.DagangBotModel = strings.TrimSpace(cfg.DagangBotModel)
	cfg.DefaultAuthorName = strings.TrimSpace(cfg.DefaultAuthorName)
	if cfg.DefaultAuthorName == "" {
		cfg.DefaultAuthorName = "Dagang Bot"
	}
	st := strings.ToLower(strings.TrimSpace(cfg.DefaultStatus))
	if st != "published" {
		st = "draft"
	}
	if !cfg.AutoPublishAllowed {
		st = "draft"
	}
	cfg.DefaultStatus = st
	if strings.TrimSpace(cfg.SiteProfile.Language) == "" {
		cfg.SiteProfile.Language = "Bahasa Indonesia"
	}
	if strings.TrimSpace(cfg.SiteProfile.ToneOfVoice) == "" {
		cfg.SiteProfile.ToneOfVoice = "Profesional, informatif, dan mudah dipahami"
	}
	if cfg.Keywords == nil {
		cfg.Keywords = []model.DagangBotKeywordItem{}
	}
	return cfg
}

func (fs *FileStore) dagangBotConfigPath() string {
	return filepath.Join(filepath.Dir(fs.filePath), "dagangbot_config.json")
}

func (fs *FileStore) dagangBotLogsPath() string {
	return filepath.Join(filepath.Dir(fs.filePath), "dagangbot_logs.json")
}

func (fs *FileStore) GetDagangBotConfig() (*model.DagangBotConfig, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	var cfg model.DagangBotConfig
	b, err := os.ReadFile(fs.dagangBotConfigPath())
	if err == nil {
		_ = json.Unmarshal(b, &cfg)
	}
	clean := normalizeDagangBotConfig(cfg)
	return &clean, nil
}

func (fs *FileStore) UpdateDagangBotConfig(cfg model.DagangBotConfig) (*model.DagangBotConfig, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	clean := normalizeDagangBotConfig(cfg)
	clean.UpdatedAt = time.Now().UTC().Format(time.RFC3339)

	b, err := json.MarshalIndent(clean, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(fs.dagangBotConfigPath(), b, 0644); err != nil {
		return nil, err
	}
	return &clean, nil
}

func (fs *FileStore) ListDagangBotLogs(limit int) ([]model.DagangBotRequestLog, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	b, err := os.ReadFile(fs.dagangBotLogsPath())
	if err != nil {
		if os.IsNotExist(err) {
			return []model.DagangBotRequestLog{}, nil
		}
		return nil, err
	}
	var logs []model.DagangBotRequestLog
	if err := json.Unmarshal(b, &logs); err != nil {
		return []model.DagangBotRequestLog{}, nil
	}
	if limit > 0 && len(logs) > limit {
		logs = logs[:limit]
	}
	return logs, nil
}

func (fs *FileStore) AppendDagangBotLog(entry model.DagangBotRequestLog) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	var logs []model.DagangBotRequestLog
	if b, err := os.ReadFile(fs.dagangBotLogsPath()); err == nil {
		_ = json.Unmarshal(b, &logs)
	}
	if entry.Timestamp == "" {
		entry.Timestamp = time.Now().UTC().Format(time.RFC3339)
	}
	logs = append([]model.DagangBotRequestLog{entry}, logs...)
	if len(logs) > maxDagangBotLogs {
		logs = logs[:maxDagangBotLogs]
	}
	b, err := json.MarshalIndent(logs, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.dagangBotLogsPath(), b, 0644)
}

