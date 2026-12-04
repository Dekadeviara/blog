package model

import "time"

type Reel struct {
	ID             string    `json:"id"`
	Title          string    `json:"title"`
	Caption        string    `json:"caption"`
	VideoURL       string    `json:"videoUrl"`
	ThumbnailURL   string    `json:"thumbnailUrl,omitempty"`
	Category       string    `json:"category"`
	Hashtags       []string  `json:"hashtags,omitempty"`
	Tags           []string  `json:"tags,omitempty"`
	ArticleSlug    string    `json:"articleSlug,omitempty"`
	AuthorID       string    `json:"authorId"`
	AuthorName     string    `json:"authorName"`
	AuthorUsername string    `json:"authorUsername,omitempty"`
	AuthorAvatar   string    `json:"authorAvatar"`
	AuthorVerified bool      `json:"authorVerified,omitempty"`
	IsFollowing    bool      `json:"isFollowing,omitempty"`
	Status         string    `json:"status"` // "published" | "pending" | "rejected"
	ReviewNote     string    `json:"reviewNote,omitempty"`
	Views          int       `json:"views"`
	Likes          int       `json:"likes"`
	LikedByMe      bool      `json:"likedByMe,omitempty"`
	SavedByMe      bool      `json:"savedByMe,omitempty"`
	CommentsCount  int       `json:"commentsCount"`
	CreatedAt      time.Time `json:"createdAt"`
}

type ReelComment struct {
	ID           string    `json:"id"`
	ReelID       string    `json:"reelId"`
	ParentID     string    `json:"parentId,omitempty"`
	UserID       string    `json:"userId"`
	UserName     string    `json:"userName"`
	UserAvatar   string    `json:"userAvatar"`
	UserVerified bool      `json:"userVerified,omitempty"`
	Content      string    `json:"content"`
	Likes        int       `json:"likes"`
	LikedByMe    bool      `json:"likedByMe,omitempty"`
	CreatedAt    time.Time `json:"createdAt"`
}
