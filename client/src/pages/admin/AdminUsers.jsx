/*
 * client/src/pages/admin/AdminUsers.jsx  (route: /admin/users)
 * CRUD on user data (username and password only). Passwords
 * are never displayed; they can only be replaced.
 */
import { useEffect, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Pencil, Plus, Trash2, UsersRound } from 'lucide-react';
import { useAdminMutation, useAdminUsers } from '../../hooks/admin.js';
import { useAuth } from '../../providers/auth.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { fmtDateTime, fmtRelative } from '../../lib/format.js';
import { ConfirmDialog, EmptyState, ErrorState, Loader } from '../../components/common.jsx';

export default function AdminUsers() {
  const { t, lang, error: errorText } = useI18n();
  const { user: me } = useAuth();
  const toast = useToast();
  const { data, isLoading, error, refetch } = useAdminUsers();
  const remove = useAdminMutation('users');
  const [toDelete, setToDelete] = useState(null);

  useEffect(() => {
    document.title = `${t('admin.nav.users')} | Courtline`;
  }, [t]);

  const doDelete = () => remove.mutate({ action: 'delete', id: toDelete.id }, {
    onSuccess: () => {
      toast.show({ title: t('admin.users.deleted'), text: toDelete.username });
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
          <h1 className="page-head__title">{t('admin.nav.users')}</h1>
          <p className="page-head__sub">{data ? t('admin.users.sub', { n: data.length }) : ''}</p>
        </div>
        <Link className="btn btn--primary" to="new" data-testid="new-user"><Plus aria-hidden="true" /> {t('admin.users.new')}</Link>
      </header>
      <div className="panel panel--flush">
        {isLoading && <Loader />}
        {error && <ErrorState error={error} onRetry={refetch} />}
        {data && data.length === 0 && <EmptyState icon={UsersRound} title={t('admin.nothing')} />}
        {data && data.length > 0 && (
          <div className="table-wrap">
            <table className="table admin-table" data-testid="admin-users-table">
              <thead>
                <tr>
                  <th scope="col">{t('admin.users.colUser')}</th>
                  <th scope="col">{t('admin.users.colRole')}</th>
                  <th scope="col">{t('admin.users.colCreated')}</th>
                  <th scope="col">{t('admin.users.colLastLogin')}</th>
                  <th scope="col">{t('admin.users.colActivity')}</th>
                  <th scope="col" className="num-col">{t('admin.events.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {data.map((u) => {
                  const isMe = me && me.id === u.id;
                  return (
                    <tr key={u.id} data-testid="user-row">
                      <td>
                        <span className="row" style={{ gap: 10 }}>
                          <span className={`avatar avatar--sm ${u.role === 'admin' ? 'avatar--admin' : ''}`} aria-hidden="true">{u.username.slice(0, 1)}</span>
                          <Link className="cell-title" to={u.id}>{u.username}</Link>
                          {isMe && <span className="tag tag--court">{t('admin.users.you')}</span>}
                        </span>
                      </td>
                      <td><span className={`tag ${u.role === 'admin' ? 'tag--volt' : ''}`}>{t(`role.${u.role}`)}</span></td>
                      <td className="nowrap" title={fmtDateTime(u.createdAt, lang)}>{fmtRelative(u.createdAt, lang)}</td>
                      <td className="nowrap">{u.lastLoginAt ? <span title={fmtDateTime(u.lastLoginAt, lang)}>{fmtRelative(u.lastLoginAt, lang)}</span> : <span className="subtle">{t('admin.users.never')}</span>}</td>
                      <td className="subtle">{t('admin.users.activity', { f: u.favouriteCount, c: u.commentCount, b: u.bookingCount })}</td>
                      <td className="num-col nowrap">
                        <Link className="icon-btn icon-btn--sm" to={u.id} aria-label={`${t('common.edit')}: ${u.username}`} title={t('common.edit')}><Pencil /></Link>
                        <button
                          type="button"
                          className="icon-btn icon-btn--sm danger-hover"
                          onClick={() => setToDelete(u)}
                          disabled={isMe}
                          aria-label={`${t('common.delete')}: ${u.username}`}
                          title={isMe ? t('errors.self_delete') : t('common.delete')}
                          data-testid="delete-user"
                        >
                          <Trash2 />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {toDelete && (
        <ConfirmDialog
          title={t('common.delete')}
          text={t('admin.users.confirmDelete', { name: toDelete.username })}
          busy={remove.isPending}
          onConfirm={doDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
      <Outlet context={{ users: data }} />
    </div>
  );
}
