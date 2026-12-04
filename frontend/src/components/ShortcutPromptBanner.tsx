import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, Smartphone, Share, X, Check } from 'lucide-react';
import { useSiteCMS } from '../context/SiteCMSContext';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ShortcutPromptBannerProps {
  visibleOnRoute: boolean;
  blockedByModal?: boolean;
  liftForBottomBar?: boolean;
  onTurnFinished?: () => void;
}

const STORAGE_KEY = 'adt_shortcut_prompt_v1';
const SESSION_SEEN_KEY = 'adt_shortcut_prompt_session_v1';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIOSBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

function isMacOS(): boolean {
  if (typeof window === 'undefined') return false;
  return /mac/i.test(window.navigator.platform || window.navigator.userAgent);
}

function markSessionSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_SEEN_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function shouldSuppressShortcutPrompt(): boolean {
  if (typeof window === 'undefined') return true;
  if (isStandaloneMode()) return true;
  try {
    if (window.sessionStorage.getItem(SESSION_SEEN_KEY) === '1') return true;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    if (raw === 'done') return true;
    const snoozeUntil = Number(raw);
    if (Number.isFinite(snoozeUntil) && Date.now() < snoozeUntil) return true;
  } catch {
    // ignore storage errors
  }
  return false;
}

export const ShortcutPromptBanner: React.FC<ShortcutPromptBannerProps> = ({
  visibleOnRoute,
  blockedByModal = false,
  liftForBottomBar = false,
  onTurnFinished,
}) => {
  const cms = useSiteCMS();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [open, setOpen] = useState(false);
  const [installedNotice, setInstalledNotice] = useState(false);
  const [failedIconSrc, setFailedIconSrc] = useState<string>('');
  const [recheckNonce, setRecheckNonce] = useState(0);
  const wasOpenRef = useRef(false);
  const onTurnFinishedRef = useRef(onTurnFinished);
  useEffect(() => {
    onTurnFinishedRef.current = onTurnFinished;
  });

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      // Chrome only fires beforeinstallprompt when the PWA is NOT installed.
      // If localStorage still has 'done', the user has uninstalled the app — allow prompting again.
      try {
        if (window.localStorage.getItem(STORAGE_KEY) === 'done') {
          window.localStorage.removeItem(STORAGE_KEY);
          window.sessionStorage.removeItem(SESSION_SEEN_KEY);
          setRecheckNonce((n) => n + 1);
        }
      } catch {
        // ignore
      }
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setInstalledNotice(true);
      markSessionSeen();
      try {
        window.localStorage.setItem(STORAGE_KEY, 'done');
      } catch {
        // ignore
      }
      window.setTimeout(() => {
        wasOpenRef.current = false;
        setOpen(false);
        onTurnFinishedRef.current?.();
      }, 1800);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!visibleOnRoute) {
      if (wasOpenRef.current) {
        // Auto-close when the user navigates into an article/page and avoid re-prompting in this session
        markSessionSeen();
        wasOpenRef.current = false;
        setOpen(false);
        onTurnFinishedRef.current?.();
      } else {
        setOpen(false);
      }
      return;
    }

    if (blockedByModal || shouldSuppressShortcutPrompt()) {
      setOpen(false);
      return;
    }

    const timer = window.setTimeout(() => {
      if (!shouldSuppressShortcutPrompt()) {
        wasOpenRef.current = true;
        setOpen(true);
      }
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [visibleOnRoute, blockedByModal, recheckNonce]);

  if (!visibleOnRoute || !open) return null;

  const ios = isIOSBrowser();
  const mac = isMacOS();
  const shortcutKey = mac ? '⌘ + D' : 'Ctrl + D';
  const brandIconSrc = cms.brand.faviconUrl || '/favicon.png';
  const iconLoadFailed = failedIconSrc === brandIconSrc;

  const handleDismissSnooze = () => {
    markSessionSeen();
    wasOpenRef.current = false;
    try {
      window.localStorage.setItem(STORAGE_KEY, String(Date.now() + SNOOZE_MS));
    } catch {
      // ignore
    }
    setOpen(false);
    onTurnFinishedRef.current?.();
  };

  const handleMarkDone = () => {
    markSessionSeen();
    wasOpenRef.current = false;
    try {
      window.localStorage.setItem(STORAGE_KEY, 'done');
    } catch {
      // ignore
    }
    setOpen(false);
    onTurnFinishedRef.current?.();
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        handleMarkDone();
      } else {
        handleDismissSnooze();
      }
    } catch {
      handleDismissSnooze();
    }
  };

  return (
    <aside
      role="region"
      aria-label="Pintasan dan Bookmark"
      className={`fixed left-3 right-3 sm:left-4 sm:right-auto sm:max-w-sm z-40 pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-300 ${
        liftForBottomBar ? 'bottom-20 md:bottom-28' : 'bottom-3 sm:bottom-4'
      }`}
    >
      <div className="bg-white/95 backdrop-blur-md border border-[#EAECF0] rounded-2xl shadow-[0_10px_30px_rgba(16,24,40,0.12)] p-3.5 sm:p-4 flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] flex items-center justify-center shrink-0 mt-0.5 overflow-hidden p-1">
          {!iconLoadFailed ? (
            <img
              src={brandIconSrc}
              alt={cms.brand.siteName}
              onError={() => setFailedIconSrc(brandIconSrc)}
              className="w-full h-full object-contain"
            />
          ) : deferredPrompt || ios ? (
            <Smartphone className="w-4 h-4 text-[#101828]" />
          ) : (
            <Bookmark className="w-4 h-4 text-[#101828]" />
          )}
        </span>

        <div className="min-w-0 flex-1 space-y-2">
          {installedNotice ? (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 py-1">
              <Check className="w-4 h-4" />
              <span>Pintasan berhasil ditambahkan ke perangkat Anda!</span>
            </div>
          ) : (
            <>
              <div className="space-y-0.5">
                <h4 className="text-xs sm:text-[13px] font-bold text-[#101828] leading-snug">
                  Simpan {cms.brand.siteName} ke Layar Utama
                </h4>
                {deferredPrompt ? (
                  <p className="text-[11px] text-[#667085] leading-relaxed">
                    Pasang pintasan agar lebih cepat dibuka kapan saja tanpa perlu ketik alamat lagi.
                  </p>
                ) : ios ? (
                  <p className="text-[11px] text-[#667085] leading-relaxed">
                    Ketuk ikon{' '}
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#F2F4F7] text-[#101828] font-semibold">
                      <Share className="w-3 h-3" /> Share
                    </span>{' '}
                    di browser lalu pilih <strong>Tambah ke Layar Utama</strong>.
                  </p>
                ) : (
                  <p className="text-[11px] text-[#667085] leading-relaxed">
                    Tekan{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-[#F2F4F7] border border-[#D0D5DD] text-[10px] font-mono font-bold text-[#101828]">
                      {shortcutKey}
                    </kbd>{' '}
                    untuk bookmark cepat di browser ini.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {deferredPrompt ? (
                  <button
                    type="button"
                    onClick={() => void handleInstallClick()}
                    className="px-3 py-1.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Pasang Pintasan
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleMarkDone}
                    className="px-3 py-1.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Oke, Mengerti
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDismissSnooze}
                  className="px-2.5 py-1.5 rounded-full border border-[#EAECF0] text-[11px] font-semibold text-[#475467] hover:text-[#101828] cursor-pointer"
                >
                  Nanti Saja
                </button>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={handleDismissSnooze}
          aria-label="Tutup ajakan pintasan"
          className="p-1 rounded-lg text-[#98A2B3] hover:text-[#344054] hover:bg-[#F2F4F7] cursor-pointer shrink-0 -mr-1 -mt-1"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
