import React, { useMemo, useState } from 'react';
import {
  Search,
  BookOpen,
  Code2,
  Share2,
  Monitor,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
} from 'lucide-react';
import type { PostSEO } from '../../types';
import { analyzePostSEO, seoStatusLabel, type SEOIndicatorStatus } from '../../utils/seoAnalyzer';
import { CustomSelect } from '../ui/CustomSelect';

interface PostSEOPanelProps {
  title: string;
  slug: string;
  summary: string;
  content: string;
  coverImage: string;
  coverAlt?: string;
  seo: PostSEO;
  onChange: (next: PostSEO) => void;
}

const statusDotClass: Record<SEOIndicatorStatus, string> = {
  good: 'bg-emerald-500',
  ok: 'bg-amber-400',
  problem: 'bg-rose-500',
  unrated: 'bg-slate-300',
};

const statusBadgeClass: Record<SEOIndicatorStatus, string> = {
  good: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ok: 'bg-amber-50 text-amber-800 border-amber-200',
  problem: 'bg-rose-50 text-rose-700 border-rose-200',
  unrated: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const PostSEOPanel: React.FC<PostSEOPanelProps> = ({
  title,
  slug,
  summary,
  content,
  coverImage,
  coverAlt,
  seo,
  onChange,
}) => {
  const [activeTab, setActiveTab] = useState<'seo' | 'readability' | 'schema' | 'social'>('seo');
  const [snippetMode, setSnippetMode] = useState<'mobile' | 'desktop'>('desktop');

  const analysis = useMemo(
    () =>
      analyzePostSEO({
        title,
        slug,
        content,
        summary,
        coverImage,
        coverAlt,
        seo,
      }),
    [title, slug, content, summary, coverImage, coverAlt, seo]
  );

  const patchSEO = (patch: Partial<PostSEO>) => {
    onChange({
      ...seo,
      ...patch,
      seoStatus: analysis.seoStatus,
      readabilityStatus: analysis.readabilityStatus,
      seoIssues: analysis.seoIssues,
      readabilityIssues: analysis.readabilityIssues,
    });
  };

  const previewTitle = (seo.seoTitle || title || 'Judul Artikel Anda di Google').slice(0, 65);
  const previewDesc = (
    seo.metaDescription ||
    summary ||
    'Tulis meta deskripsi 120–160 karakter agar cuplikan artikel terlihat menarik di hasil pencarian.'
  ).slice(0, 165);
  const previewUrl = `https://www.sardeka.my.id/${slug || 'slug-artikel'}/`;

  const renderCheckIcon = (st: 'good' | 'ok' | 'problem') => {
    if (st === 'good') return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />;
    if (st === 'ok') return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />;
    return <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />;
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      {/* Header + Overall Indicators */}
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Panel SEO & Keterbacaan</h3>
          <p className="text-xs text-slate-500">
            {analysis.wordCount} kata terdeteksi • Evaluasi otomatis real-time
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${statusBadgeClass[analysis.seoStatus]}`}
          >
            <span className={`w-2 h-2 rounded-full ${statusDotClass[analysis.seoStatus]}`} />
            SEO: {seoStatusLabel(analysis.seoStatus)}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${statusBadgeClass[analysis.readabilityStatus]}`}
          >
            <span className={`w-2 h-2 rounded-full ${statusDotClass[analysis.readabilityStatus]}`} />
            Keterbacaan: {seoStatusLabel(analysis.readabilityStatus)}
          </span>
        </div>
      </div>

      {/* 4 Tabs */}
      <div className="flex overflow-x-auto border-b border-slate-200 bg-white px-3">
        {[
          { id: 'seo', label: 'SEO', icon: Search },
          { id: 'readability', label: 'Keterbacaan', icon: BookOpen },
          { id: 'schema', label: 'Schema', icon: Code2 },
          { id: 'social', label: 'Social', icon: Share2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`inline-flex items-center gap-1.5 px-4 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[var(--brand-accent)] text-[var(--brand-accent)]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="p-4 sm:p-5 space-y-5">
        {activeTab === 'seo' && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Focus Keyphrase (Kata Kunci Utama)
                </label>
                <input
                  type="text"
                  value={seo.focusKeyphrase || ''}
                  onChange={(e) => patchSEO({ focusKeyphrase: e.target.value })}
                  placeholder="mis. arsitektur microservices go"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Judul SEO ({(seo.seoTitle || title).length}/60)
                </label>
                <input
                  type="text"
                  value={seo.seoTitle || ''}
                  onChange={(e) => patchSEO({ seoTitle: e.target.value })}
                  placeholder={title || 'Kosongkan untuk memakai judul artikel'}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Meta Deskripsi ({(seo.metaDescription || summary).length}/160)
                </label>
                <textarea
                  rows={2}
                  value={seo.metaDescription || ''}
                  onChange={(e) => patchSEO({ metaDescription: e.target.value })}
                  placeholder={summary || 'Ringkasan singkat yang tampil di hasil Google (120–160 karakter)'}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>
            </div>

            {/* Google Snippet Preview */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">Pratinjau Cuplikan Google</span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setSnippetMode('desktop')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                      snippetMode === 'desktop' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    <Monitor className="w-3 h-3" /> Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setSnippetMode('mobile')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                      snippetMode === 'mobile' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    <Smartphone className="w-3 h-3" /> Mobile
                  </button>
                </div>
              </div>
              <div
                className={`bg-white rounded-xl border border-slate-200 p-4 ${
                  snippetMode === 'mobile' ? 'max-w-[360px]' : 'w-full'
                }`}
              >
                <div className="text-xs text-slate-600 truncate mb-0.5">{previewUrl}</div>
                <div className="text-base font-medium text-[#1a0dab] leading-snug line-clamp-2">{previewTitle}</div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">{previewDesc}</p>
              </div>
            </div>

            {/* Advanced Canonical & Noindex */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Canonical URL (Opsional)</label>
                <input
                  type="url"
                  value={seo.canonicalUrl || ''}
                  onChange={(e) => patchSEO({ canonicalUrl: e.target.value })}
                  placeholder={previewUrl}
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>
              <div className="flex items-end">
                <label className="inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer w-full">
                  <input
                    type="checkbox"
                    checked={Boolean(seo.noIndex)}
                    onChange={(e) => patchSEO({ noIndex: e.target.checked })}
                    className="rounded border-slate-300 text-[var(--brand-accent)] focus:ring-[var(--brand-accent)]"
                  />
                  <span className="text-xs font-medium text-slate-700">
                    Sembunyikan dari mesin pencari (noindex &amp; kecualikan dari sitemap)
                  </span>
                </label>
              </div>
            </div>

            {/* Checklist */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Hasil Analisis SEO</h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {analysis.seoChecks.map((item) => (
                  <div key={item.id} className="flex items-start gap-2.5 px-3.5 py-2.5 bg-white">
                    {renderCheckIcon(item.status)}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800">{item.label}</div>
                      <div className="text-xs text-slate-500">{item.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {activeTab === 'readability' && (
          <div className="space-y-3">
            {analysis.readabilityStatus === 'unrated' && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                <HelpCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  Status masih <strong>Belum dinilai</strong>. Evaluasi keterbacaan Bahasa Indonesia aktif otomatis
                  setelah artikel mencapai minimal 100 kata.
                </span>
              </div>
            )}
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {analysis.readabilityChecks.map((item) => (
                <div key={item.id} className="flex items-start gap-2.5 px-3.5 py-3 bg-white">
                  {renderCheckIcon(item.status)}
                  <div>
                    <div className="text-xs font-semibold text-slate-800">{item.label}</div>
                    <div className="text-xs text-slate-500">{item.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'schema' && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tipe Schema JSON-LD</label>
              <CustomSelect
                value={seo.schemaType || 'BlogPosting'}
                onChange={(val) => patchSEO({ schemaType: val })}
                ariaLabel="Tipe Schema JSON-LD"
                className="w-full sm:w-72 px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-[var(--brand-accent)]"
                options={[
                  { value: 'BlogPosting', label: 'BlogPosting (Default Artikel Blog)' },
                  { value: 'Article', label: 'Article (Berita / Opini Umum)' },
                ]}
              />
            </div>
            <div className="rounded-xl bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto">
              <pre>{JSON.stringify(
                {
                  '@context': 'https://schema.org',
                  '@type': seo.schemaType || 'BlogPosting',
                  headline: seo.seoTitle || title || 'Judul Artikel',
                  description: seo.metaDescription || summary || '',
                  image: coverImage || undefined,
                  mainEntityOfPage: seo.canonicalUrl || previewUrl,
                },
                null,
                2
              )}</pre>
            </div>
          </div>
        )}

        {activeTab === 'social' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Judul Open Graph / X</label>
                <input
                  type="text"
                  value={seo.ogTitle || ''}
                  onChange={(e) => patchSEO({ ogTitle: e.target.value })}
                  placeholder={seo.seoTitle || title || 'Sama dengan judul SEO'}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">URL Gambar Social (OG Image)</label>
                <input
                  type="url"
                  value={seo.ogImage || ''}
                  onChange={(e) => patchSEO({ ogImage: e.target.value })}
                  placeholder={coverImage || 'Kosongkan untuk memakai gambar sampul'}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Deskripsi Social</label>
                <textarea
                  rows={2}
                  value={seo.ogDescription || ''}
                  onChange={(e) => patchSEO({ ogDescription: e.target.value })}
                  placeholder={seo.metaDescription || summary || 'Deskripsi saat link dibagikan ke WhatsApp, Facebook, X'}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-bold text-slate-700 mb-2.5">Pratinjau Kartu Social (WhatsApp / X / Facebook)</div>
              <div className="max-w-md rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
                {(seo.ogImage || coverImage) && (
                  <div className="aspect-[1.91/1] bg-slate-100 overflow-hidden">
                    <img
                      src={seo.ogImage || coverImage}
                      alt={coverAlt || seo.ogTitle || title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-3.5">
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">sardeka.my.id</div>
                  <div className="text-sm font-bold text-slate-900 line-clamp-1 mt-0.5">
                    {seo.ogTitle || seo.seoTitle || title || 'Judul Artikel'}
                  </div>
                  <div className="text-xs text-slate-500 line-clamp-2 mt-1">
                    {seo.ogDescription || seo.metaDescription || summary || 'Ringkasan artikel...'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
