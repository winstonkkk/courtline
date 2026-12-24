/*
 * client/src/App.jsx
 * Client-side routes. Every view has its own URL and is pushed onto the
 * browser history, so Back/Forward work and links can be bookmarked, while
 * internal navigation never reloads the page (single-page application).
 */
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from './providers/auth.jsx';
import { useI18n } from './i18n/index.jsx';
import { AppShell } from './components/AppShell.jsx';
import { EmptyState, Loader } from './components/common.jsx';
import { HomeProvider } from './providers/home.jsx';
import { LiveProvider } from './providers/live.jsx';
import { FiltersProvider } from './providers/filters.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ExplorePage from './pages/ExplorePage.jsx';
import MapPage from './pages/MapPage.jsx';
import VenuePage from './pages/VenuePage.jsx';
import FavouritesPage from './pages/FavouritesPage.jsx';
import ProgrammesPage from './pages/ProgrammesPage.jsx';
import ForYouPage from './pages/ForYouPage.jsx';
import BookingsPage from './pages/BookingsPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

// Admin screens are only downloaded when an admin opens them (code splitting).
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout.jsx'));
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview.jsx'));
const AdminEvents = lazy(() => import('./pages/admin/AdminEvents.jsx'));
const AdminVenues = lazy(() => import('./pages/admin/AdminVenues.jsx'));
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers.jsx'));
const EventEditor = lazy(() => import('./pages/admin/EventEditor.jsx'));
const VenueEditor = lazy(() => import('./pages/admin/VenueEditor.jsx'));
const UserEditor = lazy(() => import('./pages/admin/UserEditor.jsx'));

/** Only authenticated users see the app; everyone else is sent to /login. */
function RequireAuth({ children }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Loader className="fullscreen-loader" />;
  if (status !== 'authed') {
    const next = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login'} replace />;
  }
  return children;
}

function RequireAdmin({ children }) {
  const { isAdmin } = useAuth();
  const { t } = useI18n();
  if (!isAdmin) {
    return (
      <div className="page page--narrow">
        <EmptyState icon={ShieldCheck} title={t('admin.only')} text={t('admin.onlyText')} />
      </div>
    );
  }
  return children;
}

function SignedInProviders({ children }) {
  return (
    <HomeProvider>
      <FiltersProvider>
        <LiveProvider>{children}</LiveProvider>
      </FiltersProvider>
    </HomeProvider>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={(
          <RequireAuth>
            <SignedInProviders>
              <AppShell />
            </SignedInProviders>
          </RequireAuth>
        )}
      >
        <Route index element={<Navigate to="/venues" replace />} />
        <Route path="venues" element={<ExplorePage />} />
        <Route path="venues/:slug" element={<VenuePage />} />
        <Route path="map" element={<MapPage />} />
        <Route path="favourites" element={<FavouritesPage />} />
        <Route path="programmes" element={<ProgrammesPage />} />
        <Route path="for-you" element={<ForYouPage />} />
        <Route path="bookings" element={<BookingsPage />} />
        <Route
          path="admin"
          element={(
            <RequireAdmin>
              <Suspense fallback={<Loader />}>
                <AdminLayout />
              </Suspense>
            </RequireAdmin>
          )}
        >
          <Route index element={<AdminOverview />} />
          <Route path="events" element={<AdminEvents />}>
            <Route path="new" element={<EventEditor />} />
            <Route path=":id" element={<EventEditor />} />
          </Route>
          <Route path="venues" element={<AdminVenues />}>
            <Route path="new" element={<VenueEditor />} />
            <Route path=":id" element={<VenueEditor />} />
          </Route>
          <Route path="users" element={<AdminUsers />}>
            <Route path="new" element={<UserEditor />} />
            <Route path=":id" element={<UserEditor />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
