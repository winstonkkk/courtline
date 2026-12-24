/*
 * client/src/pages/admin/EventEditor.jsx
 * Create (/admin/events/new) or update (/admin/events/:id) an event.
 * The same rules are checked here (instant feedback) and on the server.
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { LoaderCircle, Plus, Save, X } from 'lucide-react';
import { useAdminEvent, useAdminMutation } from '../../hooks/admin.js';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { DAYS } from '../../lib/schedule.js';
import { fmtDate } from '../../lib/format.js';
import { Drawer, ErrorState, Field, Loader } from '../../components/common.jsx';

const PRESENTER = 'Leisure and Cultural Services Department';

function todayPlus(days) {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + days * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function blank() {
  return {
    title: '', venue: '', activityType: '', description: '', presenter: PRESENTER,
    startDate: todayPlus(7), endDate: todayPlus(37), startTime: '19:00', endTime: '21:00', days: [], excludedDates: [],
    targetGroup: 'General', minAge: '0', maxAge: '', fee: '0', quota: '20', placesLeft: '20', enrolMethod: 'FCFS', url: '',
  };
}

function fromEvent(e) {
  return {
    title: e.title, venue: e.venue ? e.venue.id : '', activityType: e.activityType || '', description: e.description,
    presenter: e.presenter, startDate: e.startDate, endDate: e.endDate, startTime: e.startTime, endTime: e.endTime,
    days: e.days || [], excludedDates: [...(e.excludedDates || [])].sort(),
    targetGroup: e.targetGroup || 'General', minAge: String(e.minAge ?? 0),
    maxAge: e.maxAge === null || e.maxAge === undefined ? '' : String(e.maxAge), fee: String(e.fee ?? 0),
    quota: String(e.quota ?? 0), placesLeft: String(e.placesLeft ?? 0), enrolMethod: e.enrolMethod || '', url: e.url || '',
  };
}

/** The request body for a form state, in the shape the server validates. */
function toBody(form) {
  return {
    title: form.title.trim(),
    venue: form.venue,
    activityType: form.activityType.trim(),
    description: form.description.trim(),
    presenter: form.presenter.trim(),
    startDate: form.startDate,
    endDate: form.endDate,
    startTime: form.startTime,
    endTime: form.endTime,
    days: DAYS.filter((d) => form.days.includes(d)),
    excludedDates: [...new Set(form.excludedDates)].sort(),
    targetGroup: form.targetGroup.trim() || 'General',
    minAge: Number(form.minAge),
    maxAge: form.maxAge === '' ? null : Number(form.maxAge),
    fee: Number(form.fee),
    quota: Number(form.quota),
    placesLeft: Number(form.placesLeft),
    enrolMethod: form.enrolMethod || null,
    url: form.url.trim() || null,
  };
}

/** When editing, send only what changed, so every other stored field is kept as it is. */
function changedFields(body, original) {
  return Object.fromEntries(Object.entries(body).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(original[k])));
}

const isInt = (v) => /^\d+$/.test(String(v).trim());

export default function EventEditor() {
  const { id } = useParams();
  const isNew = !id;
  const { venues } = useOutletContext() || {};
  const location = useLocation();
  const navigate = useNavigate();
  const { t, lang, dayShort, error: errorText } = useI18n();
  const toast = useToast();
  const { data: existing, isLoading, error } = useAdminEvent(id);
  const save = useAdminMutation('events');
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [newDate, setNewDate] = useState('');

  useEffect(() => {
    if (existing) setForm(fromEvent(existing));
  }, [existing]);

  const close = () => navigate({ pathname: '/admin/events', search: location.search });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const errs = {};
    const E = (k) => t(`admin.form.err.${k}`);
    if (form.title.trim().length < 3) errs.title = E('title');
    if (!form.venue) errs.venue = E('venue');
    if (!form.description.trim()) errs.description = E('description');
    if (!form.presenter.trim()) errs.presenter = E('presenter');
    if (!form.startDate) errs.startDate = E('date');
    if (!form.endDate) errs.endDate = E('date');
    if (form.startDate && form.endDate && form.endDate < form.startDate) errs.endDate = E('endDate');
    if (!form.startTime) errs.startTime = E('time');
    if (!form.endTime) errs.endTime = E('time');
    if (form.startTime && form.endTime && form.endTime <= form.startTime) errs.endTime = E('endTime');
    ['minAge', 'quota', 'placesLeft'].forEach((k) => { if (!isInt(form[k])) errs[k] = E('whole'); });
    if (form.maxAge !== '' && !isInt(form.maxAge)) errs.maxAge = E('whole');
    if (form.maxAge !== '' && isInt(form.maxAge) && Number(form.maxAge) < Number(form.minAge)) errs.maxAge = E('maxAge');
    if (!/^\d+(\.\d{1,2})?$/.test(String(form.fee).trim())) errs.fee = E('fee');
    if (isInt(form.placesLeft) && isInt(form.quota) && Number(form.placesLeft) > Number(form.quota)) errs.placesLeft = E('places');
    if (form.url && !/^https?:\/\/\S+$/i.test(form.url.trim())) errs.url = E('url');
    if (form.startDate && form.endDate && form.excludedDates.some((d) => d < form.startDate || d > form.endDate)) errs.excludedDates = E('excluded');
    return errs;
  };

  const submit = (e) => {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length) {
      setFormError(t('admin.form.fixErrors'));
      return;
    }
    const body = toBody(form);
    const payload = isNew ? body : changedFields(body, toBody(fromEvent(existing)));
    if (!isNew && Object.keys(payload).length === 0) {
      toast.show({ title: t('admin.events.noChanges') });
      close();
      return;
    }
    save.mutate({ action: isNew ? 'create' : 'update', id, body: payload }, {
      onSuccess: ({ event }) => {
        toast.show({ title: isNew ? t('admin.events.created') : t('admin.events.updated'), text: event.title });
        close();
      },
      onError: (err) => {
        setErrors(err.fieldErrors ? err.fieldErrors() : {});
        setFormError(errorText(err));
      },
    });
  };

  const venueOptions = useMemo(() => venues || [], [venues]);

  return (
    <Drawer
      title={isNew ? t('admin.events.newTitle') : t('admin.events.editTitle')}
      subtitle={existing ? existing.activityNo : undefined}
      onClose={close}
      footer={(
        <>
          <button type="button" className="btn btn--quiet" onClick={close}>{t('common.cancel')}</button>
          <button type="submit" form="event-form" className="btn btn--primary" disabled={save.isPending} data-testid="save-event">
            {save.isPending ? <LoaderCircle className="spin" aria-hidden="true" /> : <Save aria-hidden="true" />}
            {isNew ? t('common.create') : t('common.save')}
          </button>
        </>
      )}
    >
      {!isNew && isLoading && <Loader />}
      {!isNew && error && <ErrorState error={error} />}
      {(isNew || existing) && (
        <form id="event-form" className="form-grid" onSubmit={submit} noValidate>
          {formError && <div className="callout callout--danger form-grid__full" role="alert">{formError}</div>}

          <h3 className="form-grid__section">{t('admin.form.sectionWhat')}</h3>
          <Field label={t('admin.form.title')} error={errors.title} className="form-grid__full">
            {(p) => <input {...p} className="input" value={form.title} onChange={set('title')} maxLength={160} data-autofocus data-testid="event-title" />}
          </Field>
          <Field label={t('admin.form.venue')} error={errors.venue}>
            {(p) => (
              <select {...p} className="select" value={form.venue} onChange={set('venue')} data-testid="event-venue">
                <option value="">{t('admin.form.chooseVenue')}</option>
                {venueOptions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            )}
          </Field>
          <Field label={t('admin.form.activityType')} hint={t('admin.form.activityTypeHint')} error={errors.activityType}>
            {(p) => <input {...p} className="input" value={form.activityType} onChange={set('activityType')} maxLength={120} />}
          </Field>
          <Field
            label={t('admin.form.description')}
            hint={existing && existing.descriptionSource === 'constructed' ? t('admin.form.descriptionAuto') : undefined}
            error={errors.description}
            className="form-grid__full"
          >
            {(p) => <textarea {...p} className="textarea" rows={4} value={form.description} onChange={set('description')} maxLength={4000} data-testid="event-description" />}
          </Field>
          <Field label={t('admin.form.presenter')} error={errors.presenter} className="form-grid__full">
            {(p) => <input {...p} className="input" value={form.presenter} onChange={set('presenter')} maxLength={160} />}
          </Field>

          <h3 className="form-grid__section">{t('admin.form.sectionWhen')}</h3>
          <Field label={t('admin.form.startDate')} error={errors.startDate}>
            {(p) => <input {...p} type="date" className="input" value={form.startDate} onChange={set('startDate')} data-testid="event-start-date" />}
          </Field>
          <Field label={t('admin.form.endDate')} error={errors.endDate}>
            {(p) => <input {...p} type="date" className="input" value={form.endDate} onChange={set('endDate')} data-testid="event-end-date" />}
          </Field>
          <Field label={t('admin.form.startTime')} error={errors.startTime}>
            {(p) => <input {...p} type="time" className="input" value={form.startTime} onChange={set('startTime')} />}
          </Field>
          <Field label={t('admin.form.endTime')} error={errors.endTime}>
            {(p) => <input {...p} type="time" className="input" value={form.endTime} onChange={set('endTime')} />}
          </Field>
          <fieldset className="field form-grid__full">
            <legend className="field__label">{t('admin.form.days')}</legend>
            <div className="chips">
              {DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  className="chip chip--day"
                  aria-pressed={form.days.includes(d)}
                  onClick={() => setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d] }))}
                >
                  {dayShort(d)}
                </button>
              ))}
            </div>
            <span className="field__hint">{t('admin.form.daysHint')}</span>
          </fieldset>
          <fieldset className="field form-grid__full" data-testid="event-excluded">
            <legend className="field__label">{t('admin.form.excludedDates')}</legend>
            <div className="chips">
              {form.excludedDates.length === 0 && <span className="field__hint">{t('admin.form.noExcluded')}</span>}
              {form.excludedDates.map((d) => (
                <span key={d} className="chip chip--date" data-testid="excluded-chip">
                  {fmtDate(d, lang)}
                  <button
                    type="button"
                    className="chip__remove"
                    aria-label={t('admin.form.removeDate', { date: fmtDate(d, lang) })}
                    onClick={() => setForm((f) => ({ ...f, excludedDates: f.excludedDates.filter((x) => x !== d) }))}
                  >
                    <X aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <div className="add-date">
              <input
                type="date"
                className="input"
                value={newDate}
                min={form.startDate || undefined}
                max={form.endDate || undefined}
                onChange={(e) => setNewDate(e.target.value)}
                aria-label={t('admin.form.addDateLabel')}
                data-testid="excluded-input"
              />
              <button
                type="button"
                className="btn btn--quiet"
                disabled={!newDate}
                onClick={() => {
                  setForm((f) => ({ ...f, excludedDates: [...new Set([...f.excludedDates, newDate])].sort() }));
                  setNewDate('');
                }}
                data-testid="excluded-add"
              >
                <Plus aria-hidden="true" /> {t('admin.form.addDate')}
              </button>
            </div>
            <span className="field__hint">{t('admin.form.excludedHint')}</span>
            {errors.excludedDates && <span className="field__error" role="alert">{errors.excludedDates}</span>}
          </fieldset>

          <h3 className="form-grid__section">{t('admin.form.sectionWho')}</h3>
          <Field label={t('admin.form.targetGroup')} error={errors.targetGroup}>
            {(p) => <input {...p} className="input" value={form.targetGroup} onChange={set('targetGroup')} maxLength={200} />}
          </Field>
          <Field label={t('admin.form.enrolMethod')} error={errors.enrolMethod}>
            {(p) => (
              <select {...p} className="select" value={form.enrolMethod} onChange={set('enrolMethod')}>
                <option value="">{t('admin.form.noEnrol')}</option>
                {['BALLOT', 'FCFS', 'WALKIN'].map((m) => <option key={m} value={m}>{t(`event.enrol.${m}`)}</option>)}
              </select>
            )}
          </Field>
          <Field label={t('admin.form.minAge')} error={errors.minAge}>
            {(p) => <input {...p} className="input" inputMode="numeric" value={form.minAge} onChange={set('minAge')} />}
          </Field>
          <Field label={t('admin.form.maxAge')} hint={t('admin.form.maxAgeHint')} error={errors.maxAge}>
            {(p) => <input {...p} className="input" inputMode="numeric" value={form.maxAge} onChange={set('maxAge')} />}
          </Field>
          <Field label={t('admin.form.fee')} error={errors.fee}>
            {(p) => <input {...p} className="input" inputMode="decimal" value={form.fee} onChange={set('fee')} />}
          </Field>
          <Field label={t('admin.form.quota')} error={errors.quota}>
            {(p) => <input {...p} className="input" inputMode="numeric" value={form.quota} onChange={set('quota')} />}
          </Field>
          <Field label={t('admin.form.placesLeft')} error={errors.placesLeft}>
            {(p) => <input {...p} className="input" inputMode="numeric" value={form.placesLeft} onChange={set('placesLeft')} />}
          </Field>
          <Field label={t('admin.form.url')} error={errors.url}>
            {(p) => <input {...p} className="input" type="url" value={form.url} onChange={set('url')} placeholder="https://www.smartplay.lcsd.gov.hk/…" />}
          </Field>
        </form>
      )}
    </Drawer>
  );
}
