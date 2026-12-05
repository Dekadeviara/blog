import React, { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code2,
  Link as LinkIcon,
  Image as ImageIcon,
  Undo2,
  Redo2,
  Upload,
  X,
  Check,
  Search,
} from 'lucide-react';
import type { MediaAsset } from '../../types';
import { ensureHTMLContent } from '../../utils/seoAnalyzer';
import { fileFromDataUrl, uploadImageAsWebP } from '../../utils/imageUpload';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  token?: string | null;
  apiBase?: string;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Tulis isi artikel di sini...',
  token,
  apiBase = '',
}) => {
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaSearch, setMediaSearch] = useState('');
  const [selectedUrl, setSelectedUrl] = useState('');
  const [selectedTitle, setSelectedTitle] = useState('');
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [inlineUploadMsg, setInlineUploadMsg] = useState('');
  const [mediaError, setMediaError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastExternalValue = useRef<string>('');
  const handlePastedFilesRef = useRef<(files: File[]) => void>(() => {});
  const normalizeEmbeddedImagesRef = useRef<() => void>(() => {});

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          class: 'text-[var(--brand-accent)] underline underline-offset-2',
        },
      }),
      Image.configure({
        HTMLAttributes: {
          class: 'rounded-xl border border-slate-200 max-w-full h-auto my-4',
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: ensureHTMLContent(value),
    editorProps: {
      attributes: {
        class:
          'prose prose-slate max-w-none min-h-[260px] sm:min-h-[360px] px-3.5 sm:px-5 py-3 sm:py-4 focus:outline-none text-[15px] leading-relaxed [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mt-6 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:mt-5 [&_h3]:mb-2 [&_blockquote]:border-l-4 [&_blockquote]:border-blue-500 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-slate-600 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_pre]:bg-slate-900 [&_pre]:text-slate-100 [&_pre]:p-4 [&_pre]:rounded-lg [&_pre]:overflow-x-auto',
      },
      handlePaste: (_view, event) => {
        const clipboard = event.clipboardData;
        if (!clipboard) return false;
        const fromFiles = Array.from(clipboard.files || []).filter(
          (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name)
        );
        const fromItems =
          fromFiles.length > 0
            ? []
            : Array.from(clipboard.items || [])
                .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
                .map((it) => it.getAsFile())
                .filter((f): f is File => Boolean(f));
        const imageFiles = fromFiles.length > 0 ? fromFiles : fromItems;
        const plainText = clipboard.getData('text/plain')?.trim() || '';
        if (imageFiles.length > 0 && !plainText) {
          event.preventDefault();
          handlePastedFilesRef.current(imageFiles);
          return true;
        }
        const pastedHtml = clipboard.getData('text/html') || '';
        if (/data:image\/(?!webp)[a-z0-9.+-]+;base64,/i.test(pastedHtml)) {
          window.setTimeout(() => normalizeEmbeddedImagesRef.current(), 0);
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const droppedImages = Array.from(event.dataTransfer?.files || []).filter(
          (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name)
        );
        if (droppedImages.length === 0) return false;
        event.preventDefault();
        handlePastedFilesRef.current(droppedImages);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      lastExternalValue.current = html;
      onChange(html);
    },
  });

  useEffect(() => {
    if (!editor) return;
    const normalized = ensureHTMLContent(value);
    if (value !== lastExternalValue.current && editor.getHTML() !== normalized) {
      lastExternalValue.current = normalized;
      editor.commands.setContent(normalized, { emitUpdate: false });
    }
  }, [value, editor]);

  const loadMediaLibrary = async () => {
    setMediaLoading(true);
    setMediaError('');
    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${apiBase}/api/media`, { headers });
      if (!res.ok) throw new Error('Gagal memuat Pustaka Media');
      const data = await res.json();
      setMediaAssets(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setMediaError(err?.message || 'Gagal memuat media');
    } finally {
      setMediaLoading(false);
    }
  };

  const openMediaPicker = () => {
    setSelectedUrl('');
    setSelectedTitle('');
    setAltText('');
    setCaption('');
    setMediaSearch('');
    setShowMediaModal(true);
    void loadMediaLibrary();
  };

  const uploadAndRegisterImage = async (file: File, customAlt?: string) => {
    const uploaded = await uploadImageAsWebP(file, { authToken: token || '' });
    const defaultTitle = file.name.replace(/\.[^.]+$/, '') || 'gambar-artikel';
    const regRes = await fetch(`${apiBase}/api/media`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        url: uploaded.url,
        title: defaultTitle,
        altText: customAlt || defaultTitle,
        caption,
        width: uploaded.width,
        height: uploaded.height,
        sizeBytes: uploaded.webpSize,
      }),
    });
    if (regRes.ok) {
      const created: MediaAsset = await regRes.json();
      setMediaAssets((prev) => [created, ...prev]);
    }
    return { uploaded, defaultTitle };
  };

  useEffect(() => {
    handlePastedFilesRef.current = async (files: File[]) => {
      if (!editor || files.length === 0) return;
      setInlineUploadMsg('Mengonversi & mengunggah gambar ke WebP...');
      setMediaError('');
      try {
        for (const f of files) {
          const { uploaded, defaultTitle } = await uploadAndRegisterImage(f);
          editor
            .chain()
            .focus()
            .setImage({
              src: uploaded.url,
              alt: defaultTitle || 'Gambar artikel',
            })
            .run();
        }
      } catch (err: any) {
        setMediaError(err?.message || 'Gagal mengonversi gambar tempel ke WebP');
      } finally {
        setInlineUploadMsg('');
      }
    };

    normalizeEmbeddedImagesRef.current = async () => {
      if (!editor) return;
      const targets: Array<{ src: string }> = [];
      editor.state.doc.descendants((node) => {
        if (node.type.name === 'image' && typeof node.attrs?.src === 'string') {
          const src = node.attrs.src;
          if (/^data:image\/(?!webp)[a-z0-9.+-]+;base64,/i.test(src)) {
            targets.push({ src });
          }
        }
      });
      if (targets.length === 0) return;
      setInlineUploadMsg('Mengompres gambar tempelan ke WebP...');
      try {
        for (const t of targets) {
          const file = await fileFromDataUrl(t.src, 'pasted-image');
          const { uploaded } = await uploadAndRegisterImage(file);
          const { state, view } = editor;
          let tr = state.tr;
          let updated = false;
          state.doc.descendants((node, pos) => {
            if (node.type.name === 'image' && node.attrs?.src === t.src) {
              tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: uploaded.url });
              updated = true;
            }
          });
          if (updated) view.dispatch(tr);
        }
      } catch {
        // Keep editor usable even if an inline data URL cannot be re-encoded
      } finally {
        setInlineUploadMsg('');
      }
    };
  });

  const handleUploadImage = async (file: File) => {
    setUploading(true);
    setMediaError('');
    try {
      const { uploaded, defaultTitle } = await uploadAndRegisterImage(file, altText || undefined);
      setSelectedUrl(uploaded.url);
      setSelectedTitle(defaultTitle);
      if (!altText) setAltText(defaultTitle);
    } catch (err: any) {
      setMediaError(err?.message || 'Upload gagal');
    } finally {
      setUploading(false);
    }
  };

  const insertImageToEditor = () => {
    if (!editor || !selectedUrl.trim()) return;
    editor
      .chain()
      .focus()
      .setImage({
        src: selectedUrl.trim(),
        alt: altText.trim() || selectedTitle.trim() || 'Gambar artikel',
        title: caption.trim() || undefined,
      })
      .run();
    if (caption.trim()) {
      editor.chain().focus().insertContent(`<p><em>${caption.trim()}</em></p>`).run();
    }
    setShowMediaModal(false);
  };

  const applyLink = () => {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
    }
    setShowLinkModal(false);
  };

  if (!editor) return null;

  const filteredAssets = mediaAssets.filter((m) => {
    const q = mediaSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      m.title.toLowerCase().includes(q) ||
      m.altText.toLowerCase().includes(q) ||
      (m.caption || '').toLowerCase().includes(q)
    );
  });

  const btnCls = (active?: boolean) =>
    `inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-medium transition-colors ${
      active
        ? 'bg-slate-900 text-white'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 px-2.5 sm:px-3 py-2 border-b border-slate-200 bg-slate-50/80">
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={btnCls(editor.isActive('heading', { level: 2 }))}
          title="Heading 2 (H2)"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className={btnCls(editor.isActive('heading', { level: 3 }))}
          title="Heading 3 (H3)"
        >
          <Heading3 className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-slate-200 mx-1" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={btnCls(editor.isActive('bold'))}
          title="Tebal (Bold)"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={btnCls(editor.isActive('italic'))}
          title="Miring (Italic)"
        >
          <Italic className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-slate-200 mx-1" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={btnCls(editor.isActive('bulletList'))}
          title="Daftar Poin"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={btnCls(editor.isActive('orderedList'))}
          title="Daftar Bernomor"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={btnCls(editor.isActive('blockquote'))}
          title="Kutipan (Blockquote)"
        >
          <Quote className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          className={btnCls(editor.isActive('codeBlock'))}
          title="Blok Kode"
        >
          <Code2 className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-slate-200 mx-1" />

        <button
          type="button"
          onClick={() => {
            const prev = editor.getAttributes('link').href || 'https://';
            setLinkUrl(prev);
            setShowLinkModal(true);
          }}
          className={btnCls(editor.isActive('link'))}
          title="Sisipkan Tautan"
        >
          <LinkIcon className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={openMediaPicker}
          className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 transition-colors"
          title="Sisipkan Gambar dari Pustaka Media"
        >
          <ImageIcon className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
          Media
        </button>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            className={`${btnCls(false)} disabled:opacity-35`}
            title="Urungkan"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            className={`${btnCls(false)} disabled:opacity-35`}
            title="Ulangi"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline Link Bar */}
      {showLinkModal && (
        <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5 bg-blue-50/70 border-b border-blue-100">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://contoh.com atau /slug-artikel/"
            className="flex-1 min-w-0 w-full sm:w-auto px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[var(--brand-accent)]"
          />
          <button
            type="button"
            onClick={applyLink}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--brand-accent)] text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Check className="w-3.5 h-3.5" />
            Terapkan
          </button>
          <button
            type="button"
            onClick={() => setShowLinkModal(false)}
            className="p-1.5 text-slate-500 hover:text-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {(inlineUploadMsg || (!showMediaModal && mediaError)) && (
        <div
          className={`px-4 py-2 border-b text-xs font-medium ${
            mediaError && !showMediaModal
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-blue-50 border-blue-100 text-[var(--brand-accent)]'
          }`}
        >
          {mediaError && !showMediaModal ? mediaError : inlineUploadMsg}
        </div>
      )}

      {/* Editor Surface */}
      <EditorContent editor={editor} />

      {/* Media Library Modal */}
      {showMediaModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Pustaka Media</h3>
                <p className="text-xs text-slate-500">Pilih gambar atau unggah baru, lalu lengkapi Alt Text & Caption.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowMediaModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={mediaSearch}
                    onChange={(e) => setMediaSearch(e.target.value)}
                    placeholder="Cari nama file atau alt text..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadImage(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'Mengunggah...' : 'Unggah Gambar'}
                </button>
              </div>

              {mediaError && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {mediaError}
                </div>
              )}

              {mediaLoading ? (
                <div className="py-10 text-center text-xs text-slate-400">Memuat pustaka media...</div>
              ) : filteredAssets.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-h-52 overflow-y-auto pr-1">
                  {filteredAssets.map((asset) => {
                    const isSelected = selectedUrl === asset.url;
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => {
                          setSelectedUrl(asset.url);
                          setSelectedTitle(asset.title);
                          setAltText(asset.altText || asset.title);
                          setCaption(asset.caption || '');
                        }}
                        className={`group text-left rounded-xl border overflow-hidden transition-all ${
                          isSelected
                            ? 'border-[var(--brand-accent)] ring-2 ring-blue-100'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="aspect-video bg-slate-100 overflow-hidden">
                          <img src={asset.url} alt={asset.altText || asset.title} className="w-full h-full object-cover" />
                        </div>
                        <div className="p-2">
                          <p className="text-[11px] font-medium text-slate-800 truncate">{asset.title || 'Media'}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  Belum ada media tersimpan. Unggah gambar baru atau tempel URL di bawah.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">URL Gambar</label>
                  <input
                    type="url"
                    value={selectedUrl}
                    onChange={(e) => setSelectedUrl(e.target.value)}
                    placeholder="https://... atau /uploads/..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Alt Text (Wajib untuk SEO & Aksesibilitas)
                  </label>
                  <input
                    type="text"
                    value={altText}
                    onChange={(e) => setAltText(e.target.value)}
                    placeholder="Jelaskan isi gambar secara singkat"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Caption (Opsional)</label>
                  <input
                    type="text"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Keterangan di bawah gambar"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowMediaModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/70"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!selectedUrl.trim()}
                onClick={insertImageToEditor}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--brand-accent)] text-white hover:bg-blue-700 disabled:opacity-40"
              >
                Sisipkan ke Artikel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
