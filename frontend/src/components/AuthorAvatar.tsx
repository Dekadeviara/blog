import React, { useState } from 'react';

interface AuthorAvatarProps {
  src?: string | null;
  name: string;
  sizeClass?: string;
  className?: string;
  darkSurface?: boolean;
}

function getAuthorInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export const AuthorAvatar: React.FC<AuthorAvatarProps> = ({
  src,
  name,
  sizeClass = 'w-7 h-7',
  className = '',
  darkSurface = false,
}) => {
  const trimmed = (src || '').trim();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const broken = Boolean(trimmed && failedSrc === trimmed);

  if (trimmed && !broken) {
    return (
      <img
        src={trimmed}
        alt={name}
        width={32}
        height={32}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(trimmed)}
        className={`${sizeClass} rounded-full object-cover shrink-0 ${
          darkSurface ? 'ring-1 ring-white/40 bg-white/10' : 'ring-1 ring-black/5 bg-[#EAECF0]'
        } ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
        darkSurface
          ? 'bg-white/20 text-white ring-1 ring-white/40'
          : 'bg-[#101828] text-white'
      } ${className}`}
    >
      {getAuthorInitials(name)}
    </span>
  );
};
