package model

import "time"

const (
	AdMaterialDraft         = "draft"
	AdMaterialPendingReview = "pending_review"
	AdMaterialNeedsRevision = "needs_revision"
	AdMaterialApproved      = "approved"
	AdMaterialRejected      = "rejected"

	AdPaymentUnpaid  = "unpaid"
	AdPaymentPending = "pending"
	AdPaymentPaid    = "paid"
	AdPaymentFailed  = "failed"
	AdPaymentExpired = "expired"

	AdCampaignDraft          = "draft"
	AdCampaignScheduled      = "scheduled"
	AdCampaignActive         = "active"
	AdCampaignPaused         = "paused"
	AdCampaignCompleted      = "completed"
	AdCampaignUnderDelivered = "under_delivered"
)

type AdCatalogSlot struct {
	ID                 string `json:"id"`
	Name               string `json:"name"`
	PlacementKey       string `json:"placementKey"`
	LocationDesc       string `json:"locationDesc"`
	DeviceScope        string `json:"deviceScope"` // "desktop_mobile" | "mobile" | "desktop"
	Width              int    `json:"width"`
	Height             int    `json:"height"`
	PriceMultiplierPct int    `json:"priceMultiplierPct"` // 100 = standard, 150 = 1.5x
	MaxActiveCampaigns int    `json:"maxActiveCampaigns"`
	SpecVersion        int    `json:"specVersion"`
	Enabled            bool   `json:"enabled"`
	SortOrder          int    `json:"sortOrder"`
}

type AdCatalogPackage struct {
	ID                string `json:"id"`
	Name              string `json:"name"`
	TargetImpressions int    `json:"targetImpressions"`
	BasePrice         int64  `json:"basePrice"`
	DurationDays      int    `json:"durationDays"`
	Enabled           bool   `json:"enabled"`
	SortOrder         int    `json:"sortOrder"`
}

type AdCatalogResponse struct {
	Slots        []AdCatalogSlot    `json:"slots"`
	Packages     []AdCatalogPackage `json:"packages"`
	MaxFileBytes int                `json:"maxFileBytes"`
	AllowedTypes []string           `json:"allowedTypes"`
}

type AdMaterialVersion struct {
	ID             string     `json:"id"`
	CampaignID     string     `json:"campaignId"`
	Version        int        `json:"version"`
	ImageURL       string     `json:"imageUrl"`
	ImageData      string     `json:"-"` // Data URI / base64 served privately or via /api/ads/creatives/{id}
	ContentType    string     `json:"contentType"`
	Width          int        `json:"width"`
	Height         int        `json:"height"`
	SizeBytes      int        `json:"sizeBytes"`
	TargetURL      string     `json:"targetUrl"`
	Status         string     `json:"status"` // "submitted" | "approved" | "revision_requested" | "rejected" | "superseded"
	ReviewNote     string     `json:"reviewNote"`
	ReviewedBy     string     `json:"reviewedBy,omitempty"`
	ReviewedByName string     `json:"reviewedByName,omitempty"`
	ReviewedAt     *time.Time `json:"reviewedAt,omitempty"`
	CreatedAt      time.Time  `json:"createdAt"`
}

type AdCampaign struct {
	ID                string     `json:"id"`
	UserID            string     `json:"userId"`
	UserName          string     `json:"userName"`
	UserEmail         string     `json:"userEmail"`
	CampaignName      string     `json:"campaignName"`
	SlotID            string     `json:"slotId"`
	SlotName          string     `json:"slotName"`
	PlacementKey      string     `json:"placementKey"`
	SlotWidth         int        `json:"slotWidth"`
	SlotHeight        int        `json:"slotHeight"`
	SpecVersion       int        `json:"specVersion"`
	PackageID         string     `json:"packageId"`
	PackageName       string     `json:"packageName"`
	TargetImpressions int        `json:"targetImpressions"`
	DurationDays      int        `json:"durationDays"`
	LockedPrice       int64      `json:"lockedPrice"`
	TargetURL         string     `json:"targetUrl"`
	ActiveMaterialID  string     `json:"activeMaterialId"`
	ActiveImageURL    string     `json:"activeImageUrl"`
	MaterialVersion   int        `json:"materialVersion"`
	MaterialStatus    string     `json:"materialStatus"`
	PaymentStatus     string     `json:"paymentStatus"`
	CampaignStatus    string     `json:"campaignStatus"`
	ReviewNote        string     `json:"reviewNote"`
	ReviewedBy        string     `json:"reviewedBy,omitempty"`
	ReviewedAt        *time.Time `json:"reviewedAt,omitempty"`
	OrderID           string     `json:"orderId,omitempty"`
	SnapToken         string     `json:"snapToken,omitempty"`
	PaidAt            *time.Time `json:"paidAt,omitempty"`
	PaymentExpiresAt  *time.Time `json:"paymentExpiresAt,omitempty"`
	ScheduleStart     *time.Time `json:"scheduleStart,omitempty"`
	ScheduleEnd       *time.Time `json:"scheduleEnd,omitempty"`
	ExtendedOnce      bool       `json:"extendedOnce"`
	ValidImpressions  int        `json:"validImpressions"`
	ValidClicks       int        `json:"validClicks"`
	PauseReason       string     `json:"pauseReason,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt"`
}

type AdReservation struct {
	ID         string     `json:"id"`
	CampaignID string     `json:"campaignId"`
	SlotID     string     `json:"slotId"`
	OrderID    string     `json:"orderId"`
	Status     string     `json:"status"` // "held" | "confirmed" | "released" | "expired"
	StartAt    time.Time  `json:"startAt"`
	EndAt      time.Time  `json:"endAt"`
	ExpiresAt  *time.Time `json:"expiresAt,omitempty"`
	CreatedAt  time.Time  `json:"createdAt"`
}

type AdValidToken struct {
	Token       string    `json:"token"`
	CampaignID  string    `json:"campaignId"`
	SlotID      string    `json:"slotId"`
	ArticleSlug string    `json:"articleSlug,omitempty"`
	ViewerKey   string    `json:"viewerKey,omitempty"`
	Consumed    bool      `json:"consumed"`
	ExpiresAt   time.Time `json:"expiresAt"`
	CreatedAt   time.Time `json:"createdAt"`
}

type AdAuditLog struct {
	ID         string    `json:"id"`
	CampaignID string    `json:"campaignId"`
	ActorID    string    `json:"actorId"`
	ActorName  string    `json:"actorName"`
	ActorRole  string    `json:"actorRole"`
	Action     string    `json:"action"`
	Note       string    `json:"note"`
	CreatedAt  time.Time `json:"createdAt"`
}

type AdCampaignDetail struct {
	Campaign  AdCampaign          `json:"campaign"`
	Materials []AdMaterialVersion `json:"materials"`
	AuditLogs []AdAuditLog        `json:"auditLogs,omitempty"`
}

type AdCampaignDraftRequest struct {
	CampaignName string `json:"campaignName"`
	SlotID       string `json:"slotId"`
	PackageID    string `json:"packageId"`
	TargetURL    string `json:"targetUrl"`
}

type AdCampaignReviewRequest struct {
	Decision string `json:"decision"` // "approve" | "revision" | "reject"
	Note     string `json:"note"`
}

type AdCampaignCheckoutRequest struct {
	ScheduleStart string `json:"scheduleStart,omitempty"` // RFC3339 or YYYY-MM-DD
	SlotID        string `json:"slotId,omitempty"`
}

type AdCampaignAdminActionRequest struct {
	Action        string `json:"action"` // "pause" | "resume" | "extend" | "reschedule" | "mark_under_delivered" | "complete"
	Reason        string `json:"reason,omitempty"`
	ScheduleStart string `json:"scheduleStart,omitempty"`
	ScheduleEnd   string `json:"scheduleEnd,omitempty"`
}

type AdServedCampaign struct {
	CampaignID      string `json:"campaignId"`
	CampaignName    string `json:"campaignName"`
	SlotID          string `json:"slotId"`
	PlacementKey    string `json:"placementKey"`
	Width           int    `json:"width"`
	Height          int    `json:"height"`
	ImageURL        string `json:"imageUrl"`
	TargetURL       string `json:"targetUrl"`
	ImpressionToken string `json:"impressionToken"`
}
