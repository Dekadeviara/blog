# Dokumentasi Flow & Logic Sistem — Platform Blog & Publikasi

Dokumen ini merangkum alur bisnis (*business flow*) dan logika teknis (*system logic*) seluruh fitur yang ada pada platform blog ini, disusun untuk kebutuhan presentasi manajemen dan referensi tim teknis.

---

## 1. Ringkasan Arsitektur & Tech Stack

| Komponen | Teknologi | Fungsi Utama |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript + Vite + Tailwind CSS | UI publik, Reader/Author Dashboard, Admin Dashboard, Live CMS Preview |
| **Backend** | Go (`net/http` REST API) | Logika bisnis, autentikasi, RBAC, webhook pembayaran, serving iklan & media |
| **Database** | PostgreSQL (Neon) | Menyimpan user, artikel, series, order membership, iklan, revenue share, CMS |
| **Payment Gateway** | Midtrans Snap (Sandbox / Production) | Pembayaran Membership Premium & Paket Iklan Sponsor |
| **Autentikasi** | JWT Bearer Token + Google OAuth 2.0 | Login email/password & login 1-klik Google |
| **Email / Notifikasi** | SMTP (`net/smtp`) | OTP Reset Password & notifikasi artikel baru ke subscriber newsletter |
| **Hosting** | Vercel (Frontend + Rewrite `/api/*`) & Backend Go | Deployment otomatis dari branch `main` |

---

## 2. Sistem Role & Hak Akses (RBAC Dinamis)

Platform menggunakan **Role-Based Access Control (RBAC)** yang izinnya bisa diatur ulang oleh Super Admin dari dashboard (`/api/admin/rbac`).

### Daftar Role
1. **`super_admin`**: Akses penuh ke seluruh sistem (tidak dapat dibatasi), termasuk kelola RBAC, konfigurasi Midtrans, Google OAuth, dan CMS.
2. **`admin`**: Mengelola artikel, user, iklan, revenue share, dan pengaturan sesuai permission yang aktif.
3. **`editor`**: Mereview, menyetujui/menolak, mengedit, dan mempublikasikan artikel penulis.
4. **`author`**: Menulis artikel & series, mengelola artikel milik sendiri, dan mendapatkan bagi hasil (*revenue share*) dari pembaca Member Premium.
5. **`user` (Reader / Member)**: Membaca artikel, memberi *like*, upgrade ke Member Premium, serta bisa mengajukan diri menjadi Author (`POST /api/auth/become-author`).
6. **`sponsor`**: Mengajukan kampanye iklan mandiri, membayar lewat Midtrans, dan memantau performa iklan.

### Permission Keys Utama
- `articles:create`, `articles:publish`, `articles:review`, `articles:manage`
- `categories:manage`, `users:manage`, `ads:manage`, `subscribers:manage`, `settings:manage`, `cms:manage`

---

## 3. Autentikasi & Akun Pengguna

```mermaid
flowchart TD
    A["Pengunjung"] --> B{"Pilih Metode Masuk"}
    B -->|"Email & Password"| C["POST /api/auth/login"]
    B -->|"Daftar Baru"| D["POST /api/auth/register"]
    B -->|"Google Sign-In"| E["POST /api/auth/google"]
    C --> F["Verifikasi Hash Password + Terbitkan JWT"]
    D --> F
    E --> G["Verifikasi Google ID Token -> Auto Create/Link User -> Terbitkan JWT"]
    F --> H["Simpan Token & Redirect Sesuai Role"]
    G --> H
```

### Logic Detail
- **Login & Register** (`/api/auth/login`, `/api/auth/register`): Password di-hash menggunakan `bcrypt`. Jika berhasil, server mengembalikan JWT token dan profil user.
- **Google OAuth** (`/api/auth/google`): Client ID Google dikonfigurasi dari Admin Settings. Backend memverifikasi ID Token Google, mencocokkan email, lalu otomatis membuat akun baru (`role: user`) jika belum ada atau langsung login jika sudah terdaftar.
- **Lupa Password (OTP)**:
  1. `POST /api/auth/forgot-password` → menghasilkan OTP dan mengirimkannya via SMTP ke email user.
  2. `POST /api/auth/verify-reset-otp` → memvalidasi kode OTP.
  3. `POST /api/auth/reset-password` → memperbarui password user.
- **Menjadi Penulis**: User biasa dapat langsung mengaktifkan mode penulis via `POST /api/auth/become-author` (otomatis berubah role ke `author`).

---

## 4. Manajemen Artikel, Series & Moderasi

### Status Artikel
- **`draft`**: Disimpan penulis, belum dikirim untuk review.
- **`pending`**: Menunggu review dari Editor/Admin.
- **`published`**: Tayang di halaman publik & terhitung di statistik.
- **`rejected`**: Ditolak dengan catatan/alasan dari reviewer agar bisa diperbaiki penulis.

### Alur Penulisan & Moderasi
1. Penulis membuat artikel via `ArticleEditor` (`POST /api/articles`).
   - User dengan permission `articles:publish` (Admin/Editor) bisa langsung mempublikasikan artikel.
   - Author standar mengirim artikel menjadi `pending` (atau `draft`).
2. Editor/Admin meninjau di **Admin Dashboard → Manajemen Artikel** (`PUT /api/admin/articles/{id}/review`) untuk **Approve (Publish)** atau **Reject** beserta catatan.
3. Ketika artikel baru berstatus `published`, sistem dapat memicu pengiriman email notifikasi ke subscriber newsletter aktif.

### Artikel Series (Multi-Part / Chapter)
- Artikel dapat dikelompokkan dalam satu **Series** (`seriesSlug`, `seriesTitle`, `seriesOrder`).
- Di halaman detail artikel, `SeriesNavigation` otomatis menampilkan daftar Part berurutan, menandai Part yang sedang dibaca, dan tombol *Next/Previous Part*.
- **Pengaturan Kunci Gratis vs Berbayar**:
  - Di **Admin Dashboard → Manajemen Series**, Admin dapat mengatur batas gratis per series secara massal (`POST /api/admin/series/bulk-lock`), misalnya **Gratis s/d Part 2**, maka Part 1–2 otomatis gratis (`isPaid: false`) dan Part 3 ke atas otomatis berbayar (`isPaid: true`).
  - Admin juga dapat menghapus series atau part langsung dari daftar series.

### Hero Banner Slider
- Admin dapat mengatur artikel mana saja yang tampil di **Hero Slider Beranda** dan pengaturan tampilan slider melalui `GET/PUT /api/admin/hero-settings`.

---

## 5. Sistem Paywall Ganda & Kuota Baca

Sistem memisahkan dua jenis pembatasan akses agar tetap ramah pengunjung namun mendorong konversi registrasi & langganan berbayar:

```mermaid
flowchart TD
    A["Pengunjung Buka Artikel"] --> B{"Apakah Artikel Berbayar?"}
    B -->|"Ya (isPaid = true)"| C{"User Login & Member Premium Aktif?"}
    C -->|"Ya / Admin"| D["Konten Terbuka Penuh"]
    C -->|"Tidak"| E["Tampilkan PaidSeriesPaywall -> Ajak Upgrade Premium"]
    B -->|"Tidak (Gratis)"| F{"User Sudah Login?"}
    F -->|"Ya"| D
    F -->|"Belum (Guest)"| G{"Paywall Kuota Aktif & Sisa Kuota > 0?"}
    G -->|"Ya"| H["Catat Slug di localStorage & Buka Artikel"]
    G -->|"Habis"| I["Tampilkan MeteredPaywallModal -> Ajak Login / Daftar Gratis"]
```

### Logic Detail
1. **Metered Paywall (Untuk Pengunjung Belum Login / Guest)**:
   - Diatur oleh Admin (`GET/PUT /api/admin/settings/paywall`: `enabled` dan `freeLimit`, default `10` artikel).
   - Riwayat slug artikel yang dibaca guest disimpan di `localStorage` (`read_articles_history`).
   - Jika kuota gratis habis, muncul `MeteredPaywallModal` yang meminta pengunjung **Login / Daftar Gratis** untuk membuka akses tanpa batas ke artikel gratis.
2. **Paid Article / Paid Series Paywall**:
   - Berlaku untuk artikel atau chapter series yang ditandai `isPaid = true`.
   - Hanya terbuka penuh untuk **Admin** atau user dengan `subscriptionTier === "premium"` yang masa berlakunya (`subscriptionExpiresAt`) belum kedaluwarsa.
   - Pengunjung lain akan melihat preview awal + `PaidSeriesPaywall` dengan tombol upgrade ke Member Premium.

---

## 6. Membership Premium & Pembayaran Midtrans

### Alur Checkout & Aktivasi
1. Admin mengatur paket membership di **Admin Dashboard** (`GET/PUT /api/admin/membership/plans`), misalnya paket Bulanan / Tahunan beserta harga, durasi hari, dan status aktif.
2. User memilih paket di `UpgradePremiumModal` → memanggil `POST /api/membership/checkout`.
3. Backend membuat order baru berawalan **`MEM-...`** di database dan meminta **Snap Token / Redirect URL** ke Midtrans.
4. User membayar melalui popup **Midtrans Snap** (QRIS, VA Bank, E-Wallet, Kartu, dll).
5. **Sinkronisasi Status Otomatis**:
   - **Webhook**: Midtrans mengirim notifikasi ke `POST /api/payment/midtrans-webhook`.
   - **Active Sync**: Frontend juga memanggil `POST /api/payment/sync-status` setelah popup selesai, atau Admin menekan sync di dashboard (`POST /api/admin/payments/sync`).
   - Jika status transaksi `settlement` / `capture`, order berubah menjadi `paid` dan backend otomatis mengaktifkan `subscriptionTier = "premium"` serta menambah `subscriptionExpiresAt` sesuai `durationDays` paket.
6. **Konfirmasi Manual Admin**: Tersedia juga tombol konfirmasi manual di daftar order (`PUT /api/admin/membership/orders/{id}/confirm`) untuk kondisi khusus.

---

## 7. Sistem Bagi Hasil Kreator (Creator Revenue Share)

Platform menerapkan model bagi hasil berbasis **Pool Bulanan** dari omzet Membership Premium (mirip model *Medium Partner Program*).

```mermaid
flowchart LR
    A["Member Premium Baca Artikel Berbayar"] --> B["POST /api/articles/{slug}/valid-view"]
    B --> C{"Lolos Validasi?"}
    C -->|"Aktif Premium & Bukan Penulis Sendiri & Maks 1x/User/Artikel/Hari"| D["Catat 1 Valid View ke Penulis"]
    C -->|"Tidak"| E["Abaikan"]
    D --> F["Akhir Bulan: Pool = % Share x Omzet Membership"]
    F --> G["Admin Klik Finalize Bulan"]
    G --> H["Saldo Masuk ke Dompet Penulis"]
    H --> I["Penulis Request Withdraw -> Admin Proses Payout"]
```

### Logic Detail
1. **Pencatatan Valid View (`POST /api/articles/{slug}/valid-view`)**:
   - Hanya tercatat jika pembaca berstatus **Member Premium aktif** (atau Admin).
   - **Anti-kecurangan**: Penulis tidak dihitung jika membaca artikelnya sendiri, dan maksimal tercatat **1 valid view per user per artikel per hari**.
2. **Perhitungan Pool & Estimasi**:
   - Admin mengatur persentase pembagian (`creatorSharePercent`), minimal penarikan (`minWithdrawAmount`), dan aktivasi (`enabled`) via `PUT /api/admin/revenue-share/settings`.
   - Rumus nilai per view bulan berjalan = `Total Pool Kreator ÷ Total Valid View Seluruh Artikel Berbayar`.
3. **Finalisasi & Penarikan Dana (Withdraw)**:
   - Admin melakukan finalisasi settlement bulanan via `POST /api/admin/revenue-share/finalize`.
   - Penulis memantau estimasi, saldo tersedia (*available balance*), dan riwayat di **Creator Revenue Card** (`GET /api/my/revenue-share`).
   - Jika saldo mencukupi batas minimum, penulis mengajukan pencairan (`POST /api/my/revenue-share/withdraw`), lalu Admin memproses/menandai selesai via `PUT /api/admin/revenue-share/payouts/{id}`.

---

## 8. Sistem Iklan & Sponsor

Terdapat dua jalur pembuatan iklan: **Internal/Manual oleh Admin** dan **Pengajuan Mandiri oleh Sponsor (Self-Service)** dengan pembayaran Midtrans.

### Paket & Placement
- **Paket Default Sponsor** (dapat dikustomisasi Admin via `PUT /api/admin/ads/packages`):
  - **Starter (Silver)**: Rp 1.500.000 — 5.000 impresi, bobot rotasi `1`.
  - **Pro (Gold)**: Rp 3.500.000 — 15.000 impresi, bobot rotasi `3`.
  - **Enterprise (Platinum)**: Rp 7.000.000 — 30.000 impresi, bobot rotasi `5`.
- **Slot Penempatan (*Placement*)**: Mendukung 12+ posisi spesifik, antara lain:
  - Beranda: `landing_popup`, `landing_top_leaderboard`, `landing_below_hero`, `landing_between_grid`
  - Halaman Artikel: `article_top`, `article_middle`, `article_bottom`, `article_sidebar_top`, `article_sidebar_middle`, `article_sidebar_bottom`
  - Mengambang / Global: `bottom_sticky`, `desktop_floating_corner`, serta opsi `all` / `both`.

### Alur Pengajuan Sponsor & Serving Iklan
1. Pengiklan mengisi form di `ApplyAdModal` (upload banner, judul, target URL, pilih paket & placement) → `POST /api/ads/apply`.
2. Backend membuat data iklan berstatus `pending_payment` dengan Order ID **`SPN-...`** serta menerbitkan `reportToken` unik.
3. Pengiklan membayar via Midtrans Snap. Setelah `settlement`/`capture`, status otomatis menjadi aktif (atau melewati persetujuan Admin sesuai aturan status).
4. **Serving & Tracking**:
   - Frontend mengambil iklan sesuai slot melalui `GET /api/ads/serve` menggunakan **Weighted Selection** (paket dengan bobot lebih besar tampil lebih sering).
   - Impresi & klik dicatat real-time ke backend (`POST /api/ads/{id}/impression` & `POST /api/ads/{id}/click`).
   - Jika jumlah impresi mencapai `maxImpressions` atau melewati tanggal berakhir, iklan otomatis berhenti tayang.
5. **Laporan & Pemulihan Token**:
   - Pengiklan dapat memantau statistik impresi, klik, dan CTR melalui link publik `/api/ads/report/{token}` (`AdReportModal`).
   - Jika link laporan hilang, pengiklan bisa memulihkannya dengan email lewat `POST /api/ads/recover`.

---

## 9. Newsletter & Email Notifikasi

- **Berlangganan**: Pengunjung memasukkan email pada form `LeadNewsletter` → `POST /api/subscribers`.
- **Berhenti Berlangganan**: Setiap email notifikasi menyertakan link `/api/subscribers/unsubscribe?email=...&token=...` agar subscriber bisa berhenti 1-klik.
- **Broadcast Artikel Baru**: Saat artikel baru berstatus `published`, sistem mengirim ringkasan & tautan artikel ke daftar subscriber aktif via SMTP.
- **Manajemen Admin**: Admin dapat melihat dan menghapus daftar subscriber di dashboard (`GET /api/admin/subscribers`, `DELETE /api/admin/subscribers/{id}`).

---

## 10. CMS & Tampilan Website Dinamis

Seluruh teks, logo, navigasi, dan halaman informasi website dapat diubah secara visual tanpa menyentuh kode melalui **Admin Dashboard → CMS & Tampilan Website** (`AdminCMSPanel`).

### 6 Bagian yang Dapat Dikonfigurasi
1. **Brand & Favicon**:
   - Nama website, tagline, judul sidebar, suffix judul tab browser, teks copyright, URL/upload Logo Utama & Favicon.
   - **Gaya Tampilan Logo (`logoMode`)**:
     - `Ikon + Teks` (`icon_text`): Logo tampil fleksibel (`h-8 w-auto`) di samping teks nama website.
     - `Logo Lebar (Tanpa Teks)` (`wide`): Logo memanjang (`max-w-[165px–180px]`) tampil penuh tanpa teks nama brand yang dobel. Saat Navbar atau Sidebar di-collapse ke ukuran mini, otomatis memakai **Favicon** sebagai ikon.
2. **Navbar**: Seluruh label menu navigasi (`Beranda`, `Kategori`, `Terpopuler`, `Perusahaan`, `Dashboard`, `Tulis Artikel`, `Masuk`, `Daftar`).
3. **Beranda**: Label filter (`View all`), teks kondisi kosong, serta judul & subjudul section Newsletter.
4. **Auth (Login & Register)**: Judul, subjudul, dan gambar latar modal/halaman login & register.
5. **Footer**: Deskripsi brand, daftar kolom link footer, dan tautan media sosial.
6. **Halaman Info**: Konten halaman statis perusahaan/legal (Tentang Kami, Karier, Kebijakan Privasi, Syarat & Ketentuan, dll).

### Logic Live Preview & Anti-Flash Cache
- **Live Preview 1:1**: Panel CMS menyediakan preview real-time tampilan **Desktop**, **Mobile**, dan **Sidebar** (via query `?cmsPreview=1` + sinkronisasi state) sebelum menekan tombol **Simpan**.
- **Anti-Flash Cache (`adt_site_cms_v1`)**: Konfigurasi CMS terakhir disimpan di `localStorage` dan langsung dibaca oleh inline script di `index.html` serta state awal `App.tsx` sebelum API `/api/cms` selesai dimuat, sehingga logo & judul tab tidak pernah berkedip kembali ke logo lama saat halaman di-refresh.

---

## 11. Upload Media & Aset

- Seluruh upload gambar (cover artikel, gambar di dalam editor, avatar profil, banner iklan, logo & favicon CMS) dikirim ke endpoint `POST /api/uploads/image`.
- Backend memvalidasi file gambar dan mengembalikan URL gambar yang siap disimpan di database maupun ditampilkan langsung di frontend (`/api/uploads/{filename}` atau URL storage yang terkonfigurasi).

---

## 12. Ringkasan Endpoint API Utama

| Kategori | Endpoint Utama | Keterangan |
| :--- | :--- | :--- |
| **Publik & Artikel** | `GET /api/articles`, `GET /api/articles/{slug}`, `POST /api/articles/{slug}/like` | Daftar, detail, & like artikel |
| **Autentikasi** | `POST /api/auth/login`, `/register`, `/google`, `/forgot-password`, `GET /api/auth/me` | Login, daftar, Google OAuth, OTP, profil |
| **Author** | `POST /api/articles`, `GET /api/my/articles`, `PUT/DELETE /api/my/articles/{id}` | Tulis & kelola artikel sendiri |
| **Series** | `GET /api/admin/series`, `POST /api/admin/series/bulk-lock` | Kelola series & batas chapter gratis |
| **Paywall & Membership** | `GET /api/settings/paywall`, `GET /api/membership/plans`, `POST /api/membership/checkout` | Kuota baca & checkout Midtrans |
| **Payment Webhook** | `POST /api/payment/midtrans-webhook`, `POST /api/payment/sync-status` | Aktivasi otomatis Membership & Sponsor |
| **Revenue Share** | `POST /api/articles/{slug}/valid-view`, `GET /api/my/revenue-share`, `POST /api/my/revenue-share/withdraw` | Tracking view berbayar & pencairan saldo |
| **Iklan & Sponsor** | `POST /api/ads/apply`, `GET /api/ads/serve`, `GET /api/ads/report/{token}` | Pengajuan, rotasi iklan, & laporan publik |
| **CMS** | `GET /api/cms`, `PUT /api/admin/cms`, `POST /api/admin/cms/reset` | Konfigurasi tampilan website dinamis |
| **Upload & Newsletter** | `POST /api/uploads/image`, `POST /api/subscribers`, `GET /api/subscribers/unsubscribe` | Upload gambar & kelola subscriber |
