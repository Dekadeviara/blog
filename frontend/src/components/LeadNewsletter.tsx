import React, { useState } from 'react';
import { Mail, CheckCircle2, ArrowRight } from 'lucide-react';

export const LeadNewsletter: React.FC = () => {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (email) {
      setSubscribed(true);
      setEmail('');
    }
  };

  return (
    <div className="my-16 rounded-3xl bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-900 p-8 sm:p-12 text-white shadow-xl border border-indigo-800/50 relative overflow-hidden">
      <div className="absolute right-0 top-0 w-80 h-80 bg-violet-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-3xl mx-auto text-center space-y-4">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
          <Mail className="w-3.5 h-3.5" />
          Buletin Eksekutif
        </span>
        <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
          Dapatkan Analisis Teknologi & Regulasi Industri Langsung ke Inbox Anda
        </h2>
        <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-xl mx-auto">
          Dikurasi langsung oleh tim arsitek piranti lunak dan konsultan tata kelola PT kami setiap hari Kamis. Tanpa spam.
        </p>

        {subscribed ? (
          <div className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-sm font-semibold mt-4">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span>Terima kasih! Anda telah terdaftar dalam buletin mingguan kami.</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 max-w-md mx-auto pt-4">
            <input 
              type="email" 
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Masukkan email korporat Anda..."
              className="flex-1 px-4 py-3 rounded-xl text-sm bg-white/10 border border-white/20 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:bg-white/15"
            />
            <button
              type="submit"
              className="px-6 py-3 rounded-xl text-sm font-bold bg-indigo-500 hover:bg-indigo-400 text-white shadow-lg shadow-indigo-500/30 transition-all flex items-center justify-center gap-2 shrink-0"
            >
              <span>Berlangganan</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
