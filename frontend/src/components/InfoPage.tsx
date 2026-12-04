import React from 'react';
import { ArrowLeft, Mail, ShieldCheck, FileText, Building2, PenSquare } from 'lucide-react';
import { useSiteCMS } from '../context/SiteCMSContext';

export interface InfoPageSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface InfoPageData {
  slug: string;
  title: string;
  subtitle: string;
  categoryLabel: 'Perusahaan' | 'Kebijakan';
  sections: InfoPageSection[];
}

export const INFO_PAGES: Record<string, InfoPageData> = {
  'tentang-kami': {
    slug: 'tentang-kami',
    title: 'Tentang Kami',
    subtitle: 'Portal publikasi berita, riset teknologi, dan tulisan komunitas di ekosistem Polindra.',
    categoryLabel: 'Perusahaan',
    sections: [
      {
        heading: 'Misi Publikasi',
        paragraphs: [
          'Polindra hadir sebagai media publikasi digital yang memadukan liputan redaksi dengan kontribusi pemikiran dari penulis, praktisi, dan pembaca.',
          'Fokus utama kami mencakup perkembangan teknologi rekayasa perangkat lunak, strategi pertumbuhan bisnis, desain produk digital, kepemimpinan tim, serta opini berbasis data.',
        ],
      },
      {
        heading: 'Kolaborasi Penulis & Pembaca',
        paragraphs: [
          'Berbeda dari portal satu arah, pembaca yang sudah memiliki akun dapat mengirimkan artikel secara langsung melalui menu Tulis Artikel. Setiap naskah pembaca akan ditinjau oleh tim editor/admin terlebih dahulu sebelum ditayangkan agar akurasi dan kualitas bacaan tetap terjaga.',
        ],
      },
    ],
  },
  redaksi: {
    slug: 'redaksi',
    title: 'Redaksi',
    subtitle: 'Struktur pengelola editorial dan penanggung jawab konten publikasi Polindra.',
    categoryLabel: 'Perusahaan',
    sections: [
      {
        heading: 'Penanggung Jawab & Tim Editorial',
        paragraphs: [
          'Seluruh konten berita, riset, serta moderasi kiriman pembaca berada di bawah pengawasan tim redaksi Polindra sesuai kaidah jurnalisme dan etika publikasi digital.',
        ],
        bullets: [
          'Pemimpin Redaksi & Penanggung Jawab: Dewan Redaksi Polindra',
          'Editor Teknologi & Produk: Tim Kurasi Engineering Polindra',
          'Moderator Kontribusi Pembaca: Tim Admin & Editor Publikasi',
          'Alamat Redaksi: Indramayu, Jawa Barat — Indonesia',
        ],
      },
      {
        heading: 'Standar Verifikasi',
        paragraphs: [
          'Setiap naskah yang masuk melalui kanal Penulis maupun Pembaca wajib menyertakan informasi yang dapat dipertanggungjawabkan, tidak mengandung ujaran kebencian, disinformasi, atau pelanggaran hak cipta.',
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
        paragraphs: [
          'Pembaca, mitra institusi, maupun narasumber dapat menghubungi redaksi untuk pengajuan hak jawab, koreksi data artikel, atau pengiriman rilis resmi.',
        ],
        bullets: [
          'Email Redaksi: redaksi@polindra.blog (disesuaikan dengan domain resmi klien)',
          'Jam Operasional Moderasi & Respon: Senin – Jumat, 08.00 – 17.00 WIB',
        ],
      },
      {
        heading: 'Kirim Tulisan Pembaca',
        paragraphs: [
          'Ingin membagikan opini, studi kasus, atau pengalaman teknis Anda? Masuk ke akun Pembaca lalu gunakan halaman Tulis Artikel untuk mengirim naskah langsung ke antrean kurasi admin.',
        ],
      },
    ],
  },
  'panduan-kontributor': {
    slug: 'panduan-kontributor',
    title: 'Panduan Kontributor',
    subtitle: 'Tata cara mengirim tulisan pembaca, alur persetujuan admin, dan penempatan promo di artikel sendiri.',
    categoryLabel: 'Perusahaan',
    sections: [
      {
        heading: 'Menulis & Mengirim Artikel',
        paragraphs: [
          'Setiap pembaca yang telah masuk ke akun dapat menulis dan mengirimkan artikel langsung melalui menu Tulis Artikel. Naskah yang dikirim akan berstatus Menunggu Konfirmasi hingga ditinjau oleh admin atau editor.',
        ],
        bullets: [
          'Pastikan naskah asli, informatif, dan mencantumkan sumber bila mengutip data.',
          'Gunakan judul yang jelas, ringkasan singkat, serta gambar cover beresolusi baik.',
          'Pantau status persetujuan (Menunggu, Tayang, atau Ditolak beserta catatan admin) di tab Artikel Saya.',
        ],
      },
      {
        heading: 'Promo & Tautan di Artikel Sendiri',
        paragraphs: [
          'Kontributor ke depannya dapat menyertakan informasi produk, portofolio, atau tautan promo pada artikelnya masing-masing secara mandiri, selama isi promo relevan dengan topik tulisan dan lolos moderasi redaksi.',
        ],
      },
    ],
  },
  'pedoman-media-siber': {
    slug: 'pedoman-media-siber',
    title: 'Pedoman Media Siber',
    subtitle: 'Acuan pengelolaan pemberitaan digital, hak jawab, koreksi, dan konten buatan pengguna (UGC).',
    categoryLabel: 'Kebijakan',
    sections: [
      {
        heading: '1. Verifikasi & Keberimbangan Berita',
        paragraphs: [
          'Pada prinsipnya setiap berita yang dipublikasikan melalui proses verifikasi sumber. Apabila berita memerlukan konfirmasi lanjutan dari pihak terkait karena keterbatasan waktu, catatan verifikasi dicantumkan secara terbuka.',
        ],
      },
      {
        heading: '2. Konten Buatan Pengguna (User Generated Content)',
        paragraphs: [
          'Artikel yang dikirimkan oleh Pembaca berstatus menunggu kurasi dan hanya tayang setelah mendapat persetujuan Admin/Editor. Penulis bertanggung jawab penuh atas keaslian karya yang dikirimkan.',
          'Redaksi berhak menyunting tata bahasa, menolak, atau menurunkan artikel yang melanggar ketentuan hukum, SARA, fitnah, atau plagiarisme.',
        ],
      },
      {
        heading: '3. Ralat, Koreksi & Hak Jawab',
        paragraphs: [
          'Kekeliruan fakta pada artikel akan segera diperbaiki disertai catatan ralat yang jelas dan transparan. Pengajuan hak jawab dapat disampaikan melalui halaman Kotak Pos.',
        ],
      },
    ],
  },
  'kebijakan-privasi': {
    slug: 'kebijakan-privasi',
    title: 'Kebijakan Privasi',
    subtitle: 'Bagaimana Polindra mengelola data akun, sesi login, dan statistik bacaan secara aman.',
    categoryLabel: 'Kebijakan',
    sections: [
      {
        heading: 'Data yang Dikumpulkan',
        paragraphs: [
          'Saat Anda mendaftar atau masuk, kami menyimpan nama, alamat email, kata sandi terenkripsi (hash), peran akun, serta riwayat naskah artikel yang Anda kirimkan.',
          'Jika Anda berlangganan newsletter di footer atau akhir artikel, email Anda hanya digunakan untuk mengirimkan ringkasan artikel terbaru.',
        ],
      },
      {
        heading: 'Keamanan & Kontrol Akun',
        paragraphs: [
          'Kami tidak memperjualbelikan data email pembaca kepada pihak ketiga. Anda dapat mengajukan penghapusan langganan atau pembaruan data akun melalui admin pengelola.',
        ],
      },
    ],
  },
  'syarat-ketentuan': {
    slug: 'syarat-ketentuan',
    title: 'Syarat & Ketentuan Menulis',
    subtitle: 'Aturan pengiriman artikel bagi Pembaca, Penulis, dan pengakses layanan portal Polindra.',
    categoryLabel: 'Kebijakan',
    sections: [
      {
        heading: 'Ketentuan Kontributor Pembaca',
        paragraphs: [
          'Dengan mengirim artikel melalui menu Tulis Artikel, Anda menyatakan bahwa:',
        ],
        bullets: [
          'Naskah merupakan tulisan asli Anda atau telah memiliki izin penggunaan gambar/referensi yang sah.',
          'Tulisan bebas dari plagiarisme, ujaran kebencian, penipuan, promosi judi online, maupun tautan berbahaya.',
          'Pembaca memahami bahwa artikel akan masuk antrean moderasi terlebih dahulu sebelum disetujui atau ditolak oleh Admin.',
          'Redaksi berhak memberikan catatan perbaikan atau menolak artikel yang tidak memenuhi standar editorial.',
        ],
      },
      {
        heading: 'Hak Publikasi',
        paragraphs: [
          'Hak cipta tetap menjadi milik penulis. Penulis memberikan hak tayang non-eksklusif kepada Polindra untuk menampilkan dan mengindeks artikel di dalam portal ini.',
        ],
      },
    ],
  },
  disclaimer: {
    slug: 'disclaimer',
    title: 'Disclaimer',
    subtitle: 'Batasan tanggung jawab hukum atas opini kontributor dan tautan eksternal di portal Polindra.',
    categoryLabel: 'Kebijakan',
    sections: [
      {
        heading: 'Opini Kontributor & Akurasi Informasi',
        paragraphs: [
          'Seluruh artikel kiriman pembaca maupun penulis tamu mencerminkan pandangan pribadi penulis masing-masing dan tidak selalu mewakili sikap resmi institusi pengelola portal.',
          'Informasi di dalam artikel disediakan untuk tujuan edukasi dan referensi umum. Pembaca disarankan tetap melakukan verifikasi tambahan sebelum mengambil keputusan bisnis atau teknis.',
        ],
      },
      {
        heading: 'Tautan Eksternal & Sponsor',
        paragraphs: [
          'Tautan menuju situs pihak ketiga maupun materi iklan sponsor sepenuhnya berada di bawah kebijakan dan tanggung jawab pengelola situs eksternal masing-masing.',
        ],
      },
    ],
  },
};

interface InfoPageProps {
  slug: string;
  onBack: () => void;
  onNavigate: (path: string) => void;
  onOpenCreate: () => void;
}

export const InfoPage: React.FC<InfoPageProps> = ({
  slug,
  onBack,
  onNavigate,
  onOpenCreate,
}) => {
  const cms = useSiteCMS();
  const page = cms.infoPages?.[slug] || INFO_PAGES[slug];

  if (!page) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-[#101828]">Halaman Tidak Ditemukan</h1>
        <p className="text-sm text-[#475467]">Halaman informasi yang Anda cari tidak tersedia.</p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-6 py-2 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
        >
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  const Icon =
    page.slug === 'redaksi' || page.slug === 'tentang-kami'
      ? Building2
      : page.slug === 'panduan-kontributor'
        ? PenSquare
        : page.slug === 'kontak'
          ? Mail
          : page.slug === 'pedoman-media-siber' || page.slug === 'kebijakan-privasi'
            ? ShieldCheck
            : FileText;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Beranda</span>
        </button>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F2F4F7] text-[#344054] text-xs font-semibold">
          <Icon className="w-3.5 h-3.5" />
          <span>{page.categoryLabel}</span>
        </span>
      </div>

      <header className="space-y-2.5 border-b border-[#EAECF0] pb-6">
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#101828]">
          {page.title}
        </h1>
        <p className="text-sm sm:text-base text-[#475467] leading-relaxed max-w-2xl">
          {page.subtitle}
        </p>
      </header>

      <div className="space-y-6">
        {page.sections.map((sec) => (
          <section
            key={sec.heading}
            className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-7 space-y-3"
          >
            <h2 className="text-base sm:text-lg font-bold text-[#101828]">{sec.heading}</h2>
            {sec.paragraphs.map((p, idx) => (
              <p key={idx} className="text-sm sm:text-[15px] text-[#475467] leading-relaxed">
                {p}
              </p>
            ))}
            {sec.bullets && sec.bullets.length > 0 && (
              <ul className="space-y-2 pt-1">
                {sec.bullets.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-sm sm:text-[15px] text-[#344054]"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#101828] mt-2 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {/* Bottom quick link box */}
      <div className="bg-[#F9FAFB] rounded-2xl border border-[#EAECF0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-bold text-[#101828]">Ingin berkontribusi tulisan?</div>
          <div className="text-xs text-[#475467]">
            Kirim artikel langsung melalui menu Tulis Artikel dan pantau status moderasinya.
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCreate}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <PenSquare className="w-3.5 h-3.5" />
            <span>Tulis Artikel</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/halaman/syarat-ketentuan')}
            className="min-h-[40px] px-4 py-2 rounded-full border border-[#D0D5DD] bg-white hover:bg-[#F2F4F7] text-xs sm:text-sm font-semibold text-[#344054] cursor-pointer"
          >
            Syarat Penulis
          </button>
        </div>
      </div>
    </div>
  );
};
