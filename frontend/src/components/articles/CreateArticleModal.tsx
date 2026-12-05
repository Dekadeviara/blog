import React, { useState } from 'react';
import { X, Send, AlertCircle } from 'lucide-react';
import type { Article } from '../../types';
import { CustomSelect } from '../ui/CustomSelect';

interface CreateArticleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onArticleCreated: (newArticle: Article) => void;
}

export const CreateArticleModal: React.FC<CreateArticleModalProps> = ({
  isOpen,
  onClose,
  onArticleCreated,
}) => {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState('Design');
  const [coverImage, setCoverImage] = useState('');
  const [readTime, setReadTime] = useState('5 min read');
  const [authorName, setAuthorName] = useState('Tim Riset Polindra');
  const [authorRole, setAuthorRole] = useState('Research & Engineering');
  const [content, setContent] = useState('');
  const [keyPoints, setKeyPoints] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    const parsedKeyPoints = keyPoints
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);

    const payload = {
      title,
      summary,
      category,
      coverImage,
      readTime,
      content,
      keyPoints: parsedKeyPoints,
      tags: [category.split(' ')[0], 'Enterprise', 'Insights'],
      author: {
        name: authorName,
        role: authorRole,
        avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop',
        bio: 'Kontributor tim riset dan komunikasi teknologi korporasi PT Nusantara Digital.',
      },
    };

    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mempublikasikan artikel');
      }

      onArticleCreated(data.data);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan sistem';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full p-5 sm:p-8 shadow-2xl border border-slate-200 relative my-4 sm:my-8">
        
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 mb-5 sm:mb-6">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">Publikasikan Artikel Baru</h3>
            <p className="text-xs text-slate-500 mt-0.5">Artikel baru akan langsung tampil di halaman utama blog.</p>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-rose-700 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Artikel</label>
            <input 
              type="text" 
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Optimasi Arsitektur Distributed Database pada FinTech"
              className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
              <CustomSelect
                value={category}
                onChange={setCategory}
                ariaLabel="Kategori"
                className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none bg-white"
                options={[
                  { value: 'Design', label: 'Design' },
                  { value: 'Product', label: 'Product' },
                  { value: 'Development', label: 'Development' },
                  { value: 'Customer Support', label: 'Customer Support' },
                  { value: 'Leadership', label: 'Leadership' },
                  { value: 'Management', label: 'Management' },
                  { value: 'Interviews', label: 'Interviews' },
                  { value: 'Business Growth', label: 'Business Growth' },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Estimasi Waktu Baca</label>
              <input 
                type="text" 
                value={readTime}
                onChange={(e) => setReadTime(e.target.value)}
                placeholder="misal: 6 min read"
                className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">URL Gambar Cover</label>
            <input 
              type="text" 
              value={coverImage}
              onChange={(e) => setCoverImage(e.target.value)}
              placeholder="https://images.unsplash.com/..."
              className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Ringkasan Singkat (Lead Paragraph)</label>
            <textarea 
              rows={2}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Jelaskan intisari artikel dalam 1-2 kalimat pengantar..."
              className="w-full px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Ringkasan Eksekutif (Key Points, pisahkan dengan baris baru)</label>
            <textarea 
              rows={2}
              value={keyPoints}
              onChange={(e) => setKeyPoints(e.target.value)}
              placeholder="Poin 1&#10;Poin 2&#10;Poin 3"
              className="w-full px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Konten Lengkap (Format Markdown didukung: ### Heading, - List)</label>
            <textarea 
              rows={6}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Tuliskan konten artikel Anda di sini..."
              className="w-full px-3.5 py-2 border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none font-mono text-sm sm:text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Penulis</label>
              <input 
                type="text" 
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan / Role Penulis</label>
              <input 
                type="text" 
                value={authorRole}
                onChange={(e) => setAuthorRole(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] rounded-xl shadow-xs cursor-pointer transition-all disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>{loading ? 'Menyimpan...' : 'Terbitkan Artikel'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};
