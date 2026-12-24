/*
 * client/src/components/venue/LastUpdated.jsx
 * Shows clearly when the stored data was imported or last changed by an
 * admin. Updates live after admin edits.
 */
import { Database } from 'lucide-react';
import { useMeta } from '../../hooks/queries.js';
import { useI18n } from '../../i18n/index.jsx';
import { fmtDateTime } from '../../lib/format.js';

export default function LastUpdated() {
  const { t, lang } = useI18n();
  const { data } = useMeta();
  if (!data) return <div className="last-updated skeleton" style={{ width: 220, height: 44 }} />;
  return (
    <div className="last-updated" data-testid="data-last-updated">
      <Database aria-hidden="true" />
      <div>
        <span className="last-updated__label">{t('header.lastUpdated')}</span>
        <span className="last-updated__value">
          <time dateTime={data.lastUpdated}>{fmtDateTime(data.lastUpdated, lang)}</time> {t('common.hkt')}
        </span>
      </div>
    </div>
  );
}
