import React, { useState } from 'react';
import { Eye, EyeOff, Check, ArrowLeft, AlertCircle } from 'lucide-react';
import type { User } from '../types';
import { getRoleHomePath } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { useSiteCMS } from '../context/SiteCMSContext';

interface RegisterPageProps {
  onNavigate: (path: string) => void;
  onRegisterSuccess?: (token: string, user: User, remember?: boolean, isNewUser?: boolean) => void;
  onBack?: () => void;
  returnTo?: string;
  isPreview?: boolean;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({
  onNavigate,
  onRegisterSuccess,
  onBack,
  returnTo,
  isPreview = false,
}) => {
  const cms = useSiteCMS();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreeTerms) return;
    setLoading(true);
    setErrorMessage('');
    setInfoMessage('');

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ name: fullName, email, password }),
      });
      const json = await res.json();
      if (!res.ok || !json?.data?.user) {
        throw new Error(json.error || 'Gagal mendaftarkan akun');
      }

      setSuccess(true);
      onRegisterSuccess?.(json.data.token || '__cookie__', json.data.user);
      setTimeout(() => {
        setSuccess(false);
        onNavigate(returnTo || '/dashboard');
      }, 600);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mendaftarkan akun');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`${isPreview ? 'min-h-[640px]' : 'min-h-screen'} bg-[#F9FAFB] flex flex-col items-center justify-center p-4 sm:p-5 lg:p-6 relative`}>

      {/* Top Left Exit Button (Flows cleanly above card on mobile, floats top-left on desktop) */}
      <button
        type="button"
        onClick={() => (onBack ? onBack() : onNavigate(returnTo || '/'))}
        className={`self-start mb-3 md:mb-0 ${isPreview ? 'md:absolute' : 'md:fixed'} md:top-6 md:left-6 z-30 min-h-[40px] inline-flex items-center gap-2.5 px-3.5 py-1.5 sm:px-4 sm:py-2 bg-white hover:bg-gray-50 border border-[#EAECF0] rounded-full shadow-xs hover:shadow-sm text-xs sm:text-[13px] font-semibold text-[#344054] transition-colors cursor-pointer group select-none`}
        title={returnTo && returnTo !== '/' ? 'Kembali ke halaman sebelumnya' : 'Kembali ke Beranda Blog'}
      >
        <span className="w-5 h-5 rounded-full bg-[#101828] text-white flex items-center justify-center group-hover:-translate-x-0.5 transition-transform">
          <ArrowLeft className="w-3 h-3 stroke-[2.5]" />
        </span>
        <span>{returnTo && returnTo !== '/' ? 'Kembali' : 'Keluar'}</span>
      </button>

      {/* Outer Card Container */}
      <div className="w-full max-w-[880px] bg-white rounded-2xl sm:rounded-3xl shadow-xl overflow-hidden border border-[#EAECF0] flex flex-col md:flex-row my-auto">

        {/* LEFT COLUMN: Visual Image Showcase Card */}
        <div className="w-auto md:w-[48%] relative min-h-[160px] sm:min-h-[200px] md:min-h-[480px] overflow-hidden rounded-xl sm:rounded-2xl md:rounded-[22px] m-2 sm:m-2.5 bg-slate-900 shadow-inner flex flex-col justify-between">

          {/* Background Photo */}
          <img
            src={cms.auth.showcaseImageUrl || '/login-showcase.jpg'}
            alt={`${cms.brand.siteName} Showcase`}
            className="absolute inset-0 w-full h-full object-cover object-center filter contrast-105"
          />
          <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 via-black/20 to-transparent pointer-events-none" />

          {/* Top Left Brand Logo on Image (Clean, No Border) */}
          <div className="relative z-10 p-5 sm:p-6 flex items-center">
            <div
              onClick={() => onNavigate('/')}
              className={`flex items-center gap-2 cursor-pointer group select-none ${
                cms.brand.logoMode === 'wide' ? 'px-3 py-1.5 rounded-xl bg-white/95 shadow-sm' : ''
              }`}
              title="Kembali ke Beranda Blog"
            >
              <img
                src={cms.brand.logoUrl || '/logo.png'}
                alt={cms.brand.siteName}
                className={`${
                  cms.brand.logoMode === 'wide'
                    ? 'h-9 sm:h-10 w-auto max-w-[210px]'
                    : 'h-6 w-auto max-w-[100px]'
                } object-contain group-hover:scale-105 transition-transform`}
              />
              {cms.brand.logoMode !== 'wide' && (
                <span className="font-bold text-[17px] text-white tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                  {cms.brand.siteName}
                </span>
              )}
            </div>
          </div>

        </div>

        {/* RIGHT COLUMN: The Registration Form */}
        <div className="w-full md:w-[52%] px-6 py-5 sm:px-8 sm:py-6 lg:px-9 lg:py-7 flex flex-col justify-between relative bg-white">

          {/* Form Header (Centered) */}
          <div className="mb-4 sm:mb-5 text-center">
            <h2 className="text-2xl sm:text-[25px] font-bold text-[#101828] tracking-tight">
              {cms.auth.registerTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] mt-1 font-normal">
              {cms.auth.registerSubtitle}
            </p>
          </div>

          {/* Registration Form */}
          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-2.5 sm:space-y-3">
            {errorMessage && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Full Name Field */}
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Full Name
              </label>
              <input
                type="text"
                name="register_full_name"
                autoComplete="name"
                placeholder={cms.auth.registerNamePlaceholder}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3] placeholder:text-xs sm:placeholder:text-sm"
              />
            </div>

            {/* Email Field */}
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Email
              </label>
              <input
                type="email"
                name="register_email_new"
                autoComplete="off"
                placeholder={cms.auth.registerEmailPlaceholder}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3] placeholder:text-xs sm:placeholder:text-sm"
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
                  name="register_password_new"
                  autoComplete="new-password"
                  placeholder={cms.auth.registerPasswordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full min-h-[40px] pl-3 pr-10 py-2 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3] placeholder:text-xs sm:placeholder:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 text-[#667085] hover:text-[#101828] transition-colors cursor-pointer p-0.5"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Terms Agreement Checkbox */}
            <div className="pt-0.5">
              <label className="flex items-start gap-2 cursor-pointer select-none text-[11px] sm:text-xs text-[#475467]">
                <input
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  required
                  className="w-3.5 h-3.5 mt-0.5 rounded border-[#D0D5DD] text-[#101828] focus:ring-[#101828] cursor-pointer"
                />
                <span>
                  I agree to the{' '}
                  <a
                    href="#terms"
                    onClick={(e) => {
                      e.preventDefault();
                      setInfoMessage(cms.auth.termsNotice);
                      setTimeout(() => setInfoMessage(''), 4000);
                    }}
                    className="font-semibold text-[#101828] hover:underline"
                  >
                    Terms of Service
                  </a>{' '}
                  and{' '}
                  <a
                    href="#privacy"
                    onClick={(e) => {
                      e.preventDefault();
                      setInfoMessage(cms.auth.privacyNotice);
                      setTimeout(() => setInfoMessage(''), 4000);
                    }}
                    className="font-semibold text-[#101828] hover:underline"
                  >
                    Privacy Policy
                  </a>.
                </span>
              </label>
            </div>

            {infoMessage && (
              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-[#EAECF0] text-[#344054] text-xs font-medium text-center">
                {infoMessage}
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-2.5 px-4 bg-[#0C111D] hover:bg-[#1D2939] text-white text-sm font-semibold rounded-xl transition-all shadow-xs hover:shadow-sm cursor-pointer active:scale-98 disabled:opacity-70 flex items-center justify-center gap-2 mt-1"
            >
              {loading ? (
                <span>Mendaftarkan akun...</span>
              ) : success ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Akun Berhasil Dibuat! Mengalihkan ke login...</span>
                </>
              ) : (
                <span>Create Account</span>
              )}
            </button>
          </form>

          <div className="space-y-2.5 sm:space-y-3 mt-3">
            {/* Social Divider */}
            <div className="relative flex items-center justify-center py-1">
              <div className="border-t border-[#EAECF0] w-full" />
              <span className="bg-white px-2.5 text-[11px] text-[#98A2B3] font-medium uppercase tracking-wider whitespace-nowrap">
                Or Register With
              </span>
              <div className="border-t border-[#EAECF0] w-full" />
            </div>

            {/* Social Button (Google) */}
            <div>
              <GoogleSignInButton
                mode="register"
                disabled={loading}
                onSuccess={(token, user, isNewUser) => {
                  setErrorMessage('');
                  setInfoMessage('');
                  setSuccess(true);
                  onRegisterSuccess?.(token, user, true, isNewUser);
                  setTimeout(() => {
                    setSuccess(false);
                    onNavigate(returnTo || getRoleHomePath(user.role));
                  }, 500);
                }}
                onError={(msg) => setErrorMessage(msg)}
                onInfo={(msg) => {
                  setInfoMessage(msg);
                  setTimeout(() => setInfoMessage(''), 5000);
                }}
              />
            </div>

            {/* Switch to Login Link */}
            <div className="text-center pt-0.5">
              <p className="text-xs text-[#475467]">
                Already Have An Account?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="font-semibold text-[#101828] hover:underline cursor-pointer"
                >
                  Log In
                </button>
              </p>
            </div>
          </div>

          {/* Bottom Footer Info */}
          <div className="pt-3 mt-3 border-t border-[#F2F4F7] flex flex-col sm:flex-row items-center justify-between gap-1.5 text-center sm:text-left text-[11px] text-[#98A2B3]">
            <span>{cms.auth.footerCopyright}</span>
            <a
              href="#privacy"
              onClick={(e) => {
                e.preventDefault();
                setInfoMessage(cms.auth.privacyNotice);
                setTimeout(() => setInfoMessage(''), 4000);
              }}
              className="hover:text-[#475467] transition-colors"
            >
              Privacy Policy
            </a>
          </div>

        </div>

      </div>

    </div>
  );
};
