package model

import "time"

type FollowRelation struct {
	FollowerID  string    `json:"followerId"`
	FollowingID string    `json:"followingId"`
	CreatedAt   time.Time `json:"createdAt"`
}

type FollowUserSummary struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Username    string `json:"username"`
	Role        string `json:"role"`
	Avatar      string `json:"avatar"`
	Bio         string `json:"bio"`
	Location    string `json:"location"`
	IsFollowing bool   `json:"isFollowing"`
}

type PublicProfile struct {
	ID             string    `json:"id"`
	Name           string    `json:"name"`
	Username       string    `json:"username"`
	Role           string    `json:"role"`
	Avatar         string    `json:"avatar"`
	CoverImage     string    `json:"coverImage"`
	Bio            string    `json:"bio"`
	Location       string    `json:"location"`
	Website        string    `json:"website"`
	Verified       bool      `json:"verified"`
	CreatedAt      time.Time `json:"createdAt"`
	FollowersCount int       `json:"followersCount"`
	FollowingCount int       `json:"followingCount"`
	TotalArticles  int       `json:"totalArticles"`
	TotalLikes     int       `json:"totalLikes"`
	TotalViews     int       `json:"totalViews"`
	IsFollowing    bool      `json:"isFollowing"`
	IsSelf         bool      `json:"isSelf"`
	Followable     bool      `json:"followable"`
}
