package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"blog-backend/internal/app"
)

func main() {
	app.LoadEnv(".env", filepath.Join("backend", ".env"))

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	handlerChain := app.NewHandler(true)

	server := &http.Server{
		Addr:         ":" + port,
		Handler:      handlerChain,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
	}

	log.Printf("=================================================================")
	log.Printf("🚀 Server Blog Korporat (React + Go + PostgreSQL) aktif di: http://localhost:%s", port)
	log.Printf("=================================================================")

	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("Server error: %v", err)
	}
}
