/*
 * client/src/components/map/VenueMap.jsx
 * Leaflet map with OpenStreetMap tiles (free, no API key needed).
 * - one control circle per venue numbered by distance (1 = nearest), linked to the venue page
 * - the start triangle reference point can be dragged; distances and the purple leg update live
 * - the dashed "reach ring" shows the distance filter radius
 * - the basemap is re-toned for the light/dark theme
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { useI18n } from '../../i18n/index.jsx';
import { fmtKm } from '../../lib/format.js';
import { HK_CENTER } from '../../lib/geo.js';

// OpenStreetMap standard tiles: free and keyless. The dark theme re-tones
// the same tiles with a CSS filter (see .map-frame--dark in components.css).
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// The reference point is drawn as an orienteering start triangle; venues are
// control circles numbered by distance from it (see controlNos below).
const homeIcon = L.divIcon({
  className: 'hpin-wrap',
  html: '<span class="hpin"><svg viewBox="0 0 34 30" aria-hidden="true"><path d="M17 3 31 27H3Z"/></svg></span>',
  iconSize: [34, 30],
  iconAnchor: [17, 19],
});

function legIcon(text) {
  return L.divIcon({ className: 'leg-label-wrap', html: `<span class="leg-label">${text}</span>`, iconSize: [0, 0], iconAnchor: [-10, 12] });
}

// With control numbers the circle carries the venue's number; without them it
// falls back to the venue's programme count.
function venueIcon(v, hot, controlNos) {
  const count = controlNos ? (controlNos.get(v.id) || '') : (Number.isFinite(v.eventCount) ? v.eventCount : '');
  return L.divIcon({
    className: 'vpin-wrap',
    html: `<span class="vpin${v.isFavourite ? ' vpin--fav' : ''}${hot ? ' vpin--hot' : ''}">${count}</span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -18],
    tooltipAnchor: [0, -18],
  });
}

/** Re-fit the view whenever `fitKey` changes (e.g. the filtered set changed). */
function FitToPoints({ points, fitKey, maxZoom = 14 }) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (!points.length) return;
    const el = map.getContainer();
    if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;
    const bounds = L.latLngBounds(points.map((p) => [p.latitude, p.longitude]));
    if (first.current) {
      first.current = false;
      map.fitBounds(bounds.pad(0.12), { maxZoom, animate: false });
    } else {
      map.flyToBounds(bounds.pad(0.12), { maxZoom, duration: 0.6 });
    }
  }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * Leaflet measures its box once. When the map starts hidden (the phone "List"
 * view of /venues) or its box changes size, measure again, and the first time
 * it becomes visible fit the view to the points, so tiles and pins fill it.
 */
function KeepSized({ points, maxZoom = 14 }) {
  const map = useMap();
  const latest = useRef(points);
  latest.current = points;
  useEffect(() => {
    const el = map.getContainer();
    let hidden = el.clientWidth === 0 || el.clientHeight === 0;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === 0 || el.clientHeight === 0) {
        hidden = true;
        return;
      }
      map.invalidateSize({ animate: false });
      if (hidden) {
        hidden = false;
        const pts = latest.current;
        if (pts.length) map.fitBounds(L.latLngBounds(pts.map((p) => [p.latitude, p.longitude])).pad(0.12), { maxZoom, animate: false });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [map, maxZoom]);
  return null;
}

function ClickHandler({ onMapClick }) {
  useMapEvents({ click: (e) => onMapClick({ latitude: e.latlng.lat, longitude: e.latlng.lng }) });
  return null;
}

/** Let the parent get the Leaflet map instance (for the "fit" button). */
function MapRef({ onMap }) {
  const map = useMap();
  useEffect(() => {
    if (onMap) onMap(map);
  }, [map, onMap]);
  return null;
}

export default function VenueMap({
  venues,
  home,
  homeLabel,
  onHomeMove,
  maxKm = null,
  hotId = null,
  onHot,
  fitKey,
  fitPoints,
  showHome = true,
  linkVenues = true,
  scrollWheelZoom = false,
  onMap,
  zoom,
  center,
  extraFitPoints,
  onMapClick,
  controlNos,
  legTo = null,
}) {
  const { t, lang, district } = useI18n();
  const frame = useRef(0);
  const [openId, setOpenId] = useState(null);

  const points = useMemo(() => {
    const pts = (fitPoints || venues).map((v) => ({ latitude: v.latitude, longitude: v.longitude }));
    return extraFitPoints ? [...pts, ...extraFitPoints] : pts;
  }, [fitPoints, venues, extraFitPoints]);

  // The leg runs from the start triangle to the venue in focus (hovered, open popup, or shown).
  const activeId = legTo || hotId || openId;
  const legTarget = activeId ? venues.find((v) => v.id === activeId) : null;

  const homeHandlers = useMemo(() => ({
    // Update continuously while dragging (throttled to animation frames).
    drag: (e) => {
      if (!onHomeMove) return;
      cancelAnimationFrame(frame.current);
      const { lat, lng } = e.target.getLatLng();
      frame.current = requestAnimationFrame(() => onHomeMove({ latitude: lat, longitude: lng }, false));
    },
    dragend: (e) => {
      if (!onHomeMove) return;
      const { lat, lng } = e.target.getLatLng();
      onHomeMove({ latitude: lat, longitude: lng }, true);
    },
  }), [onHomeMove]);

  return (
    <MapContainer
      center={center || HK_CENTER}
      zoom={zoom || 11}
      minZoom={10}
      maxZoom={18}
      zoomSnap={0.5}
      zoomDelta={0.5}
      wheelPxPerZoomLevel={90}
      scrollWheelZoom={scrollWheelZoom}
      zoomControl
      attributionControl
      className="venue-map"
    >
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} className="tiles" referrerPolicy="strict-origin-when-cross-origin" />
      <MapRef onMap={onMap} />
      {onMapClick && <ClickHandler onMapClick={onMapClick} />}
      {fitKey !== undefined && <FitToPoints points={points} fitKey={fitKey} />}
      <KeepSized points={points} />

      {showHome && home && maxKm !== null && (
        <Circle
          center={[home.latitude, home.longitude]}
          radius={maxKm * 1000}
          className="reach-ring"
          pathOptions={{ weight: 2, dashArray: '8 7', fillOpacity: 0.07 }}
          interactive={false}
        />
      )}

      {showHome && home && legTarget && (
        <>
          <Polyline
            positions={[[home.latitude, home.longitude], [legTarget.latitude, legTarget.longitude]]}
            className="course-leg"
            pathOptions={{ weight: 3.5, lineCap: 'round' }}
            interactive={false}
          />
          {Number.isFinite(legTarget.distanceKm) && (
            <Marker
              position={[(home.latitude + legTarget.latitude) / 2, (home.longitude + legTarget.longitude) / 2]}
              icon={legIcon(`${fmtKm(legTarget.distanceKm, lang)} ${t('common.km')}`)}
              interactive={false}
              keyboard={false}
            />
          )}
        </>
      )}

      {venues.map((v) => (
        <Marker
          key={v.id}
          position={[v.latitude, v.longitude]}
          icon={venueIcon(v, activeId === v.id, controlNos)}
          title={v.name}
          alt={v.name}
          riseOnHover
          zIndexOffset={activeId === v.id ? 500 : 0}
          eventHandlers={{
            ...(onHot ? { mouseover: () => onHot(v.id), mouseout: () => onHot(null) } : {}),
            popupopen: () => setOpenId(v.id),
            popupclose: () => setOpenId((cur) => (cur === v.id ? null : cur)),
          }}
        >
          {linkVenues ? (
            <Popup>
              <div className="map-popup">
                <div className="map-popup__name">{v.name}</div>
                <div className="map-popup__meta">
                  <span className="tag">{district(v.district)}</span>
                  {Number.isFinite(v.distanceKm) && (
                    <span className="tag tag--line">{t('explore.kmAway', { km: fmtKm(v.distanceKm, lang) })}</span>
                  )}
                  <span className="tag tag--court">{t('explore.events', { n: v.eventCount })}</span>
                </div>
                <Link to={`/venues/${v.slug}`} className="btn btn--primary btn--sm">{t('explore.openVenue')}</Link>
              </div>
            </Popup>
          ) : (
            <Tooltip direction="top" className="map-tooltip" permanent={false}>{v.name}</Tooltip>
          )}
        </Marker>
      ))}

      {showHome && home && (
        <Marker
          position={[home.latitude, home.longitude]}
          icon={homeIcon}
          draggable={Boolean(onHomeMove)}
          eventHandlers={homeHandlers}
          zIndexOffset={1000}
          title={homeLabel}
          alt={homeLabel}
          keyboard={false}
        >
          <Tooltip direction="top" offset={[0, -14]} className="map-tooltip">
            {homeLabel}
          </Tooltip>
        </Marker>
      )}
    </MapContainer>
  );
}
