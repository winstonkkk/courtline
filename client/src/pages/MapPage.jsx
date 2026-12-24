/*
 * client/src/pages/MapPage.jsx  (route: /map)
 * Full-screen view: every location on the map with a
 * link to its page. It shares the same filters as the table view.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useVenues } from '../hooks/queries.js';
import { useFilters, useFilterUrlSync } from '../providers/filters.jsx';
import { useHome } from '../providers/home.jsx';
import { useI18n } from '../i18n/index.jsx';
import { controlNumbers, filterVenues, sortVenues, withDistances } from '../lib/venues.js';
import { ringCorners } from '../lib/geo.js';
import { fmtKm } from '../lib/format.js';
import VenueFilters from '../components/venue/VenueFilters.jsx';
import VenueMap from '../components/map/VenueMap.jsx';
import FavouriteButton from '../components/venue/FavouriteButton.jsx';
import useDebounced from '../hooks/useDebounced.js';
import { ErrorState, Loader } from '../components/common.jsx';

export default function MapPage() {
  useFilterUrlSync();
  const { t, lang, district, region, category } = useI18n();
  const { data: venues, error, refetch, isLoading } = useVenues();
  const { filters } = useFilters();
  const { home, label: homeLabel, setHome } = useHome();
  const [hotId, setHotId] = useState(null);
  // On phones the panel starts closed so the map is visible first.
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia('(max-width: 1024px)').matches);
  const [map, setMap] = useState(null);

  useEffect(() => {
    document.title = `${t('nav.map')} | Courtline`;
  }, [t]);

  const decorated = useMemo(() => withDistances(venues, home), [venues, home]);
  const visible = useMemo(
    () => sortVenues(
      filterVenues(decorated, filters, (v) => [district(v.district), region(v.region), ...(v.categories || []).map(category)].join(' ')),
      filters.sort,
      filters.dir,
    ),
    [decorated, filters, lang, district, region, category],
  );
  const controlNos = useMemo(() => controlNumbers(decorated), [decorated]);
  const fitKey = useDebounced(JSON.stringify([filters.q, filters.districts, filters.category, filters.maxKm, venues ? venues.length : 0]), 350);

  const focusVenue = (v) => {
    setHotId(v.id);
    if (map) map.flyTo([v.latitude, v.longitude], 15, { duration: 0.6 });
  };

  return (
    <div className={`mapview ${panelOpen ? '' : 'mapview--collapsed'}`}>
      <h1 className="visually-hidden">{t('nav.map')}</h1>
      <aside className="mapview__panel" aria-label={t('explore.filters')}>
        <div className="mapview__panel-head">
          <div>
            <h2 className="mapview__title">{t('nav.map')}</h2>
            <p className="muted" aria-live="polite" data-testid="map-count">
              {venues ? t('explore.showing', { shown: visible.length, total: venues.length }) : t('common.loading')}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={() => setPanelOpen(false)} aria-label={t('common.close')}>
            <PanelLeftClose />
          </button>
        </div>
        <div className="mapview__panel-body">
          <VenueFilters venues={decorated} compact />
          {isLoading && <Loader />}
          {error && <ErrorState error={error} onRetry={refetch} />}
          <ul className="maplist">
            {visible.map((v) => (
              <li
                key={v.id}
                className={`maplist__item ${hotId === v.id ? 'is-hot' : ''}`}
                onMouseEnter={() => setHotId(v.id)}
                onMouseLeave={() => setHotId(null)}
              >
                <button type="button" className="maplist__main" onClick={() => focusVenue(v)}>
                  <span
                    className="maplist__count ctl num"
                    aria-hidden="true"
                    title={t('explore.controlHint', { n: controlNos.get(v.id), place: homeLabel })}
                  >
                    {controlNos.get(v.id)}
                  </span>
                  <span className="maplist__text">
                    <span className="maplist__name">{v.name}</span>
                    <span className="maplist__meta">
                      {district(v.district)}, {t('explore.kmAway', { km: fmtKm(v.distanceKm, lang) })}, {t('venue.programmeCount', { n: v.eventCount })}
                    </span>
                  </span>
                </button>
                <FavouriteButton venue={v} />
                <Link to={`/venues/${v.slug}`} className="icon-btn" aria-label={`${t('explore.openVenue')}: ${v.name}`}>
                  <ChevronRight />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </aside>
      {!panelOpen && (
        <button type="button" className="btn mapview__open" onClick={() => setPanelOpen(true)}>
          <PanelLeftOpen aria-hidden="true" /> {t('explore.filters')}
        </button>
      )}
      <section className="mapview__map map-frame" aria-label={t('explore.mapLabel')} data-testid="full-map">
        <VenueMap
          venues={visible}
          home={home}
          homeLabel={homeLabel}
          onHomeMove={(p) => setHome({ kind: 'custom', ...p })}
          maxKm={filters.maxKm}
          hotId={hotId}
          onHot={setHotId}
          controlNos={controlNos}
          fitKey={fitKey}
          fitPoints={visible.length ? visible : decorated}
          extraFitPoints={filters.maxKm !== null ? ringCorners(home, filters.maxKm) : undefined}
          scrollWheelZoom
          onMap={setMap}
        />
        <div className="map-overlay">
          <span className="hpin hpin--mini" aria-hidden="true" />
          {t('explore.pinHint')}
        </div>
      </section>
    </div>
  );
}
