/*
 * client/src/pages/FavouritesPage.jsx  (route: /favourites)
 * the list of the user's favourite locations in its own view.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { useFavourites, useVenues } from '../hooks/queries.js';
import { useHome } from '../providers/home.jsx';
import { useI18n } from '../i18n/index.jsx';
import { controlNumbers, withDistances } from '../lib/venues.js';
import { fmtKm } from '../lib/format.js';
import VenueMap from '../components/map/VenueMap.jsx';
import FavouriteButton from '../components/venue/FavouriteButton.jsx';
import { EmptyState, ErrorState, Loader } from '../components/common.jsx';

export default function FavouritesPage() {
  const { t, lang, district, region, category } = useI18n();
  const { data, isLoading, error, refetch } = useFavourites();
  const { home, label: homeLabel } = useHome();
  const [hotId, setHotId] = useState(null);

  useEffect(() => {
    document.title = `${t('favourites.title')} | Courtline`;
  }, [t]);

  const venues = useMemo(() => withDistances(data, home).map((v) => ({ ...v, isFavourite: true })), [data, home]);
  // Control numbers come from all ten venues, so they match the venues table.
  const { data: allVenues } = useVenues();
  const controlNos = useMemo(() => (allVenues ? controlNumbers(withDistances(allVenues, home)) : undefined), [allVenues, home]);
  const fitKey = venues.map((v) => v.id).join(',');

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-head__title">{t('favourites.title')}</h1>
          <p className="page-head__sub">{t('favourites.sub')}</p>
        </div>
        {data && data.length > 0 && <span className="tag tag--court big-tag">{t('favourites.count', { n: data.length })}</span>}
      </header>
      <div className="court-rule" aria-hidden="true" />
      {isLoading && <Loader />}
      {error && <ErrorState error={error} onRetry={refetch} />}
      {data && data.length === 0 && (
        <EmptyState
          icon={Heart}
          title={t('favourites.empty')}
          text={t('favourites.emptyText')}
          action={<Link className="btn btn--primary" to="/venues">{t('favourites.cta')}</Link>}
        />
      )}
      {venues.length > 0 && (
        <div className="fav-layout">
          <ul className="fav-list" data-testid="favourite-list">
            {venues.map((v) => (
              <li
                key={v.id}
                className={`fav-card ${hotId === v.id ? 'is-hot' : ''}`}
                onMouseEnter={() => setHotId(v.id)}
                onMouseLeave={() => setHotId(null)}
                data-testid="favourite-item"
              >
                <div className="fav-card__body">
                  <div className="fav-card__tags">
                    <span className="tag tag--court">{district(v.district)}</span>
                    <span className="tag">{region(v.region)}</span>
                  </div>
                  <h2 className="fav-card__name">
                    {controlNos && (
                      <span
                        className="ctl"
                        aria-hidden="true"
                        title={t('explore.controlHint', { n: controlNos.get(v.id), place: homeLabel })}
                      >
                        {controlNos.get(v.id)}
                      </span>
                    )}
                    <Link to={`/venues/${v.slug}`}>{v.name}</Link>
                  </h2>
                  {v.address && <p className="subtle">{v.address}</p>}
                  <dl className="fav-card__stats">
                    <div><dt>{t('explore.colDistance')}</dt><dd className="metric">{fmtKm(v.distanceKm, lang)}<small>{t('common.km')}</small></dd></div>
                    <div><dt>{t('explore.colEvents')}</dt><dd className="metric">{v.eventCount}</dd></div>
                    <div><dt>{t('comments.title')}</dt><dd className="metric">{v.commentCount}</dd></div>
                  </dl>
                  {v.categories && v.categories.length > 0 && (
                    <div className="chips fav-card__cats">
                      {v.categories.map((c) => <span key={c} className="tag tag--line">{category(c)}</span>)}
                    </div>
                  )}
                </div>
                <div className="fav-card__side">
                  <FavouriteButton venue={v} />
                </div>
              </li>
            ))}
          </ul>
          <div className="fav-map map-frame">
            <VenueMap venues={venues} home={home} homeLabel={homeLabel} hotId={hotId} onHot={setHotId} fitKey={fitKey} controlNos={controlNos} />
          </div>
        </div>
      )}
    </div>
  );
}
