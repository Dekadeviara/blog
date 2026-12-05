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
	cfg.TextProvider = strings.ToLower(strings.TrimSpace(cfg.TextProvider))
	switch cfg.TextProvider {
	case "openai", "claude", "deepseek", "dagangbot":
	default:
		cfg.TextProvider = "dagangbot"
	}
	cfg.OpenAIAPIKey = strings.TrimSpace(cfg.OpenAIAPIKey)
	cfg.OpenAIModel = strings.TrimSpace(cfg.OpenAIModel)
	if cfg.OpenAIModel == "" {
		cfg.OpenAIModel = "gpt-4o-mini"
	}
	cfg.ClaudeAPIKey = strings.TrimSpace(cfg.ClaudeAPIKey)
	cfg.ClaudeModel = strings.TrimSpace(cfg.ClaudeModel)
	if cfg.ClaudeModel == "" {
		cfg.ClaudeModel = "claude-3-5-sonnet-latest"
	}
	cfg.DeepSeekAPIKey = strings.TrimSpace(cfg.DeepSeekAPIKey)
	cfg.DeepSeekModel = strings.TrimSpace(cfg.DeepSeekModel)
	if cfg.DeepSeekModel == "" {
		cfg.DeepSeekModel = "deepseek-chat"
	}
	cfg.DagangBotAPIKey = strings.TrimSpace(cfg.DagangBotAPIKey)
	cfg.DagangBotAllInOneKey = strings.TrimSpace(cfg.DagangBotAllInOneKey)
	cfg.DagangBotEndpointURL = strings.TrimSpace(cfg.DagangBotEndpointURL)
	cfg.DagangBotModel = strings.TrimSpace(cfg.DagangBotModel)
	cfg.DagangBotBalance = strings.TrimSpace(cfg.DagangBotBalance)
	if cfg.MinWordsTOFU <= 0 {
		cfg.MinWordsTOFU = 800
	}
	if cfg.MinWordsMOFU <= 0 {
		cfg.MinWordsMOFU = 1200
	}
	if cfg.MinWordsBOFU <= 0 {
		cfg.MinWordsBOFU = 1000
	}
	cfg.DefaultTone = strings.TrimSpace(cfg.DefaultTone)
	if cfg.BatchSize <= 0 {
		cfg.BatchSize = 10
	}
	if cfg.BatchSize > 50 {
		cfg.BatchSize = 50
	}
	if cfg.DefaultFileFormat != "single" {
		cfg.DefaultFileFormat = "batch"
	}
	cfg.DefaultCategory = strings.TrimSpace(cfg.DefaultCategory)
	if cfg.DefaultCategory == "" {
		cfg.DefaultCategory = "auto"
	}
	if cfg.ArticleImageSource != "gallery" {
		cfg.ArticleImageSource = "ai"
	}
	if cfg.ThumbnailImageSource != "gallery" {
		cfg.ThumbnailImageSource = "ai"
	}
	if cfg.GalleryMatchMode != "random" {
		cfg.GalleryMatchMode = "smart"
	}
	switch cfg.ImageRatio {
	case "1:1", "9:16", "16:9":
	default:
		cfg.ImageRatio = "16:9"
	}
	if strings.TrimSpace(cfg.IllustrationsPerArticle) == "" {
		cfg.IllustrationsPerArticle = "auto"
	}
	if strings.TrimSpace(cfg.ImageModel) == "" {
		cfg.ImageModel = "dagangbot"
	}
	switch cfg.ImageQuality {
	case "low", "medium", "high":
	default:
		cfg.ImageQuality = "medium"
	}
	cfg.ImageStyle = strings.TrimSpace(cfg.ImageStyle)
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

