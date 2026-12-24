/*
 * client/src/pages/LoginPage.jsx
 * Non-user actions 1 and 2: sign in as a user or as an admin with a username
 * and password. An orienteering course over hill contours is drawn leg by
 * leg once on the left, the one orchestrated animation of the app.
 */
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, LoaderCircle, LogIn, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../providers/auth.jsx';
import { useI18n } from '../i18n/index.jsx';
import { BrandMark } from '../components/Brand.jsx';
import { Field, Segmented } from '../components/common.jsx';
import { LangToggle, ThemeMenu } from '../components/AppShell.jsx';

/** Only allow same-site relative paths after login (no open redirects). */
function safeNext(value) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/login')) return null;
  return value;
}

const DEMO = [
  { username: 'user1', password: 'demo-user', mode: 'user' },
  { username: 'user2', password: 'demo-user', mode: 'user' },
  { username: 'admin', password: 'demo-admin', mode: 'admin' },
];

// Contour rings of two hills, built from a few fixed sine terms (no randomness),
// and a short orienteering course drawn over them: start triangle, three
// numbered controls and the finish, joined by purple legs.
function contour(cx, cy, r, phase) {
  const pts = [];
  for (let i = 0; i < 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    const k = r * (1 + 0.16 * Math.sin(3 * a + phase) + 0.09 * Math.sin(5 * a - phase * 1.7) + 0.05 * Math.cos(7 * a + phase * 0.6));
    pts.push([cx + Math.cos(a) * k * 1.35, cy + Math.sin(a) * k]);
  }
  const f = (n) => n.toFixed(1);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length; i += 1) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}

const HILLS = [
  ...Array.from({ length: 9 }, (_, i) => ({ d: contour(300, 390, 34 + i * 34, 0.4 + i * 0.08), index: i % 5 === 4 })),
  ...Array.from({ length: 7 }, (_, i) => ({ d: contour(860, 760, 30 + i * 32, 2.1 + i * 0.06), index: i % 5 === 4 })),
  ...Array.from({ length: 4 }, (_, i) => ({ d: contour(900, 120, 26 + i * 30, 4.2 + i * 0.1), index: false })),
];
// Start, controls 1-3 and the finish, in viewBox units, kept clear of the
// title panel in the lower left. Each control carries where its number sits.
const START = [170, 600];
const CONTROLS = [
  { x: 260, y: 250, lx: -62, ly: -30 },
  { x: 600, y: 170, lx: 40, ly: -34 },
  { x: 790, y: 450, lx: 44, ly: 12 },
];
const FINISH = [720, 720];

function CourseDrawing() {
  const points = [START, ...CONTROLS.map((c) => [c.x, c.y]), FINISH];
  const legs = points.slice(1).map(([bx, by], i) => {
    const [ax, ay] = points[i];
    const len = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    const from = 30;
    const to = i === points.length - 2 ? 32 : 30;
    return `M${(ax + ux * from).toFixed(1)} ${(ay + uy * from).toFixed(1)}L${(bx - ux * to).toFixed(1)} ${(by - uy * to).toFixed(1)}`;
  });
  const [sx, sy] = START;
  const [fx, fy] = FINISH;
  return (
    <svg className="course-art" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g className="course-art__contours">
        {HILLS.map((h) => <path key={h.d.slice(0, 32)} d={h.d} className={h.index ? 'is-index' : undefined} />)}
      </g>
      <g className="course-art__course">
        {legs.map((d, i) => <path key={d} d={d} pathLength="1" className="course-art__leg" style={{ animationDelay: `${250 + i * 240}ms` }} />)}
        <path d={`M${sx} ${sy - 30}L${sx + 28} ${sy + 18}H${sx - 28}Z`} />
        {CONTROLS.map((c, i) => (
          <g key={c.x}>
            <circle cx={c.x} cy={c.y} r="26" />
            <text x={c.x + c.lx} y={c.y + c.ly} textAnchor="middle" dominantBaseline="central">{i + 1}</text>
          </g>
        ))}
        <circle cx={fx} cy={fy} r="28" />
        <circle cx={fx} cy={fy} r="18" />
      </g>
    </svg>
  );
}

export default function LoginPage() {
  const { status, login, notice, clearNotice } = useAuth();
  const { t, error: errorText } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [mode, setMode] = useState('user');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const next = safeNext(params.get('next'));

  useEffect(() => {
    document.title = `${t('login.title')} | Courtline`;
  }, [t]);

  if (status === 'authed') return <Navigate to={next || '/venues'} replace />;

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!username.trim()) errs.username = t('login.usernameRequired');
    if (!password) errs.password = t('login.passwordRequired');
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    clearNotice();
    try {
      const user = await login(username.trim(), password, mode);
      navigate(next || (user.role === 'admin' && mode === 'admin' ? '/admin' : '/venues'), { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  const fillDemo = (acc) => {
    setUsername(acc.username);
    setPassword(acc.password);
    setMode(acc.mode);
    setError(null);
    setFieldErrors({});
  };

  return (
    <div className="login">
      <section className="login__hero" aria-label="Courtline">
        <CourseDrawing />
        <div className="login__hero-inner">
          <div className="login__brand">
            <BrandMark className="login__mark" />
            <span>Courtline</span>
          </div>
          <p className="login__tagline">{t('login.tagline')}</p>
          <p className="login__note">{t('login.dataNote')}</p>
        </div>
      </section>

      <section className="login__panel">
        <div className="login__tools">
          <LangToggle className="btn btn--ghost btn--sm" />
          <ThemeMenu />
        </div>
        <form className="login__form" onSubmit={submit} noValidate>
          <div>
            <h1 className="login__title">{t('login.title')}</h1>
            <p className="muted">{t('login.subtitle')}</p>
          </div>

          {notice && !error && (
            <div className="callout" role="status">
              <ShieldCheck aria-hidden="true" />
              <span>{t(`login.${notice}`)}</span>
            </div>
          )}

          <div className="field">
            <span className="field__label" id="login-as">{t('login.as')}</span>
            <Segmented
              block
              label={t('login.as')}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'user', label: t('login.user'), icon: UserRound },
                { value: 'admin', label: t('login.admin'), icon: ShieldCheck },
              ]}
            />
            {mode === 'admin' && <span className="field__hint">{t('login.adminHint')}</span>}
          </div>

          <Field label={t('login.username')} error={fieldErrors.username}>
            {(props) => (
              <input
                {...props}
                className="input"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck="false"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={64}
                data-testid="login-username"
              />
            )}
          </Field>

          <Field label={t('login.password')} error={fieldErrors.password}>
            {(props) => (
              <div className="input-with-icon password-field">
                <input
                  {...props}
                  className="input"
                  style={{ paddingLeft: 12, paddingRight: 44 }}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={128}
                  data-testid="login-password"
                />
                <button
                  type="button"
                  className="icon-btn icon-btn--sm input-clear"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? t('login.hide') : t('login.show')}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff /> : <Eye />}
                </button>
              </div>
            )}
          </Field>

          {error && (
            <div className="callout callout--danger" role="alert" data-testid="login-error">
              <ShieldCheck aria-hidden="true" />
              <span>{errorText(error)}</span>
            </div>
          )}

          <button type="submit" className="btn btn--primary btn--block login__submit" disabled={busy} data-testid="login-submit">
            {busy ? <LoaderCircle className="spin" aria-hidden="true" /> : <LogIn aria-hidden="true" />}
            {busy ? t('login.submitting') : t('login.submit')}
          </button>

          <details className="demo">
            <summary>{t('login.demoTitle')}</summary>
            <p className="field__hint">{t('login.demoHint')}</p>
            <div className="demo__list">
              {DEMO.map((acc) => (
                <button key={acc.username} type="button" className="demo__acc" onClick={() => fillDemo(acc)}>
                  <span className={`avatar avatar--sm ${acc.mode === 'admin' ? 'avatar--admin' : ''}`} aria-hidden="true">
                    {acc.username.slice(0, 1)}
                  </span>
                  <span className="demo__name">{acc.username}</span>
                  <span className="demo__pw">{acc.password}</span>
                  <span className="tag">{t(`role.${acc.mode}`)}</span>
                </button>
              ))}
            </div>
          </details>
        </form>
      </section>
    </div>
  );
}
