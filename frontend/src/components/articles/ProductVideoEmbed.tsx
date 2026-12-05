import React from 'react';
import { PlayCircle, ExternalLink } from 'lucide-react';
import { resolveProductVideoUrl } from '../../utils/videoEmbed';

interface ProductVideoEmbedProps {
  url?: string | null;
  title?: string;
  compact?: boolean;
}

export const ProductVideoEmbed: React.FC<ProductVideoEmbedProps> = ({
  url,
  title = 'Video Produk',
  compact = false,
}) => {
  const resolved = resolveProductVideoUrl(url);
  if (!resolved) return null;

  return (
    <section
      aria-label="Video Produk"
      className={
        compact
          ? 'rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden'
          : 'my-8 rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] overflow-hidden shadow-2xs'
      }
    >
      <div
        className={`flex items-center justify-between gap-2 border-b border-[#EAECF0] bg-white ${
          compact ? 'px-3 py-2' : 'px-4 sm:px-5 py-3'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white flex items-center justify-center shrink-0">
            <PlayCircle className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-[#101828] truncate">
              Video Produk
            </div>
            <div className="text-[11px] text-[#667085] truncate">
              Sumber: {resolved.providerLabel}
            </div>
          </div>
        </div>
        {resolved.sourceUrl && (
          <a
            href={resolved.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[11px] font-semibold text-[#344054] shrink-0"
          >
            <span>Buka</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {resolved.kind === 'iframe' && (
        <div className="aspect-video w-full bg-black">
          <iframe
            src={resolved.embedUrl}
            title={title}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="w-full h-full border-0"
          />
        </div>
      )}

      {resolved.kind === 'video' && (
        <div className="aspect-video w-full bg-black">
          <video
            src={resolved.embedUrl}
            controls
            playsInline
            preload="metadata"
            className="w-full h-full"
          />
        </div>
      )}

      {resolved.kind === 'link' && (
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#101828] truncate">{resolved.sourceUrl}</p>
            <p className="text-[11px] text-[#667085] mt-0.5">
              Klik tombol di samping untuk memutar video produk di {resolved.providerLabel}.
            </p>
          </div>
          <a
            href={resolved.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold shrink-0"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Tonton Video</span>
          </a>
        </div>
      )}
    </section>
  );
};
