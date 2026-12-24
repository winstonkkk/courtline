/*
 * client/src/pages/ForYouPage.jsx  (route: /for-you)
 * Extra feature: an HTML form gathers the user's preferences and the server
 * returns ranked event recommendations, each with the reasons it matched.
 * The answers are saved, so the form is pre-filled next time.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, RotateCcw, SearchX, Sparkles, WandSparkles } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../providers/auth.jsx';
import { useHome } from '../providers/home.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../providers/toast.jsx';
import { CATEGORY_KEYS, DAYS } from '../lib/schedule.js';
import EventCard from '../components/venue/EventCard.jsx';
import { EmptyState, Segmented } from '../components/common.jsx';
import { PlacePicker } from '../components/venue/VenueFilters.jsx';

const EMPTY = { interests: [], age: '', budget: 'any', days: [], times: [], maxKm: null, audience: 'any' };
const KM = [null, 3, 5, 10, 15, 20, 30];

function fromSaved(saved) {
  if (!saved || typeof saved !== 'object') return EMPTY;
  return {
    interests: Array.isArray(saved.interests) ? saved.interests : [],
    age: Number.isFinite(saved.age) ? String(saved.age) : '',
    budget: saved.budget || 'any',
    days: Array.isArray(saved.days) ? saved.days : [],
    times: Array.isArray(saved.times) ? saved.times : [],
    maxKm: Number.isFinite(saved.maxKm) ? saved.maxKm : null,
    audience: saved.audience || 'any',
  };
}

function toggle(list, value) {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

function ReasonChips({ reasons }) {
  const { t, category, dayShort } = useI18n();
  const text = (r) => {
    switch (r.key) {
      case 'interest': return t('forYou.reasons.interest', { value: category(r.value) });
      case 'days': return t('forYou.reasons.days', { value: String(r.value).split(',').map(dayShort).join(', ') });
      case 'time': return t('forYou.reasons.time', { value: t(`forYou.${r.value}`) });
      default: return t(`forYou.reasons.${r.key}`, { value: r.value });
    }
  };
  return (
    <ul className="reasons" aria-label="Why it matches">
      {reasons.map((r) => <li key={r.key} className="tag tag--court">{text(r)}</li>)}
    </ul>
  );
}

export default function ForYouPage() {
  const { t, category, dayShort, error: errorText } = useI18n();
  const { user, updateUser } = useAuth();
  const { home, label: homeLabel } = useHome();
  const toast = useToast();
  const [form, setForm] = useState(() => fromSaved(user.preferences && user.preferences.recommend));
  const [ageError, setAgeError] = useState(null);

  useEffect(() => {
    document.title = `${t('forYou.title')} | Courtline`;
  }, [t]);

  // The latest results are kept in the query cache (not only in the mutation),
  // so booking, like and live updates patch these cards like every other list.
  const queryClient = useQueryClient();
  const { data: results } = useQuery({
    queryKey: ['recommendations'],
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
  });
  const run = useMutation({
    mutationFn: (body) => api.post('/recommendations', body),
    onSuccess: (data, body) => {
      queryClient.setQueryData(['recommendations'], data);
      updateUser((u) => ({ preferences: { ...u.preferences, recommend: body } }));
    },
    onError: (err) => toast.show({ kind: 'error', title: errorText(err) }),
  });

  const body = useMemo(() => ({
    interests: form.interests,
    age: form.age === '' ? null : Number(form.age),
    budget: form.budget,
    days: form.days,
    times: form.times,
    audience: form.audience,
    maxKm: form.maxKm,
    origin: { label: homeLabel, latitude: home.latitude, longitude: home.longitude },
  }), [form, home, homeLabel]);

  const submit = (e) => {
    e.preventDefault();
    if (form.age !== '' && (!/^\d+$/.test(form.age) || Number(form.age) < 3 || Number(form.age) > 110)) {
      setAgeError(t('forYou.ageError'));
      return;
    }
    setAgeError(null);
    run.mutate(body);
  };

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const weekdays = DAYS.slice(0, 5);
  const weekends = DAYS.slice(5);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-head__title">{t('forYou.title')}</h1>
          <p className="page-head__sub">{t('forYou.sub')}</p>
        </div>
      </header>
      <div className="court-rule" aria-hidden="true" />

      <div className="foryou">
        <form className="panel foryou__form" onSubmit={submit} noValidate data-testid="foryou-form">
          <div className="panel__body stack stack--lg">
            <fieldset className="field">
              <legend className="field__label">{t('forYou.interests')}</legend>
              <span className="field__hint">{t('forYou.interestsHint')}</span>
              <div className="chips">
                {CATEGORY_KEYS.map((c) => (
                  <button key={c} type="button" className="chip" aria-pressed={form.interests.includes(c)} onClick={() => set({ interests: toggle(form.interests, c) })}>
                    {category(c)}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="field">
              <label className="field__label" htmlFor="fy-age">{t('forYou.age')}</label>
              <input
                id="fy-age"
                className="input foryou__age"
                inputMode="numeric"
                value={form.age}
                placeholder={t('forYou.agePlaceholder')}
                onChange={(e) => set({ age: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })}
                aria-invalid={ageError ? 'true' : undefined}
                aria-describedby="fy-age-hint"
              />
              {ageError
                ? <span className="field__error" id="fy-age-hint">{ageError}</span>
                : <span className="field__hint" id="fy-age-hint">{t('forYou.ageHint')}</span>}
            </div>

            <div className="field">
              <span className="field__label" id="fy-budget">{t('forYou.budget')}</span>
              <Segmented
                block
                label={t('forYou.budget')}
                value={form.budget}
                onChange={(budget) => set({ budget })}
                options={[
                  { value: 'any', label: t('forYou.budgetAny') },
                  { value: 'under100', label: t('forYou.budgetUnder100') },
                  { value: 'free', label: t('forYou.budgetFree') },
                ]}
              />
            </div>

            <fieldset className="field">
              <legend className="field__label">{t('forYou.days')}</legend>
              <div className="chips">
                {DAYS.map((d) => (
                  <button key={d} type="button" className="chip chip--day" aria-pressed={form.days.includes(d)} onClick={() => set({ days: toggle(form.days, d) })}>
                    {dayShort(d)}
                  </button>
                ))}
                <button type="button" className="chip" onClick={() => set({ days: weekdays })}>{t('forYou.weekdays')}</button>
                <button type="button" className="chip" onClick={() => set({ days: weekends })}>{t('forYou.weekends')}</button>
              </div>
            </fieldset>

            <fieldset className="field">
              <legend className="field__label">{t('forYou.times')}</legend>
              <div className="chips">
                {['morning', 'afternoon', 'evening'].map((x) => (
                  <button key={x} type="button" className="chip" aria-pressed={form.times.includes(x)} onClick={() => set({ times: toggle(form.times, x) })}>
                    {t(`forYou.${x}`)}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="field">
              <legend className="field__label">{t('forYou.distance')}</legend>
              <div className="row row--wrap" style={{ gap: 10 }}>
                <span className="field__hint">{t('forYou.fromLabel')}</span>
                <PlacePicker />
              </div>
              <div className="chips">
                {KM.map((k) => (
                  <button key={String(k)} type="button" className="chip" aria-pressed={form.maxKm === k} onClick={() => set({ maxKm: k })}>
                    {k === null ? t('explore.anyDistance') : t('explore.withinKm', { km: k })}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="check">
              <input type="checkbox" checked={form.audience === 'general'} onChange={(e) => set({ audience: e.target.checked ? 'general' : 'any' })} />
              {t('forYou.audience')}
            </label>

            <div className="row">
              <button type="submit" className="btn btn--primary" disabled={run.isPending} data-testid="foryou-submit">
                {run.isPending ? <LoaderCircle className="spin" aria-hidden="true" /> : <WandSparkles aria-hidden="true" />}
                {run.isPending ? t('forYou.submitting') : t('forYou.submit')}
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => { setForm(EMPTY); run.reset(); queryClient.setQueryData(['recommendations'], null); }}>
                <RotateCcw aria-hidden="true" /> {t('forYou.reset')}
              </button>
            </div>
          </div>
        </form>

        <section className="foryou__results" aria-live="polite" aria-busy={run.isPending} data-testid="foryou-results">
          {!results && !run.isPending && (
            <EmptyState icon={Sparkles} title={t('forYou.before')} text={t('forYou.beforeText')} />
          )}
          {results && (
            <>
              <h2 className="results-bar__count">{t('forYou.results', { n: results.results.length, considered: results.considered })}</h2>
              {results.results.length === 0 && (
                <EmptyState icon={SearchX} title={t('forYou.noMatches')} text={t('forYou.noMatchesText')} />
              )}
              <div className="ecard-list">
                {results.results.map((r) => (
                  <EventCard
                    key={r.event.id}
                    event={r.event}
                    showVenue
                    extra={(
                      <div className="match">
                        <div className="match__bar" aria-hidden="true"><span style={{ width: `${r.score}%` }} /></div>
                        <span className="match__label">{t('forYou.match', { score: r.score })}</span>
                        <ReasonChips reasons={r.reasons} />
                      </div>
                    )}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
