import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { MessageSquare, Send, CornerDownRight, Trash2, LogIn, UserPlus, AlertCircle } from 'lucide-react';
import type { ArticleComment, User } from '../../types';
import { isAdminRole, hasPermission } from '../../types';

interface ArticleCommentsProps {
  slug: string;
  articleAuthorId?: string;
  currentUser: User | null;
  authToken: string;
  onLoginClick?: () => void;
  onRegisterClick?: () => void;
  onCommentCountChange?: (count: number) => void;
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Baru saja';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} mnt lalu`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam lalu`;
  return new Date(iso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const ArticleComments: React.FC<ArticleCommentsProps> = ({
  slug,
  articleAuthorId,
  currentUser,
  authToken,
  onLoginClick,
  onRegisterClick,
  onCommentCountChange,
}) => {
  const [comments, setComments] = useState<ArticleComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(slug)}/comments`);
      const json = await res.json().catch(() => ({}));
      const list: ArticleComment[] = Array.isArray(json?.data) ? json.data : [];
      setComments(list);
      onCommentCountChange?.(list.length);
    } catch {
      setComments([]);
      onCommentCountChange?.(0);
    } finally {
      setLoading(false);
    }
  }, [slug, onCommentCountChange]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const { topLevel, repliesByParent } = useMemo(() => {
    const roots: ArticleComment[] = [];
    const repliesMap = new Map<string, ArticleComment[]>();
    for (const c of comments) {
      if (!c.parentId) {
        roots.push(c);
      } else {
        const list = repliesMap.get(c.parentId) || [];
        list.push(c);
        repliesMap.set(c.parentId, list);
      }
    }
    return { topLevel: roots, repliesByParent: repliesMap };
  }, [comments]);

  const submitComment = async (contentText: string, parentId = '') => {
    if (!authToken || !currentUser) {
      onLoginClick?.();
      return null;
    }
    const res = await fetch(`/api/articles/${encodeURIComponent(slug)}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ content: contentText.trim(), parentId }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error || 'Gagal mengirim komentar');
    return json?.data as ArticleComment;
  };

  const handleSubmitRoot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!draft.trim()) return;
    setSubmitting(true);
    try {
      const created = await submitComment(draft, '');
      if (created) {
        setComments((prev) => {
          const next = [...prev, created];
          onCommentCountChange?.(next.length);
          return next;
        });
        setDraft('');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim komentar');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReply = async (e: React.FormEvent, parentId: string) => {
    e.preventDefault();
    setError('');
    if (!replyDraft.trim()) return;
    setReplySubmitting(true);
    try {
      const created = await submitComment(replyDraft, parentId);
      if (created) {
        setComments((prev) => {
          const next = [...prev, created];
          onCommentCountChange?.(next.length);
          return next;
        });
        setReplyDraft('');
        setReplyToId(null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim balasan');
    } finally {
      setReplySubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (!authToken || deletingId) return;
    setDeletingId(commentId);
    setError('');
    try {
      const res = await fetch(
        `/api/articles/${encodeURIComponent(slug)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal menghapus komentar');
      setComments((prev) => {
        const next = prev.filter((c) => c.id !== commentId && c.parentId !== commentId);
        onCommentCountChange?.(next.length);
        return next;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus komentar');
    } finally {
      setDeletingId(null);
    }
  };

  const canDeleteComment = (c: ArticleComment) => {
    if (!currentUser) return false;
    if (c.userId === currentUser.id) return true;
    return isAdminRole(currentUser.role) || hasPermission(currentUser, 'articles:manage');
  };

  const renderCommentCard = (c: ArticleComment, isReply = false) => {
    const isAuthor = Boolean(c.isAuthor || (articleAuthorId && c.userId === articleAuthorId));
    return (
      <div
        key={c.id}
        className={`flex items-start gap-3 ${isReply ? 'py-2.5' : 'py-3.5'}`}
      >
        <span className="w-8 h-8 rounded-full bg-[#101828] text-white flex items-center justify-center text-xs font-bold overflow-hidden shrink-0">
          {c.userAvatar ? (
            <img src={c.userAvatar} alt={c.userName} className="w-full h-full object-cover" />
          ) : (
            c.userName.charAt(0).toUpperCase()
          )}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-xs sm:text-sm font-bold text-[#101828] truncate">
                {c.userName}
              </span>
              {isAuthor && (
                <span className="px-2 py-0.5 rounded-full bg-[#101828] text-white text-[10px] font-semibold">
                  Penulis
                </span>
              )}
              <span className="text-[11px] text-[#667085]">
                • {formatRelativeTime(c.createdAt)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isReply && currentUser && (
                <button
                  type="button"
                  onClick={() => {
                    if (replyToId === c.id) {
                      setReplyToId(null);
                      setReplyDraft('');
                    } else {
                      setReplyToId(c.id);
                      setReplyDraft('');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#475467] hover:text-[#101828] cursor-pointer"
                >
                  <CornerDownRight className="w-3 h-3" />
                  <span>Balas</span>
                </button>
              )}
              {canDeleteComment(c) && (
                <button
                  type="button"
                  disabled={deletingId === c.id}
                  onClick={() => void handleDelete(c.id)}
                  title="Hapus komentar"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#667085] hover:text-rose-600 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" />
                  <span className="hidden sm:inline">Hapus</span>
                </button>
              )}
            </div>
          </div>

          <p className="text-xs sm:text-sm text-[#344054] leading-relaxed whitespace-pre-wrap break-words">
            {c.content}
          </p>
        </div>
      </div>
    );
  };

  return (
    <section
      id="komentar"
      aria-label="Diskusi dan Komentar Artikel"
      className="mt-10 pt-8 border-t border-[#EAECF0] space-y-5 scroll-mt-24"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base sm:text-lg font-bold text-[#101828] flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#475467]" />
          <span>Komentar ({comments.length})</span>
        </h2>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Composer or Login Prompt */}
      {currentUser && authToken ? (
        <form
          onSubmit={handleSubmitRoot}
          className="rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs text-[#475467]">
            <span className="font-semibold text-[#101828]">{currentUser.name}</span>
            <span>• Tulis tanggapan atau pertanyaan Anda</span>
          </div>
          <textarea
            rows={3}
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Bagikan pendapat atau pertanyaan seputar artikel ini..."
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] resize-none text-[#101828] placeholder-[#98A2B3]"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#667085]">{draft.length}/2000 karakter</span>
            <button
              type="submit"
              disabled={submitting || !draft.trim()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Mengirim...' : 'Kirim Komentar'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs sm:text-sm font-bold text-[#101828]">
              Masuk untuk ikut berkomentar &amp; menyukai artikel
            </p>
            <p className="text-xs text-[#667085]">
              Komentar dan Like hanya tersedia bagi pembaca yang sudah masuk akun agar diskusi tetap sehat.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onLoginClick}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Masuk</span>
            </button>
            <button
              type="button"
              onClick={onRegisterClick}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-gray-50 text-[#101828] text-xs font-semibold cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Daftar</span>
            </button>
          </div>
        </div>
      )}

      {/* Comments List */}
      {loading ? (
        <div className="space-y-3 py-2">
          <div className="h-14 rounded-xl skeleton" />
          <div className="h-14 rounded-xl skeleton" />
        </div>
      ) : topLevel.length === 0 ? (
        <div className="py-6 text-center text-xs sm:text-sm text-[#667085] border border-dashed border-[#EAECF0] rounded-2xl">
          Belum ada komentar. Jadilah yang pertama menanggapi artikel ini!
        </div>
      ) : (
        <div className="divide-y divide-[#EAECF0]">
          {topLevel.map((root) => {
            const replies = repliesByParent.get(root.id) || [];
            return (
              <div key={root.id} className="py-1">
                {renderCommentCard(root, false)}

                {/* Inline Reply Composer */}
                {replyToId === root.id && currentUser && (
                  <form
                    onSubmit={(e) => void handleSubmitReply(e, root.id)}
                    className="ml-8 sm:ml-11 mb-3 pl-3 border-l-2 border-[#D0D5DD] space-y-2"
                  >
                    <textarea
                      rows={2}
                      maxLength={2000}
                      autoFocus
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder={`Balas komentar ${root.userName}...`}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-[#F9FAFB] border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:bg-white resize-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={replySubmitting || !replyDraft.trim()}
                        className="px-3 py-1.5 rounded-lg bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {replySubmitting ? 'Mengirim...' : 'Kirim Balasan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyToId(null);
                          setReplyDraft('');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#D0D5DD] text-xs font-semibold text-[#475467] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}

                {/* 1-Level Nested Replies */}
                {replies.length > 0 && (
                  <div className="ml-8 sm:ml-11 pl-3.5 border-l-2 border-[#EAECF0] divide-y divide-[#F2F4F7] mb-2">
                    {replies.map((rep) => renderCommentCard(rep, true))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
