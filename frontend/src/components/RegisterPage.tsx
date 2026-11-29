import React, { useState } from 'react';
import { Eye, EyeOff, Check, ArrowLeft, AlertCircle } from 'lucide-react';
import type { User } from '../types';

interface RegisterPageProps {
  onNavigate: (path: string) => void;
  onRegisterSuccess?: (token: string, user: User) => void;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({ onNavigate, onRegisterSuccess }) => {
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
        body: JSON.stringify({ name: fullName, email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal mendaftarkan akun');
      }

      setSuccess(true);
      onRegisterSuccess?.(json.data.token, json.data.user);
      setTimeout(() => {
        setSuccess(false);
        onNavigate('/dashboard');
      }, 600);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mendaftarkan akun');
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
        
        {/* LEFT COLUMN: Visual Image Showcase Card */}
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

        {/* RIGHT COLUMN: The Registration Form */}
        <div className="w-full md:w-[52%] px-6 py-5 sm:px-8 sm:py-6 lg:px-9 lg:py-7 flex flex-col justify-between relative bg-white">
          
          {/* Form Header (Centered) */}
          <div className="mb-4 sm:mb-5 text-center">
            <h2 className="text-2xl sm:text-[25px] font-bold text-[#101828] tracking-tight">
              Create an Account
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] mt-1 font-normal">
              Join Polindra to publish research and collaborate with peers.
            </p>
          </div>

          {/* Registration Form */}
          <form onSubmit={handleSubmit} className="space-y-2.5 sm:space-y-3">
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
                placeholder="Ahmad Rizky Pratama"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3]"
              />
            </div>

            {/* Email Field */}
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Email
              </label>
              <input
                type="email"
                placeholder="nama@polindra.ac.id"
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
                  placeholder="Create a strong password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full min-h-[42px] pl-3 pr-10 py-2 text-base sm:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3]"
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
                      setInfoMessage('Syarat & Ketentuan berlaku bagi seluruh civitas akademika Polindra.');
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
                      setInfoMessage('Kebijakan Privasi Polindra melindungi kerahasiaan data pengguna.');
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
              <button
                type="button"
                onClick={() => {
                  setInfoMessage('Silakan daftar menggunakan formulir nama, email & password di atas.');
                  setTimeout(() => setInfoMessage(''), 4000);
                }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2 bg-white border border-[#D0D5DD] rounded-xl text-xs sm:text-sm font-semibold text-[#344054] hover:bg-gray-50 transition-colors shadow-2xs cursor-pointer active:scale-98"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>Register with Google</span>
              </button>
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

          </form>

          {/* Bottom Footer Info */}
          <div className="pt-3 mt-3 border-t border-[#F2F4F7] flex flex-col sm:flex-row items-center justify-between gap-1.5 text-center sm:text-left text-[11px] text-[#98A2B3]">
            <span>Copyright © 2026 Polindra Enterprises LTD.</span>
            <a
              href="#privacy"
              onClick={(e) => {
                e.preventDefault();
                setInfoMessage('Kebijakan Privasi Polindra melindungi kerahasiaan data pengguna.');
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
