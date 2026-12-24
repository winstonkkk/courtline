/*
 * client/src/components/venue/WeatherCard.jsx
 * Extra feature: current weather near the venue and any warnings in force,
 * from the Hong Kong Observatory (fetched through our server).
 */
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Droplets, Moon, Sun, Thermometer, TriangleAlert, Umbrella, Wind } from 'lucide-react';
import { useWeather } from '../../hooks/queries.js';
import { useI18n } from '../../i18n/index.jsx';
import { fmtDateTime } from '../../lib/format.js';

function iconFor(code) {
  if (code === 50) return Sun;
  if (code >= 51 && code <= 52) return CloudSun;
  if (code >= 53 && code <= 54) return CloudRain;
  if (code >= 60 && code <= 61) return Cloud;
  if (code >= 62 && code <= 64) return Umbrella;
  if (code === 65) return CloudLightning;
  if (code >= 70 && code <= 77) return Moon;
  if (code === 80) return Wind;
  if (code >= 83 && code <= 85) return CloudFog;
  return Thermometer;
}

export default function WeatherCard({ district }) {
  const { t, lang } = useI18n();
  const { data, isLoading, error } = useWeather(district);

  return (
    <section className="panel side-card weather order-weather" aria-labelledby="weather-title" data-testid="weather">
      <div className="panel__head">
        <h2 className="panel__title" id="weather-title">{t('venue.weather')}</h2>
        <a className="subtle small-link" href="https://www.hko.gov.hk/en/index.html" target="_blank" rel="noopener noreferrer">{t('weather.source')}</a>
      </div>
      <div className="panel__body">
        {isLoading && <div className="skeleton" style={{ height: 70 }} />}
        {error && <p className="muted">{t('weather.unavailable')}</p>}
        {data && (() => {
          const Icon = iconFor(data.icon);
          return (
            <div className="stack stack--sm">
              <div className="weather__now">
                <Icon className="weather__icon" aria-hidden="true" />
                <div>
                  <div className="weather__temp num">{data.temperature !== null ? `${data.temperature}°C` : '–'}</div>
                  <div className="muted">{data.summary || ''}{data.station ? `, ${t('weather.near', { station: data.station })}` : ''}</div>
                </div>
              </div>
              <dl className="weather__stats">
                {data.humidity !== null && (<div><dt><Droplets aria-hidden="true" />{t('weather.humidity')}</dt><dd className="num">{data.humidity}%</dd></div>)}
                {data.rainfallMm !== null && (<div><dt><Umbrella aria-hidden="true" />{t('weather.rain')}</dt><dd className="num">{data.rainfallMm} mm</dd></div>)}
                {data.uvIndex !== null && (<div><dt><Sun aria-hidden="true" />{t('weather.uv')}</dt><dd className="num">{data.uvIndex}</dd></div>)}
              </dl>
              {data.warnings.length > 0 ? (
                <div className="callout callout--warn" role="note">
                  <TriangleAlert aria-hidden="true" />
                  <div>
                    <strong>{data.warnings.map((w) => w.name).join(', ')}</strong>
                    <p>{t('weather.warningNote')}</p>
                  </div>
                </div>
              ) : (
                <p className="weather__ok">{t('weather.noWarnings')}</p>
              )}
              {data.updateTime && <p className="field__hint">{t('weather.updated', { time: fmtDateTime(data.updateTime, lang) })}</p>}
            </div>
          );
        })()}
      </div>
    </section>
  );
}
