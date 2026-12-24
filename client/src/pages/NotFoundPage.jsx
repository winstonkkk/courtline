/*
 * client/src/pages/NotFoundPage.jsx - any unknown address inside the app.
 */
import { Link, useLocation } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { EmptyState } from '../components/common.jsx';

export default function NotFoundPage() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  return (
    <div className="page page--narrow">
      <EmptyState
        icon={Compass}
        title={t('notFound.title')}
        text={t('notFound.text', { path: pathname })}
        action={<Link className="btn btn--primary" to="/venues">{t('notFound.cta')}</Link>}
      />
    </div>
  );
}
