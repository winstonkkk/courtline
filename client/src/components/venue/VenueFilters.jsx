/*
 * client/src/components/venue/VenueFilters.jsx
 * filter by keyword, area and distance (plus activity type).
 * Every change updates the table and the map immediately, without a reload.
 */
import { useMemo, useRef, useState } from 'react';
import { ChevronDown, Crosshair, LoaderCircle, MapPin, Search, X } from 'lucide-react';
import { useFilters } from '../../providers/filters.jsx';
import { useHome } from '../../providers/home.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { useDismiss } from '../common.jsx';
import { PRESET_PLACES } from '../../lib/geo.js';
import { CATEGORY_KEYS } from '../../lib/schedule.js';

const REGION_ORDER = ['Hong Kong Island', 'Kowloon', 'New Territories'];
const KM_STEPS = [null, 1, 2, 3, 5, 8, 10, 15, 20, 25, 30, 40];

export function KeywordInput({ value, onChange, placeholder, label, id = 'venue-keyword' }) {
  const { t } = useI18n();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <div className="input-with-icon">
        <Search aria-hidden="true" />
        <input
          id={id}
          className="input"
          type="search"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          maxLength={80}
          data-testid="filter-keyword"
        />
        {value && (
          <button type="button" className="icon-btn icon-btn--sm input-clear" onClick={() => onChange('')} aria-label={t('common.clearSearch')}>
            <X />
          </button>
        )}
      </div>
    </div>
  );
}

export function PlacePicker() {
  const { t } = useI18n();
  const toast = useToast();
  const { home, label, setHome, locate, locating } = useHome();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useDismiss(ref, open, () => setOpen(false));

  const useGps = async () => {
    try {
      await locate();
      setOpen(false);
    } catch (err) {
      toast.show({ kind: 'error', title: err.message });
    }
  };

  return (
    <div className="place-picker" ref={ref}>
      <button
        type="button"
        className="place-picker__btn"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        data-testid="place-picker"
      >
        <span className="place-picker__pin" aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div className="popover popover--left" role="dialog" aria-label={t('place.choose')}>
          <h3>{t('place.choose')}</h3>
          <div className="stack stack--sm">
            {PRESET_PLACES.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`place-option ${home.kind === 'preset' && home.id === p.id ? 'is-on' : ''}`}
                aria-pressed={home.kind === 'preset' && home.id === p.id}
                onClick={() => {
                  setHome({ kind: 'preset', id: p.id, latitude: p.latitude, longitude: p.longitude });
                  setOpen(false);
                }}
              >
                <MapPin aria-hidden="true" /> {t(`place.${p.id}`)}
              </button>
            ))}
            <button type="button" className={`place-option ${home.kind === 'gps' ? 'is-on' : ''}`} onClick={useGps} disabled={locating}>
              {locating ? <LoaderCircle className="spin" aria-hidden="true" /> : <Crosshair aria-hidden="true" />}
              {locating ? t('place.locating') : t('place.useMyLocation')}
            </button>
          </div>
          <p className="field__hint" style={{ marginTop: 10 }}>{t('place.dragHint')}</p>
        </div>
      )}
    </div>
  );
}

export function DistanceControl() {
  const { t, lang } = useI18n();
  const { filters, update } = useFilters();
  const index = Math.max(0, KM_STEPS.indexOf(filters.maxKm));
  const valueText = filters.maxKm === null ? t('explore.anyDistance') : t('explore.withinKm', { km: filters.maxKm });
  return (
    <div className="field distance">
      <div className="distance__top">
        <span className="field__label">{t('explore.distance')}</span>
        <PlacePicker />
      </div>
      <div className="distance__slider">
        <input
          type="range"
          min={0}
          max={KM_STEPS.length - 1}
          step={1}
          value={index}
          onChange={(e) => update({ maxKm: KM_STEPS[Number(e.target.value)] })}
          aria-label={t('explore.within')}
          aria-valuetext={valueText}
          data-testid="filter-distance"
        />
        <output className={`distance__value ${filters.maxKm === null ? 'is-any' : ''}`} lang={lang}>{valueText}</output>
      </div>
    </div>
  );
}

export function AreaChips({ venues }) {
  const { t, district, region } = useI18n();
  const { filters, update } = useFilters();
  const groups = useMemo(() => {
    const byRegion = new Map(REGION_ORDER.map((r) => [r, new Map()]));
    for (const v of venues || []) {
      const g = byRegion.get(v.region) || byRegion.get('New Territories');
      g.set(v.district, (g.get(v.district) || 0) + 1);
    }
    return REGION_ORDER.map((r) => ({ region: r, districts: [...byRegion.get(r).entries()].sort((a, b) => a[0].localeCompare(b[0])) }))
      .filter((g) => g.districts.length);
  }, [venues]);

  const toggle = (d) => update((f) => ({
    districts: f.districts.includes(d) ? f.districts.filter((x) => x !== d) : [...f.districts, d],
  }));

  return (
    <fieldset className="field areas">
      <legend className="field__label">{t('explore.areas')}</legend>
      {groups.map((g) => (
        <div key={g.region} className="areas__group">
          <span className="areas__region">{region(g.region)}</span>
          <div className="chips">
            {g.districts.map(([d]) => (
              <button
                key={d}
                type="button"
                className="chip"
                aria-pressed={filters.districts.includes(d)}
                onClick={() => toggle(d)}
                data-testid={`area-${d}`}
              >
                {district(d)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

export function CategorySelect() {
  const { t, category } = useI18n();
  const { filters, update } = useFilters();
  return (
    <div className="field">
      <label className="field__label" htmlFor="venue-category">{t('explore.activity')}</label>
      <select id="venue-category" className="select" value={filters.category} onChange={(e) => update({ category: e.target.value })}>
        <option value="">{t('explore.allActivities')}</option>
        {CATEGORY_KEYS.map((c) => <option key={c} value={c}>{category(c)}</option>)}
      </select>
    </div>
  );
}

export default function VenueFilters({ venues, compact = false }) {
  const { t } = useI18n();
  const { filters, update, reset, active } = useFilters();
  return (
    <div className={`filters ${compact ? 'filters--compact' : ''}`} data-testid="venue-filters">
      <KeywordInput
        label={t('explore.keyword')}
        placeholder={t('explore.keywordPlaceholder')}
        value={filters.q}
        onChange={(q) => update({ q })}
      />
      <DistanceControl />
      <AreaChips venues={venues} />
      <CategorySelect />
      {active && (
        <button type="button" className="btn btn--ghost btn--sm filters__clear" onClick={reset} data-testid="clear-filters">
          <X aria-hidden="true" /> {t('explore.clearFilters')}
        </button>
      )}
    </div>
  );
}
