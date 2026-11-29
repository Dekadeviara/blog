package server

import (
	"net/http"

	"blog-backend/internal/app"
)

// NewHandler exposes the application HTTP handler for external entrypoints such as Vercel.
func NewHandler(serveSPA bool) http.Handler {
	return app.NewHandler(serveSPA)
}
