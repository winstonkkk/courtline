/*
 * client/src/pages/admin/AdminVenues.jsx  (route: /admin/venues)
 * Admins can perform CRUD on the location data. Deleting a venue also
 * removes its events, their bookings and its comments (cascade).
 */
import { useEffect, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAdminMutation, useAdminVenues } from '../../hooks/admin.js';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { ConfirmDialog, EmptyState, ErrorState, Loader } from '../../components/common.jsx';

export default function AdminVenues() {
  const { t, district, error: errorText } = useI18n();
  const toast = useToast();
  const { data, isLoading, error, refetch } = useAdminVenues();
  const remove = useAdminMutation('venues');
  const [toDelete, setToDelete] = useState(null);

  useEffect(() => {
    document.title = `${t('admin.nav.venues')} | Courtline`;
  }, [t]);

  const doDelete = () => remove.mutate({ action: 'delete', id: toDelete.id }, {
    onSuccess: () => {
      toast.show({ title: t('admin.venues.deleted'), text: toDelete.name });
      setToDelete(null);
    },
    onError: (err) => {
      toast.show({ kind: 'error', title: errorText(err) });
      setToDelete(null);
    },
  });

  return (
    <div className="stack">
      <header className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-head__title">{t('admin.nav.venues')}</h1>
          <p className="page-head__sub">{data ? t('admin.venues.sub', { n: data.length }) : ''}</p>
        </div>
        <Link className="btn btn--primary" to="new" data-testid="new-venue"><Plus aria-hidden="true" /> {t('admin.venues.new')}</Link>
      </header>
      <div className="panel panel--flush">
        {isLoading && <Loader />}
        {error && <ErrorState error={error} onRetry={refetch} />}
        {data && data.length === 0 && <EmptyState icon={Building2} title={t('explore.noResults')} />}
        {data && data.length > 0 && (
          <div className="table-wrap">
            <table className="table admin-table" data-testid="admin-venues-table">
              <thead>
                <tr>
                  <th scope="col">{t('admin.venues.colName')}</th>
                  <th scope="col">{t('admin.venues.district')}</th>
                  <th scope="col">{t('admin.venues.colCoords')}</th>
                  <th scope="col" className="num-col">{t('admin.venues.colEvents')}</th>
                  <th scope="col" className="num-col">{t('comments.title')}</th>
                  <th scope="col" className="num-col">{t('admin.events.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {data.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <Link className="cell-title" to={v.id}>{v.name}</Link>
                      <span className="cell-sub">{v.address || ''}</span>
                    </td>
                    <td>{district(v.district)}</td>
                    <td className="num nowrap">{v.latitude.toFixed(5)}, {v.longitude.toFixed(5)}</td>
                    <td className="num-col num">{v.eventCount}</td>
                    <td className="num-col num">{v.commentCount}</td>
                    <td className="num-col nowrap">
                      <Link className="icon-btn icon-btn--sm" to={v.id} aria-label={`${t('common.edit')}: ${v.name}`} title={t('common.edit')}><Pencil /></Link>
                      <button type="button" className="icon-btn icon-btn--sm danger-hover" onClick={() => setToDelete(v)} aria-label={`${t('common.delete')}: ${v.name}`} title={t('common.delete')} data-testid="delete-venue">
                        <Trash2 />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {toDelete && (
        <ConfirmDialog
          title={t('common.delete')}
          text={t('admin.venues.confirmDelete', { name: toDelete.name, n: toDelete.eventCount })}
          busy={remove.isPending}
          onConfirm={doDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
      <Outlet context={{ venues: data }} />
    </div>
  );
}
