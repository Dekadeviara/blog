import React, { useState } from 'react';
import { KeyRound, Eye, EyeOff, Check, X } from 'lucide-react';
import type { User } from '../../types';

interface SetPasswordModalProps {
  isOpen: boolean;
  authToken: string;
  user: User;
  onComplete: (updatedUser: User) => void;
  onSkip: () => void;
}

export const SetPasswordModal: React.FC<SetPasswordModalProps> = ({
  isOpen,
  authToken,
  user,
  onComplete,
  onSkip,
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.trim().length < 6) {
      setError('Password minimal 6 karakter.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ newPassword: newPassword.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data) {
        throw new Error(json?.error || 'Gagal menyimpan password.');
      }
      setNewPassword('');
      onComplete(json.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#EAECF0] shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F2F4F7] flex items-center justify-center text-[#101828]">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#101828]">
                Buat Password Login (Opsional)
              </h3>
              <p className="text-xs text-[#475467]">
                Akun Google <strong>{user.email}</strong> sudah aktif.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="text-[#98A2B3] hover:text-[#101828] cursor-pointer p-1"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#475467] leading-relaxed">
          Tambahkan password jika kamu ingin bisa login manual memakai Email &amp; Password selain tombol Google. Kamu juga bisa mengaturnya nanti di halaman Profile.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#344054] mb-1">
              Password Baru (min. 6 karakter)
            </label>
            <div className="relative flex items-center">
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Buat password minimal 6 karakter"
                required
                minLength={6}
                autoFocus
                className="w-full min-h-[42px] pl-3 pr-10 py-2 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 text-[#667085] hover:text-[#101828] cursor-pointer p-0.5"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onSkip}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-[#D0D5DD] text-xs font-semibold text-[#344054] hover:bg-gray-50 cursor-pointer"
            >
              Lewati
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Password'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
