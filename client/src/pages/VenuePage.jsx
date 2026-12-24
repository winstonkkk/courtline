/*
 * client/src/pages/VenuePage.jsx  (route: /venues/:slug)
 * a separate view for one location with (a) a map showing
 * it, (b) its details and (c) user comments. Also lists the venue's
 * programmes with like and booking buttons, live weather and a timetable.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarX, ExternalLink, Globe, Mail, MapPinned, Navigation, Phone, Search, Clock3 } from 'lucide-react';
import { useVenue, useVenues } from '../hooks/queries.js';
import { useHome } from '../providers/home.jsx';
import { useI18n } from '../i18n/index.jsx';
import { distanceKm } from '../lib/geo.js';
import { controlNumbers, withDistances } from '../lib/venues.js';
import { fmtKm } from '../lib/format.js';
import { CATEGORY_KEYS } from '../lib/schedule.js';
import VenueMap from '../components/map/VenueMap.jsx';
import FavouriteButton from '../components/venue/FavouriteButton.jsx';
import EventCard from '../components/venue/EventCard.jsx';
import CommentSection from '../components/venue/CommentSection.jsx';
import WeatherCard from '../components/venue/WeatherCard.jsx';
import Timetable from '../components/venue/Timetable.jsx';
import { EmptyState, ErrorState, Loader } from '../components/common.jsx';

const PAGE = 8;

function Detail({ icon: Icon, label, children }) {
  const { t } = useI18n();
  return (
    <div className="facts__row">
      <dt><Icon aria-hidden="true" />{label}</dt>
      <dd>{children || <span className="subtle">{t('common.notProvided')}</span>}</dd>
    </div>
  );
}

function ProgrammeList({ events, focusId }) {
  const { t, category } = useI18n();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [hideEnded, setHideEnded] = useState(true);
  const [sort, setSort] = useState('soonest');
  const [limit, setLimit] = useState(PAGE);

  const categories = useMemo(() => CATEGORY_KEYS.filter((c) => events.some((e) => e.category === c)), [events]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = events.filter((e) => (!hideEnded || e.status !== 'ended')
      && (!cat || e.category === cat)
      && (!needle || `${e.title} ${e.activityType} ${e.activityNo}`.toLowerCase().includes(needle)));
    if (sort === 'liked') return [...list].sort((a, b) => b.likeCount - a.likeCount || a.startDate.localeCompare(b.startDate));
    return list;
  }, [events, q, cat, hideEnded, sort]);

  // Start from the first page again when the filters change (not on the first render).
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    setLimit(PAGE);
  }, [q, cat, hideEnded, sort]);

  // If we arrived via a link to one event (#event-<id>), make sure its card is
  // rendered: show ended events if needed and page far enough down the list.
  // Declared after the reset above so it wins when both run together.
  useEffect(() => {
    if (!focusId) return;
    const target = events.find((e) => e.id === focusId);
    if (target && target.status === 'ended' && hideEnded) {
      setHideEnded(false);
      return;
    }
    const idx = filtered.findIndex((e) => e.id === focusId);
    if (idx >= 0) setLimit((l) => Math.max(l, idx + 1));
  }, [focusId, events, filtered, hideEnded]);

  return (
    <div className="programmes" data-testid="venue-programmes">
      <div className="programmes__tools">
        <div className="input-with-icon programmes__search">
          <Search aria-hidden="true" />
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('event.search')} aria-label={t('event.search')} />
        </div>
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('explore.sortBy')}>
          <option value="soonest">{t('event.sortSoonest')}</option>
          <option value="liked">{t('event.sortLiked')}</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={hideEnded} onChange={(e) => setHideEnded(e.target.checked)} />
          {t('event.hideEnded')}
        </label>
      </div>
      <div className="chips programmes__cats" role="group" aria-label={t('explore.activity')}>
        <button type="button" className="chip" aria-pressed={cat === ''} onClick={() => setCat('')}>{t('event.allTypes')}</button>
        {categories.map((c) => (
          <button key={c} type="button" className="chip" aria-pressed={cat === c} onClick={() => setCat(cat === c ? '' : c)}>
            {category(c)}
            <span className="chip__count">{events.filter((e) => e.category === c && (!hideEnded || e.status !== 'ended')).length}</span>
          </button>
        ))}
      </div>
      {filtered.length === 0 ? (
        <EmptyState icon={CalendarX} title={t('event.none')} />
      ) : (
        <div className="ecard-list">
          {filtered.slice(0, limit).map((e) => <EventCard key={e.id} event={e} highlight={e.id === focusId} />)}
        </div>
      )}
      {filtered.length > limit && (
        <button type="button" className="btn btn--quiet btn--block" onClick={() => setLimit((l) => l + PAGE)} data-testid="more-events">
          {t('event.moreEvents', { n: Math.min(PAGE, filtered.length - limit) })}
        </button>
      )}
    </div>
  );
}

export default function VenuePage() {
  const { slug } = useParams();
  const location = useLocation();
  const { t, lang, district, region } = useI18n();
  const { home, label: homeLabel } = useHome();
  const { data, isLoading, error, refetch } = useVenue(slug);
  // The venue keeps the control number it has in the venues table.
  const { data: allVenues } = useVenues();
  const controlNos = useMemo(() => (allVenues ? controlNumbers(withDistances(allVenues, home)) : undefined), [allVenues, home]);
  const focusId = location.hash.startsWith('#event-') ? location.hash.slice(7) : null;

  useEffect(() => {
    document.title = `${data ? data.venue.name : t('venue.location')} | Courtline`;
  }, [data, t]);

  // Scroll to #comments or #event-... once the content exists.
  useEffect(() => {
    if (!data || !location.hash) return;
    const id = decodeURIComponent(location.hash.slice(1));
    const timer = setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
    return () => clearTimeout(timer);
  }, [data, location.hash]);

  if (isLoading) return <div className="page"><Loader /></div>;
  if (error) {
    return (
      <div className="page page--narrow">
        {error.status === 404 ? (
          <EmptyState
            icon={MapPinned}
            title={t('venue.notFound')}
            text={t('venue.notFoundText')}
            action={<Link className="btn btn--primary" to="/venues">{t('venue.back')}</Link>}
          />
        ) : <ErrorState error={error} onRetry={refetch} />}
      </div>
    );
  }

  const { venue, events } = data;
  const km = distanceKm(home, venue);
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${venue.latitude},${venue.longitude}`;

  return (
    <div className="page venue-page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/venues" className="crumbs__back"><ArrowLeft aria-hidden="true" /> {t('venue.back')}</Link>
      </nav>

      <header className="venue-head">
        <div className="venue-head__text">
          <div className="venue-head__tags">
            <span className="tag tag--court">{district(venue.district)}</span>
            <span className="tag">{region(venue.region)}</span>
            <span className="tag tag--line">{t('venue.kmFrom', { km: fmtKm(km, lang), place: homeLabel })}</span>
          </div>
          <h1 className="venue-head__title" data-testid="venue-name">{venue.name}</h1>
          <p className="venue-head__counts">
            <span><strong className="num">{venue.eventCount}</strong> {t('venue.lblProgrammes', { n: venue.eventCount })}</span>
            <span><strong className="num">{venue.activeCount}</strong> {t('venue.lblActive')}</span>
            <a href="#comments"><strong className="num">{venue.commentCount}</strong> {t('venue.lblComments', { n: venue.commentCount })}</a>
          </p>
        </div>
        <div className="venue-head__actions">
          <FavouriteButton venue={venue} variant="button" />
          <a className="btn btn--quiet" href={directions} target="_blank" rel="noopener noreferrer">
            <Navigation aria-hidden="true" /> {t('venue.directions')}
          </a>
        </div>
      </header>

      <div className="venue-grid">
        <div className="venue-grid__main">
          <section aria-labelledby="map-title" className="venue-block order-map">
            <div className="section-title"><h2 id="map-title">{t('venue.location')}</h2></div>
            <div className="map-frame venue-map-frame" data-testid="venue-map">
              <VenueMap
                venues={[{ ...venue, distanceKm: km }]}
                home={home}
                homeLabel={homeLabel}
                linkVenues={false}
                fitKey={venue.id}
                fitPoints={[venue]}
                center={[venue.latitude, venue.longitude]}
                zoom={15}
                legTo={venue.id}
                controlNos={controlNos}
              />
            </div>
          </section>

          <section aria-labelledby="programmes-title" className="venue-block order-programmes">
            <div className="section-title">
              <h2 id="programmes-title">{t('venue.programmes')}</h2>
              <span className="count">{events.length}</span>
            </div>
            <ProgrammeList events={events} focusId={focusId} />
          </section>

          <CommentSection venue={venue} />
        </div>

        <aside className="venue-grid__side">
          <section className="panel side-card order-details" aria-labelledby="details-title" data-testid="venue-details">
            <div className="panel__head"><h2 className="panel__title" id="details-title">{t('venue.details')}</h2></div>
            <div className="panel__body">
              <dl className="facts">
                <Detail icon={MapPinned} label={t('venue.address')}>{venue.address}</Detail>
                <Detail icon={MapPinned} label={t('venue.district')}>{`${district(venue.district)}, ${region(venue.region)}`}</Detail>
                <Detail icon={Navigation} label={t('venue.coordinates')}>
                  <span className="num">{venue.latitude.toFixed(5)}, {venue.longitude.toFixed(5)}</span>
                </Detail>
                <Detail icon={Clock3} label={t('venue.hours')}>{venue.openingHours}</Detail>
                <Detail icon={Phone} label={t('venue.phone')}>{venue.phone && <a href={`tel:${venue.phone.replace(/\s/g, '')}`}>{venue.phone}</a>}</Detail>
                <Detail icon={Mail} label={t('venue.email')}>{venue.email && <a href={`mailto:${venue.email}`}>{venue.email}</a>}</Detail>
                <Detail icon={Globe} label={t('venue.website')}>
                  {venue.website && (
                    <a href={venue.website} target="_blank" rel="noopener noreferrer">
                      {t('venue.lcsdPage')} <ExternalLink aria-hidden="true" className="inline-icon" />
                    </a>
                  )}
                </Detail>
              </dl>
              {venue.facilities.length > 0 && (
                <div className="facilities">
                  <h3 className="facilities__title">{t('venue.facilities')}</h3>
                  <div className="chips">
                    {venue.facilities.map((f) => <span key={f} className="tag tag--line">{f}</span>)}
                  </div>
                </div>
              )}
            </div>
          </section>
          <WeatherCard district={venue.district} />
          <Timetable events={events} />
        </aside>
      </div>
    </div>
  );
}
