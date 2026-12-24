/*
 * client/src/pages/ProgrammesPage.jsx  (route: /programmes)
 * Browse every event across the ten venues, with the "most liked" strip
 * (extra feature: likes) and booking buttons. Filters live in the URL.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarX, ChevronLeft, ChevronRight, Flame, Heart, Search } from 'lucide-react';
import { useEvents, useTrending, useVenues } from '../hooks/queries.js';
import { useI18n } from '../i18n/index.jsx';
import { CATEGORY_KEYS } from '../lib/schedule.js';
import { fmtDateRange } from '../lib/format.js';
import EventCard from '../components/venue/EventCard.jsx';
import { EmptyState, ErrorState, Loader } from '../components/common.jsx';
import useDebounced from '../hooks/useDebounced.js';

function Trending() {
  const { t, lang } = useI18n();
  const { data } = useTrending();
  return (
    <section className="trending" aria-labelledby="trending-title" data-testid="trending">
      <h2 id="trending-title" className="trending__title"><Flame aria-hidden="true" /> {t('programmes.trending')}</h2>
      {data && data.length === 0 && <p className="muted">{t('programmes.trendingEmpty')}</p>}
      {data && data.length > 0 && (
        <ol className="trending__list">
          {data.map((e, i) => (
            <li key={e.id} className="trending__item">
              <span className="trending__rank num" aria-hidden="true">{i + 1}</span>
              <div className="trending__text">
                <Link to={`/venues/${e.venue.slug}#event-${e.id}`} className="trending__name">{e.title}</Link>
                <span className="subtle">{e.venue.name}, {fmtDateRange(e.startDate, e.endDate, lang)}</span>
              </div>
              <span className="trending__likes"><Heart aria-hidden="true" /> <span className="num">{e.likeCount}</span></span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function ProgrammesPage() {
  const { t, category } = useI18n();
  const [params, setParams] = useSearchParams();
  const { data: venues } = useVenues();
  const [q, setQ] = useState(params.get('q') || '');
  const debouncedQ = useDebounced(q, 300);

  const state = {
    category: CATEGORY_KEYS.includes(params.get('type')) ? params.get('type') : '',
    venue: params.get('venue') || '',
    status: ['active', 'all', 'ended'].includes(params.get('status')) ? params.get('status') : 'active',
    free: params.get('free') === '1',
    sort: ['start', 'popular', 'places', 'title'].includes(params.get('sort')) ? params.get('sort') : 'start',
    page: Math.max(1, Number(params.get('page')) || 1),
  };

  const setParam = (patch, { keepPage = false } = {}) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v === null || v === false || v === undefined) next.delete(k);
      else next.set(k, String(v));
    }
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if ((params.get('q') || '') !== debouncedQ) setParam({ q: debouncedQ.trim() });
  }, [debouncedQ]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.title = `${t('programmes.title')} | Courtline`;
  }, [t]);

  const query = useMemo(() => {
    const p = { status: state.status, sort: state.sort, page: String(state.page), limit: '12' };
    if (params.get('q')) p.q = params.get('q');
    if (state.category) p.category = state.category;
    if (state.venue) p.venue = state.venue;
    if (state.free) p.free = '1';
    return p;
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data, isLoading, isFetching, error, refetch } = useEvents(query);

  const goPage = (page) => {
    setParam({ page: page > 1 ? page : '' }, { keepPage: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-head__title">{t('programmes.title')}</h1>
          <p className="page-head__sub">{t('programmes.sub')}</p>
        </div>
      </header>
      <div className="court-rule" aria-hidden="true" />

      <div className="programmes-layout">
        <div className="programmes-main">
          <div className="panel filterbar">
            <div className="input-with-icon filterbar__search">
              <Search aria-hidden="true" />
              <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('programmes.search')} aria-label={t('programmes.search')} data-testid="programmes-search" />
            </div>
            <select className="select" value={state.venue} onChange={(e) => setParam({ venue: e.target.value })} aria-label={t('programmes.venue')}>
              <option value="">{t('programmes.allVenues')}</option>
              {(venues || []).map((v) => <option key={v.id} value={v.slug}>{v.name}</option>)}
            </select>
            <select className="select" value={state.status} onChange={(e) => setParam({ status: e.target.value === 'active' ? '' : e.target.value })} aria-label={t('event.status.ongoing')}>
              {['active', 'all', 'ended'].map((s) => <option key={s} value={s}>{t(`programmes.status.${s}`)}</option>)}
            </select>
            <select className="select" value={state.sort} onChange={(e) => setParam({ sort: e.target.value === 'start' ? '' : e.target.value })} aria-label={t('explore.sortBy')} data-testid="programmes-sort">
              {['start', 'popular', 'places', 'title'].map((s) => <option key={s} value={s}>{t(`programmes.sort.${s}`)}</option>)}
            </select>
            <label className="check">
              <input type="checkbox" checked={state.free} onChange={(e) => setParam({ free: e.target.checked ? '1' : '' })} />
              {t('programmes.freeOnly')}
            </label>
            <div className="chips filterbar__cats" role="group" aria-label={t('explore.activity')}>
              <button type="button" className="chip" aria-pressed={!state.category} onClick={() => setParam({ type: '' })}>{t('event.allTypes')}</button>
              {CATEGORY_KEYS.map((c) => (
                <button key={c} type="button" className="chip" aria-pressed={state.category === c} onClick={() => setParam({ type: state.category === c ? '' : c })}>
                  {category(c)}
                </button>
              ))}
            </div>
          </div>

          <div className="results-bar">
            <h2 className="results-bar__count" aria-live="polite">{data ? t('programmes.results', { n: data.total }) : t('common.loading')}</h2>
            {isFetching && !isLoading && <span className="subtle">{t('common.loading')}</span>}
          </div>

          {isLoading && <Loader />}
          {error && <ErrorState error={error} onRetry={refetch} />}
          {data && data.items.length === 0 && <EmptyState icon={CalendarX} title={t('event.none')} />}
          {data && data.items.length > 0 && (
            <div className="ecard-grid" data-testid="programme-list">
              {data.items.map((e) => <EventCard key={e.id} event={e} showVenue />)}
            </div>
          )}
          {data && data.pages > 1 && (
            <nav className="pager" aria-label="Pagination">
              <span>{t('programmes.page', { page: data.page, pages: data.pages })}</span>
              <div className="pager__btns">
                <button type="button" className="btn btn--quiet btn--sm" disabled={data.page <= 1} onClick={() => goPage(data.page - 1)}>
                  <ChevronLeft aria-hidden="true" /> {t('programmes.prev')}
                </button>
                <button type="button" className="btn btn--quiet btn--sm" disabled={data.page >= data.pages} onClick={() => goPage(data.page + 1)} data-testid="next-page">
                  {t('programmes.next')} <ChevronRight aria-hidden="true" />
                </button>
              </div>
            </nav>
          )}
        </div>
        <aside className="programmes-side">
          <Trending />
        </aside>
      </div>
    </div>
  );
}
