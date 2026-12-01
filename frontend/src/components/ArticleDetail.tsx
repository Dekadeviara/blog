import React, { useState, useEffect, useMemo } from 'react';
import type { Article, AdBanner, AdPlacement, User } from '../types';
import { useSiteCMS } from '../context/SiteCMSContext';
import { getOrCreateVisitorId } from '../utils/visitorId';
import { AdBannerSlot, pickAdForSlot } from './AdSlots';
import { InArticleAd } from './InArticleAd';
import { SidebarAd } from './SidebarAd';
import { MeteredPaywallModal } from './MeteredPaywallModal';
import { SeriesNavigation } from './SeriesNavigation';
import { PaidSeriesPaywall } from './PaidSeriesPaywall';
import { 
  Calendar, 
  Clock, 
  Heart, 
  Link as LinkIcon, 
  Check, 
  ChevronRight,
  Mail,
  MessageCircle
} from 'lucide-react';

interface ArticleDetailProps {
  article: Article;
  onBack: () => void;
  onSelectArticle: (slug: string) => void;
  onSelectTag?: (tag: string) => void;
  allArticles: Article[];
  activeAds?: AdBanner[];
  paywallLimit?: number;
  seriesParts?: import('../types').SeriesPartSummary[];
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
  onSelectTag,
  allArticles,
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

  const handleToggleLike = async () => {
    if (liking) return;
    const prevLiked = liked;
    const prevCount = likeCount;
    const optimisticLiked = !prevLiked;
    const optimisticCount = Math.max(0, prevCount + (optimisticLiked ? 1 : -1));
    setLiked(optimisticLiked);
    setLikeCount(optimisticCount);
    setLiking(true);
    try {
      const visitorId = getOrCreateVisitorId();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      if (visitorId) headers['X-Visitor-Id'] = visitorId;
      const res = await fetch(`/api/articles/${encodeURIComponent(article.slug)}/like`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ visitorId }),
      });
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

  const copyUrl = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareToWhatsApp = () => {
    const text = encodeURIComponent(`*${article.title}*\n\nBaca artikel selengkapnya di ${cms.brand.siteName}: ${window.location.href}`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const shareToLinkedIn = () => {
    window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(window.location.href)}`, '_blank');
  };

  const shareToTwitter = () => {
    const text = encodeURIComponent(`${article.title}`);
    window.open(`https://twitter.com/intent/tweet?text=${text}&url=${encodeURIComponent(window.location.href)}`, '_blank');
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
                className="text-xl sm:text-2xl font-bold text-[#101828] tracking-tight mt-8 mb-3 leading-snug"
              >
                {renderInlineText(block.text)}
              </h2>
            );
          } else if (block.type === 'h3') {
            node = (
              <h3
                className="text-lg sm:text-[19px] font-bold text-[#101828] tracking-tight mt-7 mb-2.5 leading-snug"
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

  // 3 Related Articles for sidebar
  const relatedArticles = allArticles
    .filter(a => a.id !== article.id)
    .slice(0, 3);

  // Primary Tags from article + fallbacks
  const primaryTags = article.tags && article.tags.length > 0
    ? article.tags
    : ['Scalable Growth', 'Leadership', 'Revenue Growth', 'Operations', 'Performance Management', 'Market Expansion'];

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

            {/* Metadata Bar: Author, Category, Read Time, Date, Bookmark */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-2.5 sm:py-3 mb-5 sm:mb-6 border-b border-[#EAECF0]">
              
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-6 text-xs sm:text-sm text-[#475467]">
                
                {/* Author Info */}
                <div className="flex items-center gap-2">
                  <img 
                    src={article.author.avatar} 
                    alt={article.author.name}
                    className="w-7 h-7 rounded-full object-cover ring-1 ring-black/5 shrink-0" 
                  />
                  <span className="font-semibold text-[#101828]">
                    {article.author.name}
                  </span>
                </div>

                {/* Category */}
                <span className="font-medium text-[#475467]">
                  {article.category}
                </span>

                {/* Read Time */}
                <span className="flex items-center gap-1.5 text-[#667085]">
                  <Clock className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
                  <span>{article.readTime}</span>
                </span>

                {/* Published Date */}
                <span className="flex items-center gap-1.5 text-[#667085]">
                  <Calendar className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
                  <span>{formattedDate}</span>
                </span>

              </div>

              {/* Persistent Article Like Button */}
              <button
                type="button"
                disabled={liking}
                onClick={handleToggleLike}
                aria-pressed={liked}
                className={`min-h-[38px] px-3 py-1.5 inline-flex items-center gap-1.5 rounded-full border transition-colors cursor-pointer ml-auto text-xs font-semibold ${
                  liked
                    ? 'bg-rose-50 border-rose-200 text-rose-600'
                    : 'bg-white border-[#EAECF0] text-[#475467] hover:border-rose-200 hover:text-rose-600'
                }`}
                title={liked ? 'Batalkan suka' : 'Sukai artikel ini'}
                aria-label={liked ? 'Batalkan suka' : 'Sukai artikel ini'}
              >
                <Heart className={`w-4 h-4 transition-transform active:scale-125 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                <span>{likeCount.toLocaleString('id-ID')}</span>
              </button>

            </div>

            {/* Prominent Rounded Featured Cover Image */}
            <div className="rounded-2xl sm:rounded-3xl overflow-hidden aspect-[16/10] sm:aspect-[16/9] shadow-xs mb-6 sm:mb-8 bg-gray-100 border border-[#EAECF0]/60">
              <img 
                src={article.coverImage} 
                alt={article.title}
                className="w-full h-full object-cover" 
              />
            </div>

            {/* Ad Slot: Article Top */}
            <AdBannerSlot
              ads={activeAds}
              forcedAd={allocatedSlotAds.article_top}
              placement="article_top"
              category={article.category}
              articleSlug={article.slug}
              className="mb-6 sm:mb-7"
            />

            {/* Formatted Article Content */}
            <div className="article-body break-words">
              {renderFormattedContent(article.content)}
            </div>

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

              {/* 1. Share on Social Media */}
              <div>
                <h3 className="text-xs font-semibold text-[#667085] uppercase tracking-wider mb-3">
                  Share on Social Media
                </h3>
                <div className="flex flex-wrap items-center gap-2.5">
                  
                  {/* WhatsApp */}
                  <button
                    onClick={shareToWhatsApp}
                    title="Bagikan ke WhatsApp"
                    aria-label="Bagikan ke WhatsApp"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-emerald-500 hover:text-emerald-600 flex items-center justify-center text-[#475467] hover:bg-emerald-50 transition-all cursor-pointer shadow-2xs"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>

                  {/* Twitter / X */}
                  <button
                    onClick={shareToTwitter}
                    title="Bagikan ke X (Twitter)"
                    aria-label="Bagikan ke X"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-black hover:text-black flex items-center justify-center text-[#475467] hover:bg-gray-50 transition-all cursor-pointer shadow-2xs"
                  >
                    <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  </button>

                  {/* LinkedIn */}
                  <button
                    onClick={shareToLinkedIn}
                    title="Bagikan ke LinkedIn"
                    aria-label="Bagikan ke LinkedIn"
                    className="w-10 h-10 rounded-full border border-[#EAECF0] hover:border-[#0A66C2] hover:text-[#0A66C2] flex items-center justify-center text-[#475467] hover:bg-blue-50 transition-all cursor-pointer shadow-2xs"
                  >
                    <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76c-.97 0-1.75-.79-1.75-1.76s.78-1.76 1.75-1.76 1.75.79 1.75 1.76-.78 1.76-1.75 1.76m1.39 9.74v-8.37H5.07v8.37h2.78z" />
                    </svg>
                  </button>

                  {/* Copy Link */}
                  <button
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
                          href={`/article/${rel.slug}`}
                          onClick={(e) => {
                            if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                              e.preventDefault();
                              onSelectArticle(rel.slug);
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
                    className="w-full min-h-[44px] py-2.5 bg-[#0C111D] hover:bg-[#1D2939] text-white text-sm font-semibold rounded-xl transition-all shadow-xs cursor-pointer active:scale-98"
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