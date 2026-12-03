package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"blog-backend/internal/model"
)

const (
	dagangBotConfigSettingKey = "dagangbot_config"
	dagangBotLogsSettingKey   = "dagangbot_logs"
)

func (ps *PostgresStore) GetDagangBotConfig() (*model.DagangBotConfig, error) {
	var raw string
	err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = $1`, dagangBotConfigSettingKey).Scan(&raw)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	var cfg model.DagangBotConfig
	if raw != "" {
		_ = json.Unmarshal([]byte(raw), &cfg)
	}
	clean := normalizeDagangBotConfig(cfg)
	return &clean, nil
}

func (ps *PostgresStore) UpdateDagangBotConfig(cfg model.DagangBotConfig) (*model.DagangBotConfig, error) {
	clean := normalizeDagangBotConfig(cfg)
	clean.UpdatedAt = time.Now().UTC().Format(time.RFC3339)

	raw, err := json.Marshal(clean)
	if err != nil {
		return nil, err
	}
	_, err = ps.db.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES ($1, $2, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, dagangBotConfigSettingKey, string(raw))
	if err != nil {
		return nil, err
	}
	return &clean, nil
}

func (ps *PostgresStore) ListDagangBotLogs(limit int) ([]model.DagangBotRequestLog, error) {
	var raw string
	err := ps.db.QueryRow(`SELECT value FROM settings WHERE key = $1`, dagangBotLogsSettingKey).Scan(&raw)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return []model.DagangBotRequestLog{}, nil
		}
		return nil, err
	}
	var logs []model.DagangBotRequestLog
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &logs); err != nil {
			return []model.DagangBotRequestLog{}, nil
		}
	}
	if limit > 0 && len(logs) > limit {
		logs = logs[:limit]
	}
	return logs, nil
}

func (ps *PostgresStore) AppendDagangBotLog(entry model.DagangBotRequestLog) error {
	logs, err := ps.ListDagangBotLogs(0)
	if err != nil {
		logs = []model.DagangBotRequestLog{}
	}
	if entry.Timestamp == "" {
		entry.Timestamp = time.Now().UTC().Format(time.RFC3339)
	}
	logs = append([]model.DagangBotRequestLog{entry}, logs...)
	if len(logs) > maxDagangBotLogs {
		logs = logs[:maxDagangBotLogs]
	}
	raw, err := json.Marshal(logs)
	if err != nil {
		return err
	}
	_, err = ps.db.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES ($1, $2, NOW())
		ON CONFLICT (key) DO UPDATE SET
			value = EXCLUDED.value,
			updated_at = NOW()
	`, dagangBotLogsSettingKey, string(raw))
	return err
}

