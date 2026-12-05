import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  CheckCheck,
  MessageSquare,
  Heart,
  FileCheck2,
  FileX2,
  FileClock,
  Wallet,
  Megaphone,
  Crown,
} from 'lucide-react';
import type { UserNotification } from '../../types';

interface NotificationBellProps {
  authToken: string;
  onNavigate: (path: string) => void;
  buttonClassName?: string;
  align?: 'left' | 'right';
}

function timeAgo(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Baru saja';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} mnt`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam`;
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function getNotifIcon(type: string) {
  switch (type) {
    case 'article_approved':
      return <FileCheck2 className="w-4 h-4 text-emerald-600" />;
    case 'article_rejected':
      return <FileX2 className="w-4 h-4 text-rose-600" />;
    case 'article_pending':
      return <FileClock className="w-4 h-4 text-amber-600" />;
    case 'article_comment':
    case 'comment_reply':
      return <MessageSquare className="w-4 h-4 text-indigo-600" />;
    case 'article_like':
      return <Heart className="w-4 h-4 text-rose-500" />;
    case 'withdraw_requested':
    case 'withdraw_paid':
    case 'withdraw_rejected':
      return <Wallet className="w-4 h-4 text-emerald-600" />;
    case 'sponsor_applied':
    case 'sponsor_paid':
    case 'sponsor_approved':
    case 'sponsor_rejected':
      return <Megaphone className="w-4 h-4 text-purple-600" />;
    case 'membership_paid':
      return <Crown className="w-4 h-4 text-amber-500" />;
    default:
      return <Bell className="w-4 h-4 text-[#475467]" />;
  }
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  authToken,
  onNavigate,
  buttonClassName,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [mobileTop, setMobileTop] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/notifications', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const json = await res.json();
      setItems(Array.isArray(json?.data) ? json.data : []);
      setUnreadCount(typeof json?.unreadCount === 'number' ? json.unreadCount : 0);
    } catch {
      // ignore background poll errors
    }
  }, [authToken]);

  useEffect(() => {
    if (!authToken) {
      setItems([]);
      setUnreadCount(0);
      return;
    }
    void fetchNotifications();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    }, 30000);
    const onFocus = () => void fetchNotifications();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [authToken, fetchNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  if (!authToken) return null;

  const handleToggle = () => {
    const next = !open;
    if (next && typeof window !== 'undefined' && window.innerWidth < 640) {
      const rect = containerRef.current?.getBoundingClientRect();
      const top = rect ? Math.min(Math.max(rect.bottom + 8, 64), window.innerHeight - 240) : 76;
      setMobileTop(top);
    } else {
      setMobileTop(null);
    }
    setOpen(next);
    if (next) {
      setLoading(true);
      void fetchNotifications().finally(() => setLoading(false));
    }
  };

  const handleMarkRead = async (n: UserNotification) => {
    if (!n.isRead) {
      setItems((prev) => prev.map((it) => (it.id === n.id ? { ...it, isRead: true } : it)));
      setUnreadCount((c) => Math.max(0, c - 1));
      void fetch(`/api/notifications/${encodeURIComponent(n.id)}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setOpen(false);
    if (n.link) {
      const [pathPart, hashPart] = n.link.split('#');
      onNavigate(pathPart || '/');
      if (hashPart) {
        window.setTimeout(() => {
          document.getElementById(hashPart)?.scrollIntoView({ behavior: 'smooth' });
        }, 250);
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setItems((prev) => prev.map((it) => ({ ...it, isRead: true })));
    setUnreadCount(0);
    void fetch('/api/notifications/read-all', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${authToken}` },
    }).catch(() => {});
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Notifikasi"
        aria-expanded={open}
        title="Notifikasi"
        className={
          buttonClassName ||
          'relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] transition-colors cursor-pointer'
        }
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (() => {
        const panel = (
          <div
            ref={dropdownRef}
            style={mobileTop !== null ? { top: `${mobileTop}px` } : undefined}
            className={
              mobileTop !== null
                ? 'fixed left-3 right-3 z-[80] bg-white rounded-2xl border border-[#EAECF0] shadow-[0_14px_36px_rgba(16,24,40,0.18)] overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150'
                : `absolute top-full mt-2 z-[80] w-[360px] bg-white rounded-2xl border border-[#EAECF0] shadow-[0_14px_36px_rgba(16,24,40,0.14)] overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150 ${
                    align === 'left' ? 'left-0' : 'right-0'
                  }`
            }
          >
          <div className="px-4 py-3 border-b border-[#EAECF0] flex items-center justify-between gap-2 bg-[#F9FAFB]">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-[#101828]">Notifikasi</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                  {unreadCount} baru
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#475467] hover:text-[#101828] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Tandai dibaca</span>
              </button>
            )}
          </div>

          <div className="max-h-[360px] overflow-y-auto divide-y divide-[#F2F4F7]">
            {loading && items.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#667085]">Memuat notifikasi...</div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <Bell className="w-6 h-6 text-[#98A2B3] mx-auto" />
                <p className="text-xs font-semibold text-[#101828]">Belum ada notifikasi</p>
                <p className="text-[11px] text-[#667085]">
                  Aktivitas terbaru terkait akun &amp; artikel kamu akan muncul di sini.
                </p>
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleMarkRead(n)}
                  className={`w-full px-4 py-3 text-left flex items-start gap-3 hover:bg-[#F9FAFB] transition-colors cursor-pointer ${
                    !n.isRead ? 'bg-indigo-50/35' : 'bg-white'
                  }`}
                >
                  <span className="w-8 h-8 rounded-xl bg-[#F2F4F7] flex items-center justify-center shrink-0 mt-0.5">
                    {getNotifIcon(n.type)}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-xs leading-snug ${
                          !n.isRead ? 'font-bold text-[#101828]' : 'font-semibold text-[#344054]'
                        }`}
                      >
                        {n.title}
                      </span>
                      <span className="text-[10px] text-[#98A2B3] shrink-0 whitespace-nowrap">
                        {timeAgo(n.createdAt)}
                      </span>
                    </div>
                    {n.message && (
                      <p className="text-[11px] text-[#667085] leading-snug line-clamp-2">
                        {n.message}
                      </p>
                    )}
                  </div>
                  {!n.isRead && (
                    <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0 mt-1.5" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
        );
        return mobileTop !== null && typeof document !== 'undefined'
          ? createPortal(panel, document.body)
          : panel;
      })()}
    </div>
  );
};
