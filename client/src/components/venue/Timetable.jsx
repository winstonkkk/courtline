/*
 * client/src/components/venue/Timetable.jsx
 * Extra feature: a weekly heat map of when programmes run at this venue
 * (one hue, light to dark = fewer to more). Hover or focus a cell for the
 * exact count; the counts are also given as text for screen readers.
 */
import { useMemo, useState } from 'react';
import { useI18n } from '../../i18n/index.jsx';
import { DAYS, heatLevel, weeklyLoad } from '../../lib/schedule.js';

export default function Timetable({ events }) {
  const { t, dayShort, dayLong } = useI18n();
  const [tip, setTip] = useState(null);
  const active = useMemo(() => events.filter((e) => e.status !== 'ended'), [events]);
  const { hours, grid, max } = useMemo(() => weeklyLoad(active), [active]);

  const show = (e, text) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ x: Math.min(window.innerWidth - 110, Math.max(110, r.left + r.width / 2)), y: r.top, text });
  };

  return (
    <section className="panel side-card order-timetable" aria-labelledby="timetable-title" data-testid="timetable">
      <div className="panel__head">
        <h2 className="panel__title" id="timetable-title">{t('venue.timetable')}</h2>
      </div>
      <div className="panel__body">
        <p className="field__hint" style={{ marginBottom: 10 }}>{t('venue.timetableHint')}</p>
        <div className="heat" role="grid" aria-label={t('venue.timetable')} onMouseLeave={() => setTip(null)}>
          <span />
          {DAYS.map((d) => <span key={d} className="heat__day" role="columnheader">{dayShort(d)}</span>)}
          {hours.map((h, hi) => (
            <div key={h} style={{ display: 'contents' }} role="row">
              <span className="heat__hour" role="rowheader">{String(h).padStart(2, '0')}</span>
              {DAYS.map((d, di) => {
                const n = grid[di][hi];
                const text = t('venue.timetableTip', { day: dayLong(d), hour: `${String(h).padStart(2, '0')}:00`, n });
                return (
                  <button
                    key={d}
                    type="button"
                    role="gridcell"
                    className="heat__cell"
                    data-level={heatLevel(n, max)}
                    aria-label={text}
                    onMouseEnter={(e) => show(e, text)}
                    onFocus={(e) => show(e, text)}
                    onBlur={() => setTip(null)}
                    tabIndex={hi === 0 && di === 0 ? 0 : -1}
                    onKeyDown={(e) => {
                      const moves = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
                      const m = moves[e.key];
                      if (!m) return;
                      e.preventDefault();
                      const cells = [...e.currentTarget.closest('.heat').querySelectorAll('.heat__cell')];
                      const idx = cells.indexOf(e.currentTarget);
                      const next = cells[idx + m[0] * 7 + m[1]];
                      if (next) next.focus();
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
        <div className="heat-legend" aria-hidden="true">
          <span>{t('venue.fewer')}</span>
          {[0, 1, 2, 3, 4, 5, 6].map((l) => <span key={l} className="heat__cell" data-level={l} />)}
          <span>{t('venue.more')}</span>
        </div>
      </div>
      {tip && <div className="viz-tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </section>
  );
}
