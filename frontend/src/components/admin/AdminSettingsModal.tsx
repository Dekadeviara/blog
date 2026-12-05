import React, { useState, useEffect } from 'react';
import { X, Lock, Save, CheckCircle2, AlertCircle, SlidersHorizontal } from 'lucide-react';
import type { PaywallSettings } from '../../types';

interface AdminSettingsModalProps {
  isOpen: boolean;
  token: string;
  initialSettings?: PaywallSettings;
  onClose: () => void;
  onSaved?: (settings: PaywallSettings) => void;
}

export const AdminSettingsModal: React.FC<AdminSettingsModalProps> = ({
  isOpen,
  token,
  initialSettings,
  onClose,
  onSaved,
}) => {
  const [enabled, setEnabled] = useState(initialSettings?.enabled ?? true);
  const [freeLimit, setFreeLimit] = useState<string>(
    String(initialSettings?.freeLimit ?? 10)
  );
  const [videoFolderEnabled, setVideoFolderEnabled] = useState(
    initialSettings?.videoFolderEnabled ?? true
  );
  const [videoMaxSizeMB, setVideoMaxSizeMB] = useState<string>(
    String(initialSettings?.videoMaxSizeMB ?? 1.3)
  );
  const [googleLoginEnabled, setGoogleLoginEnabled] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setError('');
      setSuccessMsg('');
      setLoading(true);
      Promise.all([
        fetch('/api/settings/paywall')
          .then((res) => (res.ok ? res.json() : Promise.reject()))
          .then((json) => {
            if (cancelled) return;
            const nextEnabled = Boolean(json.enabled ?? json.data?.enabled ?? true);
            const nextLimit = Number(json.freeLimit ?? json.data?.freeLimit ?? 10);
            const nextVideoFolder = Boolean(
              json.videoFolderEnabled ?? json.data?.videoFolderEnabled ?? true
            );
            const nextVideoMaxMB = Number(
              json.videoMaxSizeMB ?? json.data?.videoMaxSizeMB ?? 1.3
            );
            setEnabled(nextEnabled);
            setFreeLimit(String(Number.isFinite(nextLimit) ? Math.max(0, nextLimit) : 10));
            setVideoFolderEnabled(nextVideoFolder);
            setVideoMaxSizeMB(
              String(
                Number.isFinite(nextVideoMaxMB) && nextVideoMaxMB > 0
                  ? Math.round(nextVideoMaxMB * 10) / 10
                  : 1.3
              )
            );
          })
          .catch(() => {
            if (cancelled || !initialSettings) return;
            setEnabled(initialSettings.enabled);
            setFreeLimit(String(initialSettings.freeLimit));
            setVideoFolderEnabled(initialSettings.videoFolderEnabled ?? true);
            setVideoMaxSizeMB(String(initialSettings.videoMaxSizeMB ?? 1.3));
          }),
        fetch('/api/settings/public')
          .then((res) => (res.ok ? res.json() : null))
          .then((json) => {
            if (cancelled || !json) return;
            setGoogleClientId(typeof json.googleClientId === 'string' ? json.googleClientId : '');
            setGoogleLoginEnabled(Boolean(json.googleLoginEnabled));
          })
          .catch(() => {}),
      ]).finally(() => {
        if (!cancelled) setLoading(false);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialSettings]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccessMsg('');
    const parsedLimit = Math.max(0, Math.min(1000, Math.floor(Number(freeLimit) || 0)));
    const rawVideoMB = Number(String(videoMaxSizeMB).replace(',', '.'));
    const parsedVideoMaxMB = Number.isFinite(rawVideoMB) && rawVideoMB > 0
      ? Math.round(Math.max(0.1, Math.min(20, rawVideoMB)) * 10) / 10
      : 1.3;

    try {
      const [paywallRes, googleRes] = await Promise.all([
        fetch('/api/admin/settings/paywall', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            enabled,
            freeLimit: parsedLimit,
            videoFolderEnabled,
            videoMaxSizeMB: parsedVideoMaxMB,
          }),
        }),
        fetch('/api/admin/settings/google', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            googleClientId: googleClientId.trim(),
            googleLoginEnabled: googleLoginEnabled && googleClientId.trim() !== '',
          }),
        }),
      ]);
      const json = await paywallRes.json();
      if (!paywallRes.ok) {
        throw new Error(json.error || 'Gagal menyimpan pengaturan batas baca gratis');
      }
      const googleJson = await googleRes.json().catch(() => ({}));
      if (!googleRes.ok) {
        throw new Error(googleJson.error || 'Gagal menyimpan pengaturan Login Google');
      }
      const saved: PaywallSettings = {
        enabled: json.enabled ?? json.data?.enabled ?? enabled,
        freeLimit: Number(json.freeLimit ?? json.data?.freeLimit ?? parsedLimit),
        videoFolderEnabled:
          json.videoFolderEnabled ?? json.data?.videoFolderEnabled ?? videoFolderEnabled,
        videoMaxSizeMB: Number(
          json.videoMaxSizeMB ?? json.data?.videoMaxSizeMB ?? parsedVideoMaxMB
        ),
      };
      setEnabled(saved.enabled);
      setFreeLimit(String(saved.freeLimit));
      setGoogleClientId(typeof googleJson.googleClientId === 'string' ? googleJson.googleClientId : googleClientId.trim());
      setGoogleLoginEnabled(Boolean(googleJson.googleLoginEnabled));
      onSaved?.(saved);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Batas Baca Gratis"
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#101828]/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-3xl border border-[#EAECF0] shadow-2xl"
        >
        <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#101828] text-white flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                Pengaturan Batas Baca Gratis
              </h2>
              <p className="text-[11px] text-[#667085]">
                Atur Metered Paywall untuk pengunjung yang belum login
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="p-2 rounded-xl text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 sm:p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Toggle Paywall ON / OFF */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-[#101828] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#475467]" />
                <span>Aktifkan Batas Baca Gratis</span>
              </div>
              <p className="text-[11px] text-[#667085] mt-0.5">
                {enabled
                  ? 'Aktif — pengunjung anonim dibatasi sesuai kuota di bawah.'
                  : 'Nonaktif — semua artikel terbuka bebas tanpa login.'}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              onClick={() => setEnabled((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                enabled ? 'bg-[#101828]' : 'bg-[#D0D5DD]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ${
                  enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Numeric Limit Input */}
          <div className="space-y-2">
            <label
              htmlFor="free-article-limit-input"
              className="block text-xs font-semibold text-[#344054]"
            >
              Batas Artikel Gratis Sebelum Login
            </label>
            <div className="flex items-center gap-2">
              <input
                id="free-article-limit-input"
                type="number"
                min={0}
                max={1000}
                disabled={loading}
                value={freeLimit}
                onChange={(e) => setFreeLimit(e.target.value)}
                className="w-28 min-h-[42px] px-3.5 py-2 text-sm font-bold text-[#101828] border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
              <span className="text-xs text-[#667085]">artikel unik per pengunjung</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {[0, 3, 5, 10].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setFreeLimit(String(preset))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    Number(freeLimit) === preset
                      ? 'bg-[#101828] text-white border-[#101828]'
                      : 'bg-white text-[#475467] border-[#D0D5DD] hover:bg-[#F9FAFB]'
                  }`}
                >
                  {preset === 0 ? '0 (Wajib Login)' : `${preset} Artikel`}
                </button>
              ))}
            </div>

            <p className="text-[11px] text-[#667085] leading-relaxed">
              Isi <strong>0</strong> bila seluruh artikel penuh hanya boleh dibaca setelah login (hanya tampil 2 paragraf pratinjau). Pengguna yang sudah login selalu mendapat akses penuh tanpa batas.
            </p>
          </div>

          {/* Realtime Google Login Settings */}
          <div className="pt-4 border-t border-[#EAECF0] space-y-3">
            <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#EAECF0]">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[#101828]">
                  Login dengan Google (OAuth)
                </div>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  {googleLoginEnabled && googleClientId.trim()
                    ? 'Aktif realtime di halaman Login & Register.'
                    : 'Masukkan Google Client ID lalu aktifkan.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={googleLoginEnabled}
                onClick={() => setGoogleLoginEnabled((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                  googleLoginEnabled ? 'bg-[#101828]' : 'bg-[#D0D5DD]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ${
                    googleLoginEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="google-client-id-input"
                className="block text-xs font-semibold text-[#344054]"
              >
                Google OAuth Client ID
              </label>
              <input
                id="google-client-id-input"
                type="text"
                disabled={loading}
                value={googleClientId}
                onChange={(e) => {
                  const val = e.target.value;
                  setGoogleClientId(val);
                  if (val.trim() && !googleLoginEnabled) {
                    setGoogleLoginEnabled(true);
                  }
                }}
                placeholder="1234567890-xxxx.apps.googleusercontent.com"
                className="w-full min-h-[42px] px-3.5 py-2 text-xs font-mono text-[#101828] border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
              <p className="text-[11px] text-[#667085] leading-relaxed">
                Authorized JavaScript origins di Google Console:{' '}
                <code className="bg-[#F2F4F7] px-1.5 py-0.5 rounded text-[10px]">https://www.sardeka.my.id</code>,{' '}
                <code className="bg-[#F2F4F7] px-1.5 py-0.5 rounded text-[10px]">https://sardeka.my.id</code>,{' '}
                <code className="bg-[#F2F4F7] px-1.5 py-0.5 rounded text-[10px]">http://localhost:3000</code>.
              </p>
            </div>
          </div>

          {/* Video Produk Upload Policy Section */}
          <div className="pt-3 border-t border-[#EAECF0] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#101828]">
                  Upload Video Produk (Dari Folder)
                </p>
                <p className="text-xs text-[#667085] mt-0.5">
                  Atur apakah penulis boleh upload file video lokal dan batas ukuran maksimalnya. Link YouTube/Drive tetap bebas ukuran.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={videoFolderEnabled}
                onClick={() => setVideoFolderEnabled((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  videoFolderEnabled ? 'bg-[var(--brand-accent)]' : 'bg-[#D0D5DD]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    videoFolderEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {videoFolderEnabled && (
              <div className="p-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <label className="text-xs font-semibold text-[#344054]">
                    Maksimal Ukuran File Video (MB)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0.1}
                      max={20}
                      step={0.1}
                      value={videoMaxSizeMB}
                      onChange={(e) => setVideoMaxSizeMB(e.target.value)}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs font-semibold text-[#101828] text-right focus:outline-none focus:border-[var(--brand-accent)]"
                    />
                    <span className="text-xs font-medium text-[#667085]">MB</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[0.5, 1.3, 3, 10].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setVideoMaxSizeMB(String(preset))}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition ${
                        Number(videoMaxSizeMB) === preset
                          ? 'bg-[var(--brand-accent)] text-white border-[var(--brand-accent)]'
                          : 'bg-white text-[#475467] border-[#D0D5DD] hover:bg-[#F2F4F7]'
                      }`}
                    >
                      {preset} MB
                    </button>
                  ))}
                  <span className="text-[11px] text-[#667085] ml-auto">
                    Disarankan 1.3 MB untuk Vercel
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAECF0]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={saving || loading}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
