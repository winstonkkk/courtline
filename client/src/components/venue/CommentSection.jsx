/*
 * client/src/components/venue/CommentSection.jsx
 * comments on a location. New comments are seen by every
 * other user, instantly through the live connection. Text is rendered by
 * React (escaped), so HTML in a comment shows as text and cannot run.
 */
import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Trash2, LoaderCircle } from 'lucide-react';
import { useComments, useDeleteComment, usePostComment } from '../../hooks/queries.js';
import { useAuth } from '../../providers/auth.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { fmtDateTime, fmtRelative } from '../../lib/format.js';
import { ConfirmDialog, EmptyState, ErrorState, Loader } from '../common.jsx';

const MAX = 500;

export default function CommentSection({ venue }) {
  const { t, lang, error: errorText } = useI18n();
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const { data, isLoading, error, refetch } = useComments(venue.slug);
  const post = usePostComment(venue.slug);
  const remove = useDeleteComment(venue.slug);
  const [body, setBody] = useState('');
  const [formError, setFormError] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [, forceTick] = useState(0);
  const textRef = useRef(null);

  // Refresh "x minutes ago" labels every minute.
  useEffect(() => {
    const id = setInterval(() => forceTick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const submit = (e) => {
    e.preventDefault();
    const text = body.trim();
    if (!text) {
      setFormError(t('comments.emptyText'));
      textRef.current?.focus();
      return;
    }
    setFormError(null);
    post.mutate(text, {
      onSuccess: () => {
        setBody('');
        toast.show({ title: t('comments.posted') });
      },
      onError: (err) => setFormError(errorText(err)),
    });
  };

  const confirmDelete = () => remove.mutate(toDelete.id, {
    onSuccess: () => {
      setToDelete(null);
      toast.show({ title: t('comments.deleted') });
    },
    onError: (err) => {
      setToDelete(null);
      toast.show({ kind: 'error', title: errorText(err) });
    },
  });

  const comments = data ? data.comments : [];

  return (
    <section className="comments order-comments" id="comments" aria-labelledby="comments-title" data-testid="comments">
      <div className="section-title">
        <h2 id="comments-title">{t('comments.title')}</h2>
        <span className="count" data-testid="comment-count">{comments.length}</span>
      </div>

      <form className="comment-form" onSubmit={submit} noValidate>
        <label htmlFor="comment-body" className="field__label">{t('comments.label')}</label>
        <div className="comment-form__box">
          <span className={`avatar avatar--sm ${user.role === 'admin' ? 'avatar--admin' : ''}`} aria-hidden="true">{user.username.slice(0, 1)}</span>
          <textarea
            id="comment-body"
            ref={textRef}
            className="textarea"
            placeholder={t('comments.placeholder')}
            value={body}
            maxLength={MAX}
            rows={3}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
            }}
            aria-invalid={formError ? 'true' : undefined}
            aria-describedby="comment-help"
            data-testid="comment-input"
          />
        </div>
        <div className="comment-form__foot">
          <span id="comment-help" className={`field__hint ${formError ? 'is-error' : ''}`}>
            {formError || t('comments.visibleToAll')}
          </span>
          <span className={`comment-form__count ${body.length > MAX - 40 ? 'is-near' : ''}`} aria-live="polite">
            {t('comments.chars', { n: body.length })}
          </span>
          <button type="submit" className="btn btn--primary btn--sm" disabled={post.isPending} data-testid="comment-submit">
            {post.isPending ? <LoaderCircle className="spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
            {post.isPending ? t('comments.posting') : t('comments.post')}
          </button>
        </div>
      </form>

      {isLoading && <Loader />}
      {error && <ErrorState error={error} onRetry={refetch} />}
      {data && comments.length === 0 && (
        <EmptyState icon={MessageSquare} title={t('comments.empty')} text={t('comments.emptyText')} />
      )}
      <ol className="comment-list" data-testid="comment-list">
        {comments.map((c) => {
          const mine = c.author.id === user.id;
          return (
            <li key={c.id} className={`comment ${c.fresh ? 'is-fresh' : ''}`} data-testid="comment">
              <span className={`avatar avatar--sm ${c.author.role === 'admin' ? 'avatar--admin' : ''}`} aria-hidden="true">{c.author.username.slice(0, 1)}</span>
              <div className="comment__body">
                <div className="comment__head">
                  <span className="comment__author">{c.author.username}</span>
                  {mine && <span className="tag tag--court">{t('comments.you')}</span>}
                  {c.author.role === 'admin' && <span className="tag tag--volt">{t('role.admin')}</span>}
                  <time className="comment__time" dateTime={c.createdAt} title={fmtDateTime(c.createdAt, lang)}>
                    {fmtRelative(c.createdAt, lang)}
                  </time>
                  {(mine || isAdmin) && (
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm comment__delete"
                      onClick={() => setToDelete(c)}
                      aria-label={t('comments.delete')}
                      title={t('comments.delete')}
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
                <p className="comment__text">{c.body}</p>
              </div>
            </li>
          );
        })}
      </ol>

      {toDelete && (
        <ConfirmDialog
          title={t('comments.delete')}
          text={t('comments.confirmDelete')}
          busy={remove.isPending}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </section>
  );
}
