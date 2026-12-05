package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"sort"
	"strings"
	"time"

	"blog-backend/internal/model"
)

func (fs *FileStore) persistComments() error {
	data, err := json.MarshalIndent(fs.comments, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.commentsPath, data, 0644)
}

func (fs *FileStore) persistNotifications() error {
	data, err := json.MarshalIndent(fs.notifications, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.notificationsPath, data, 0644)
}

func (fs *FileStore) ListArticleComments(slug string) ([]model.ArticleComment, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	target := strings.TrimSpace(slug)
	out := make([]model.ArticleComment, 0)
	for _, c := range fs.comments {
		if c.Slug == target {
			out = append(out, c)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.Before(out[j].CreatedAt)
	})
	return out, nil
}

func (fs *FileStore) CreateArticleComment(comment model.ArticleComment) (*model.ArticleComment, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	content := strings.TrimSpace(comment.Content)
	if content == "" {
		return nil, errors.New("komentar tidak boleh kosong")
	}

	parentID := strings.TrimSpace(comment.ParentID)
	if parentID != "" {
		var parentFound *model.ArticleComment
		for i := range fs.comments {
			if fs.comments[i].ID == parentID && fs.comments[i].Slug == comment.Slug {
				parentFound = &fs.comments[i]
				break
			}
		}
		if parentFound == nil {
			return nil, errors.New("komentar induk tidak ditemukan")
		}
		// Keep replies strictly 1 level deep
		if parentFound.ParentID != "" {
			parentID = parentFound.ParentID
		}
	}

	now := time.Now().UTC()
	created := model.ArticleComment{
		ID:         fmt.Sprintf("cmt-%d", now.UnixNano()),
		ArticleID:  comment.ArticleID,
		Slug:       comment.Slug,
		ParentID:   parentID,
		UserID:     comment.UserID,
		UserName:   comment.UserName,
		UserAvatar: comment.UserAvatar,
		UserRole:   comment.UserRole,
		Content:    content,
		CreatedAt:  now,
	}
	fs.comments = append(fs.comments, created)
	if err := fs.persistComments(); err != nil {
		return nil, err
	}
	return &created, nil
}

func (fs *FileStore) DeleteArticleComment(id, requesterID string, isAdmin bool) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	targetIdx := -1
	for i := range fs.comments {
		if fs.comments[i].ID == id {
			targetIdx = i
			break
		}
	}
	if targetIdx == -1 {
		return errors.New("komentar tidak ditemukan")
	}
	if !isAdmin && fs.comments[targetIdx].UserID != requesterID {
		return errors.New("anda tidak berhak menghapus komentar ini")
	}

	filtered := make([]model.ArticleComment, 0, len(fs.comments))
	for _, c := range fs.comments {
		if c.ID == id || c.ParentID == id {
			continue
		}
		filtered = append(filtered, c)
	}
	fs.comments = filtered
	return fs.persistComments()
}

func (fs *FileStore) CreateNotification(n model.Notification) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	if n.IsSuppressed() || strings.TrimSpace(n.UserID) == "" || strings.TrimSpace(n.Title) == "" {
		return nil
	}
	now := time.Now().UTC()
	item := model.Notification{
		ID:        fmt.Sprintf("ntf-%d", now.UnixNano()),
		UserID:    strings.TrimSpace(n.UserID),
		Type:      strings.TrimSpace(n.Type),
		Title:     strings.TrimSpace(n.Title),
		Message:   strings.TrimSpace(n.Message),
		Link:      strings.TrimSpace(n.Link),
		IsRead:    false,
		CreatedAt: now,
	}
	fs.notifications = append(fs.notifications, item)
	// Keep storage bounded to latest 1500 notifications
	if len(fs.notifications) > 1500 {
		fs.notifications = fs.notifications[len(fs.notifications)-1500:]
	}
	return fs.persistNotifications()
}

func (fs *FileStore) ListUserNotifications(userID string, limit int) ([]model.Notification, int, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	if limit <= 0 || limit > 100 {
		limit = 30
	}
	matched := make([]model.Notification, 0)
	unread := 0
	for _, n := range fs.notifications {
		if n.UserID != userID || n.IsSuppressed() {
			continue
		}
		if !n.IsRead {
			unread++
		}
		matched = append(matched, n)
	}
	sort.Slice(matched, func(i, j int) bool {
		return matched[i].CreatedAt.After(matched[j].CreatedAt)
	})
	if len(matched) > limit {
		matched = matched[:limit]
	}
	return matched, unread, nil
}

func (fs *FileStore) MarkNotificationRead(userID, notifID string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	for i := range fs.notifications {
		if fs.notifications[i].ID == notifID && fs.notifications[i].UserID == userID {
			fs.notifications[i].IsRead = true
			return fs.persistNotifications()
		}
	}
	return errors.New("notifikasi tidak ditemukan")
}

func (fs *FileStore) MarkAllNotificationsRead(userID string) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()

	changed := false
	for i := range fs.notifications {
		if fs.notifications[i].UserID == userID && !fs.notifications[i].IsRead {
			fs.notifications[i].IsRead = true
			changed = true
		}
	}
	if !changed {
		return nil
	}
	return fs.persistNotifications()
}

func trafficDateKey(t time.Time) string {
	loc := time.FixedZone("WIB", 7*3600)
	return t.In(loc).Format("2006-01-02")
}

func normalizeTrafficDays(days int) int {
	switch {
	case days <= 7 && days > 0:
		return 7
	case days >= 80:
		return 90
	default:
		return 28
	}
}

func buildTrafficAnalyticsFromMap(days int, totalViewsAll int64, byDate map[string]model.TrafficDayPoint) *model.TrafficAnalyticsSummary {
	d := normalizeTrafficDays(days)
	loc := time.FixedZone("WIB", 7*3600)
	today := time.Now().In(loc)
	todayMidnight := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, loc)

	series := make([]model.TrafficDayPoint, 0, d)
	prevSeries := make([]model.TrafficDayPoint, 0, d)

	var views, prevViews, imps, prevImps, clicks, prevClicks int64
	for offset := d - 1; offset >= 0; offset-- {
		curKey := todayMidnight.AddDate(0, 0, -offset).Format("2006-01-02")
		curPt := byDate[curKey]
		curPt.Date = curKey
		series = append(series, curPt)
		views += curPt.Views
		imps += curPt.AdImpressions
		clicks += curPt.AdClicks

		prevKey := todayMidnight.AddDate(0, 0, -(offset + d)).Format("2006-01-02")
		prevPt := byDate[prevKey]
		prevPt.Date = prevKey
		prevSeries = append(prevSeries, prevPt)
		prevViews += prevPt.Views
		prevImps += prevPt.AdImpressions
		prevClicks += prevPt.AdClicks
	}

	return &model.TrafficAnalyticsSummary{
		Days:            d,
		TotalViewsAll:   totalViewsAll,
		Views:           views,
		PrevViews:       prevViews,
		AdImpressions:   imps,
		PrevImpressions: prevImps,
		AdClicks:        clicks,
		PrevClicks:      prevClicks,
		Series:          series,
		PrevSeries:      prevSeries,
	}
}

func (fs *FileStore) persistTrafficDaily() error {
	data, err := json.MarshalIndent(fs.trafficDaily, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.trafficDailyPath, data, 0644)
}

func (fs *FileStore) recordTrafficHitLocked(metric string, delta int64) {
	if delta <= 0 {
		return
	}
	key := trafficDateKey(time.Now())
	pt, ok := fs.trafficDaily[key]
	if !ok || pt == nil {
		pt = &model.TrafficDayPoint{Date: key}
		fs.trafficDaily[key] = pt
	}
	switch metric {
	case "views":
		pt.Views += delta
	case "adImpressions":
		pt.AdImpressions += delta
	case "adClicks":
		pt.AdClicks += delta
	default:
		return
	}
	_ = fs.persistTrafficDaily()
}

func (fs *FileStore) RecordTrafficHit(metric string, delta int64) error {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	fs.recordTrafficHitLocked(metric, delta)
	return nil
}

func (fs *FileStore) GetTrafficAnalytics(days int) (*model.TrafficAnalyticsSummary, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()

	var totalViewsAll int64
	for _, a := range fs.articles {
		if a.Status == "" || a.Status == "published" {
			totalViewsAll += int64(a.Views)
		}
	}

	byDate := make(map[string]model.TrafficDayPoint, len(fs.trafficDaily))
	for k, pt := range fs.trafficDaily {
		if pt != nil {
			byDate[k] = *pt
		}
	}
	return buildTrafficAnalyticsFromMap(days, totalViewsAll, byDate), nil
}
