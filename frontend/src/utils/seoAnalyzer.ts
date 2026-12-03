import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { PostSEO } from '../types';

export function sanitizeHTMLContent(html: string): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'applet',
      'form',
      'input',
      'textarea',
      'button',
      'select',
      'option',
      'svg',
      'math',
      'meta',
      'link',
      'base',
      'template',
    ],
    FORBID_ATTR: ['style', 'srcdoc', 'formaction'],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

export type SEOIndicatorStatus = 'good' | 'ok' | 'problem' | 'unrated';

export interface SEOCheckItem {
  id: string;
  label: string;
  status: 'good' | 'ok' | 'problem';
  detail: string;
}

export interface SEOAnalysisResult {
  seoStatus: SEOIndicatorStatus;
  readabilityStatus: SEOIndicatorStatus;
  seoScore: number;
  readabilityScore: number;
  wordCount: number;
  seoChecks: SEOCheckItem[];
  readabilityChecks: SEOCheckItem[];
  seoIssues: string[];
  readabilityIssues: string[];
}

export function isLikelyHTML(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  return /<(p|h1|h2|h3|h4|ul|ol|li|blockquote|figure|img|div|strong|em|br)\b[^>]*>/i.test(trimmed);
}

export function ensureHTMLContent(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '<p></p>';
  if (isLikelyHTML(trimmed)) return sanitizeHTMLContent(trimmed);
  return sanitizeHTMLContent(String(marked.parse(trimmed, { async: false })));
}

export function stripHTML(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

export interface HeadingItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function injectHeadingIDsAndExtractToC(rawContent: string): {
  html: string;
  headings: HeadingItem[];
  h2Count: number;
} {
  const html = ensureHTMLContent(rawContent);
  const headings: HeadingItem[] = [];
  const used = new Map<string, number>();

  const transformed = html.replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi, (_full, lvlStr, attrs, inner) => {
    const level = (lvlStr === '2' ? 2 : 3) as 2 | 3;
    const plain = stripHTML(inner);
    if (!plain) return _full;
    let baseId = slugifyHeading(plain) || `bagian-${headings.length + 1}`;
    const prev = used.get(baseId) ?? 0;
    used.set(baseId, prev + 1);
    const id = prev > 0 ? `${baseId}-${prev + 1}` : baseId;
    headings.push({ id, text: plain, level });
    const cleanedAttrs = String(attrs || '').replace(/\s+id=(['"])[^'"]*\1/gi, '');
    return `<h${level}${cleanedAttrs} id="${id}">${inner}</h${level}>`;
  });

  return {
    html: sanitizeHTMLContent(transformed),
    headings,
    h2Count: headings.filter((h) => h.level === 2).length,
  };
}

export function seoStatusLabel(status?: string): string {
  switch (status) {
    case 'good':
      return 'Baik';
    case 'ok':
      return 'Perlu perbaikan';
    case 'problem':
      return 'Masalah';
    default:
      return 'Belum dinilai';
  }
}

export function analyzePostSEO(input: {
  title: string;
  slug: string;
  content: string;
  summary: string;
  coverImage?: string;
  coverAlt?: string;
  seo?: PostSEO;
}): SEOAnalysisResult {
  const html = ensureHTMLContent(input.content);
  const plainText = stripHTML(html);
  const wordCount = countWords(plainText);

  const seo = input.seo || {};
  const keyphrase = (seo.focusKeyphrase || '').trim().toLowerCase();
  const effectiveTitle = (seo.seoTitle || input.title || '').trim();
  const effectiveDesc = (seo.metaDescription || input.summary || '').trim();
  const slugClean = (input.slug || '').trim().toLowerCase();

  const pMatches = Array.from(html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)).map((m) => stripHTML(m[1]));
  const firstPara = (pMatches[0] || plainText).toLowerCase();
  const headingTexts = Array.from(html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi)).map((m) =>
    stripHTML(m[1]).toLowerCase()
  );
  const imgTags = Array.from(html.matchAll(/<img\b([^>]*)>/gi)).map((m) => m[1]);
  const imgsMissingAlt = imgTags.filter((attrs) => !/\balt=(['"])(?!\1)[^'"]+\1/i.test(attrs)).length;
  const links = Array.from(html.matchAll(/<a\b[^>]*href=(['"])([^'"]+)\1/gi)).map((m) => m[2]);
  const internalLinks = links.filter((href) => href.startsWith('/') || href.includes('sardeka.my.id')).length;
  const outboundLinks = links.filter((href) => /^https?:\/\//i.test(href) && !href.includes('sardeka.my.id')).length;

  const seoChecks: SEOCheckItem[] = [];

  if (!keyphrase) {
    seoChecks.push({
      id: 'keyphrase-missing',
      label: 'Kata kunci utama belum diisi',
      status: 'problem',
      detail: 'Isi Focus Keyphrase agar analisis kesesuaian judul, slug, dan konten aktif.',
    });
  } else {
    const inTitle = effectiveTitle.toLowerCase().includes(keyphrase);
    seoChecks.push({
      id: 'keyphrase-title',
      label: 'Kata kunci di Judul SEO',
      status: inTitle ? 'good' : 'problem',
      detail: inTitle
        ? 'Kata kunci utama muncul di judul SEO.'
        : 'Masukkan kata kunci utama ke Judul SEO atau Judul Artikel.',
    });

    const inDesc = effectiveDesc.toLowerCase().includes(keyphrase);
    seoChecks.push({
      id: 'keyphrase-desc',
      label: 'Kata kunci di Meta Deskripsi',
      status: inDesc ? 'good' : 'ok',
      detail: inDesc
        ? 'Kata kunci utama muncul di meta deskripsi.'
        : 'Sertakan kata kunci utama di meta deskripsi agar lebih relevan di hasil pencarian.',
    });

    const keySlug = keyphrase.replace(/\s+/g, '-');
    const inSlug = slugClean.includes(keySlug) || slugClean.includes(keyphrase);
    seoChecks.push({
      id: 'keyphrase-slug',
      label: 'Kata kunci di Slug URL',
      status: inSlug ? 'good' : 'ok',
      detail: inSlug ? 'Kata kunci sudah ada di slug URL.' : 'Pertimbangkan memasukkan kata kunci ke slug URL.',
    });

    const inIntro = firstPara.includes(keyphrase);
    seoChecks.push({
      id: 'keyphrase-intro',
      label: 'Kata kunci di paragraf pembuka',
      status: inIntro ? 'good' : 'ok',
      detail: inIntro
        ? 'Kata kunci muncul di paragraf pertama.'
        : 'Sebutkan kata kunci utama pada paragraf pembuka artikel.',
    });

    const inHeading = headingTexts.some((h) => h.includes(keyphrase));
    seoChecks.push({
      id: 'keyphrase-heading',
      label: 'Kata kunci di subjudul (H2/H3)',
      status: inHeading ? 'good' : 'ok',
      detail: inHeading
        ? 'Subjudul memuat kata kunci utama.'
        : 'Tambahkan kata kunci utama pada minimal satu subjudul H2/H3.',
    });
  }

  // Title length
  if (!effectiveTitle) {
    seoChecks.push({
      id: 'title-length',
      label: 'Panjang Judul SEO',
      status: 'problem',
      detail: 'Judul SEO masih kosong.',
    });
  } else if (effectiveTitle.length <= 60 && effectiveTitle.length >= 30) {
    seoChecks.push({
      id: 'title-length',
      label: 'Panjang Judul SEO',
      status: 'good',
      detail: `Panjang judul ${effectiveTitle.length} karakter (ideal 30–60 karakter).`,
    });
  } else {
    seoChecks.push({
      id: 'title-length',
      label: 'Panjang Judul SEO',
      status: 'ok',
      detail: `Panjang judul ${effectiveTitle.length} karakter (disarankan 30–60 karakter agar tidak terpotong).`,
    });
  }

  // Meta description length
  if (!effectiveDesc) {
    seoChecks.push({
      id: 'meta-desc-length',
      label: 'Panjang Meta Deskripsi',
      status: 'problem',
      detail: 'Meta deskripsi kosong. Tulis ringkasan 120–160 karakter.',
    });
  } else if (effectiveDesc.length >= 120 && effectiveDesc.length <= 160) {
    seoChecks.push({
      id: 'meta-desc-length',
      label: 'Panjang Meta Deskripsi',
      status: 'good',
      detail: `Panjang meta deskripsi ${effectiveDesc.length} karakter (ideal 120–160).`,
    });
  } else {
    seoChecks.push({
      id: 'meta-desc-length',
      label: 'Panjang Meta Deskripsi',
      status: 'ok',
      detail: `Panjang meta deskripsi ${effectiveDesc.length} karakter (disarankan 120–160 karakter).`,
    });
  }

  // Image Alt Text
  const missingCoverAlt = Boolean(input.coverImage && !(input.coverAlt || '').trim());
  if (missingCoverAlt || imgsMissingAlt > 0) {
    seoChecks.push({
      id: 'image-alt',
      label: 'Teks Alt Gambar',
      status: 'ok',
      detail: `${missingCoverAlt ? 'Gambar sampul belum punya alt text. ' : ''}${
        imgsMissingAlt > 0 ? `${imgsMissingAlt} gambar di isi artikel belum punya alt text.` : ''
      }`.trim(),
    });
  } else {
    seoChecks.push({
      id: 'image-alt',
      label: 'Teks Alt Gambar',
      status: 'good',
      detail: 'Semua gambar yang terpasang sudah memiliki alt text.',
    });
  }

  // Internal & Outbound links
  seoChecks.push({
    id: 'links',
    label: 'Tautan Internal & Eksternal',
    status: internalLinks > 0 && outboundLinks > 0 ? 'good' : internalLinks > 0 || outboundLinks > 0 ? 'ok' : 'problem',
    detail: `Terdeteksi ${internalLinks} tautan internal dan ${outboundLinks} tautan eksternal.`,
  });

  // Word count
  seoChecks.push({
    id: 'word-count',
    label: 'Panjang Konten',
    status: wordCount >= 300 ? 'good' : wordCount >= 150 ? 'ok' : 'problem',
    detail: `Total ${wordCount} kata (disarankan minimal 300 kata untuk artikel editorial).`,
  });

  // Readability checks (Indonesian Brief rules)
  const readabilityChecks: SEOCheckItem[] = [];
  let readabilityStatus: SEOIndicatorStatus = 'unrated';
  let readabilityScore = 0;

  if (wordCount < 100) {
    readabilityChecks.push({
      id: 'min-words-readability',
      label: 'Evaluasi Keterbacaan',
      status: 'ok',
      detail: `Baru ${wordCount} kata. Tulis minimal 100 kata agar analisis keterbacaan aktif.`,
    });
  } else {
    // 1. Subheading distribution (> 300 words per section)
    const sections = html.split(/<h[23][^>]*>[\s\S]*?<\/h[23]>/i).map((sec) => countWords(stripHTML(sec)));
    const longSections = sections.filter((w) => w > 300).length;
    readabilityChecks.push({
      id: 'subheading-dist',
      label: 'Distribusi Subjudul (H2/H3)',
      status: longSections === 0 ? 'good' : 'problem',
      detail:
        longSections === 0
          ? 'Setiap bagian teks di bawah subjudul tidak melebihi 300 kata.'
          : `${longSections} bagian melebihi 300 kata tanpa pemisah subjudul H2/H3.`,
    });

    // 2. Paragraph length (> 150 words)
    const longParas = pMatches.filter((p) => countWords(p) > 150).length;
    readabilityChecks.push({
      id: 'paragraph-length',
      label: 'Panjang Paragraf',
      status: longParas === 0 ? 'good' : 'problem',
      detail:
        longParas === 0
          ? 'Semua paragraf ringkas (<= 150 kata).'
          : `${longParas} paragraf melebihi 150 kata. Pecah menjadi beberapa paragraf pendek.`,
    });

    // 3. Sentence length (> 25 words)
    const sentences = plainText
      .split(/[.!?]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const longSentences = sentences.filter((s) => countWords(s) > 25).length;
    const longPct = sentences.length > 0 ? Math.round((longSentences / sentences.length) * 100) : 0;
    readabilityChecks.push({
      id: 'sentence-length',
      label: 'Panjang Kalimat',
      status: longPct <= 25 ? 'good' : longPct <= 40 ? 'ok' : 'problem',
      detail: `${longPct}% kalimat melebihi 25 kata (${longSentences} dari ${sentences.length} kalimat). Batas ideal <= 25%.`,
    });

    const rProblems = readabilityChecks.filter((c) => c.status === 'problem').length;
    const rOks = readabilityChecks.filter((c) => c.status === 'ok').length;
    if (rProblems > 0) readabilityStatus = 'problem';
    else if (rOks > 0) readabilityStatus = 'ok';
    else readabilityStatus = 'good';

    const rGood = readabilityChecks.filter((c) => c.status === 'good').length;
    readabilityScore = Math.round(((rGood + rOks * 0.5) / readabilityChecks.length) * 100);
  }

  let seoStatus: SEOIndicatorStatus = 'unrated';
  if (wordCount === 0 && !effectiveTitle && !keyphrase) {
    seoStatus = 'unrated';
  } else {
    const problems = seoChecks.filter((c) => c.status === 'problem').length;
    const oks = seoChecks.filter((c) => c.status === 'ok').length;
    if (problems >= 2 || (!keyphrase && problems >= 1)) seoStatus = 'problem';
    else if (problems === 1 || oks >= 2) seoStatus = 'ok';
    else seoStatus = 'good';
  }

  const sGood = seoChecks.filter((c) => c.status === 'good').length;
  const sOks = seoChecks.filter((c) => c.status === 'ok').length;
  const seoScore = seoChecks.length > 0 ? Math.round(((sGood + sOks * 0.5) / seoChecks.length) * 100) : 0;

  return {
    seoStatus,
    readabilityStatus,
    seoScore,
    readabilityScore,
    wordCount,
    seoChecks,
    readabilityChecks,
    seoIssues: seoChecks.filter((c) => c.status !== 'good').map((c) => c.detail),
    readabilityIssues: readabilityChecks.filter((c) => c.status !== 'good').map((c) => c.detail),
  };
}
