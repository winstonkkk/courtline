/*
 * client/src/components/AppShell.jsx
 * The frame around every signed-in page: navigation, the data "last updated"
 * stamp, language and theme switches, and the username in the
 * top-right corner with a sign-out button. On phones the navigation moves to
 * a bottom tab bar and a slide-over menu.
 */
import { useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2, CalendarDays, Heart, LayoutDashboard, LogOut, Map as MapIcon, Menu, Monitor, Moon,
  Sparkles, Sun, Ticket, X,
} from 'lucide-react';
import { BrandMark } from './Brand.jsx';
import { useDismiss, useFocusTrap } from './common.jsx';
import { useAuth } from '../providers/auth.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../providers/theme.jsx';
import { useLive } from '../providers/live.jsx';
import { useMeta } from '../hooks/queries.js';
import { fmtDateTime, fmtNumber } from '../lib/format.js';

function useNavItems() {
  const { t } = useI18n();
  const { isAdmin, user } = useAuth();
  const items = [
    { to: '/venues', label: t('nav.venues'), icon: Building2 },
    { to: '/map', label: t('nav.map'), icon: MapIcon },
    { to: '/programmes', label: t('nav.programmes'), icon: CalendarDays },
    { to: '/for-you', label: t('nav.forYou'), icon: Sparkles },
    { to: '/favourites', label: t('nav.favourites'), icon: Heart, badge: user && user.favourites.length ? user.favourites.length : null },
    { to: '/bookings', label: t('nav.bookings'), icon: Ticket },
  ];
  if (isAdmin) items.push({ to: '/admin', label: t('nav.admin'), icon: LayoutDashboard });
  return items;
}

export function DataStamp() {
  const { t, lang } = useI18n();
  const { data } = useMeta();
  const live = useLive();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useDismiss(ref, open, () => setOpen(false));
  if (!data) return null;
  const when = fmtDateTime(data.lastUpdated, lang);
  return (
    <div className="stamp" ref={ref}>
      <button
        type="button"
        className="stamp__btn"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        title={t('header.updated', { time: when })}
        data-testid="last-updated"
      >
        <span className={`stamp__dot ${live.connected ? 'stamp__dot--fresh' : ''}`} aria-hidden="true" />
        <span className="stamp__label">{t('header.updated', { time: when })}</span>
        <span className="stamp__label--short visually-hidden">{t('header.updated', { time: when })}</span>
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label={t('header.aboutData')}>
          <h3>{t('header.aboutData')}</h3>
          <dl className="deflist">
            <dt>{t('header.lastUpdated')}</dt>
            <dd>{when} {t('common.hkt')}</dd>
            <dt>{t('header.imported')}</dt>
            <dd>{fmtDateTime(data.importedAt, lang)}</dd>
            {data.lastChange && (
              <>
                <dt>{t('header.lastChange')}</dt>
                <dd>{data.lastChange}</dd>
                <dt>{t('header.changedBy')}</dt>
                <dd>{data.lastModifiedBy}</dd>
              </>
            )}
            <dt>{t('header.stored')}</dt>
            <dd>{t('header.storedValue', { venues: fmtNumber(data.counts.venues, lang), events: fmtNumber(data.counts.events, lang) })}</dd>
            <dt>{t('header.source')}</dt>
            <dd>{t('header.sourceText')}</dd>
            <dt>{t('header.live')}</dt>
            <dd>{live.connected ? t('header.liveOn') : t('header.liveOff')}</dd>
          </dl>
        </div>
      )}
    </div>
  );
}

export function ThemeMenu() {
  const { t } = useI18n();
  const { preference, resolved, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useDismiss(ref, open, () => setOpen(false));
  const Icon = preference === 'system' ? Monitor : resolved === 'dark' ? Moon : Sun;
  const options = [
    { value: 'light', label: t('theme.light'), icon: Sun },
    { value: 'dark', label: t('theme.dark'), icon: Moon },
    { value: 'system', label: t('theme.system'), icon: Monitor },
  ];
  return (
    <div className="stamp" ref={ref}>
      <button
        type="button"
        className="icon-btn"
        aria-label={`${t('theme.label')}: ${t(`theme.${preference}`)}`}
        title={`${t('theme.label')}: ${t(`theme.${preference}`)}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon />
      </button>
      {open && (
        <div className="popover" style={{ width: 200, padding: 6 }} role="menu" aria-label={t('theme.label')}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={preference === o.value}
              className={`btn btn--ghost btn--block ${preference === o.value ? 'is-current' : ''}`}
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                setPreference(o.value);
                setOpen(false);
              }}
            >
              <o.icon aria-hidden="true" /> {o.label}
              {preference === o.value && <span className="tag tag--court" style={{ marginLeft: 'auto' }}>✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function LangToggle({ className = 'icon-btn' }) {
  const { t, lang, setLang } = useI18n();
  return (
    <button
      type="button"
      className={`${className} lang-btn`}
      onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}
      aria-label={t('lang.switchLabel')}
      title={t('lang.switchLabel')}
      lang={lang === 'en' ? 'zh-HK' : 'en'}
    >
      <span className="lang-btn__text">{t('lang.switch')}</span>
    </button>
  );
}

function UserBlock({ compact = false }) {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  if (!user) return null;
  const doLogout = async () => {
    await logout('signedOut');
    navigate('/login', { replace: true });
  };
  return (
    <div className="userchip" data-testid="user-chip">
      <span className={`avatar ${user.role === 'admin' ? 'avatar--admin' : ''}`} aria-hidden="true">
        {user.username.slice(0, 1)}
      </span>
      <span className="userchip__text">
        <span className="userchip__name" data-testid="current-username">{user.username}</span>
        <span className="userchip__role">{t(`role.${user.role}`)}</span>
      </span>
      <button
        type="button"
        className={compact ? 'icon-btn' : 'btn btn--ghost btn--sm signout-btn'}
        onClick={doLogout}
        aria-label={t('nav.signOut')}
        title={t('nav.signOut')}
        data-testid="logout"
      >
        <LogOut aria-hidden="true" />
        {!compact && <span className="signout-btn__text">{t('nav.signOut')}</span>}
      </button>
    </div>
  );
}

function MobileSheet({ onClose }) {
  const ref = useRef(null);
  const items = useNavItems();
  const { t } = useI18n();
  useFocusTrap(ref, onClose);
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t('nav.main')} ref={ref}>
        <div className="sheet__head">
          <span className="brand">
            <BrandMark />
            <span className="brand__name">Courtline</span>
          </span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            <X />
          </button>
        </div>
        <div className="sheet__body">
          <nav className="sheet__nav" aria-label={t('nav.main')}>
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} onClick={onClose}>
                <item.icon aria-hidden="true" /> {item.label}
                {item.badge ? <span className="nav__badge" style={{ marginLeft: 'auto' }}>{item.badge}</span> : null}
              </NavLink>
            ))}
          </nav>
          <div className="row row--wrap">
            <DataStamp />
          </div>
          <div className="row">
            <LangToggle className="btn btn--quiet" />
            <ThemeMenu />
          </div>
        </div>
      </div>
    </>
  );
}

export function AppShell() {
  const items = useNavItems();
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const tabItems = items.filter((i) => ['/venues', '/map', '/programmes', '/for-you', '/favourites'].includes(i.to));
  const fullBleed = location.pathname === '/map';

  return (
    <div className="app">
      <a className="skip-link" href="#main">{t('common.skip')}</a>
      <header className="topbar">
        <div className="topbar__inner">
          <Link to="/venues" className="brand" aria-label="Courtline">
            <BrandMark />
            <span className="brand__name">Courtline</span>
          </Link>
          <nav className="nav" aria-label={t('nav.main')}>
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} className="nav__link">
                <item.icon aria-hidden="true" className="nav__icon" />
                <span>{item.label}</span>
                {item.badge ? <span className="nav__badge" aria-label={`(${item.badge})`}>{item.badge}</span> : null}
              </NavLink>
            ))}
          </nav>
          <div className="topbar__right">
            <span className="hide-md"><DataStamp /></span>
            <span className="hide-sm"><LangToggle /></span>
            <span className="hide-sm"><ThemeMenu /></span>
            <UserBlock />
            <button type="button" className="icon-btn topbar__menu-btn" onClick={() => setMenuOpen(true)} aria-label={t('nav.menu')}>
              <Menu />
            </button>
          </div>
        </div>
      </header>
      {menuOpen && <MobileSheet onClose={() => setMenuOpen(false)} />}
      <main id="main" className={`main ${fullBleed ? 'main--bleed' : ''}`} tabIndex={-1}>
        <Outlet />
      </main>
      <nav className="tabbar" aria-label={t('nav.main')}>
        {tabItems.map((item) => (
          <NavLink key={item.to} to={item.to} className="tabbar__link">
            <item.icon aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
