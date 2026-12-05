# Roadmap & Planning Pengembangan Fitur (Prioritas Bertahap)

Dokumen ini menyusun seluruh permintaan fitur baru, perbaikan bug, dan integrasi dari hasil diskusi bersama atasan (Pak Asep), diurutkan dari **yang paling cepat/simpel → menengah → kompleks → redesign UI terakhir**.

> **Prinsip Eksekusi:**
> 1. **Logic & Backend dikerjakan bertahap per fase** supaya kode tetap stabil (aman juga dipakai untuk referensi **Tugas Akhir / TA**).
> 2. **Redesign UI/Template dari Bos ditaruh paling akhir**, setelah seluruh alur dan fitur bisnis berjalan solid.

---

## Fase 1 — Quick Wins & Perbaikan Bug (Paling Simpel, Dampak Instan) — SELESAI
*Estimasi cepat karena menyentuh komponen yang sudah ada tanpa banyak perubahan database.*

1. **[x] Perbaikan Bug Paywall / Kuota Baca di "Related Blogs"**
   - Memastikan klik artikel dari sidebar *Related Blogs* melewati pengecekan kuota baca tamu (`X-Read-Slugs` / `isQuotaExceededForSlug`) dengan ketat, sehingga batas baca (misal 3x sebelum diminta login) tidak bisa ditembus lewat *Related Blogs*.
2. **[x] Iklan Wajib Open New Tab**
   - Memastikan seluruh klik tautan iklan (banner, popup, in-article, sidebar, floating) terbuka di tab baru (`target="_blank" rel="noopener noreferrer"`).
3. **[x] Update Tombol Share Artikel**
   - Menyesuaikan tombol share di halaman detail artikel menjadi lengkap: **X (Twitter), WhatsApp, Threads, Email, dan Facebook** (+ Salin Link).
4. **[x] Struktur URL Artikel (`%postname%` / Clean Slug)**
   - Mengubah navigasi & link internal artikel dari `/article/judul-artikel` menjadi langsung **`/judul-artikel/`** (seperti `https://aplikasidagang.com/sample-post/`), tetap mendukung `/article/:slug` sebagai fallback agar link lama tidak rusak.
5. **[x] Alasan Penolakan Artikel Wajib/Tampil**
   - Admin/Editor saat menolak artikel wajib mengisi catatan alasan penolakan (tersedia pilihan cepat + input custom), dan Penulis melihat alasan tersebut di dashboard artikelnya.
6. **[x] Filter Tanggal & Urutan Lengkap di Admin Artikel**
   - Menambahkan filter periode di manajemen artikel Admin: **Hari Ini, 7 Hari Terakhir, Bulan Ini, Bulan Kemarin, 3 Bulan Terakhir, Semua Waktu**, filter akses (**Gratis/Berbayar**), serta urutkan **Terbaru, Terlama, Views/Likes Terbanyak, Judul A–Z**.

---

## Fase 2 — Aturan Bisnis Keuangan & Penyederhanaan Iklan — SELESAI
*Menyesuaikan aturan penarikan saldo kreator & menyederhanakan flow pengajuan iklan bagi user/sponsor.*

7. **[x] Aturan Withdraw Kreator (Potongan Rp 2.500 & Pencairan Tgl 1–5)**
   - Menambahkan konfigurasi & perhitungan **biaya admin penarikan Rp 2.500** per transaksi withdraw yang **langsung memotong dana diterima** (misal ajukan Rp 100.000 → ditransfer Rp 97.500).
   - Penulis boleh **mengajukan withdraw kapan saja**, namun jadwal **pencairan/transfer ke rekening** diproses setiap **tanggal 1 s/d 5 tiap bulan** (informasi jadwal & rincian bersih tampil jelas di dashboard penulis & admin).
8. **[x] Penyederhanaan Pilihan Area Iklan**
   - User/Sponsor tidak lagi memilih slot teknis yang membingungkan, melainkan memilih **Area/Zona Tayang** dengan harga berbeda per area/halaman: **Di Halaman Artikel (`article_all`)**, **Di Halaman Beranda (`landing_all`)**, **Popup / Mengambang (`popup_all`)**, atau **Semua Area (`all`)**, lalu sistem yang mendistribusikan slotnya secara otomatis.
   - *(Catatan "Iklan Lead" dari Pak Asep tetap ditunda ke bagian Parkir / Akhir sampai detail konsepnya dikonfirmasi ulang.)*

---

## Fase 3 — Fitur Sosial, Interaksi & Notifikasi (Berjalan Bertahap)
*Mengubah pengalaman baca satu arah menjadi interaktif (langkah awal menuju ekosistem mini sosial media).*

9. **[x] Komentar + Balas 1 Tingkat & Like Wajib Login di Halaman Artikel**
   - Menambahkan sistem komentar artikel (tulis komentar, balas komentar 1 tingkat, hapus komentar milik sendiri/admin) berdampingan dengan fitur **Like** yang sudah ada — **wajib login** untuk Like dan Komen agar bebas spam.
10. **[x] Halaman Profil User & Profil Publik Pembuat + Daftar Artikelnya** *(Selesai)*
    - Setiap user memiliki halaman profil yang rapi (biodata, avatar, domisili/kota, tautan website, statistik, dan tombol Follow).
    - Mengklik nama atau foto penulis (di kartu artikel maupun halaman detail) akan membuka **Halaman Profil Publik** (`/u/:identifier`) yang menampilkan bio, statistik, tombol Follow, dan **khusus artikel yang dibuat oleh akun tersebut saja**.
11. **[x] Sistem Saling Follow Antar Akun** *(Selesai)*
    - Fitur **Follow / Unfollow** antar pengguna (Reader ke Author, maupun Author ke Author — wajib login), lengkap dengan jumlah *Followers* & *Following*, daftar pengikut/mengikuti, dan notifikasi lonceng saat ada pengikut baru.
12. **[x] Ikon Lonceng Notifikasi (Bell Notification) untuk Semua Role**
    - **Semua Role (Super Admin, Admin, Editor, Author/Penulis, Pembaca, Sponsor)** memiliki ikon lonceng di Navbar publik maupun di Admin Dashboard & User/Author Dashboard.
    - Notifikasi realtime mencakup: artikel menunggu review, artikel disetujui/ditolak (+ alasan), komentar & balasan komentar, like artikel, pengajuan/pencairan withdraw, order/status iklan sponsor, dan aktivasi membership.
13. **[x] Banner Mini Awal Beranda (Pintasan Layar Utama PWA & Bookmark)**
    - Kartu/banner halus di pojok bawah saat pertama kali membuka beranda (`manifest.webmanifest` + 1-klik *Add to Home Screen* di Android/Chrome, panduan Share iOS di Safari, & hint `Ctrl+D`/`⌘+D` di desktop) dengan fitur tunda/tutup agar tidak mengganggu tampilan iklan.

---

## Fase 4 — Smart Targeting, Otomasi & Integrasi Dagang Bot
*Fitur cerdas berbasis perilaku pembaca & integrasi eksternal.*

14. **[x] Deteksi Minat Kategori Pembaca & Targeting Iklan Otomatis** *(Selesai)*
    - Sistem mencatat kategori artikel yang paling sering dibaca/dibuka oleh pengunjung atau user (tersimpan lokal + database per user/visitor).
    - Tersedia **Mode D: Smart Interest** di Engine Mode Rotasi Iklan (`/super-admin/iklan/midtrans`) yang memprioritaskan iklan sesuai minat kategori pembaca (dan tetap *fallback* ke semua iklan aktif saat jumlah iklan masih sedikit), serta memprioritaskan rekomendasi artikel terkait.
15. **[x] API Artikel Otomatis & Manajemen Token "Dagang Bot"** *(Selesai)*
    - Endpoint API khusus eksternal (berautentikasi API Token) agar **Dagang Bot** bisa mengirim/membuat artikel otomatis (*draft* atau langsung *published*).
    - Halaman/panel khusus di Admin Dashboard untuk **Generate, Lihat (Show/Hide), Copy, dan Revoke Token Dagang Bot** beserta log request ringkas.

---

## Fase 5 — Ekspansi Jangka Panjang & Redesign Template
*Pengembangan lanjutan setelah fondasi utama berjalan stabil.*

16. **[x] Fitur Reels / Konten Pendek (Mini Sosmed)** *(Selesai)*
    - Tab/feed video pendek / konten cepat ala *Reels* yang terhubung dengan profil kreator, sistem follow, like, dan komentar.
17. **[ ] Pembaruan Tampilan Landing Page** *(Diubah dari Redesign Total)*
    - Tampilan dasar & dashboard sudah clean dan rapi (tidak perlu ganti template total). Fokus dipersempit ke **pembaruan halaman beranda / landing page** agar lebih segar, rapi, dan tidak terasa *AI slop*.
18. **[x] Lencana Centang Biru / Penulis Terpercaya + Tooltip Syarat** *(Tahap 1 Selesai — Manual Admin)*
    - Menambahkan badge **Centang Biru (Penulis Terpercaya / Verified)** di belakang nama penulis (kartu artikel, halaman detail artikel, profil publik, & daftar pengguna di Admin) ala IG/TikTok, lengkap dengan tooltip saat *hover* / *focus*.
    - Pengaturan pemberian/pencabutan centang biru berada di dalam modal **Edit Akun** pada panel Manajemen Akun.
    - *Catatan Lanjutan (Nanti):* Aturan otomatis tanpa AI — profil lengkap + rutin menerbitkan artikel selama **3 bulan berturut-turut** + **bebas pelanggaran**. Jika penulis melakukan pelanggaran (sebelum atau sesudah mendapat centang biru), lencana dicabut/direset dan penulis harus mengulang **3 bulan bersih** lagi untuk mendapatkannya kembali.
19. **[x] Video Produk di Bawah Teks Artikel (YouTube / Lainnya)** *(Selesai)*
    - Kolom input URL **Video Produk** di editor artikel (mendukung YouTube, Vimeo, atau tautan embed/video lainnya).
    - Pemutar/embed video tampil responsif di **bagian bawah teks isi artikel**.

---

## Parkir / Pending Klarifikasi Ulang (Dibahas Nanti di Akhir)
- **[ ] Iklan Lead (Pak Asep)**: Menunggu konfirmasi ulang dengan Pak Asep apakah maksudnya form pengumpulan prospek (*lead generation form*), banner *Leaderboard* di atas, atau format iklan lain.
- **[ ] Lokasi User saat Login / Akun (Permintaan Bos)**: Menunggu konfirmasi tujuan & bentuk dari Bos antara: (1) catat kota/wilayah otomatis dari IP/header Vercel saat login untuk keamanan & analitik, (2) pilihan domisili (Provinsi/Kota) saat daftar/lengkapi profil (terhubung dengan poin 10 & targeting iklan daerah), atau (3) izin lokasi browser.

