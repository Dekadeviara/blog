import React, { createContext, useContext } from 'react';
import type { SiteCMSConfig } from '../types';

export const DEFAULT_SITE_CMS: SiteCMSConfig = {
  brand: {
    siteName: 'ADT Blog',
    siteTagline: 'Publikasi & Inovasi',
    logoUrl: '/logo.png',
    logoMode: 'wide',
    faviconUrl: '/favicon.png',
    sidebarTitle: 'ADT Blog',
    titleSuffix: '— ADT Blog',
    copyrightText: 'Copyright © 2026 ADT Blog. All rights reserved.',
    accentColor: '#EA580C',
    accentHoverColor: '#C2410C',
  },
  navbar: {
    homeLabel: 'Beranda',
    categoryLabel: 'Kategori',
    popularLabel: 'Terpopuler',
    companyLabel: 'Perusahaan',
    dashboardLabel: 'Dashboard',
    writeLabel: 'Tulis Artikel',
    loginLabel: 'Masuk',
    registerLabel: 'Daftar',
  },
  landing: {
    viewAllLabel: 'View all',
    emptyTitle: 'Belum ada artikel',
    emptySubtitle: 'Coba kategori lain atau hapus kata pencarian.',
    emptyResetLabel: 'Reset Filter',
    newsletterTitle: 'Ikuti Newsletter Kami',
    newsletterSubtitle:
      'Dapatkan wawasan terbaru seputar teknologi, produk, riset, dan strategi pertumbuhan langsung ke inbox Anda.',
    newsletterPlaceholder: 'nama@email.com',
    newsletterButton: 'Berlangganan',
  },
  auth: {
    showcaseImageUrl: '/login-showcase.jpg',
    loginTitle: 'Welcome Back',
    loginSubtitle: 'Enter your email and password to access your account.',
    loginEmailPlaceholder: 'Enter your email',
    loginPasswordPlaceholder: 'Enter your password',
    registerTitle: 'Create an Account',
    registerSubtitle: 'Join ADT Blog to publish research and collaborate with peers.',
    registerNamePlaceholder: 'Enter your full name',
    registerEmailPlaceholder: 'Enter your email',
    registerPasswordPlaceholder: 'Create a strong password',
    termsNotice: 'Syarat & Ketentuan berlaku bagi seluruh pengguna dan kontributor ADT Blog.',
    privacyNotice: 'Kebijakan Privasi ADT Blog melindungi kerahasiaan data pengguna.',
    footerCopyright: 'Copyright © 2026 ADT Blog.',
  },
  footer: {
    description:
      'Kanal berita, riset, dan tulisan dari redaksi serta pembaca ADT Blog. Setiap tulisan kiriman pembaca diperiksa redaksi sebelum tayang.',
    ctaLabel: 'Kirim Tulisan',
    col1Title: 'Kanal',
    col2Title: 'Jelajahi',
    col3Title: 'Perusahaan',
    col4Title: 'Kebijakan',
    copyrightText: 'Hak cipta dilindungi undang-undang.',
    twitterUrl: 'https://twitter.com',
    githubUrl: 'https://github.com',
    linkedinUrl: 'https://linkedin.com',
  },
  infoPages: {
    'tentang-kami': {
      slug: 'tentang-kami',
      title: 'Tentang Kami',
      subtitle: 'Portal publikasi berita, riset teknologi, dan tulisan komunitas di ekosistem ADT Blog.',
      categoryLabel: 'Perusahaan',
      sections: [
        {
          heading: 'Misi Publikasi',
          paragraphs: [
            'ADT Blog hadir sebagai media publikasi digital yang memadukan liputan redaksi dengan kontribusi pemikiran dari penulis, praktisi, dan pembaca.',
          ],
        },
      ],
    },
    redaksi: {
      slug: 'redaksi',
      title: 'Redaksi',
      subtitle: 'Struktur pengelola editorial dan penanggung jawab konten publikasi ADT Blog.',
      categoryLabel: 'Perusahaan',
      sections: [
        {
          heading: 'Penanggung Jawab & Tim Editorial',
          paragraphs: [
            'Seluruh konten berita, riset, serta moderasi kiriman pembaca berada di bawah pengawasan tim redaksi ADT Blog.',
          ],
        },
      ],
    },
    kontak: {
      slug: 'kontak',
      title: 'Kotak Pos & Kontak',
      subtitle: 'Saluran resmi pembaca untuk ralat berita, siaran pers, kritik, maupun pengajuan kerja sama.',
      categoryLabel: 'Perusahaan',
      sections: [
        {
          heading: 'Hubungi Tim Redaksi',
          paragraphs: ['Hubungi tim redaksi kami untuk koreksi artikel atau kerja sama.'],
        },
      ],
    },
    'panduan-kontributor': {
      slug: 'panduan-kontributor',
      title: 'Panduan Kontributor',
      subtitle: 'Tata cara mengirim tulisan pembaca dan alur persetujuan admin.',
      categoryLabel: 'Perusahaan',
      sections: [
        {
          heading: 'Menulis & Mengirim Artikel',
          paragraphs: [
            'Setiap pengguna yang telah masuk ke akun dapat menulis dan mengirimkan artikel langsung melalui menu Tulis Artikel.',
          ],
        },
      ],
    },
    'pedoman-media-siber': {
      slug: 'pedoman-media-siber',
      title: 'Pedoman Media Siber',
      subtitle: 'Acuan pengelolaan pemberitaan digital, hak jawab, koreksi, dan konten buatan pengguna.',
      categoryLabel: 'Kebijakan',
      sections: [
        {
          heading: 'Verifikasi & Keberimbangan Berita',
          paragraphs: ['Setiap berita yang dipublikasikan melalui proses verifikasi sumber.'],
        },
      ],
    },
    'kebijakan-privasi': {
      slug: 'kebijakan-privasi',
      title: 'Kebijakan Privasi',
      subtitle: 'Bagaimana ADT Blog mengelola data akun, sesi login, dan statistik bacaan secara aman.',
      categoryLabel: 'Kebijakan',
      sections: [
        {
          heading: 'Data yang Dikumpulkan',
          paragraphs: [
            'Kami menyimpan nama, alamat email, kata sandi terenkripsi, dan riwayat naskah artikel Anda.',
          ],
        },
      ],
    },
    'syarat-ketentuan': {
      slug: 'syarat-ketentuan',
      title: 'Syarat & Ketentuan Menulis',
      subtitle: 'Aturan pengiriman artikel bagi Pembaca, Penulis, dan pengakses layanan portal.',
      categoryLabel: 'Kebijakan',
      sections: [
        {
          heading: 'Ketentuan Kontributor',
          paragraphs: ['Naskah harus asli, bebas plagiarisme, dan mematuhi pedoman editorial.'],
        },
      ],
    },
    disclaimer: {
      slug: 'disclaimer',
      title: 'Disclaimer',
      subtitle: 'Batasan tanggung jawab hukum atas opini kontributor dan tautan eksternal.',
      categoryLabel: 'Kebijakan',
      sections: [
        {
          heading: 'Opini Kontributor',
          paragraphs: ['Seluruh artikel mencerminkan pandangan pribadi penulis masing-masing.'],
        },
      ],
    },
  },
};

const SiteCMSContext = createContext<SiteCMSConfig>(DEFAULT_SITE_CMS);

export const SiteCMSProvider: React.FC<{
  value?: SiteCMSConfig | null;
  children: React.ReactNode;
}> = ({ value, children }) => {
  return (
    <SiteCMSContext.Provider value={value || DEFAULT_SITE_CMS}>
      {children}
    </SiteCMSContext.Provider>
  );
};

export function useSiteCMS(): SiteCMSConfig {
  return useContext(SiteCMSContext);
}

const DEFAULT_FAVICON_PATH = '/favicon.png?v=6';

export function isDefaultBrandFaviconURL(rawFavicon?: string): boolean {
  const fav = (rawFavicon || '').trim();
  return (
    !fav ||
    fav === '/favicon.png' ||
    fav.startsWith('/favicon.png?') ||
    fav === '/favicon.ico' ||
    fav.startsWith('/favicon.ico?')
  );
}

export function resolveBrandFaviconURL(rawFavicon?: string, origin = ''): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const fav = (rawFavicon || '').trim();
  if (isDefaultBrandFaviconURL(fav)) {
    return `${cleanOrigin}${DEFAULT_FAVICON_PATH}`;
  }
  const lower = fav.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('/api/brand/favicon')) {
    return `${cleanOrigin}/api/brand/favicon?v=6`;
  }
  if (fav.startsWith('/') && !fav.startsWith('//')) {
    return `${cleanOrigin}${fav}`;
  }
  if (/^https?:\/\//i.test(fav)) {
    return fav;
  }
  return `${cleanOrigin}${DEFAULT_FAVICON_PATH}`;
}
