module blog-vercel

go 1.22

require (
	blog-backend v0.0.0
	github.com/lib/pq v1.12.3
)

replace blog-backend => ./backend
