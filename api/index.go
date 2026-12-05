package handler

import (
	"net/http"
	"sync"

	"blog-backend/pkg/server"
)

var (
	once       sync.Once
	apiHandler http.Handler
)

func initHandler() {
	apiHandler = server.NewHandler(false)
}

// Handler is the Vercel serverless entrypoint for /api/* requests (dagangbot-v18).
func Handler(w http.ResponseWriter, r *http.Request) {
	once.Do(initHandler)
	apiHandler.ServeHTTP(w, r)
}
