package store

import (
	"strings"
	"testing"
)

func TestCategorySampleArticlesSeedCountsAndIntegrity(t *testing.T) {
	items := categorySampleArticlesSeed()
	expectedAdds := map[string]int{
		"Design":              2,
		"Product":             3,
		"Development":         4,
		"Innovation":          4,
		"Technology & Growth": 4,
	}

	seenIDs := make(map[string]bool)
	seenSlugs := make(map[string]bool)
	counts := make(map[string]int)

	for _, art := range items {
		if art.ID == "" || seenIDs[art.ID] {
			t.Fatalf("duplicate or empty ID: %q", art.ID)
		}
		seenIDs[art.ID] = true

		if art.Slug == "" || seenSlugs[art.Slug] {
			t.Fatalf("duplicate or empty slug: %q", art.Slug)
		}
		seenSlugs[art.Slug] = true

		if strings.TrimSpace(art.Title) == "" || strings.TrimSpace(art.Summary) == "" || strings.TrimSpace(art.Content) == "" {
			t.Fatalf("missing required text fields on %q", art.Slug)
		}
		if !strings.HasPrefix(art.CoverImage, "https://images.unsplash.com/") {
			t.Fatalf("unexpected cover image on %q: %q", art.Slug, art.CoverImage)
		}
		if art.Status != "published" || art.PublishedAt.IsZero() {
			t.Fatalf("expected published article with timestamp on %q, got status=%q time=%v", art.Slug, art.Status, art.PublishedAt)
		}
		counts[art.Category]++
	}

	for cat, want := range expectedAdds {
		if counts[cat] != want {
			t.Fatalf("category %q expected %d seeded additions, got %d", cat, want, counts[cat])
		}
	}
}
