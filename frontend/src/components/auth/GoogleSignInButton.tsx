import React, { useEffect, useRef, useState } from 'react';
import type { User } from '../../types';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: 'standard' | 'icon';
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              logo_alignment?: 'left' | 'center';
              width?: number;
              locale?: string;
            }
          ) => void;
          disableAutoSelect?: () => void;
        };
      };
    };
  }
}

let gisScriptPromise: Promise<void> | null = null;
let gisInitializedClientId = '';
let activeGoogleCallback: ((response: { credential?: string }) => void) | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Gagal memuat script Google Sign-In')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Gagal memuat layanan Google Sign-In'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

interface GoogleSignInButtonProps {
  mode: 'login' | 'register';
  disabled?: boolean;
  onSuccess: (token: string, user: User, isNewUser?: boolean) => void;
  onError: (message: string) => void;
  onInfo?: (message: string) => void;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  mode,
  disabled = false,
  onSuccess,
  onError,
  onInfo,
}) => {
  const buttonContainerRef = useRef<HTMLDivElement>(null);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;

  const [clientId, setClientId] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim()
  );
  const [enabled, setEnabled] = useState<boolean>(
    () => Boolean((import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim())
  );
  const [configLoaded, setConfigLoaded] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);

  // Fetch realtime Google Client ID from backend settings
  useEffect(() => {
    let cancelled = false;
    fetch('/api/settings/public')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json) return;
        const remoteId = typeof json.googleClientId === 'string' ? json.googleClientId.trim() : '';
        const remoteEnabled = Boolean(json.googleLoginEnabled && remoteId);
        if (remoteId) {
          setClientId(remoteId);
          setEnabled(remoteEnabled);
        } else if (typeof json.googleLoginEnabled === 'boolean') {
          setEnabled(remoteEnabled);
        }
      })
      .catch(() => { })
      .finally(() => {
        if (!cancelled) setConfigLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load Google Identity Services & render official button
  useEffect(() => {
    if (!enabled || !clientId) {
      setGsiReady(false);
      return;
    }

    let cancelled = false;
    activeGoogleCallback = async (response) => {
      const credential = response?.credential;
      if (!credential) {
        onErrorRef.current('Token kredensial Google tidak ditemukan.');
        return;
      }
      setAuthenticating(true);
      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ credential, mode }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.data?.user) {
          throw new Error(json?.error || 'Gagal masuk menggunakan akun Google.');
        }
        onSuccessRef.current(json.data.token || '__cookie__', json.data.user, Boolean(json.data.isNewUser));
      } catch (err: unknown) {
        onErrorRef.current(
          err instanceof Error ? err.message : 'Gagal masuk menggunakan akun Google.'
        );
      } finally {
        setAuthenticating(false);
      }
    };

    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !buttonContainerRef.current) return;

        if (gisInitializedClientId !== clientId) {
          window.google.accounts.id.initialize({
            client_id: clientId,
            auto_select: false,
            cancel_on_tap_outside: true,
            callback: (response) => {
              activeGoogleCallback?.(response);
            },
          });
          gisInitializedClientId = clientId;
        }

        const container = buttonContainerRef.current;
        container.innerHTML = '';
        const measuredWidth = Math.min(400, Math.max(240, Math.floor(container.clientWidth || 340)));
        window.google.accounts.id.renderButton(container, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'center',
          width: measuredWidth,
          locale: 'id',
        });
        setGsiReady(true);
      })
      .catch(() => {
        if (!cancelled) setGsiReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, clientId, mode]);

  if (enabled && clientId) {
    return (
      <div className="space-y-1.5">
        <div
          className={`relative w-full h-[44px] overflow-hidden rounded-xl ${
            disabled || authenticating ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          {/* Visible static button matching clean "Lanjutkan dengan Google" UI (never flashes/jumps) */}
          <div
            aria-hidden="true"
            className="w-full h-full flex items-center justify-center gap-2.5 px-4 bg-[#F8FAFF] border border-[#D2E3FC] rounded-xl text-sm font-medium text-[#3C4043] pointer-events-none select-none"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>Lanjutkan dengan Google</span>
          </div>

          {/* Official Google Identity button layered invisibly on top for click/credential flow */}
          <div
            ref={buttonContainerRef}
            className={`absolute inset-0 flex items-center justify-center opacity-[0.01] cursor-pointer ${
              gsiReady ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          />
        </div>
        {authenticating && (
          <p className="text-[11px] text-center text-[#475467] font-medium">
            Memverifikasi akun Google Anda...
          </p>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        const msg = configLoaded
          ? 'Login Google belum diaktifkan. Admin dapat memasukkan Google Client ID di Pengaturan (atau env GOOGLE_CLIENT_ID) agar langsung aktif realtime.'
          : 'Sedang memuat konfigurasi Google Login...';
        if (onInfo) onInfo(msg);
        else onError(msg);
      }}
      className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2 bg-white border border-[#D0D5DD] rounded-xl text-xs sm:text-sm font-semibold text-[#344054] hover:bg-gray-50 transition-colors shadow-2xs cursor-pointer active:scale-98 disabled:opacity-60"
    >
      <svg className="w-4 h-4" viewBox="0 0 24 24">
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
        />
      </svg>
      <span>Continue with Google</span>
    </button>
  );
};
