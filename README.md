# ADT Blog — Platform Publikasi, Media & Monetisasi Konten

Platform portal berita, riset teknologi, video pendek (*Reels*), manajemen iklan sponsor, serta sistem langganan/paywall berbasis **Go (net/http)** dan **React + TypeScript + Vite**, siap deploy serverless di **Vercel**.

---

## Struktur Direktori

```text
blog/
├── api/                         # Entrypoint serverless Vercel (Go handler)
│   └── index.go
├── backend/                     # Layanan backend Go
│   ├── cmd/server/              # Entrypoint server lokal (HTTP)
│   ├── data/                    # Runtime data lokal (di-ignore Git)
│   ├── internal/
│   │   ├── app/                 # Routing API, middleware keamanan, CORS, & cache header
│   │   ├── auth/                # Autentikasi JWT & cookie session
│   │   ├── handler/             # HTTP handler (artikel, CMS, SEO/GSC, iklan, reels, DagangBot)
│   │   ├── model/               # Definisi struct & domain model
│   │   ├── service/             # Integrasi eksternal (Midtrans, Google Search Console, Email)
│   │   └── store/               # Persistensi data (PostgreSQL & JSON file store)
│   └── pkg/server/              # Konstruktor HTTP handler terpadu
├── docs/                        # Dokumentasi teknis & roadmap produk
│   ├── DOKUMENTASI_FLOW_DAN_LOGIC.md
│   └── ROADMAP_FITUR_DAN_PLANNING.md
├── frontend/                    # Aplikasi web React + TypeScript + Tailwind CSS
│   ├── public/                  # Aset statis & skrip boot awal (cms-boot.js)
│   └── src/
│       ├── assets/              # Aset lokal frontend
│       ├── components/          # Komponen UI terkelompok per fitur
│       │   ├── admin/           # Panel admin, CMS, GSC, DagangBot, analitik & revenue
│       │   ├── ads/             # Slot iklan, kampanye sponsor, laporan & pengajuan iklan
│       │   ├── articles/        # Editor artikel (Tiptap), detail, komentar, SEO & seri
│       │   ├── auth/            # Login, registrasi, Google Sign-In & pengaturan password
│       │   ├── landing/         # Hero slider, showcase kategori, berita terbaru & reels shelf
│       │   ├── layout/          # Navbar, footer, notifikasi, halaman info & peta situs
│       │   ├── monetization/    # Kuota baca gratis, paywall seri/metered & upgrade premium
│       │   ├── profile/         # Profil penulis/pembaca, avatar & badge terverifikasi
│       │   ├── reels/           # Pemutar & feed video pendek (Reels)
│       │   └── ui/              # Komponen UI umum (modal konfirmasi, select, picker)
│       ├── context/             # React Context (konfigurasi SiteCMS)
│       ├── data/                # Data statis halaman informasi
│       ├── hooks/               # Custom React hooks (useReadingQuota)
│       └── utils/               # Utilitas (bootstrap prefetch, optimasi gambar, SEO, Midtrans)
├── go.mod / go.sum              # Modul Go root untuk Vercel Serverless
├── vercel.json                  # Konfigurasi build, header keamanan, & rewrite Vercel
└── README.md                    # Ringkasan arsitektur & struktur proyek
```

---

## Ringkasan Fitur Utama

- **Publikasi & Editorial**: Editor artikel kaya fitur (Tiptap), kategori, seri multi-part, artikel terjadwal, serta integrasi **DagangBot AI** untuk automasi konten.
- **SEO & Google Search Console**: Dynamic XML Sitemap Index (`/sitemap.xml`, `/sitemap-all.xml`), `robots.txt`, JSON-LD terstruktur, panel audit SEO per artikel, dan integrasi API Google Search Console.
- **Reels & Komunitas**: Feed video pendek vertikal, komentar, like, follow penulis, dan profil publik.
- **Monetisasi & Iklan**: Metered paywall, seri berbayar, langganan premium (Midtrans), bagi hasil penulis, serta sistem manajemen slot iklan & kampanye sponsor mandiri.
- **Performa & Keamanan**: Endpoint terpadu `/api/bootstrap` dengan Vercel Edge CDN cache, preload Hero LCP via `cms-boot.js`, lazy-loading chunk editor, serta CSP & header keamanan ketat.

---

## Menjalankan & Memverifikasi Proyek

### Frontend
```bash
cd frontend
npm install
npm run dev        # Development server
npx oxlint src     # Linter
npm run build      # Type-check (tsc -b) + production build
```

### Backend
```bash
cd backend
go test -count=1 ./...   # Menjalankan seluruh unit & integration test
go run ./cmd/server      # Menjalankan server API lokal
```
