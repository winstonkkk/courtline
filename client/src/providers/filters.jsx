/*
 * client/src/providers/filters.jsx
 * Venue filters and sort order, shared by the table view and the full-screen
 * map so both always show the same set. Also mirrored in the URL query
 * string (see useFilterUrlSync) so a filtered view can be bookmarked.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

export const DEFAULT_FILTERS = { q: '', districts: [], maxKm: null, category: '', sort: 'name', dir: 'asc' };
const FiltersContext = createContext(null);
const STORAGE_KEY = 'courtline.filters';

function load() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object') return { ...DEFAULT_FILTERS, ...saved };
  } catch {
    /* ignore */
  }
  return DEFAULT_FILTERS;
}

export function FiltersProvider({ children }) {
  const [filters, setFilters] = useState(load);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
    } catch {
      /* ignore */
    }
  }, [filters]);

  const update = useCallback((patch) => setFilters((f) => ({ ...f, ...(typeof patch === 'function' ? patch(f) : patch) })), []);
  const reset = useCallback(() => setFilters((f) => ({ ...DEFAULT_FILTERS, sort: f.sort, dir: f.dir })), []);
  const active = filters.q.trim() !== '' || filters.districts.length > 0 || filters.maxKm !== null || filters.category !== '';

  const value = useMemo(() => ({ filters, update, reset, active, setFilters }), [filters, update, reset, active]);
  return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>;
}

export function useFilters() {
  return useContext(FiltersContext);
}

const SORTS = ['name', 'distance', 'events'];

export function filtersToParams(f) {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.districts.length) p.set('area', f.districts.join('|'));
  if (f.maxKm !== null) p.set('within', String(f.maxKm));
  if (f.category) p.set('type', f.category);
  if (f.sort !== 'name' || f.dir !== 'asc') p.set('sort', `${f.sort}-${f.dir}`);
  return p;
}

export function paramsToFilters(p) {
  const out = {};
  if (p.has('q')) out.q = p.get('q').slice(0, 80);
  if (p.has('area')) out.districts = p.get('area').split('|').filter(Boolean).slice(0, 18);
  if (p.has('within')) {
    const km = Number(p.get('within'));
    if (Number.isFinite(km) && km > 0 && km <= 60) out.maxKm = km;
  }
  if (p.has('type')) out.category = p.get('type');
  if (p.has('sort')) {
    const [sort, dir] = p.get('sort').split('-');
    if (SORTS.includes(sort)) out.sort = sort;
    if (dir === 'asc' || dir === 'desc') out.dir = dir;
  }
  return out;
}

/** Keep the address bar in step with the filters (replace, so Back still leaves the page). */
export function useFilterUrlSync() {
  const { filters, setFilters } = useFilters();
  const [params, setParams] = useSearchParams();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      if ([...params.keys()].length) {
        setFilters((f) => ({ ...DEFAULT_FILTERS, sort: f.sort, dir: f.dir, ...paramsToFilters(params) }));
        return;
      }
    }
    const next = filtersToParams(filters).toString();
    if (next !== params.toString()) setParams(next, { replace: true });
  }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps
}
