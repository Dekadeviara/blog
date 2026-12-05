import React, { useState, useEffect, useMemo } from 'react';
import type { Article, AdBanner, AdPlacement, User } from '../../types';
import { resolveBrandFaviconURL, useSiteCMS } from '../../context/SiteCMSContext';
import { ArticleComments } from './ArticleComments';
import { AdBannerSlot, pickAdForSlot } from '../ads/AdSlots';
import { InArticleAd } from '../ads/InArticleAd';
import { SidebarAd } from '../ads/SidebarAd';
import { CampaignAdSlot } from '../ads/CampaignAdSlot';
import { MeteredPaywallModal } from '../monetization/MeteredPaywallModal';
import { SeriesNavigation } from './SeriesNavigation';
import { PaidSeriesPaywall } from '../monetization/PaidSeriesPaywall';
import { ProductVideoEmbed } from './ProductVideoEmbed';
import { VerifiedAuthorBadge } from '../profile/VerifiedAuthorBadge';
import { AuthorAvatar } from '../profile/AuthorAvatar';
import {
  isLikelyHTML,
  injectHeadingIDsAndExtractToC,
  sanitizeHTMLContent,
  slugifyHeading,
} from '../../utils/seoAnalyzer';
import {
  recordCategoryInterest,
} from '../../utils/interestTracker';
import { 
  Calendar, 
  Clock, 
  Heart, 
  Link as LinkIcon, 
  Check, 
  ChevronRight,
  Mail,
  MessageCircle,
  MessageSquare
} from 'lucide-react';

interface ArticleDetailProps {
  article: Article;
  onBack: () => void;
  onSelectArticle: (slug: string, options?: { fromRelated?: boolean }) => void;
  onSelectAuthor?: (identifier: string) => void;
  onSelectTag?: (tag: string) => void;
  allArticles: Article[];
  readSlugs?: string[];
  activeAds?: AdBanner[];
  paywallLimit?: number;
  seriesParts?: import('../../types').SeriesPartSummary[];
  currentUser?: User | null;
  authToken?: string;
  onLoginClick?: () => void;
  onRegisterClick?: () => void;
  onUpgradeClick?: () => void;
  onArticleLiked?: (articleId: string, likes: number, likedByMe: boolean) => void;
}

export const ArticleDetail: React.FC<ArticleDetailProps> = ({
  article,
  onBack,
  onSelectArticle,
  onSelectAuthor,
  onSelectTag,
  allArticles,
  readSlugs = [],
  activeAds = [],
  paywallLimit = 10,
  seriesParts = [],
  currentUser = null,
  authToken = '',
  onLoginClick,
  onRegisterClick,
  onUpgradeClick,
  onArticleLiked,
}) => {
  const cms = useSiteCMS();
  const [copied, setCopied] = useState(false);
  const [liked, setLiked] = useState<boolean>(Boolean(article.likedByMe));
  const [likeCount, setLikeCount] = useState<number>(article.likes || 0);
  const [liking, setLiking] = useState(false);
  const [commentCount, setCommentCount] = useState<number>(0);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);
  const isAdFree = currentUser?.subscriptionTier === 'premium';
  const [inArticleAdState, setInArticleAdState] = useState<{ resolved: boolean; adId?: string }>(() => ({
    resolved: Boolean(article.isLocked || isAdFree || !article.content?.trim()),
    adId: undefined,
  }));
  const [servedSidebarAdId, setServedSidebarAdId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setLiked(Boolean(article.likedByMe));
    setLikeCount(article.likes || 0);
  }, [article.id, article.likedByMe, article.likes]);

  // Catat minat kategori pembaca saat membuka artikel
  useEffect(() => {
    if (!article.category) return;
    const visitorId = localStorage.getItem('polindra_visitor_id') || '';
    recordCategoryInterest(article.category, 1, { authToken, visitorId });
  }, [article.id, article.category, authToken]);

  // Catat valid view untuk bagi hasil penulis setelah Member Premium membaca artikel berbayar selama 5 detik
  useEffect(() => {
    if (!authToken || !article.isPaid || article.isLocked || !isAdFree) return;
    const timer = window.setTimeout(() => {
      void fetch(`/api/articles/${encodeURIComponent(article.slug)}/valid-view`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [authToken, article.slug, article.isPaid, article.isLocked, isAdFree]);

  useEffect(() => {
    setInArticleAdState({
      resolved: Boolean(article.isLocked || isAdFree || !article.content?.trim()),
      adId: undefined,
    });
    setServedSidebarAdId(undefined);
  }, [article.id, article.isLocked, article.content, isAdFree]);

  const tocData = useMemo(() => injectHeadingIDsAndExtractToC(article.content), [article.content]);
  const [tocOpen, setTocOpen] = useState(true);

  // Sync <head> SEO metadata, canonical, robots, Open Graph, & JSON-LD
  useEffect(() => {
    const seo = article.seo || {};
    const effectiveTitle = seo.seoTitle || article.title;
    const effectiveDesc = seo.metaDescription || article.summary || '';
    const canonical = seo.canonicalUrl || `https://www.sardeka.my.id/${article.slug}/`;
    const isPreview = new URLSearchParams(window.location.search).has('previewToken');
    const shouldNoIndex = Boolean(seo.noIndex || isPreview);

    document.title = effectiveTitle;

    const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    upsertMeta('name', 'description', effectiveDesc);
    upsertMeta('name', 'robots', shouldNoIndex ? 'noindex, nofollow' : 'index, follow');
    upsertMeta('property', 'og:type', 'article');
    upsertMeta('property', 'og:title', seo.ogTitle || effectiveTitle);
    upsertMeta('property', 'og:description', seo.ogDescription || effectiveDesc);
    if (seo.ogImage || article.coverImage) {
      upsertMeta('property', 'og:image', seo.ogImage || article.coverImage);
    }

    let canonicalEl = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonical);

    const ldId = 'article-seo-jsonld';
    let ldEl = document.getElementById(ldId) as HTMLScriptElement | null;
    if (!ldEl) {
      ldEl = document.createElement('script');
      ldEl.id = ldId;
      ldEl.type = 'application/ld+json';
      document.head.appendChild(ldEl);
    }
    const siteOrigin = 'https://www.sardeka.my.id';
    const publisherLogo = resolveBrandFaviconURL(cms.brand.faviconUrl, siteOrigin);
    ldEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': seo.schemaType || 'BlogPosting',
      headline: effectiveTitle,
      description: effectiveDesc,
      image: seo.ogImage || article.coverImage || undefined,
      datePublished: article.publishedAt,
      dateModified: article.updatedAt || article.publishedAt,
      author: {
        '@type': 'Person',
        name: article.author?.name || 'Redaksi',
      },
      publisher: {
        '@type': 'Organization',
        name: cms.brand.siteName || 'ADT Blog',
        url: `${siteOrigin}/`,
        logo: {
          '@type': 'ImageObject',
          url: publisherLogo,
        },
      },
      mainEntityOfPage: canonical,
    });

    return () => {
      const script = document.getElementById(ldId);
      if (script) script.remove();
    };
  }, [article, cms.brand.faviconUrl, cms.brand.siteName]);

  // Allocate at most one distinct ad per AdBannerSlot on the page (never repeating InArticleAd/SidebarAd)
  const allocatedSlotAds = useMemo(() => {
    if (isAdFree || !inArticleAdState.resolved) {
      return {
        article_top: null,
        article_bottom: null,
        article_sidebar_top: null,
        article_sidebar_bottom: null,
      };
    }
    const excluded = new Set<string>();
    if (inArticleAdState.adId) excluded.add(inArticleAdState.adId);
    if (servedSidebarAdId) excluded.add(servedSidebarAdId);

    const pickUnique = (pl: AdPlacement) => {
      const picked = pickAdForSlot(
        activeAds,
        pl,
        article.category,
        true,
        article.slug,
        Array.from(excluded)
      );
      if (picked) excluded.add(picked.id);
      return picked || null;
    };

    return {
      article_top: pickUnique('article_top'),
      article_sidebar_top: pickUnique('article_sidebar_top'),
      article_bottom: pickUnique('article_bottom'),
      article_sidebar_bottom: pickUnique('article_sidebar_bottom'),
    };
  }, [
    activeAds,
    article.category,
    article.slug,
    isAdFree,
    inArticleAdState.resolved,
    inArticleAdState.adId,
    servedSidebarAdId,
  ]);

  const redirectToLogin = () => {
    if (onLoginClick) {
      onLoginClick();
    } else {
      window.location.assign('/login');
    }
  };

  const handleToggleLike = async () => {
    if (!authToken || !currentUser) {
      redirectToLogin();
      return;
    }
    if (liking) return;
    const prevLiked = liked;
    const prevCount = likeCount;
    const optimisticLiked = !prevLiked;
    const optimisticCount = Math.max(0, prevCount + (optimisticLiked ? 1 : -1));
    setLiked(optimisticLiked);
    setLikeCount(optimisticCount);
    setLiking(true);
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(article.slug)}/like`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}),
      });
      if (res.status === 401) {
        setLiked(prevLiked);
        setLikeCount(prevCount);
        redirectToLogin();
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui like');
      const nextLikes = typeof json.data?.likes === 'number' ? json.data.likes : optimisticCount;
      const nextLiked = typeof json.data?.liked === 'boolean' ? json.data.liked : optimisticLiked;
      setLikesAndNotify(nextLikes, nextLiked);
    } catch {
      setLiked(prevLiked);
      setLikeCount(prevCount);
    } finally {
      setLiking(false);
    }
  };

  const setLikesAndNotify = (nextLikes: number, nextLiked: boolean) => {
    setLikeCount(nextLikes);
    setLiked(nextLiked);
    onArticleLiked?.(article.id, nextLikes, nextLiked);
  };

  const getShareUrl = () => {
    if (typeof window === 'undefined') return `/${article.slug}/`;
    return `${window.location.origin}/${encodeURIComponent(article.slug)}/`;
  };

  const copyUrl = () => {
    navigator.clipboard.writeText(getShareUrl());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareToTwitter = () => {
    const url = encodeURIComponent(getShareUrl());
    const text = encodeURIComponent(article.title);
    window.open(`https://twitter.com/intent/tweet?text=${text}&url=${url}`, '_blank', 'noopener,noreferrer');
  };

  const shareToWhatsApp = () => {
    const text = encodeURIComponent(`*${article.title}*\n\nBaca artikel selengkapnya di ${cms.brand.siteName}: ${getShareUrl()}`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const shareToThreads = () => {
    const text = encodeURIComponent(`${article.title}\n${getShareUrl()}`);
    window.open(`https://www.threads.net/intent/post?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const shareToEmail = () => {
    const subject = encodeURIComponent(article.title);
    const body = encodeURIComponent(`Baca artikel ini di ${cms.brand.siteName}:\n${article.title}\n\n${getShareUrl()}`);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const shareToFacebook = () => {
    const url = encodeURIComponent(getShareUrl());
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${url}`, '_blank', 'noopener,noreferrer');
  };

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail) return;
    try {
      await fetch('/api/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail, source: 'article' }),
      });
    } catch {
      // keep UX smooth
    }
    setNewsletterSubscribed(true);
    setTimeout(() => {
      setNewsletterEmail('');
      setNewsletterSubscribed(false);
    }, 4000);
  };

  const formattedDate = new Date(article.publishedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  // Render markdown-like content cleanly matching the screenshot typography & hierarchy
  const renderFormattedContent = (content: string) => {
    if (!content) return null;

    // Normalize newlines and break into lines
    const rawLines = content.replace(/\r\n/g, '\n').split('\n');

    type Block =
      | { type: 'h2'; text: string }
      | { type: 'h3'; text: string }
      | { type: 'h4'; text: string }
      | { type: 'hr' }
      | { type: 'quote'; text: string }
      | { type: 'ul'; items: string[] }
      | { type: 'ol'; items: string[] }
      | { type: 'p'; text: string };

    const blocks: Block[] = [];
    let currentParagraph: string[] = [];
    let currentList: { type: 'ul' | 'ol'; items: string[] } | null = null;

    const flushParagraph = () => {
      if (currentParagraph.length > 0) {
        blocks.push({ type: 'p', text: currentParagraph.join(' ') });
        currentParagraph = [];
      }
    };

    const flushList = () => {
      if (currentList) {
        blocks.push(currentList);
        currentList = null;
      }
    };

    const flushAll = () => {
      flushParagraph();
      flushList();
    };

    for (let i = 0; i < rawLines.length; i++) {
      const trimmed = rawLines[i].trim();

      if (!trimmed) {
        flushAll();
        continue;
      }

      // Horizontal Divider
      if (trimmed === '---') {
        flushAll();
        blocks.push({ type: 'hr' });
        continue;
      }

      // Heading 2 (## Title or # Title)
      if (/^#{1,2}\s+/.test(trimmed)) {
        flushAll();
        blocks.push({ type: 'h2', text: trimmed.replace(/^#{1,2}\s+/, '') });
        continue;
      }

      // Heading 3 (### Title)
      if (/^#{3}\s+/.test(trimmed)) {
        flushAll();
        blocks.push({ type: 'h3', text: trimmed.replace(/^#{3}\s+/, '') });
        continue;
      }

      // Heading 4 (#### Title)
      if (/^#{4}\s+/.test(trimmed)) {
        flushAll();
        blocks.push({ type: 'h4', text: trimmed.replace(/^#{4}\s+/, '') });
        continue;
      }

      // Blockquote (> Quote text)
      if (/^>\s+/.test(trimmed)) {
        flushAll();
        blocks.push({ type: 'quote', text: trimmed.replace(/^>\s+/, '') });
        continue;
      }

      // Bullet List Item (- , * , • )
      if (/^[-*•]\s+/.test(trimmed)) {
        flushParagraph();
        const itemText = trimmed.replace(/^[-*•]\s+/, '');
        if (currentList && currentList.type === 'ul') {
          currentList.items.push(itemText);
        } else {
          flushList();
          currentList = { type: 'ul', items: [itemText] };
        }
        continue;
      }

      // Numbered List Item (1. , 2. )
      if (/^\d+\.\s+/.test(trimmed)) {
        flushParagraph();
        const itemText = trimmed.replace(/^\d+\.\s+/, '');
        if (currentList && currentList.type === 'ol') {
          currentList.items.push(itemText);
        } else {
          flushList();
          currentList = { type: 'ol', items: [itemText] };
        }
        continue;
      }

      // Normal text line
      if (currentList) {
        flushList();
      }
      currentParagraph.push(trimmed);
    }

    flushAll();

    let middleInsertIdx = -1;
    if (!article.isLocked) {
      let seenP = 0;
      let lastPIdx = -1;
      for (let i = 0; i < blocks.length; i++) {
        if (blocks[i].type === 'p') {
          seenP++;
          lastPIdx = i;
          if (seenP === 3) {
            middleInsertIdx = i;
            break;
          }
        }
      }
      if (middleInsertIdx === -1 && blocks.length > 0) {
        middleInsertIdx = lastPIdx !== -1 ? lastPIdx : blocks.length - 1;
      }
    }

    return (
      <div className="article-content space-y-1">
        {blocks.map((block, idx) => {
          let node: React.ReactNode = null;

          // Section Heading (H2) - e.g. "Scalable Growth Fundamentals"
          if (block.type === 'h2') {
            node = (
              <h2
                id={slugifyHeading(block.text)}
                className="text-xl sm:text-2xl font-bold text-[#101828] tracking-tight mt-8 mb-3 leading-snug scroll-mt-24"
              >
                {renderInlineText(block.text)}
              </h2>
            );
          } else if (block.type === 'h3') {
            node = (
              <h3
                id={slugifyHeading(block.text)}
                className="text-lg sm:text-[19px] font-bold text-[#101828] tracking-tight mt-7 mb-2.5 leading-snug scroll-mt-24"
              >
                {renderInlineText(block.text)}
              </h3>
            );
          } else if (block.type === 'h4') {
            node = (
              <h4
                className="text-base sm:text-[17px] font-bold text-[#101828] tracking-tight mt-5 mb-2 leading-snug"
              >
                {renderInlineText(block.text)}
              </h4>
            );
          } else if (block.type === 'hr') {
            node = <hr className="my-8 border-[#EAECF0]" />;
          } else if (block.type === 'quote') {
            node = (
              <blockquote
                className="border-l-4 border-indigo-500 pl-4 py-2 my-4 italic text-[#344054] bg-[#F9FAFB] rounded-r text-[15px] sm:text-base leading-relaxed"
              >
                {renderInlineText(block.text)}
              </blockquote>
            );
          } else if (block.type === 'ul') {
            node = (
              <ul className="my-3 space-y-2 pl-1 mb-5">
                {block.items.map((item, itemIdx) => (
                  <li
                    key={itemIdx}
                    className="flex items-start gap-2.5 text-[#475467] text-[15px] sm:text-base leading-[1.65] font-normal"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#475467] mt-2 shrink-0" />
                    <span>{renderInlineText(item)}</span>
                  </li>
                ))}
              </ul>
            );
          } else if (block.type === 'ol') {
            node = (
              <ol
                className="my-3 space-y-2.5 pl-5 list-decimal text-[#475467] text-[15px] sm:text-base leading-[1.65] font-normal mb-5"
              >
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="pl-1">
                    {renderInlineText(item)}
                  </li>
                ))}
              </ol>
            );
          } else {
            node = (
              <p
                className="text-[#475467] text-[15px] sm:text-base leading-[1.7] font-normal my-3.5"
              >
                {renderInlineText(block.text)}
              </p>
            );
          }

          if (!article.isLocked && !isAdFree && idx === middleInsertIdx) {
            return (
              <React.Fragment key={idx}>
                {node}
                <InArticleAd
                  category={article.category}
                  articleSlug={article.slug}
                  onAdLoaded={(adId) => setInArticleAdState({ resolved: true, adId })}
                />
                <CampaignAdSlot
                  placementKey="article_in_content"
                  articleSlug={article.slug}
                />
              </React.Fragment>
            );
          }

          return <React.Fragment key={idx}>{node}</React.Fragment>;
        })}
      </div>
    );
  };

  // Helper for bold text
  const renderInlineText = (text: string) => {
    const parts = text.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={index} className="font-semibold text-[#101828]">{part.slice(2, -2)}</strong>;
      }
      return part;
    });
  };

  // 3 Related Articles for sidebar (prioritize unread & same category)
  const relatedArticles = useMemo(() => {
    const readSet = new Set(readSlugs);
    const candidates = allArticles.filter(
      (a) => a.id !== article.id && a.slug !== article.slug && (!a.status || a.status === 'published')
    );
    return [...candidates]
      .sort((a, b) => {
        const aUnread = !readSet.has(a.slug) ? 1 : 0;
        const bUnread = !readSet.has(b.slug) ? 1 : 0;
        if (aUnread !== bUnread) return bUnread - aUnread;
        const aSameCat = a.category === article.category ? 1 : 0;
        const bSameCat = b.category === article.category ? 1 : 0;
        if (aSameCat !== bSameCat) return bSameCat - aSameCat;
        return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      })
      .slice(0, 3);
  }, [allArticles, article.id, article.slug, article.category, readSlugs]);

  // Primary Tags from article + fallbacks
  const primaryTags = article.tags && article.tags.length > 0
    ? article.tags
    : ['Scalable Growth', 'Leadership', 'Revenue Growth', 'Operations', 'Performance Management', 'Market Expansion'];

  const engagementActions = (
    <div className="inline-flex items-center rounded-full border border-[#EAECF0] bg-[#F9FAFB] p-0.5 shrink-0">
      <button
        type="button"
        disabled={liking}
        onClick={handleToggleLike}
        aria-pressed={liked}
        className={`min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
          liked
            ? 'bg-rose-50 text-rose-600 shadow-2xs ring-1 ring-rose-200/80'
            : 'text-[#475467] hover:text-rose-600 hover:bg-white'
        }`}
        title={!currentUser ? 'Masuk untuk menyukai artikel' : liked ? 'Batalkan suka' : 'Sukai artikel ini'}
        aria-label={!currentUser ? 'Masuk untuk menyukai artikel' : liked ? 'Batalkan suka' : 'Sukai artikel ini'}
      >
        <Heart className={`w-3.5 h-3.5 transition-transform active:scale-125 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
        <span className="tabular-nums">{likeCount.toLocaleString('id-ID')}</span>
      </button>
      <span className="w-px h-4 bg-[#E4E7EC]" aria-hidden="true" />
      <a
        href="#komentar"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('komentar')?.scrollIntoView({ behavior: 'smooth' });
        }}
        className="min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-full text-xs font-semibold text-[#475467] hover:text-[#101828] hover:bg-white transition-all cursor-pointer"
        title="Lihat komentar"
        aria-label={`Lihat ${commentCount} komentar`}
      >
        <MessageSquare className="w-3.5 h-3.5" />
        <span className="tabular-nums">{commentCount}</span>
      </a>
    </div>
  );

  return (
    <div className="py-4 sm:py-10 bg-[#FFFFFF]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Main 2-Column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14">
          
          {/* LEFT COLUMN: Main Article Details */}
          <div className="lg:col-span-8 min-w-0">
            
            {/* Breadcrumbs: Home > Our Blogs > Category */}
            <nav className="flex flex-wrap items-center gap-1.5 text-xs sm:text-[13px] text-[#667085] font-medium mb-3 sm:mb-4 select-none">
              <a
                href="/"
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                    e.preventDefault();
                    onBack();
                  }
                }}
                className="hover:text-[#101828] transition-colors cursor-pointer py-1"
              >
                Home
              </a>
              <ChevronRight className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
              <a
                href="/"
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                    e.preventDefault();
                    onBack();
                  }
                }}
                className="hover:text-[#101828] transition-colors cursor-pointer py-1"
              >
                Our Blogs
              </a>
              <ChevronRight className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
              <span className="text-[#101828] font-semibold">
                {article.category}
              </span>
            </nav>

            {/* Article Main Title */}
            <h1 className="text-2xl sm:text-4xl lg:text-[42px] font-bold text-[#101828] tracking-tight leading-[1.2] mb-4 sm:mb-5 break-words">
              {article.title}
            </h1>

            {/* Metadata Bar: Author, Category, Read Time, Date, Like & Comment */}
            <div className="py-3 mb-5 sm:mb-6 border-y border-[#EAECF0]">
              {/* Desktop: single horizontal bar */}
              <div className="hidden sm:flex items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-sm text-[#475467] min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectAuthor?.(article.submittedBy || article.author.name)}
                    className={`flex items-center gap-2 min-w-0 text-left ${onSelectAuthor ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                  >
                    <AuthorAvatar
                      src={article.author.avatar}
                      name={article.author.name}
                      sizeClass="w-7 h-7"
                    />
                    <span className="inline-flex items-center gap-0.5 min-w-0">
                      <span className="font-semibold text-[#101828] truncate">
                        {article.author.name}
                      </span>
                      <VerifiedAuthorBadge verified={article.author.verified} size="sm" tooltipAlign="left" />
                    </span>
                  </button>
                  <span className="text-[#D0D5DD]" aria-hidden="true">·</span>
                  <span className="font-medium text-[#475467]">{article.category}</span>
                  <span className="text-[#D0D5DD]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5 text-[#667085] whitespace-nowrap">
                    <Clock className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
                    <span>{article.readTime}</span>
                  </span>
                  <span className="text-[#D0D5DD]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5 text-[#667085] whitespace-nowrap">
                    <Calendar className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
                    <span>{formattedDate}</span>
                  </span>
                </div>
                {engagementActions}
              </div>

              {/* Mobile: 2 tidy rows — Author + Category on top, ReadTime + Date left & Like + Comment pill right */}
              <div className="sm:hidden space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectAuthor?.(article.submittedBy || article.author.name)}
                    className={`flex items-center gap-2 min-w-0 text-left ${onSelectAuthor ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                  >
                    <AuthorAvatar
                      src={article.author.avatar}
                      name={article.author.name}
                      sizeClass="w-7 h-7"
                    />
                    <span className="inline-flex items-center gap-0.5 min-w-0">
                      <span className="text-xs font-semibold text-[#101828] truncate">
                        {article.author.name}
                      </span>
                      <VerifiedAuthorBadge verified={article.author.verified} size="sm" tooltipAlign="left" />
                    </span>
                  </button>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] text-[11px] font-semibold shrink-0">
                    {article.category}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F2F4F7]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#667085] min-w-0">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
                      <span>{article.readTime}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <Calendar className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
                      <span>{formattedDate}</span>
                    </span>
                  </div>
                  {engagementActions}
                </div>
              </div>
            </div>

            {/* Prominent Rounded Featured Cover Image */}
            <figure className="mb-6 sm:mb-8">
              <div className="rounded-2xl sm:rounded-3xl overflow-hidden aspect-[16/10] sm:aspect-[16/9] shadow-xs bg-gray-100 border border-[#EAECF0]/60">
                <img
                  src={article.coverImage}
                  alt={article.coverAlt || article.title}
                  className="w-full h-full object-cover"
                />
              </div>
              {article.coverCaption && (
                <figcaption className="mt-2 text-center text-xs text-[#667085] italic">
                  {article.coverCaption}
                </figcaption>
              )}
            </figure>

            {/* Automatic Table of Contents (>= 2 H2 headings, placed before content on mobile & desktop) */}
            {tocData.h2Count >= 2 && (
              <nav
                aria-label="Daftar Isi"
                className="mb-6 rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#101828]">
                    Daftar Isi
                  </span>
                  <button
                    type="button"
                    onClick={() => setTocOpen((v) => !v)}
                    className="text-xs font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                  >
                    {tocOpen ? 'Sembunyikan' : 'Tampilkan'}
                  </button>
                </div>
                {tocOpen && (
                  <ol className="mt-3 space-y-1.5 text-sm">
                    {tocData.headings.map((h) => (
                      <li key={h.id} className={h.level === 3 ? 'pl-4 text-xs' : 'font-medium'}>
                        <a
                          href={`#${h.id}`}
                          className="text-[#344054] hover:text-[var(--brand-accent)] transition-colors"
                        >
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ol>
                )}
              </nav>
            )}

            {/* Ad Slot: Article Top */}
            <AdBannerSlot
              ads={activeAds}
              forcedAd={allocatedSlotAds.article_top}
              placement="article_top"
              category={article.category}
              articleSlug={article.slug}
              className="mb-6 sm:mb-7"
            />
            {!isAdFree && (
              <CampaignAdSlot
                placementKey="article_top"
                articleSlug={article.slug}
                className="hidden md:flex mb-6"
              />
            )}

            {/* Formatted Article Content */}
            <div className="article-body break-words">
              {isLikelyHTML(article.content) ? (
                <div
                  className="space-y-4 text-[#344054] text-base sm:text-[17px] leading-[1.75] [&_h2]:text-xl [&_h2]:sm:text-2xl [&_h2]:font-bold [&_h2]:text-[#101828] [&_h2]:mt-8 [&_h2]:mb-3 [&_h2]:scroll-mt-24 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-[#101828] [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:scroll-mt-24 [&_p]:mb-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-1.5 [&_blockquote]:border-l-4 [&_blockquote]:border-[var(--brand-accent)] [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-[#475467] [&_a]:text-[var(--brand-accent)] [&_a]:underline [&_img]:rounded-2xl [&_img]:my-5 [&_img]:border [&_img]:border-[#EAECF0] [&_pre]:bg-slate-900 [&_pre]:text-slate-100 [&_pre]:p-4 [&_pre]:rounded-xl [&_pre]:overflow-x-auto"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHTMLContent(tocData.html),
                  }}
                />
              ) : (
                renderFormattedContent(article.content)
              )}
            </div>

            {!article.isLocked && article.productVideoUrl && (
              <ProductVideoEmbed url={article.productVideoUrl} title={article.title} />
            )}

            {article.isLocked &&
              (article.lockedReason === 'paid' ? (
                <PaidSeriesPaywall
                  seriesTitle={article.seriesTitle}
                  seriesOrder={article.seriesOrder}
                  currentUser={currentUser}
                  parts={seriesParts}
                  onLoginClick={onLoginClick || (() => {})}
                  onRegisterClick={onRegisterClick || (() => {})}
                  onSelectSlug={onSelectArticle}
                  onUpgradeClick={onUpgradeClick}
                />
              ) : (
                <MeteredPaywallModal
                  freeLimit={paywallLimit}
                  onLoginClick={onLoginClick || (() => {})}
                  onRegisterClick={onRegisterClick || (() => {})}
                  onBackClick={onBack}
                />
              ))}

            {article.seriesSlug && seriesParts.length > 0 && (
              <SeriesNavigation
                seriesTitle={article.seriesTitle || article.title}
                currentSlug={article.slug}
                parts={seriesParts}
                hasPaidAccess={Boolean(
                  currentUser &&
                    (currentUser.role === 'admin' ||
                      currentUser.role === 'super_admin' ||
                      currentUser.role === 'penulis' ||
                      currentUser.subscriptionTier === 'premium' ||
                      (article.submittedBy && article.submittedBy === currentUser.id))
                )}
                onSelectSlug={onSelectArticle}
                mode="pager"
              />
            )}

            {/* Comments & Replies (Wajib Login untuk Komen & Like) */}
            {!article.isLocked && (
              <ArticleComments
                slug={article.slug}
                articleAuthorId={article.submittedBy}
                currentUser={currentUser}
                authToken={authToken}
                onLoginClick={onLoginClick}
                onRegisterClick={onRegisterClick}
                onCommentCountChange={setCommentCount}
              />
            )}

            {/* Ad Slot: Article Bottom */}
            {!article.isLocked && (
              <AdBannerSlot
                ads={activeAds}
                forcedAd={allocatedSlotAds.article_bottom}
                placement="article_bottom"
                category={article.category}
                articleSlug={article.slug}
                className="mt-8 sm:mt-10"
              />
            )}

          </div>

          {/* RIGHT COLUMN: Sidebar (Share, Tags, Related, Newsletter) */}
          <div className="lg:col-span-4 min-w-0 pt-8 border-t border-[#EAECF0] lg:pt-0 lg:border-t-0">
            <aside className="lg:sticky lg:top-24 space-y-7 sm:space-y-8">
              
              {/* Ad Slot: Sidebar Top (Desktop Right Column) */}
              <AdBannerSlot
                ads={activeAds}
                forcedAd={allocatedSlotAds.article_sidebar_top}
                placement="article_sidebar_top"
                category={article.category}
                articleSlug={article.slug}
              />
              {!isAdFree && (
                <>
                  <CampaignAdSlot
                    placementKey="article_sidebar_premium"
                    articleSlug={article.slug}
                    className="hidden lg:flex"
                  />
                  <CampaignAdSlot
                    placementKey="article_sidebar_top"
                    articleSlug={article.slug}
                    className="hidden lg:flex"
                  />
                </>
              )}

              {/* 1. Share on Social Media */}
              <div>
                <h3 className="text-xs font-semibold text-[#667085] uppercase tracking-wider mb-3">
                  Share on Social Media
                </h3>
                <div className="flex flex-wrap items-center gap-2.5">
                  
                  {/* X (Twitter) */}
                  <button
                    type="button"
                    onClick={shareToTwitter}
                    title="Bagikan ke X"
                    aria-label="Bagikan ke X"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-black hover:text-black flex items-center justify-center text-[#475467] hover:bg-gray-50 transition-all cursor-pointer shadow-2xs"
                  >
                    <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  </button>

                  {/* WhatsApp */}
                  <button
                    type="button"
                    onClick={shareToWhatsApp}
                    title="Bagikan ke WhatsApp"
                    aria-label="Bagikan ke WhatsApp"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-emerald-500 hover:text-emerald-600 flex items-center justify-center text-[#475467] hover:bg-emerald-50 transition-all cursor-pointer shadow-2xs"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>

                  {/* Threads */}
                  <button
                    type="button"
                    onClick={shareToThreads}
                    title="Bagikan ke Threads"
                    aria-label="Bagikan ke Threads"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-black hover:text-black flex items-center justify-center text-[#475467] hover:bg-gray-50 transition-all cursor-pointer shadow-2xs"
                  >
                    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.781 3.63 2.695 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 7.847c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221Z" />
                    </svg>
                  </button>

                  {/* Email */}
                  <button
                    type="button"
                    onClick={shareToEmail}
                    title="Bagikan via Email"
                    aria-label="Bagikan via Email"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-amber-500 hover:text-amber-600 flex items-center justify-center text-[#475467] hover:bg-amber-50 transition-all cursor-pointer shadow-2xs"
                  >
                    <Mail className="w-4 h-4" />
                  </button>

                  {/* Facebook */}
                  <button
                    type="button"
                    onClick={shareToFacebook}
                    title="Bagikan ke Facebook"
                    aria-label="Bagikan ke Facebook"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-[#1877F2] hover:text-[#1877F2] flex items-center justify-center text-[#475467] hover:bg-blue-50 transition-all cursor-pointer shadow-2xs"
                  >
                    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12Z" />
                    </svg>
                  </button>

                  {/* Copy Link */}
                  <button
                    type="button"
                    onClick={copyUrl}
                    title="Salin Tautan Artikel"
                    aria-label="Salin Tautan Artikel"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-[#101828] hover:text-[#101828] flex items-center justify-center text-[#475467] hover:bg-gray-50 transition-all cursor-pointer shadow-2xs relative"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <LinkIcon className="w-4 h-4" />}
                  </button>

                  {copied && (
                    <span className="text-xs text-emerald-600 font-semibold animate-in fade-in">
                      Tersalin!
                    </span>
                  )}

                </div>
              </div>

              {/* 2. All Tags (Primary) */}
              <div>
                <h3 className="text-xs font-semibold text-[#667085] uppercase tracking-wider mb-3">
                  All Tags
                </h3>
                <div className="flex flex-wrap gap-2">
                  {primaryTags.map((tag, i) => (
                    <button
                      type="button"
                      key={i}
                      onClick={() => onSelectTag?.(tag)}
                      className="inline-block px-3 py-1.5 rounded-lg bg-[#F2F4F7] hover:bg-[#E4E7EC] text-xs font-medium text-[#344054] transition-colors cursor-pointer select-none"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              {/* Rotated Sponsor Ad: Sidebar (High-Visibility Above Related Blogs) */}
              {!isAdFree && (
                <SidebarAd
                  category={article.category}
                  articleSlug={article.slug}
                  ready={inArticleAdState.resolved}
                  excludeId={inArticleAdState.adId}
                  onAdLoaded={setServedSidebarAdId}
                />
              )}

              {/* 3. Related Blogs */}
              {relatedArticles.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-[#667085] uppercase tracking-wider mb-3.5">
                    Related Blogs
                  </h3>
                  <div className="space-y-4">
                    {relatedArticles.map((rel) => {
                      const relDate = new Date(rel.publishedAt).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      });

                      return (
                        <a
                          key={rel.id}
                          href={`/${rel.slug}/`}
                          onClick={(e) => {
                            if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                              e.preventDefault();
                              onSelectArticle(rel.slug, { fromRelated: true });
                            }
                          }}
                          className="group flex items-center gap-3.5 p-1 rounded-xl hover:bg-gray-50 transition-colors"
                        >
                          <img
                            src={rel.coverImage}
                            alt={rel.title}
                            className="w-16 h-16 rounded-xl object-cover shrink-0 bg-gray-100 group-hover:opacity-90 transition-opacity"
                          />
                          <div className="flex-1 min-w-0">
                            <span className="flex items-center gap-1.5 text-[11px] text-[#667085] font-medium mb-1">
                              <Calendar className="w-3 h-3 text-[#98A2B3]" />
                              <span>{relDate}</span>
                            </span>
                            <h4 className="text-xs sm:text-sm font-bold text-[#101828] group-hover:text-black group-hover:underline line-clamp-2 leading-snug">
                              {rel.title}
                            </h4>
                          </div>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Newsletter Card */}
              <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#EAECF0] shadow-xs">
                <h3 className="text-xl font-bold text-[#101828] tracking-tight mb-2">
                  {cms.landing.newsletterTitle}
                </h3>
                <p className="text-xs sm:text-sm text-[#475467] leading-relaxed mb-4">
                  {cms.landing.newsletterSubtitle}
                </p>

                <form onSubmit={handleNewsletterSubmit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                      Email
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="w-4 h-4 text-[#98A2B3] absolute left-3 pointer-events-none" />
                      <input
                        type="email"
                        placeholder={cms.landing.newsletterPlaceholder}
                        value={newsletterEmail}
                        onChange={(e) => setNewsletterEmail(e.target.value)}
                        required
                        className="w-full min-h-[44px] pl-9 pr-3.5 py-2 text-base sm:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full min-h-[44px] py-2.5 bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold rounded-xl transition-all shadow-xs cursor-pointer active:scale-98"
                  >
                    {cms.landing.newsletterButton}
                  </button>

                  {newsletterSubscribed && (
                    <p className="text-xs text-emerald-600 font-medium text-center pt-1">
                      ✓ Thank you! You've successfully subscribed.
                    </p>
                  )}
                </form>
              </div>

              {/* Ad Slot: Sidebar Bottom Sticky (Desktop Right Column) */}
              <AdBannerSlot
                ads={activeAds}
                forcedAd={allocatedSlotAds.article_sidebar_bottom}
                placement="article_sidebar_bottom"
                category={article.category}
                articleSlug={article.slug}
              />

            </aside>
          </div>

        </div>

      </div>
    </div>
  );
};