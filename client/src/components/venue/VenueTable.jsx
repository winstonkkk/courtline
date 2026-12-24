/*
 * client/src/components/venue/VenueTable.jsx
 * all locations in a table, each name a link to the venue
 * page, sortable by name, distance and number of events (aria-sort tells
 * screen readers the current order). On narrow screens the same data is
 * shown as a list with a "sort by" control.
 */
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react';
import { useI18n } from '../../i18n/index.jsx';
import { useFilters } from '../../providers/filters.jsx';
import { fmtKm } from '../../lib/format.js';
import { defaultDir } from '../../lib/venues.js';
import FavouriteButton from './FavouriteButton.jsx';

function SortHeader({ column, label, className = '' }) {
  const { t } = useI18n();
  const { filters, update } = useFilters();
  const active = filters.sort === column;
  const Icon = !active ? ArrowUpDown : filters.dir === 'asc' ? ArrowUp : ArrowDown;
  const click = () => update(active
    ? { dir: filters.dir === 'asc' ? 'desc' : 'asc' }
    : { sort: column, dir: defaultDir(column) });
  return (
    <th scope="col" className={className} aria-sort={active ? (filters.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="sort-btn" data-active={active} onClick={click} data-testid={`sort-${column}`}>
        {label}
        <Icon aria-hidden="true" />
        <span className="visually-hidden">
          {active ? `, ${filters.dir === 'asc' ? t('explore.ascending') : t('explore.descending')}` : ''}
        </span>
      </button>
    </th>
  );
}

export function SortSelect() {
  const { t } = useI18n();
  const { filters, update } = useFilters();
  const value = `${filters.sort}-${filters.dir}`;
  return (
    <label className="sort-select">
      <span className="field__label">{t('explore.sortBy')}</span>
      <select
        className="select"
        value={value}
        onChange={(e) => {
          const [sort, dir] = e.target.value.split('-');
          update({ sort, dir });
        }}
      >
        <option value="name-asc">{t('explore.sortName')} (A–Z)</option>
        <option value="name-desc">{t('explore.sortName')} (Z–A)</option>
        <option value="distance-asc">{t('explore.sortDistance')} ↑</option>
        <option value="distance-desc">{t('explore.sortDistance')} ↓</option>
        <option value="events-desc">{t('explore.sortEvents')} ↓</option>
        <option value="events-asc">{t('explore.sortEvents')} ↑</option>
      </select>
    </label>
  );
}

export default function VenueTable({ venues, hotId, onHot, homeLabel, controlNos }) {
  const { t, lang, district, region } = useI18n();
  const navigate = useNavigate();

  return (
    <>
      <div className="table-wrap venue-table-wrap">
        <table className="table venue-table" data-testid="venue-table">
          <caption className="visually-hidden">{t('explore.tableCaption')}. {t('explore.sortHint')}</caption>
          <thead>
            <tr>
              <th scope="col" className="col-fav"><span className="visually-hidden">{t('explore.colFavourite')}</span></th>
              <SortHeader column="name" label={t('explore.colVenue')} />
              <th scope="col">{t('explore.colDistrict')}</th>
              <SortHeader column="distance" label={t('explore.colDistance')} className="num-col" />
              <SortHeader column="events" label={t('explore.colEvents')} className="num-col" />
            </tr>
          </thead>
          <tbody>
            {venues.map((v) => (
              <tr
                key={v.id}
                className={hotId === v.id ? 'is-hot' : ''}
                onMouseEnter={() => onHot && onHot(v.id)}
                onMouseLeave={() => onHot && onHot(null)}
                onClick={(e) => {
                  if (e.target.closest('a,button')) return;
                  navigate(`/venues/${v.slug}`);
                }}
                data-testid="venue-row"
              >
                <td className="col-fav"><FavouriteButton venue={v} /></td>
                <td>
                  <div className="cell-venue">
                    {controlNos && <span className="ctl" aria-hidden="true" title={t('explore.controlHint', { n: controlNos.get(v.id), place: homeLabel })}>{controlNos.get(v.id)}</span>}
                    <div>
                      <Link className="cell-title" to={`/venues/${v.slug}`} onFocus={() => onHot && onHot(v.id)} onBlur={() => onHot && onHot(null)}>
                        {v.name}
                      </Link>
                      {v.address && <span className="cell-sub">{v.address}</span>}
                    </div>
                  </div>
                </td>
                <td>
                  <span className="district-cell">{district(v.district)}</span>
                  <span className="cell-sub">{region(v.region)}</span>
                </td>
                <td className="num-col">
                  <span className="metric" title={`${t('place.distanceFrom', { place: homeLabel })}`}>
                    {fmtKm(v.distanceKm, lang)}<small>{t('common.km')}</small>
                  </span>
                </td>
                <td className="num-col">
                  <span className="metric">{v.eventCount}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="venue-list" data-testid="venue-list">
        {venues.map((v) => (
          <li key={v.id} className="venue-list__item">
            {controlNos && <span className="ctl" aria-hidden="true" title={t('explore.controlHint', { n: controlNos.get(v.id), place: homeLabel })}>{controlNos.get(v.id)}</span>}
            <Link to={`/venues/${v.slug}`} className="venue-list__link">
              <span className="venue-list__name">{v.name}</span>
              <span className="venue-list__meta">
                <span>{district(v.district)}</span>
                <span className="metric">{fmtKm(v.distanceKm, lang)}<small>{t('common.km')}</small></span>
                <span className="metric">{v.eventCount}<small>{t('explore.colEvents').toLowerCase()}</small></span>
              </span>
            </Link>
            <FavouriteButton venue={v} />
            <ChevronRight aria-hidden="true" className="venue-list__chev" />
          </li>
        ))}
      </ul>
    </>
  );
}
