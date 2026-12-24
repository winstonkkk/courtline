/*
 * client/src/providers/home.jsx
 * Distances are measured from the chosen starting point.
 * Users can pick a preset, use GPS, or drag the start triangle on any map.
 * The choice is saved to the user's profile in MongoDB.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { PRESET_PLACES } from '../lib/geo.js';
import { useAuth } from './auth.jsx';
import { useI18n } from '../i18n/index.jsx';

const HomeContext = createContext(null);
const DEFAULT_HOME = { kind: 'preset', id: 'cuhk', latitude: 22.4136, longitude: 114.2101 };

/** Server stores { label, latitude, longitude }; label encodes kind and id. */
function fromServer(home) {
  if (!home || !Number.isFinite(home.latitude) || !Number.isFinite(home.longitude)) return null;
  const [kind, id] = String(home.label || 'custom').split(':');
  if (kind === 'preset' && PRESET_PLACES.some((p) => p.id === id)) {
    const p = PRESET_PLACES.find((x) => x.id === id);
    return { kind, id, latitude: p.latitude, longitude: p.longitude };
  }
  return { kind: kind === 'gps' ? 'gps' : 'custom', latitude: home.latitude, longitude: home.longitude };
}

export function HomeProvider({ children }) {
  const { user, updateUser } = useAuth();
  const { t } = useI18n();
  const [home, setHomeState] = useState(() => fromServer(user && user.preferences && user.preferences.home) || DEFAULT_HOME);
  const [locating, setLocating] = useState(false);
  const saveTimer = useRef(null);

  // When a different user signs in, adopt their saved point.
  useEffect(() => {
    setHomeState(fromServer(user && user.preferences && user.preferences.home) || DEFAULT_HOME);
  }, [user && user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setHome = useCallback((next) => {
    const value = { ...next, latitude: Math.round(next.latitude * 1e6) / 1e6, longitude: Math.round(next.longitude * 1e6) / 1e6 };
    setHomeState(value);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const label = value.kind === 'preset' ? `preset:${value.id}` : value.kind;
      api.patch('/me/preferences', { home: { label, latitude: value.latitude, longitude: value.longitude } })
        .then(({ user: u }) => updateUser({ preferences: u.preferences }))
        .catch(() => {});
    }, 600);
  }, [updateUser]);

  const locate = useCallback(() => new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error(t('place.gpsUnavailable')));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setHome({ kind: 'gps', latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        resolve();
      },
      (err) => {
        setLocating(false);
        reject(new Error(err.code === 1 ? t('place.gpsDenied') : t('place.gpsUnavailable')));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }), [setHome, t]);

  const label = home.kind === 'preset' ? t(`place.${home.id}`) : t(`place.${home.kind}`);
  const value = useMemo(() => ({ home, label, setHome, locate, locating }), [home, label, setHome, locate, locating]);
  return <HomeContext.Provider value={value}>{children}</HomeContext.Provider>;
}

export function useHome() {
  return useContext(HomeContext);
}
