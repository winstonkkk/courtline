/*
 * client/src/pages/admin/AdminEvents.jsx  (route: /admin/events)
 * CRUD for stored events. The list is paginated on the
 * server; create and edit open in a drawer with its own URL
 * (/admin/events/new, /admin/events/:id) so Back closes it.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { CalendarX, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useAdminEvents, useAdminMutation, useAdminVenues } from '../../hooks/admin.js';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { CATEGORY_KEYS } from '../../lib/schedule.js';
import { fmtDateRange, fmtRelative } from '../../lib/format.js';
import { ConfirmDialog, EmptyState, ErrorState, Loader } from '../../components/common.jsx';
import useDebounced from '../../hooks/useDebounced.js';

const SORTS = ['-updatedAt', 'startDate', 'title', '-likeCount'];

export default function AdminEvents() {
  const { t, lang, category, error: errorText } = useI18n();
  const toast = useToast();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const debouncedQ = useDebounced(q, 300);
  const { data: venues } = useAdminVenues();
  const remove = useAdminMutation('events');
  const [toDelete, setToDelete] = useState(null);

  const page = Math.max(1, Number(params.get('page')) || 1);
  const sort = SORTS.includes(params.get('sort')) ? params.get('sort') : '-updatedAt';
  const venue = params.get('venue') || '';
  const cat = CATEGORY_KEYS.includes(params.get('type')) ? params.get('type') : '';

  const setParam = (patch, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, String(v)) : next.delete(k)));
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if ((params.get('q') || '') !== debouncedQ.trim()) setParam({ q: debouncedQ.trim() });
  }, [debouncedQ]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.title = `${t('admin.nav.events')} | Courtline`;
  }, [t]);

  const query = useMemo(() => {
    const p = { page: String(page), limit: '15', sort };
    if (params.get('q')) p.q = params.get('q');
    if (venue) p.venue = venue;
    if (cat) p.category = cat;
    return p;
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data, isLoading, error, refetch, isFetching } = useAdminEvents(query);

  const doDelete = () => remove.mutate({ action: 'delete', id: toDelete.id }, {
    onSuccess: () => {
      toast.show({ title: t('admin.events.deleted'), text: toDelete.title });
      setToDelete(null);
    },
    onError: (err) => {
      toast.show({ kind: 'error', title: errorText(err) });
      setToDelete(null);
    },
  });

  return (
    <div className="stack">
      <header className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-head__title">{t('admin.nav.events')}</h1>
          <p className="page-head__sub">{data ? t('admin.events.sub', { n: data.total }) : ''}</p>
        </div>
        <Link className="btn btn--primary" to={{ pathname: 'new', search: location.search }} data-testid="new-event">
          <Plus aria-hidden="true" /> {t('admin.events.new')}
        </Link>
      </header>

      <div className="panel filterbar">
        <div className="input-with-icon filterbar__search">
          <Search aria-hidden="true" />
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('admin.events.search')} aria-label={t('admin.events.search')} data-testid="admin-event-search" />
        </div>
        <select className="select" value={venue} onChange={(e) => setParam({ venue: e.target.value })} aria-label={t('admin.events.colVenue')}>
          <option value="">{t('admin.events.allVenues')}</option>
          {(venues || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
        <select className="select" value={cat} onChange={(e) => setParam({ type: e.target.value })} aria-label={t('explore.activity')}>
          <option value="">{t('explore.allActivities')}</option>
          {CATEGORY_KEYS.map((c) => <option key={c} value={c}>{category(c)}</option>)}
        </select>
        <select className="select" value={sort} onChange={(e) => setParam({ sort: e.target.value === '-updatedAt' ? '' : e.target.value })} aria-label={t('explore.sortBy')}>
          {SORTS.map((s) => <option key={s} value={s}>{t(`admin.events.sort.${s}`)}</option>)}
        </select>
      </div>

      <div className="panel panel--flush">
        {isLoading && <Loader />}
        {error && <ErrorState error={error} onRetry={refetch} />}
        {data && data.items.length === 0 && <EmptyState icon={CalendarX} title={t('event.none')} />}
        {data && data.items.length > 0 && (
          <div className="table-wrap">
            <table className={`table admin-table ${isFetching ? 'is-fetching' : ''}`} data-testid="admin-events-table">
              <thead>
                <tr>
                  <th scope="col">{t('admin.events.colTitle')}</th>
                  <th scope="col">{t('admin.events.colVenue')}</th>
                  <th scope="col">{t('admin.events.colDates')}</th>
                  <th scope="col">{t('admin.events.colTime')}</th>
                  <th scope="col" className="num-col">{t('admin.events.colFee')}</th>
                  <th scope="col" className="num-col">{t('admin.events.colPlaces')}</th>
                  <th scope="col">{t('admin.events.colUpdated')}</th>
                  <th scope="col" className="num-col">{t('admin.events.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link className="cell-title" to={{ pathname: e.id, search: location.search }}>{e.title}</Link>
                      <span className="cell-sub">{e.activityNo}, {category(e.category)}</span>
                    </td>
                    <td>{e.venue ? e.venue.name : ''}</td>
                    <td className="nowrap">{fmtDateRange(e.startDate, e.endDate, lang)}</td>
                    <td className="nowrap num">{e.startTime}–{e.endTime}</td>
                    <td className="num-col">{e.fee > 0 ? `$${e.fee}` : t('event.free')}</td>
                    <td className="num-col num">{e.placesLeft}/{e.quota}</td>
                    <td className="nowrap subtle">{fmtRelative(e.updatedAt, lang)}</td>
                    <td className="num-col nowrap">
                      <Link className="icon-btn icon-btn--sm" to={{ pathname: e.id, search: location.search }} aria-label={`${t('common.edit')}: ${e.title}`} title={t('common.edit')}>
                        <Pencil />
                      </Link>
                      <button type="button" className="icon-btn icon-btn--sm danger-hover" onClick={() => setToDelete(e)} aria-label={`${t('common.delete')}: ${e.title}`} title={t('common.delete')} data-testid="delete-event">
                        <Trash2 />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.pages > 1 && (
          <nav className="pager" aria-label="Pagination">
            <span>{t('programmes.page', { page: data.page, pages: data.pages })}</span>
            <div className="pager__btns">
              <button type="button" className="btn btn--quiet btn--sm" disabled={data.page <= 1} onClick={() => setParam({ page: data.page - 1 > 1 ? data.page - 1 : '' }, true)}>
                <ChevronLeft aria-hidden="true" /> {t('programmes.prev')}
              </button>
              <button type="button" className="btn btn--quiet btn--sm" disabled={data.page >= data.pages} onClick={() => setParam({ page: data.page + 1 }, true)}>
                {t('programmes.next')} <ChevronRight aria-hidden="true" />
              </button>
            </div>
          </nav>
        )}
      </div>

      {toDelete && (
        <ConfirmDialog
          title={t('common.delete')}
          text={t('admin.events.confirmDelete', { title: toDelete.title })}
          busy={remove.isPending}
          onConfirm={doDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
      <Outlet context={{ venues }} />
    </div>
  );
}
