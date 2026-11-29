import React, { useState } from 'react';
import { X, Eye, EyeOff, Check } from 'lucide-react';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchToRegister?: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onSwitchToRegister,
}) => {
  const [email, setEmail] = useState('editor@polindra.ac.id');
  const [password, setPassword] = useState('password123');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setLoginSuccess(true);
      setTimeout(() => {
        setLoginSuccess(false);
        onClose();
      }, 1500);
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
      
      {/* Outer Card Container */}
      <div 
        className="relative w-full max-w-[960px] bg-white rounded-3xl shadow-2xl overflow-hidden border border-gray-100 flex flex-col md:flex-row my-auto transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* LEFT COLUMN: Visual Image Showcase Card (Using login-showcase.jpg) */}
        <div className="w-full md:w-[48%] relative min-h-[320px] md:min-h-[600px] flex flex-col justify-between overflow-hidden rounded-2xl md:rounded-[24px] m-2 sm:m-3 bg-slate-900 text-white shadow-inner">
          
          {/* Background Photo */}
          <img 
            src="/login-showcase.jpg" 
            alt="Polindra Showcase" 
            className="absolute inset-0 w-full h-full object-cover object-center filter contrast-105"
          />

          {/* Deep Cinematic Gradient Overlay */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/30 backdrop-blur-[0.5px]" />

          {/* Top Badge: Brand Pill */}
          <div className="relative z-10 p-6 sm:p-8 flex items-center justify-between">
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-black/30 backdrop-blur-md border border-white/20 text-white text-xs font-semibold shadow-xs">
              <img src="/polindra.png" alt="Logo" className="w-4 h-4 object-contain" />
              <span>Politeknik Negeri Indramayu</span>
            </div>
          </div>

          {/* Bottom Card Content: Title, Description & Floating Glass Metric */}
          <div className="relative z-10 p-6 sm:p-8 space-y-4">
            
            {/* Headline */}
            <div>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-snug">
                Kuat Berakar, Menjangkau Masa Depan.
              </h3>
              <p className="text-sm text-white/80 mt-2 leading-relaxed font-normal">
                Akses portal publikasi, riset teknologi terapan, dan inovasi civitas akademika Polindra dalam satu ekosistem terpadu.
              </p>
            </div>

            {/* Floating Glassmorphism Metric Card */}
            <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 shadow-lg text-white flex items-center justify-between">
              <div>
                <p className="text-xs text-white/70 font-medium">Publikasi Riset</p>
                <p className="text-lg font-bold text-white tracking-tight">120+ Jurnal Ilmiah</p>
              </div>
              <div className="h-8 w-px bg-white/20" />
              <div>
                <p className="text-xs text-white/70 font-medium">Akreditasi</p>
                <p className="text-lg font-bold text-emerald-300 tracking-tight">Unggul (A)</p>
              </div>
            </div>

          </div>

        </div>

        {/* RIGHT COLUMN: The Login Form */}
        <div className="w-full md:w-[52%] p-6 sm:p-10 lg:p-12 flex flex-col justify-between relative bg-white">
          
          {/* Top Bar: Brand Logo & Close Button */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5">
              <img src="/polindra.png" alt="Polindra" className="w-7 h-7 object-contain" />
              <span className="font-bold text-[17px] text-[#101828] tracking-tight">
                Polindra
              </span>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-full text-[#667085] hover:text-[#101828] hover:bg-gray-100 transition-colors cursor-pointer"
              title="Tutup dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form Header */}
          <div className="mb-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#101828] tracking-tight">
              Welcome Back
            </h2>
            <p className="text-sm text-[#475467] mt-1.5 font-normal">
              Enter your email and password to access your account.
            </p>
          </div>

          {/* Main Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            
            {/* Email Field */}
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Email
              </label>
              <input
                type="email"
                placeholder="sellostore@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3]"
              />
            </div>

            {/* Password Field */}
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:ring-1 focus:ring-[#101828] transition-all text-[#101828] placeholder-[#98A2B3]"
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
            <div className="flex items-center justify-between text-xs sm:text-sm pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none text-[#344054]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-[#D0D5DD] text-[#101828] focus:ring-[#101828] cursor-pointer"
                />
                <span className="font-medium">Remember Me</span>
              </label>

              <a 
                href="#forgot" 
                onClick={(e) => { e.preventDefault(); alert('Tautan reset password telah dikirim ke email Anda.'); }}
                className="font-semibold text-[#101828] hover:underline"
              >
                Forgot Your Password?
              </a>
            </div>

            {/* Log In Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-[#0C111D] hover:bg-[#1D2939] text-white text-sm font-semibold rounded-xl transition-all shadow-xs hover:shadow-sm cursor-pointer active:scale-98 disabled:opacity-70 flex items-center justify-center gap-2 mt-2"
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
            <div className="relative flex items-center justify-center py-2">
              <div className="border-t border-[#EAECF0] w-full" />
              <span className="bg-white px-3 text-xs text-[#98A2B3] font-medium uppercase tracking-wider whitespace-nowrap">
                Or Login With
              </span>
              <div className="border-t border-[#EAECF0] w-full" />
            </div>

            {/* Social Buttons (Google & Apple) */}
            <div className="grid grid-cols-2 gap-3">
              {/* Google Button */}
              <button
                type="button"
                onClick={() => {
                  setLoginSuccess(true);
                  setTimeout(() => { setLoginSuccess(false); onClose(); }, 1200);
                }}
                className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-[#D0D5DD] rounded-xl text-xs sm:text-sm font-semibold text-[#344054] hover:bg-gray-50 transition-colors shadow-2xs cursor-pointer active:scale-98"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>Google</span>
              </button>

              {/* Apple Button */}
              <button
                type="button"
                onClick={() => {
                  setLoginSuccess(true);
                  setTimeout(() => { setLoginSuccess(false); onClose(); }, 1200);
                }}
                className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-[#D0D5DD] rounded-xl text-xs sm:text-sm font-semibold text-[#344054] hover:bg-gray-50 transition-colors shadow-2xs cursor-pointer active:scale-98"
              >
                <svg className="w-4 h-4 fill-current text-black" viewBox="0 0 24 24">
                  <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.63-.79 1.06-1.88.94-2.98-.94.04-2.03.63-2.68 1.4-.56.65-.99 1.76-.87 2.84 1.05.08 2.04-.54 2.61-1.26z"/>
                </svg>
                <span>Apple</span>
              </button>
            </div>

            {/* Register Link */}
            <div className="text-center pt-2">
              <p className="text-xs sm:text-sm text-[#475467]">
                Don't Have An Account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onSwitchToRegister) onSwitchToRegister();
                  }}
                  className="font-semibold text-[#101828] hover:underline cursor-pointer"
                >
                  Register Now.
                </button>
              </p>
            </div>

          </form>

          {/* Bottom Footer Info */}
          <div className="pt-6 mt-4 border-t border-[#F2F4F7] flex items-center justify-between text-[11px] text-[#98A2B3]">
            <span>Copyright © 2026 Polindra Enterprises LTD.</span>
            <a href="#privacy" className="hover:text-[#475467] transition-colors">Privacy Policy</a>
          </div>

        </div>

      </div>

    </div>
  );
};
