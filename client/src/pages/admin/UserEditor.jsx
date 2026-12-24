/*
 * client/src/pages/admin/UserEditor.jsx
 * Create a user (username + password) or change a user's username and/or
 * password. A strength meter nudges towards better passwords.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { Eye, EyeOff, LoaderCircle, Save } from 'lucide-react';
import { useAdminMutation } from '../../hooks/admin.js';
import { useAuth } from '../../providers/auth.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { Drawer, Field, Loader } from '../../components/common.jsx';

/** 0-4 score from length and character variety. */
export function passwordScore(pw) {
  if (!pw || pw.length < 6) return 0;
  let score = 1;
  if (pw.length >= 10) score += 1;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (kinds >= 2) score += 1;
  if (kinds >= 3 && pw.length >= 8) score += 1;
  return Math.min(4, score);
}

export default function UserEditor() {
  const { id } = useParams();
  const isNew = !id;
  const { users } = useOutletContext() || {};
  const navigate = useNavigate();
  const { t, error: errorText } = useI18n();
  const { user: me, updateUser } = useAuth();
  const toast = useToast();
  const save = useAdminMutation('users');
  const existing = useMemo(() => (users || []).find((u) => u.id === id), [users, id]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);

  useEffect(() => {
    if (existing) setUsername(existing.username);
  }, [existing]);

  const close = () => navigate('/admin/users');
  const score = passwordScore(password);

  const submit = (e) => {
    e.preventDefault();
    const errs = {};
    if (!/^[A-Za-z0-9_.-]{3,24}$/.test(username.trim())) errs.username = t('admin.form.err.username');
    if ((isNew || password) && password.length < 6) errs.password = t('admin.form.err.password');
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length) return;
    const body = isNew ? { username: username.trim(), password } : {
      ...(username.trim() !== existing.username ? { username: username.trim() } : {}),
      ...(password ? { password } : {}),
    };
    if (!isNew && Object.keys(body).length === 0) {
      close();
      return;
    }
    save.mutate({ action: isNew ? 'create' : 'update', id, body }, {
      onSuccess: ({ user }) => {
        if (me && user.id === me.id) updateUser({ username: user.username });
        toast.show({ title: isNew ? t('admin.users.created') : t('admin.users.updated'), text: user.username });
        close();
      },
      onError: (err) => {
        setErrors(err.fieldErrors ? err.fieldErrors() : {});
        setFormError(errorText(err));
      },
    });
  };

  if (!isNew && !users) {
    return <Drawer title={t('admin.users.editTitle')} onClose={close}><Loader /></Drawer>;
  }
  if (!isNew && users && !existing) {
    return <Drawer title={t('admin.users.editTitle')} onClose={close}><p className="muted">{t('errors.user_not_found')}</p></Drawer>;
  }

  return (
    <Drawer
      title={isNew ? t('admin.users.newTitle') : t('admin.users.editTitle')}
      subtitle={existing ? t(`role.${existing.role}`) : undefined}
      onClose={close}
      footer={(
        <>
          <button type="button" className="btn btn--quiet" onClick={close}>{t('common.cancel')}</button>
          <button type="submit" form="user-form" className="btn btn--primary" disabled={save.isPending} data-testid="save-user">
            {save.isPending ? <LoaderCircle className="spin" aria-hidden="true" /> : <Save aria-hidden="true" />}
            {isNew ? t('common.create') : t('common.save')}
          </button>
        </>
      )}
    >
      <form id="user-form" className="stack" onSubmit={submit} noValidate autoComplete="off">
        {formError && <div className="callout callout--danger" role="alert">{formError}</div>}
        <Field label={t('admin.users.username')} hint={t('admin.users.usernameHint')} error={errors.username}>
          {(p) => (
            <input {...p} className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={24} autoCapitalize="none" spellCheck="false" data-autofocus data-testid="user-username" />
          )}
        </Field>
        <Field
          label={isNew ? t('admin.users.password') : t('admin.users.newPassword')}
          hint={isNew ? t('admin.users.passwordHint') : t('admin.users.keepPassword')}
          error={errors.password}
        >
          {(p) => (
            <div className="input-with-icon">
              <input
                {...p}
                className="input"
                style={{ paddingLeft: 12, paddingRight: 44 }}
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={64}
                autoComplete="new-password"
                data-testid="user-password"
              />
              <button type="button" className="icon-btn icon-btn--sm input-clear" onClick={() => setShow((s) => !s)} aria-label={show ? t('login.hide') : t('login.show')} aria-pressed={show}>
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          )}
        </Field>
        {password && (
          <div className="stack stack--sm" aria-live="polite">
            <div className="strength" data-score={score} aria-hidden="true"><span /><span /><span /><span /></div>
            <span className="field__hint">{t('admin.users.strength')[score]}</span>
          </div>
        )}
      </form>
    </Drawer>
  );
}
