/*
 * client/src/pages/admin/AdminLayout.jsx
 * Admin console frame: section navigation plus the routed content.
 */
import { NavLink, Outlet } from 'react-router-dom';
import { Building2, CalendarDays, LayoutDashboard, UsersRound } from 'lucide-react';
import { useI18n } from '../../i18n/index.jsx';

export default function AdminLayout() {
  const { t } = useI18n();
  const links = [
    { to: '/admin', end: true, label: t('admin.nav.overview'), icon: LayoutDashboard },
    { to: '/admin/events', label: t('admin.nav.events'), icon: CalendarDays },
    { to: '/admin/venues', label: t('admin.nav.venues'), icon: Building2 },
    { to: '/admin/users', label: t('admin.nav.users'), icon: UsersRound },
  ];
  return (
    <div className="page admin">
      <nav className="admin__nav" aria-label={t('admin.title')}>
        <span className="admin__label">{t('admin.title')}</span>
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className="admin__link">
            <l.icon aria-hidden="true" /> {l.label}
          </NavLink>
        ))}
      </nav>
      <div className="admin__content">
        <Outlet />
      </div>
    </div>
  );
}
