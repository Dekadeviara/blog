package store

import (
	"encoding/json"
	"os"
	"strings"

	"blog-backend/internal/model"
)

func DefaultSiteCMSConfig() model.SiteCMSConfig {
	return model.SiteCMSConfig{
		Brand: model.SiteCMSBrand{
			SiteName:         "ADT Blog",
			SiteTagline:      "Publikasi & Inovasi",
			LogoURL:          "/logo.png",
			LogoMode:         "wide",
			FaviconURL:       "/favicon.png",
			SidebarTitle:     "ADT Blog",
			TitleSuffix:      "— ADT Blog",
			CopyrightText:    "Copyright © 2026 ADT Blog. All rights reserved.",
			AccentColor:      "#EA580C",
			AccentHoverColor: "#C2410C",
		},
		Navbar: model.SiteCMSNavbar{
			HomeLabel:      "Beranda",
			CategoryLabel:  "Kategori",
			PopularLabel:   "Terpopuler",
			CompanyLabel:   "Perusahaan",
			DashboardLabel: "Dashboard",
			WriteLabel:     "Tulis Artikel",
			LoginLabel:     "Masuk",
			RegisterLabel:  "Daftar",
		},
		Landing: model.SiteCMSLanding{
			ViewAllLabel:          "View all",
			EmptyTitle:            "Belum ada artikel",
			EmptySubtitle:         "Coba kategori lain atau hapus kata pencarian.",
			EmptyResetLabel:       "Reset Filter",
			NewsletterTitle:       "Ikuti Newsletter Kami",
			NewsletterSubtitle:    "Dapatkan wawasan terbaru seputar teknologi, produk, riset, dan strategi pertumbuhan langsung ke inbox Anda.",
			NewsletterPlaceholder: "nama@email.com",
			NewsletterButton:      "Berlangganan",
		},
		Auth: model.SiteCMSAuth{
			ShowcaseImageURL:            "/login-showcase.jpg",
			LoginTitle:                  "Welcome Back",
			LoginSubtitle:               "Enter your email and password to access your account.",
			LoginEmailPlaceholder:       "Enter your email",
			LoginPasswordPlaceholder:    "Enter your password",
			RegisterTitle:               "Create an Account",
			RegisterSubtitle:            "Join ADT Blog to publish research and collaborate with peers.",
			RegisterNamePlaceholder:     "Enter your full name",
			RegisterEmailPlaceholder:    "Enter your email",
			RegisterPasswordPlaceholder: "Create a strong password",
			TermsNotice:                 "Syarat & Ketentuan berlaku bagi seluruh pengguna dan kontributor ADT Blog.",
			PrivacyNotice:               "Kebijakan Privasi ADT Blog melindungi kerahasiaan data pengguna.",
			FooterCopyright:             "Copyright © 2026 ADT Blog.",
		},
		Footer: model.SiteCMSFooter{
			Description:   "Kanal berita, riset, dan tulisan dari redaksi serta pembaca ADT Blog. Setiap tulisan kiriman pembaca diperiksa redaksi sebelum tayang.",
			CtaLabel:      "Kirim Tulisan",
			Col1Title:     "Kanal",
			Col2Title:     "Jelajahi",
			Col3Title:     "Perusahaan",
			Col4Title:     "Kebijakan",
			CopyrightText: "Hak cipta dilindungi undang-undang.",
			TwitterURL:    "https://twitter.com",
			GithubURL:     "https://github.com",
			LinkedinURL:   "https://linkedin.com",
		},
		InfoPages: defaultCMSInfoPages(),
	}
}

func defaultCMSInfoPages() map[string]model.CMSInfoPageData {
	return map[string]model.CMSInfoPageData{
		"tentang-kami": {
			Slug:          "tentang-kami",
			Title:         "Tentang Kami",
			Subtitle:      "Portal publikasi berita, riset teknologi, dan tulisan komunitas di ekosistem ADT Blog.",
			CategoryLabel: "Perusahaan",
			Sections: []model.CMSInfoPageSection{
				{
					Heading: "Misi Publikasi",
					Paragraphs: []string{
						"ADT Blog hadir sebagai media publikasi digital yang memadukan liputan redaksi dengan kontribusi pemikiran dari penulis, praktisi, dan pembaca.",
						"Fokus utama kami mencakup perkembangan teknologi rekayasa perangkat lunak, strategi pertumbuhan bisnis, desain produk digital, kepemimpinan tim, serta opini berbasis data.",
					},
				},
				{
					Heading: "Kolaborasi Penulis & Pembaca",
					Paragraphs: []string{
						"Pembaca yang sudah memiliki akun dapat mengirimkan artikel secara langsung melalui menu Tulis Artikel. Setiap naskah akan ditinjau oleh tim editor/admin terlebih dahulu sebelum ditayangkan agar akurasi dan kualitas bacaan tetap terjaga.",
					},
				},
			},
		},
		"redaksi": {
			Slug:          "redaksi",
			Title:         "Redaksi",
			Subtitle:      "Struktur pengelola editorial dan penanggung jawab konten publikasi ADT Blog.",
			CategoryLabel: "Perusahaan",
			Sections: []model.CMSInfoPageSection{
				{
					Heading: "Penanggung Jawab & Tim Editorial",
					Paragraphs: []string{
						"Seluruh konten berita, riset, serta moderasi kiriman pembaca berada di bawah pengawasan tim redaksi ADT Blog sesuai kaidah jurnalisme dan etika publikasi digital.",
					},
					Bullets: []string{
						"Pemimpin Redaksi & Penanggung Jawab: Dewan Redaksi ADT Blog",
						"Editor Teknologi & Produk: Tim Kurasi Engineering",
						"Moderator Kontribusi Pembaca: Tim Admin & Editor Publikasi",
					},
				},
				{
					Heading: "Standar Verifikasi",
					Paragraphs: []string{
						"Setiap naskah yang masuk melalui kanal Penulis maupun Pembaca wajib menyertakan informasi yang dapat dipertanggungjawabkan, tidak mengandung ujaran kebencian, disinformasi, atau pelanggaran hak cipta.",
					},
				},
			},
		},
		"kontak": {
			Slug:          "kontak",
			Title:         "Kotak Pos & Kontak",
			Subtitle:      "Saluran resmi pembaca untuk ralat berita, siaran pers, kritik, maupun pengajuan kerja sama.",
			CategoryLabel: "Perusahaan",
			Sections: []model.CMSInfoPageSection{
				{
					Heading: "Hubungi Tim Redaksi",
					Paragraphs: []string{
						"Pembaca, mitra institusi, maupun narasumber dapat menghubungi redaksi untuk pengajuan hak jawab, koreksi data artikel, atau pengiriman rilis resmi.",
					},
					Bullets: []string{
						"Email Redaksi: redaksi@adtblog.id",
						"Jam Operasional Moderasi & Respon: Senin – Jumat, 08.00 – 17.00 WIB",
					},
				},
				{
					Heading: "Kirim Tulisan Pembaca",
					Paragraphs: []string{
						"Ingin membagikan opini, studi kasus, atau pengalaman teknis Anda? Masuk ke akun lalu gunakan halaman Tulis Artikel untuk mengirim naskah langsung ke antrean kurasi admin.",
					},
				},
			},
		},
		"panduan-kontributor": {
			Slug:          "panduan-kontributor",
			Title:         "Panduan Kontributor",
			Subtitle:      "Tata cara mengirim tulisan pembaca, alur persetujuan admin, dan penempatan promo di artikel sendiri.",
			CategoryLabel: "Perusahaan",
			Sections: []model.CMSInfoPageSection{
				{
					Heading: "Menulis & Mengirim Artikel",
					Paragraphs: []string{
						"Setiap pengguna yang telah masuk ke akun dapat menulis dan mengirimkan artikel langsung melalui menu Tulis Artikel. Naskah yang dikirim akan berstatus Menunggu Konfirmasi hingga ditinjau oleh admin atau editor.",
					},
					Bullets: []string{
						"Pastikan naskah asli, informatif, dan mencantumkan sumber bila mengutip data.",
						"Gunakan judul yang jelas, ringkasan singkat, serta gambar cover beresolusi baik.",
						"Pantau status persetujuan (Menunggu, Tayang, atau Ditolak beserta catatan admin) di Dashboard.",
					},
				},
			},
		},
		"pedoman-media-siber": {
			Slug:          "pedoman-media-siber",
			Title:         "Pedoman Media Siber",
			Subtitle:      "Acuan pengelolaan pemberitaan digital, hak jawab, koreksi, dan konten buatan pengguna (UGC).",
			CategoryLabel: "Kebijakan",
			Sections: []model.CMSInfoPageSection{
				{
					Heading: "1. Verifikasi & Keberimbangan Berita",
					Paragraphs: []string{
						"Pada prinsipnya setiap berita yang dipublikasikan melalui proses verifikasi sumber. Apabila berita memerlukan konfirmasi lanjutan dari pihak terkait karena keterbatasan waktu, catatan verifikasi dicantumkan secara terbuka.",
					},
				},
				{
					Heading: "2. Konten Buatan Pengguna (User Generated Content)",
					Paragraphs: []string{
						"Artikel yang dikirimkan oleh Pembaca berstatus menunggu kurasi dan hanya tayang setelah mendapat persetujuan Admin/Editor. Penulis bertanggung jawab penuh atas keaslian karya yang dikirimkan.",
					},
				},
				{
					Heading: "3. Ralat, Koreksi & Hak Jawab",
					Paragraphs: []string{
						"Kekeliruan fakta pada artikel akan segera diperbaiki disertai catatan ralat yang jelas dan transparan.",
					},
				},
			},
		},
		"kebijakan-privasi": {
			Slug:          "kebijakan-privasi",
			Title:         "Kebijakan Privasi",
			Subtitle:      "Bagaimana ADT Blog mengelola data akun, sesi login, dan statistik bacaan secara aman.",
			CategoryLabel: "Kebijakan",
			Sections: []model.CMSInfoPageSection{
				{
					Heading: "Data yang Dikumpulkan",
					Paragraphs: []string{
						"Saat Anda mendaftar atau masuk, kami menyimpan nama, alamat email, kata sandi terenkripsi (hash), peran akun, serta riwayat naskah artikel yang Anda kirimkan.",
						"Jika Anda berlangganan newsletter, email Anda hanya digunakan untuk mengirimkan ringkasan artikel terbaru.",
					},
				},
				{
					Heading: "Keamanan & Kontrol Akun",
					Paragraphs: []string{
						"Kami tidak memperjualbelikan data email pembaca kepada pihak ketiga. Anda dapat mengajukan penghapusan langganan atau pembaruan data akun melalui admin pengelola.",
					},
				},
			},
		},
		"syarat-ketentuan": {
			Slug:          "syarat-ketentuan",
			Title:         "Syarat & Ketentuan Menulis",
			Subtitle:      "Aturan pengiriman artikel bagi Pembaca, Penulis, dan pengakses layanan portal ADT Blog.",
			CategoryLabel: "Kebijakan",
			Sections: []model.CMSInfoPageSection{
				{
					Heading: "Ketentuan Kontributor",
					Paragraphs: []string{
						"Dengan mengirim artikel melalui menu Tulis Artikel, Anda menyatakan bahwa:",
					},
					Bullets: []string{
						"Naskah merupakan tulisan asli Anda atau telah memiliki izin penggunaan gambar/referensi yang sah.",
						"Tulisan bebas dari plagiarisme, ujaran kebencian, penipuan, maupun tautan berbahaya.",
						"Artikel akan masuk antrean moderasi terlebih dahulu sebelum disetujui atau ditolak oleh Admin.",
					},
				},
				{
					Heading: "Hak Publikasi",
					Paragraphs: []string{
						"Hak cipta tetap menjadi milik penulis. Penulis memberikan hak tayang non-eksklusif kepada ADT Blog untuk menampilkan dan mengindeks artikel di dalam portal ini.",
					},
				},
			},
		},
		"disclaimer": {
			Slug:          "disclaimer",
			Title:         "Disclaimer",
			Subtitle:      "Batasan tanggung jawab hukum atas opini kontributor dan tautan eksternal di portal ADT Blog.",
			CategoryLabel: "Kebijakan",
			Sections: []model.CMSInfoPageSection{
				{
					Heading: "Opini Kontributor & Akurasi Informasi",
					Paragraphs: []string{
						"Seluruh artikel kiriman pembaca maupun penulis tamu mencerminkan pandangan pribadi penulis masing-masing dan tidak selalu mewakili sikap resmi pengelola portal.",
						"Informasi di dalam artikel disediakan untuk tujuan edukasi dan referensi umum.",
					},
				},
			},
		},
	}
}

func firstNonEmpty(val, fallback string) string {
	if strings.TrimSpace(val) != "" {
		return strings.TrimSpace(val)
	}
	return fallback
}

func NormalizeSiteCMSConfig(in model.SiteCMSConfig) model.SiteCMSConfig {
	def := DefaultSiteCMSConfig()
	out := in

	out.Brand.SiteName = firstNonEmpty(out.Brand.SiteName, def.Brand.SiteName)
	out.Brand.SiteTagline = firstNonEmpty(out.Brand.SiteTagline, def.Brand.SiteTagline)
	out.Brand.LogoURL = firstNonEmpty(out.Brand.LogoURL, def.Brand.LogoURL)
	if out.Brand.LogoMode == "" {
		out.Brand.LogoMode = def.Brand.LogoMode
	} else if out.Brand.LogoMode != "wide" {
		out.Brand.LogoMode = "icon_text"
	}
	out.Brand.FaviconURL = firstNonEmpty(out.Brand.FaviconURL, def.Brand.FaviconURL)
	out.Brand.SidebarTitle = firstNonEmpty(out.Brand.SidebarTitle, def.Brand.SidebarTitle)
	out.Brand.TitleSuffix = firstNonEmpty(out.Brand.TitleSuffix, def.Brand.TitleSuffix)
	out.Brand.CopyrightText = firstNonEmpty(out.Brand.CopyrightText, def.Brand.CopyrightText)
	out.Brand.AccentColor = normalizeHexColor(out.Brand.AccentColor, def.Brand.AccentColor)
	out.Brand.AccentHoverColor = normalizeHexColor(out.Brand.AccentHoverColor, def.Brand.AccentHoverColor)

	out.Navbar.HomeLabel = firstNonEmpty(out.Navbar.HomeLabel, def.Navbar.HomeLabel)
	out.Navbar.CategoryLabel = firstNonEmpty(out.Navbar.CategoryLabel, def.Navbar.CategoryLabel)
	out.Navbar.PopularLabel = firstNonEmpty(out.Navbar.PopularLabel, def.Navbar.PopularLabel)
	out.Navbar.CompanyLabel = firstNonEmpty(out.Navbar.CompanyLabel, def.Navbar.CompanyLabel)
	out.Navbar.DashboardLabel = firstNonEmpty(out.Navbar.DashboardLabel, def.Navbar.DashboardLabel)
	out.Navbar.WriteLabel = firstNonEmpty(out.Navbar.WriteLabel, def.Navbar.WriteLabel)
	out.Navbar.LoginLabel = firstNonEmpty(out.Navbar.LoginLabel, def.Navbar.LoginLabel)
	out.Navbar.RegisterLabel = firstNonEmpty(out.Navbar.RegisterLabel, def.Navbar.RegisterLabel)

	out.Landing.ViewAllLabel = firstNonEmpty(out.Landing.ViewAllLabel, def.Landing.ViewAllLabel)
	out.Landing.EmptyTitle = firstNonEmpty(out.Landing.EmptyTitle, def.Landing.EmptyTitle)
	out.Landing.EmptySubtitle = firstNonEmpty(out.Landing.EmptySubtitle, def.Landing.EmptySubtitle)
	out.Landing.EmptyResetLabel = firstNonEmpty(out.Landing.EmptyResetLabel, def.Landing.EmptyResetLabel)
	out.Landing.NewsletterTitle = firstNonEmpty(out.Landing.NewsletterTitle, def.Landing.NewsletterTitle)
	out.Landing.NewsletterSubtitle = firstNonEmpty(out.Landing.NewsletterSubtitle, def.Landing.NewsletterSubtitle)
	out.Landing.NewsletterPlaceholder = firstNonEmpty(out.Landing.NewsletterPlaceholder, def.Landing.NewsletterPlaceholder)
	out.Landing.NewsletterButton = firstNonEmpty(out.Landing.NewsletterButton, def.Landing.NewsletterButton)

	out.Auth.ShowcaseImageURL = firstNonEmpty(out.Auth.ShowcaseImageURL, def.Auth.ShowcaseImageURL)
	out.Auth.LoginTitle = firstNonEmpty(out.Auth.LoginTitle, def.Auth.LoginTitle)
	out.Auth.LoginSubtitle = firstNonEmpty(out.Auth.LoginSubtitle, def.Auth.LoginSubtitle)
	out.Auth.LoginEmailPlaceholder = firstNonEmpty(out.Auth.LoginEmailPlaceholder, def.Auth.LoginEmailPlaceholder)
	out.Auth.LoginPasswordPlaceholder = firstNonEmpty(out.Auth.LoginPasswordPlaceholder, def.Auth.LoginPasswordPlaceholder)
	out.Auth.RegisterTitle = firstNonEmpty(out.Auth.RegisterTitle, def.Auth.RegisterTitle)
	out.Auth.RegisterSubtitle = firstNonEmpty(out.Auth.RegisterSubtitle, def.Auth.RegisterSubtitle)
	out.Auth.RegisterNamePlaceholder = firstNonEmpty(out.Auth.RegisterNamePlaceholder, def.Auth.RegisterNamePlaceholder)
	out.Auth.RegisterEmailPlaceholder = firstNonEmpty(out.Auth.RegisterEmailPlaceholder, def.Auth.RegisterEmailPlaceholder)
	out.Auth.RegisterPasswordPlaceholder = firstNonEmpty(out.Auth.RegisterPasswordPlaceholder, def.Auth.RegisterPasswordPlaceholder)
	out.Auth.TermsNotice = firstNonEmpty(out.Auth.TermsNotice, def.Auth.TermsNotice)
	out.Auth.PrivacyNotice = firstNonEmpty(out.Auth.PrivacyNotice, def.Auth.PrivacyNotice)
	out.Auth.FooterCopyright = firstNonEmpty(out.Auth.FooterCopyright, def.Auth.FooterCopyright)

	out.Footer.Description = firstNonEmpty(out.Footer.Description, def.Footer.Description)
	out.Footer.CtaLabel = firstNonEmpty(out.Footer.CtaLabel, def.Footer.CtaLabel)
	out.Footer.Col1Title = firstNonEmpty(out.Footer.Col1Title, def.Footer.Col1Title)
	out.Footer.Col2Title = firstNonEmpty(out.Footer.Col2Title, def.Footer.Col2Title)
	out.Footer.Col3Title = firstNonEmpty(out.Footer.Col3Title, def.Footer.Col3Title)
	out.Footer.Col4Title = firstNonEmpty(out.Footer.Col4Title, def.Footer.Col4Title)
	out.Footer.CopyrightText = firstNonEmpty(out.Footer.CopyrightText, def.Footer.CopyrightText)

	if out.InfoPages == nil {
		out.InfoPages = make(map[string]model.CMSInfoPageData)
	}
	for slug, defPage := range def.InfoPages {
		existing, ok := out.InfoPages[slug]
		if !ok || strings.TrimSpace(existing.Title) == "" {
			out.InfoPages[slug] = defPage
		} else {
			existing.Slug = slug
			if existing.CategoryLabel != "Perusahaan" && existing.CategoryLabel != "Kebijakan" {
				existing.CategoryLabel = defPage.CategoryLabel
			}
			if len(existing.Sections) == 0 {
				existing.Sections = defPage.Sections
			}
			out.InfoPages[slug] = existing
		}
	}

	return out
}

func normalizeHexColor(raw, fallback string) string {
	s := strings.TrimSpace(raw)
	if len(s) != 7 || s[0] != '#' {
		return fallback
	}
	for i := 1; i < len(s); i++ {
		c := s[i]
		isHex := (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
		if !isHex {
			return fallback
		}
	}
	return strings.ToUpper(s)
}

func (fs *FileStore) persistSiteCMS() error {
	data, err := json.MarshalIndent(fs.siteCMS, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(fs.siteCMSPath, data, 0644)
}

func (fs *FileStore) GetSiteCMS() (*model.SiteCMSConfig, error) {
	fs.mu.RLock()
	defer fs.mu.RUnlock()
	cfg := NormalizeSiteCMSConfig(fs.siteCMS)
	return &cfg, nil
}

func (fs *FileStore) UpdateSiteCMS(cfg model.SiteCMSConfig) (*model.SiteCMSConfig, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	clean := NormalizeSiteCMSConfig(cfg)
	fs.siteCMS = clean
	_ = fs.persistSiteCMS()
	return &clean, nil
}

func (fs *FileStore) ResetSiteCMS(section string) (*model.SiteCMSConfig, error) {
	fs.mu.Lock()
	defer fs.mu.Unlock()
	def := DefaultSiteCMSConfig()
	cur := NormalizeSiteCMSConfig(fs.siteCMS)
	switch strings.ToLower(strings.TrimSpace(section)) {
	case "brand":
		cur.Brand = def.Brand
	case "navbar":
		cur.Navbar = def.Navbar
	case "landing":
		cur.Landing = def.Landing
	case "auth":
		cur.Auth = def.Auth
	case "footer":
		cur.Footer = def.Footer
	case "infopages", "info_pages", "info":
		cur.InfoPages = def.InfoPages
	default:
		cur = def
	}
	fs.siteCMS = cur
	_ = fs.persistSiteCMS()
	return &cur, nil
}
