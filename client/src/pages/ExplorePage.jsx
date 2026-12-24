/*
 * client/src/pages/ExplorePage.jsx  (route: /venues)
 * User actions 1, 2 and 3 together: the sortable table of all locations,
 * the map of all locations, and the filters that drive both at once.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Expand, List, Map as MapIcon, Maximize2, SearchX, SlidersHorizontal } from 'lucide-react';
import { useVenues } from '../hooks/queries.js';
import { useFilters, useFilterUrlSync } from '../providers/filters.jsx';
import { useHome } from '../providers/home.jsx';
import { useI18n } from '../i18n/index.jsx';
import { controlNumbers, filterVenues, sortVenues, withDistances } from '../lib/venues.js';
import { ringCorners } from '../lib/geo.js';
import VenueFilters from '../components/venue/VenueFilters.jsx';
import VenueTable, { SortSelect } from '../components/venue/VenueTable.jsx';
import LastUpdated from '../components/venue/LastUpdated.jsx';
import VenueMap from '../components/map/VenueMap.jsx';
import { EmptyState, ErrorState, Segmented } from '../components/common.jsx';
import useDebounced from '../hooks/useDebounced.js';

export default function ExplorePage() {
  useFilterUrlSync();
  const { t, lang, district, region, category } = useI18n();
  const { data: venues, isLoading, error, refetch } = useVenues();
  const { filters, active, reset } = useFilters();
  const { home, label: homeLabel, setHome } = useHome();
  const [hotId, setHotId] = useState(null);
  const [mobileView, setMobileView] = useState('list');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [map, setMap] = useState(null);

  useEffect(() => {
    document.title = `${t('explore.title')} | Courtline`;
  }, [t]);

  const decorated = useMemo(() => withDistances(venues, home), [venues, home]);
  const controlNos = useMemo(() => controlNumbers(decorated), [decorated]);
  const visible = useMemo(
    () => sortVenues(
      filterVenues(decorated, filters, (v) => [district(v.district), region(v.region), ...(v.categories || []).map(category)].join(' ')),
      filters.sort,
      filters.dir,
    ),
    [decorated, filters, lang, district, region, category],
  );
  // Re-fit the map when the filters settle - not while the pin is being dragged.
  const fitKey = useDebounced(JSON.stringify([filters.q, filters.districts, filters.category, filters.maxKm, venues ? venues.length : 0]), 350);

  const moveHome = (point, done) => setHome({ kind: 'custom', ...point }, done);
  const activeCount = (filters.q ? 1 : 0) + filters.districts.length + (filters.maxKm !== null ? 1 : 0) + (filters.category ? 1 : 0);

  return (
    <div className="page explore" data-view={mobileView}>
      <header className="page-head">
        <div>
          <h1 className="page-head__title">{t('explore.title')}</h1>
          <p className="page-head__sub">{t('explore.sub')}</p>
        </div>
        <LastUpdated />
      </header>
      <div className="court-rule" aria-hidden="true" />

      <div className="explore__toolbar-mobile">
        <button
          type="button"
          className="btn btn--quiet"
          aria-expanded={filtersOpen}
          aria-controls="explore-filters"
          onClick={() => setFiltersOpen((o) => !o)}
        >
          <SlidersHorizontal aria-hidden="true" /> {t('explore.filters')}
          {activeCount > 0 && <span className="nav__badge">{activeCount}</span>}
        </button>
        <Segmented
          label={t('explore.viewList')}
          value={mobileView}
          onChange={setMobileView}
          options={[
            { value: 'list', label: t('explore.viewList'), icon: List },
            { value: 'map', label: t('explore.viewMap'), icon: MapIcon },
          ]}
        />
      </div>

      <section
        id="explore-filters"
        className={`panel explore__filters ${filtersOpen ? 'is-open' : ''}`}
        aria-label={t('explore.filters')}
      >
        <div className="panel__body">
          <VenueFilters venues={decorated} />
        </div>
      </section>

      <div className="explore__grid">
        <section className="explore__results" aria-labelledby="results-heading">
          <div className="results-bar">
            <h2 id="results-heading" className="results-bar__count" aria-live="polite" data-testid="result-count">
              {venues ? t('explore.showing', { shown: visible.length, total: venues.length }) : t('common.loading')}
            </h2>
            <span className="results-bar__from">{t('place.distanceFrom', { place: homeLabel })}</span>
            <SortSelect />
          </div>
          <div className="panel panel--flush">
            {isLoading && <TableSkeleton />}
            {error && <ErrorState error={error} onRetry={refetch} />}
            {venues && visible.length > 0 && (
              <VenueTable venues={visible} hotId={hotId} onHot={setHotId} homeLabel={homeLabel} controlNos={controlNos} />
            )}
            {venues && visible.length === 0 && (
              <EmptyState
                icon={SearchX}
                title={t('explore.noResults')}
                text={t('explore.noResultsText')}
                action={active && <button type="button" className="btn btn--quiet" onClick={reset}>{t('explore.clearFilters')}</button>}
              />
            )}
          </div>
        </section>

        <section className="explore__map" aria-label={t('explore.mapLabel')}>
          <div className="map-frame explore__map-frame" data-testid="explore-map">
            <VenueMap
              venues={visible}
              home={home}
              homeLabel={homeLabel}
              onHomeMove={moveHome}
              maxKm={filters.maxKm}
              hotId={hotId}
              onHot={setHotId}
              controlNos={controlNos}
              fitKey={fitKey}
              fitPoints={visible.length ? visible : decorated}
              extraFitPoints={filters.maxKm !== null ? ringCorners(home, filters.maxKm) : undefined}
              onMap={setMap}
            />
            <div className="map-controls">
              <button
                type="button"
                className="icon-btn"
                aria-label={t('explore.fitMap')}
                title={t('explore.fitMap')}
                onClick={() => {
                  const pts = (visible.length ? visible : decorated);
                  if (map && pts.length) map.flyToBounds(pts.map((v) => [v.latitude, v.longitude]), { padding: [40, 40], maxZoom: 14, duration: 0.6 });
                }}
              >
                <Maximize2 />
              </button>
              <Link to="/map" className="icon-btn" aria-label={t('explore.fullMap')} title={t('explore.fullMap')}>
                <Expand />
              </Link>
            </div>
            <div className="map-overlay">
              <span className="hpin hpin--mini" aria-hidden="true" />
              {t('explore.pinHint')}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="stack" style={{ padding: 16 }}>
      {Array.from({ length: 6 }).map((_, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <div key={i} className="skeleton" style={{ height: 44 }} />
      ))}
    </div>
  );
}
