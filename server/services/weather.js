/*
 * server/services/weather.js
 * Extra feature: current weather and warnings from the Hong Kong Observatory
 * Open Data API (free, no key). The server fetches and caches the data for
 * 10 minutes, so the browser never calls a third-party host and our Content
 * Security Policy can stay strict (connect-src 'self').
 */
import https from 'node:https';

const BASE = 'https://data.weather.gov.hk/weatherAPI/opendata/weather.php';
const TTL_MS = 10 * 60 * 1000;
let cache = { at: 0, data: null };

// Representative HKO temperature station for each district.
export const DISTRICT_STATION = {
  'Central and Western': 'Hong Kong Park',
  'Wan Chai': 'Happy Valley',
  Eastern: 'Shau Kei Wan',
  Southern: 'Wong Chuk Hang',
  'Yau Tsim Mong': "King's Park",
  'Sham Shui Po': 'Sham Shui Po',
  'Kowloon City': 'Kowloon City',
  'Wong Tai Sin': 'Wong Tai Sin',
  'Kwun Tong': 'Kwun Tong',
  'Kwai Tsing': 'Tsing Yi',
  'Tsuen Wan': 'Tsuen Wan Shing Mun Valley',
  'Tuen Mun': 'Tuen Mun',
  'Yuen Long': 'Yuen Long Park',
  North: 'Ta Kwu Ling',
  'Tai Po': 'Tai Po',
  'Sha Tin': 'Sha Tin',
  'Sai Kung': 'Tseung Kwan O',
  Islands: 'Chek Lap Kok',
};

// District names as they appear in the HKO rainfall list.
const RAIN_PLACE = {
  'Central and Western': 'Central & Western District',
  Eastern: 'Eastern District',
  Southern: 'Southern District',
  Islands: 'Islands District',
  North: 'North District',
};

// HKO weather icon codes (https://www.hko.gov.hk/textonly/v2/explain/wxicon_e.htm).
export const ICONS = {
  50: 'Sunny', 51: 'Sunny periods', 52: 'Sunny intervals', 53: 'Sunny periods with a few showers',
  54: 'Sunny intervals with showers', 60: 'Cloudy', 61: 'Overcast', 62: 'Light rain', 63: 'Rain',
  64: 'Heavy rain', 65: 'Thunderstorms', 70: 'Fine', 71: 'Fine', 72: 'Fine', 73: 'Fine', 74: 'Fine',
  75: 'Fine', 76: 'Mainly cloudy', 77: 'Mainly fine', 80: 'Windy', 81: 'Dry', 82: 'Humid', 83: 'Fog',
  84: 'Mist', 85: 'Haze', 90: 'Hot', 91: 'Warm', 92: 'Cool', 93: 'Cold',
};

function getJson(url, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { Accept: 'application/json' } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HKO responded ${res.statusCode}`));
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (err) { reject(err); }
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('HKO request timed out')));
    req.on('error', reject);
  });
}

async function loadAll() {
  if (cache.data && Date.now() - cache.at < TTL_MS) return cache.data;
  const [current, warnings] = await Promise.all([
    getJson(`${BASE}?dataType=rhrread&lang=en`),
    getJson(`${BASE}?dataType=warnsum&lang=en`).catch(() => ({})),
  ]);
  cache = { at: Date.now(), data: { current, warnings } };
  return cache.data;
}

/** Weather near a district, in a compact shape for the venue page. */
export async function weatherForDistrict(district) {
  const { current, warnings } = await loadAll();
  const station = DISTRICT_STATION[district] || 'Hong Kong Observatory';
  const temps = (current.temperature && current.temperature.data) || [];
  const temp = temps.find((t) => t.place === station) || temps.find((t) => t.place === 'Hong Kong Observatory');
  const rainPlace = RAIN_PLACE[district] || district;
  const rain = ((current.rainfall && current.rainfall.data) || []).find((r) => r.place === rainPlace);
  const humidity = ((current.humidity && current.humidity.data) || [])[0];
  const iconCode = Array.isArray(current.icon) ? current.icon[0] : null;
  const uv = current.uvindex && Array.isArray(current.uvindex.data) ? current.uvindex.data[0] : null;
  return {
    district,
    station: temp ? temp.place : null,
    temperature: temp ? temp.value : null,
    humidity: humidity ? humidity.value : null,
    rainfallMm: rain ? (rain.max ?? 0) : null,
    icon: iconCode,
    summary: ICONS[iconCode] || null,
    uvIndex: uv ? uv.value : null,
    updateTime: current.updateTime || null,
    warnings: Object.values(warnings || {}).map((w) => ({
      code: w.code,
      name: w.name,
      type: w.type || null,
      issueTime: w.issueTime || null,
    })),
    source: 'Hong Kong Observatory Open Data API',
  };
}

export function _resetWeatherCache() {
  cache = { at: 0, data: null };
}
