/*
 * client/src/pages/admin/AdminOverview.jsx  (route: /admin)
 * Admin dashboard: totals, events per venue (stacked: running/upcoming vs
 * ended), events per activity type, recent comments with moderation, and
 * the dataset's last-updated record.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminStats } from '../../hooks/admin.js';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { api } from '../../lib/api.js';
import { fmtDateTime, fmtNumber, fmtRelative } from '../../lib/format.js';
import { ConfirmDialog, ErrorState, Loader } from '../../components/common.jsx';

function useTip() {
  const [tip, setTip] = useState(null);
  const show = (e, text) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ x: Math.min(window.innerWidth - 120, Math.max(120, r.left + r.width / 2)), y: r.top, text });
  };
  const node = tip && <div className="viz-tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>;
  return { show, hide: () => setTip(null), node };
}

function VenueBars({ rows }) {
  const { t } = useI18n();
  const tip = useTip();
  const sorted = [...rows].sort((a, b) => b.events - a.events);
  const max = Math.max(1, ...sorted.map((r) => r.events));
  return (
    <>
      <div className="legend" style={{ marginBottom: 12 }}>
        <span className="legend__key"><span className="legend__swatch" />{t('admin.active')}</span>
        <span className="legend__key"><span className="legend__swatch legend__swatch--part" />{t('admin.ended')}</span>
      </div>
      <div className="bars" onMouseLeave={tip.hide}>
        {sorted.map((r) => {
          const ended = r.events - r.active;
          const text = `${r.name}: ${r.active} ${t('admin.active').toLowerCase()}, ${ended} ${t('admin.ended').toLowerCase()}`;
          return (
            <div
              key={r.id}
              className="bar-row"
              tabIndex={0}
              aria-label={text}
              onMouseEnter={(e) => tip.show(e, text)}
              onFocus={(e) => tip.show(e, text)}
              onBlur={tip.hide}
            >
              <Link className="bar-row__label" to={`/venues/${r.slug}`} tabIndex={-1}>{r.name}</Link>
              <div className="bar-row__track">
                {r.active > 0 && (
                  <span
                    className="bar-seg bar-seg--solid"
                    style={{ width: `${(r.active / max) * 100}%`, borderRadius: ended > 0 ? 0 : '0 4px 4px 0' }}
                  />
                )}
                {ended > 0 && (
                  <span
                    className="bar-seg bar-seg--light"
                    style={r.active > 0
                      ? { left: `calc(${(r.active / max) * 100}% + 2px)`, width: `calc(${(ended / max) * 100}% - 2px)` }
                      : { left: 0, width: `${(ended / max) * 100}%` }}
                  />
                )}
              </div>
              <span className="bar-row__value">{r.events}</span>
            </div>
          );
        })}
      </div>
      {tip.node}
    </>
  );
}

function CategoryBars({ rows }) {
  const { category } = useI18n();
  const tip = useTip();
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <>
      <div className="bars" onMouseLeave={tip.hide}>
        {rows.map((r) => {
          const text = `${category(r.category)}: ${r.count}`;
          return (
            <div key={r.category} className="bar-row" tabIndex={0} aria-label={text} onMouseEnter={(e) => tip.show(e, text)} onFocus={(e) => tip.show(e, text)} onBlur={tip.hide}>
              <span className="bar-row__label">{category(r.category)}</span>
              <div className="bar-row__track"><span className="bar-row__fill" style={{ width: `${(r.count / max) * 100}%` }} /></div>
              <span className="bar-row__value">{r.count}</span>
            </div>
          );
        })}
      </div>
      {tip.node}
    </>
  );
}

export default function AdminOverview() {
  const { t, lang, error: errorText } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useAdminStats();
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = `${t('admin.nav.overview')} | Courtline`;
  }, [t]);

  if (isLoading) return <Loader />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;

  const stats = ['venues', 'events', 'users', 'comments', 'bookings', 'likes'];

  const deleteComment = async () => {
    setBusy(true);
    try {
      await api.del(`/comments/${toDelete.id}`);
      toast.show({ title: t('comments.deleted') });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    } catch (err) {
      toast.show({ kind: 'error', title: errorText(err) });
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  };

  return (
    <div className="stack stack--lg">
      <header className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-head__title">{t('admin.nav.overview')}</h1>
          <p className="page-head__sub">{t('admin.overviewSub')}</p>
        </div>
      </header>

      <dl className="stat-row" data-testid="admin-stats">
        {stats.map((k) => (
          <div key={k} className="stat">
            <dt className="stat__label">{t(`admin.stat.${k}`)}</dt>
            <dd className="stat__value num">{fmtNumber(data.counts[k], lang)}</dd>
          </div>
        ))}
      </dl>

      <div className="admin-grid">
        <section className="panel" aria-labelledby="chart-venues">
          <div className="panel__head">
            <div>
              <h2 className="panel__title" id="chart-venues">{t('admin.perVenue')}</h2>
              <p className="field__hint">{t('admin.perVenueSub')}</p>
            </div>
          </div>
          <div className="panel__body"><VenueBars rows={data.perVenue} /></div>
        </section>

        <section className="panel" aria-labelledby="chart-cats">
          <div className="panel__head">
            <div>
              <h2 className="panel__title" id="chart-cats">{t('admin.byCategory')}</h2>
              <p className="field__hint">{t('admin.byCategorySub')}</p>
            </div>
          </div>
          <div className="panel__body"><CategoryBars rows={data.categories} /></div>
        </section>

        <section className="panel" aria-labelledby="last-upd">
          <div className="panel__head"><h2 className="panel__title" id="last-upd">{t('admin.lastUpdated')}</h2></div>
          <div className="panel__body">
            <p className="big-time num">{fmtDateTime(data.meta.lastUpdated, lang)}</p>
            <dl className="deflist" style={{ marginTop: 12 }}>
              <dt>{t('header.lastChange')}</dt><dd>{data.meta.lastChange}</dd>
              <dt>{t('header.changedBy')}</dt><dd>{data.meta.lastModifiedBy}</dd>
              <dt>{t('header.imported')}</dt><dd>{fmtDateTime(data.meta.importedAt, lang)}</dd>
            </dl>
          </div>
        </section>

        <section className="panel" aria-labelledby="recent-c">
          <div className="panel__head"><h2 className="panel__title" id="recent-c">{t('admin.recentComments')}</h2></div>
          <div className="panel__body">
            {data.recentComments.length === 0 && <p className="muted">{t('admin.nothing')}</p>}
            <ul className="mini-list">
              {data.recentComments.map((c) => (
                <li key={c.id}>
                  <div className="mini-list__text">
                    <span><strong>{c.author.username}</strong> {c.venue && <Link to={`/venues/${c.venue.slug}#comments`}>{c.venue.name}</Link>}</span>
                    <span className="mini-list__quote">{c.body}</span>
                    <span className="subtle">{fmtRelative(c.createdAt, lang)}</span>
                  </div>
                  <button type="button" className="icon-btn icon-btn--sm" aria-label={t('comments.delete')} onClick={() => setToDelete(c)}>
                    <Trash2 />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="panel" aria-labelledby="top-liked">
          <div className="panel__head"><h2 className="panel__title" id="top-liked">{t('admin.topLiked')}</h2></div>
          <div className="panel__body">
            {data.topLiked.length === 0 && <p className="muted">{t('admin.nothing')}</p>}
            <ul className="mini-list">
              {data.topLiked.map((e) => (
                <li key={e.id}>
                  <div className="mini-list__text">
                    <Link to={`/venues/${e.venue.slug}#event-${e.id}`}>{e.title}</Link>
                    <span className="subtle">{e.venue.name}</span>
                  </div>
                  <span className="trending__likes"><Heart aria-hidden="true" /> <span className="num">{e.likeCount}</span></span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {toDelete && (
        <ConfirmDialog
          title={t('comments.delete')}
          text={t('comments.confirmDelete')}
          busy={busy}
          onConfirm={deleteComment}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
