import React, { useState } from 'react';
import { Eye, EyeOff, Check, ArrowLeft, AlertCircle, X, KeyRound } from 'lucide-react';
import type { User } from '../types';
import { getRoleHomePath } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface LoginPageProps {
  onNavigate: (path: string) => void;
  onLoginSuccess: (token: string, user: User) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigate, onLoginSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  // Forgot password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<'email' | 'reset'>('email');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotChallenge, setForgotChallenge] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotNotice, setForgotNotice] = useState('');

  const openForgotModal = () => {
    setForgotEmail(email.trim());
    setForgotStep('email');
    setForgotChallenge('');
    setForgotCode('');
    setForgotNewPassword('');
    setForgotError('');
    setForgotNotice('');
    setForgotOpen(true);
  };

  const handleRequestResetOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotError('');
    setForgotNotice('');
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data?.challenge) {
        throw new Error(json?.error || 'Gagal mengirim kode OTP ke email');
      }
      setForgotChallenge(json.data.challenge);
      setForgotStep('reset');
      setForgotNotice(`Kode OTP 6 digit sudah dikirim ke ${forgotEmail.trim()}. Cek inbox atau folder Spam.`);
    } catch (err: unknown) {
      setForgotError(err instanceof Error ? err.message : 'Gagal mengirim kode OTP');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotError('');
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim(),
          code: forgotCode.trim(),
          newPassword: forgotNewPassword,
          challenge: forgotChallenge,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || 'Gagal memperbarui password');
      }
      setEmail(forgotEmail.trim());
      setPassword('');
      setForgotOpen(false);
      setErrorMessage('');
      setInfoMessage('Password berhasil diperbarui! Silakan masuk dengan password baru Anda.');
      setTimeout(() => setInfoMessage(''), 6000);
    } catch (err: unknown) {
      setForgotError(err instanceof Error ? err.message : 'Gagal memperbarui password');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage('');
    setInfoMessage('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Email atau password salah');
      }

      setLoginSuccess(true);
      onLoginSuccess(json.data.token, json.data.user);
      setTimeout(() => {
        setLoginSuccess(false);
        onNavigate(getRoleHomePath(json.data.user.role));
      }, 450);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal masuk ke akun');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex flex-col items-center justify-center p-4 sm:p-5 lg:p-6 relative">
      
      {/* Top Left Exit Button (Flows cleanly above card on mobile, floats top-left on desktop) */}
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="self-start mb-3 md:mb-0 md:fixed md:top-6 md:left-6 z-30 min-h-[40px] inline-flex items-center gap-2.5 px-3.5 py-1.5 sm:px-4 sm:py-2 bg-white hover:bg-gray-50 border border-[#EAECF0] rounded-full shadow-xs hover:shadow-sm text-xs sm:text-[13px] font-semibold text-[#344054] transition-all cursor-pointer group select-none"
        title="Kembali ke Beranda Blog"
      >
        <span className="w-5 h-5 rounded-full bg-[#101828] text-white flex items-center justify-center group-hover:-translate-x-0.5 transition-transform">
          <ArrowLeft className="w-3 h-3 stroke-[2.5]" />
        </span>
        <span>Keluar</span>
      </button>

      {/* Outer Card Container */}
      <div className="w-full max-w-[880px] bg-white rounded-2xl sm:rounded-3xl shadow-xl overflow-hidden border border-[#EAECF0] flex flex-col md:flex-row my-auto transition-all">
        
        {/* LEFT COLUMN: Visual Image Showcase Card (Using gambarlogin.jpg) */}
        <div className="w-auto md:w-[48%] relative min-h-[160px] sm:min-h-[200px] md:min-h-[480px] overflow-hidden rounded-xl sm:rounded-2xl md:rounded-[22px] m-2 sm:m-2.5 bg-slate-900 shadow-inner flex flex-col justify-between">
          
          {/* Background Photo */}
          <img 
            src="/login-showcase.jpg" 
            alt="Polindra Showcase" 
            className="absolute inset-0 w-full h-full object-cover object-center filter contrast-105"
          />
          <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 via-black/20 to-transparent pointer-events-none" />

          {/* Top Left Brand Logo on Image (Clean, No Border) */}
          <div className="relative z-10 p-5 sm:p-6 flex items-center">
            <div 
              onClick={() => onNavigate('/')}
              className="flex items-center gap-2 cursor-pointer group select-none"
              title="Kembali ke Beranda Blog"
            >
              <img 
                src="/polindra.png" 
                alt="Polindra" 
                className="w-6 h-6 object-contain group-hover:scale-105 transition-transform drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" 
              />
              <span className="font-bold text-[17px] text-white tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                Polindra
              </span>
            </div>
          </div>

        </div>

        {/* RIGHT COLUMN: The Login Form */}
        <div className="w-full md:w-[52%] px-6 py-5 sm:px-8 sm:py-6 lg:px-9 lg:py-7 flex flex-col justify-between relative bg-white">
          
          {/* Form Header (Centered) */}
          <div className="mb-4 sm:mb-5 text-center">
            <h2 className="text-2xl sm:text-[25px] font-bold text-[#101828] tracking-tight">
              Welcome Back
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] mt-1 font-normal">
              Enter your email and password to access your account.
            </p>
          </div>

          {/* Main Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            {errorMessage && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Email Field */}
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Email
              </label>
              <input
                type="email"
                placeholder="sellostore@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3]"
              />
            </div>

            {/* Password Field */}
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full min-h-[42px] pl-3 pr-10 py-2 text-base sm:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 text-[#667085] hover:text-[#101828] transition-colors cursor-pointer p-0.5"
                  title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember Me & Forgot Password Row */}
            <div className="flex items-center justify-between text-xs pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none text-[#344054]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-[#D0D5DD] text-[#101828] focus:ring-[#101828] cursor-pointer"
                />
                <span className="font-medium">Remember Me</span>
              </label>

              <button
                type="button"
                onClick={openForgotModal}
                className="font-semibold text-[#101828] hover:underline cursor-pointer"
              >
                Forgot Password?
              </button>
            </div>

            {infoMessage && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium text-center">
                ✓ {infoMessage}
              </div>
            )}

            {/* Log In Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-2.5 px-4 bg-[#0C111D] hover:bg-[#1D2939] text-white text-sm font-semibold rounded-xl transition-all shadow-xs hover:shadow-sm cursor-pointer active:scale-98 disabled:opacity-70 flex items-center justify-center gap-2 mt-1"
            >
              {loading ? (
                <span>Memproses...</span>
              ) : loginSuccess ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Login Berhasil!</span>
                </>
              ) : (
                <span>Log In</span>
              )}
            </button>

            {/* Social Divider */}
            <div className="relative flex items-center justify-center py-1">
              <div className="border-t border-[#EAECF0] w-full" />
              <span className="bg-white px-2.5 text-[11px] text-[#98A2B3] font-medium uppercase tracking-wider whitespace-nowrap">
                Or Login With
              </span>
              <div className="border-t border-[#EAECF0] w-full" />
            </div>

            {/* Social Button (Google) */}
            <div>
              <GoogleSignInButton
                mode="login"
                disabled={loading}
                onSuccess={(token, user) => {
                  setErrorMessage('');
                  setInfoMessage('');
                  setLoginSuccess(true);
                  onLoginSuccess(token, user);
                  setTimeout(() => {
                    setLoginSuccess(false);
                    onNavigate(getRoleHomePath(user.role));
                  }, 450);
                }}
                onError={(msg) => setErrorMessage(msg)}
                onInfo={(msg) => {
                  setInfoMessage(msg);
                  setTimeout(() => setInfoMessage(''), 5000);
                }}
              />
            </div>

            {/* Switch to Register Link */}
            <div className="text-center pt-1">
              <p className="text-xs text-[#475467]">
                Don't Have An Account?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/register')}
                  className="font-semibold text-[#101828] hover:underline cursor-pointer"
                >
                  Register Now.
                </button>
              </p>
            </div>

          </form>

          {/* Bottom Footer Info */}
          <div className="pt-3 mt-3 border-t border-[#F2F4F7] flex flex-col sm:flex-row items-center justify-between gap-1.5 text-center sm:text-left text-[11px] text-[#98A2B3]">
            <span>Copyright © 2026 Polindra Enterprises LTD.</span>
            <a
              href="#privacy"
              onClick={(e) => {
                e.preventDefault();
                setInfoMessage('Kebijakan Privasi Polindra: Data Anda aman dan terenkripsi.');
                setTimeout(() => setInfoMessage(''), 4000);
              }}
              className="hover:text-[#475467] transition-colors"
            >
              Privacy Policy
            </a>
          </div>

        </div>

      </div>

      {forgotOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reset Password"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/60 backdrop-blur-xs"
          onClick={() => !forgotLoading && setForgotOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl border border-[#EAECF0] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#101828] text-white flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[#101828]">Reset Password</h3>
                  <p className="text-[11px] text-[#667085]">
                    {forgotStep === 'email'
                      ? 'Kami akan mengirim kode OTP 6 digit ke email Anda.'
                      : 'Masukkan kode OTP dari email dan password baru Anda.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={forgotLoading}
                onClick={() => setForgotOpen(false)}
                className="p-2 rounded-xl text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {forgotStep === 'email' ? (
              <form onSubmit={handleRequestResetOTP} className="p-5 sm:p-6 space-y-4">
                {forgotError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{forgotError}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Email Terdaftar
                  </label>
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={forgotLoading}
                    onClick={() => setForgotOpen(false)}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D0D5DD] text-xs sm:text-sm font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {forgotLoading ? 'Mengirim...' : 'Kirim Kode OTP'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirmResetPassword} className="p-5 sm:p-6 space-y-4">
                {forgotNotice && (
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                    ✓ {forgotNotice}
                  </div>
                )}
                {forgotError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{forgotError}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Kode OTP (6 Digit)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={forgotCode}
                    onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full min-h-[44px] px-3.5 py-2 text-center font-mono text-lg tracking-[0.35em] font-bold bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Password Baru (minimal 6 karakter)
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    required
                    value={forgotNewPassword}
                    onChange={(e) => setForgotNewPassword(e.target.value)}
                    placeholder="Masukkan password baru"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={forgotLoading}
                    onClick={() => {
                      setForgotStep('email');
                      setForgotError('');
                    }}
                    className="text-xs font-semibold text-[#475467] hover:text-[#101828] underline cursor-pointer"
                  >
                    Kirim ulang OTP
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {forgotLoading ? 'Menyimpan...' : 'Simpan Password Baru'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
