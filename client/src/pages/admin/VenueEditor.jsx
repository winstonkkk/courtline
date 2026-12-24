/*
 * client/src/pages/admin/VenueEditor.jsx
 * Create or edit a venue. Click the map to set latitude and longitude.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { LoaderCircle, Save } from 'lucide-react';
import { useAdminMutation } from '../../hooks/admin.js';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';
import { Drawer, Field, Loader } from '../../components/common.jsx';
import VenueMap from '../../components/map/VenueMap.jsx';

const DISTRICTS = [
  'Central and Western', 'Wan Chai', 'Eastern', 'Southern', 'Yau Tsim Mong', 'Sham Shui Po', 'Kowloon City',
  'Wong Tai Sin', 'Kwun Tong', 'Kwai Tsing', 'Tsuen Wan', 'Tuen Mun', 'Yuen Long', 'North', 'Tai Po', 'Sha Tin',
  'Sai Kung', 'Islands',
];

const blank = { name: '', district: '', latitude: '', longitude: '', address: '', facilities: '', openingHours: '', phone: '', email: '', website: '' };

function fromVenue(v) {
  return {
    name: v.name, district: v.district, latitude: String(v.latitude), longitude: String(v.longitude),
    address: v.address || '', facilities: (v.facilities || []).join(', '), openingHours: v.openingHours || '',
    phone: v.phone || '', email: v.email || '', website: v.website || '',
  };
}

export default function VenueEditor() {
  const { id } = useParams();
  const isNew = !id;
  const { venues } = useOutletContext() || {};
  const navigate = useNavigate();
  const { t, district, error: errorText } = useI18n();
  const toast = useToast();
  const save = useAdminMutation('venues');
  const existing = useMemo(() => (venues || []).find((v) => v.id === id), [venues, id]);
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);

  useEffect(() => {
    if (existing) setForm(fromVenue(existing));
  }, [existing]);

  const close = () => navigate('/admin/venues');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const lat = Number(form.latitude);
  const lng = Number(form.longitude);
  const hasPoint = form.latitude !== '' && form.longitude !== '' && Number.isFinite(lat) && Number.isFinite(lng);

  const submit = (e) => {
    e.preventDefault();
    const E = (k) => t(`admin.form.err.${k}`);
    const errs = {};
    if (form.name.trim().length < 3) errs.name = E('name');
    if (!DISTRICTS.includes(form.district)) errs.district = E('district');
    if (!(Number.isFinite(lat) && lat >= 22.1 && lat <= 22.6) || form.latitude === '') errs.latitude = E('latitude');
    if (!(Number.isFinite(lng) && lng >= 113.8 && lng <= 114.5) || form.longitude === '') errs.longitude = E('longitude');
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = E('email');
    if (form.website && !/^https?:\/\/\S+$/i.test(form.website.trim())) errs.website = E('url');
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length) {
      setFormError(t('admin.form.fixErrors'));
      return;
    }
    const body = {
      name: form.name.trim(),
      district: form.district,
      latitude: Math.round(lat * 1e6) / 1e6,
      longitude: Math.round(lng * 1e6) / 1e6,
      address: form.address.trim() || null,
      facilities: form.facilities.split(',').map((s) => s.trim()).filter(Boolean),
      openingHours: form.openingHours.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      website: form.website.trim() || null,
    };
    save.mutate({ action: isNew ? 'create' : 'update', id, body }, {
      onSuccess: ({ venue }) => {
        toast.show({ title: isNew ? t('admin.venues.created') : t('admin.venues.updated'), text: venue.name });
        close();
      },
      onError: (err) => {
        setErrors(err.fieldErrors ? err.fieldErrors() : {});
        setFormError(errorText(err));
      },
    });
  };

  if (!isNew && !venues) {
    return <Drawer title={t('admin.venues.editTitle')} onClose={close}><Loader /></Drawer>;
  }
  if (!isNew && venues && !existing) {
    return (
      <Drawer title={t('admin.venues.editTitle')} onClose={close}>
        <p className="muted">{t('venue.notFoundText')}</p>
      </Drawer>
    );
  }

  const point = hasPoint ? [{ id: 'draft', name: form.name || '·', latitude: lat, longitude: lng, eventCount: existing ? existing.eventCount : 0 }] : [];

  return (
    <Drawer
      title={isNew ? t('admin.venues.newTitle') : t('admin.venues.editTitle')}
      onClose={close}
      footer={(
        <>
          <button type="button" className="btn btn--quiet" onClick={close}>{t('common.cancel')}</button>
          <button type="submit" form="venue-form" className="btn btn--primary" disabled={save.isPending} data-testid="save-venue">
            {save.isPending ? <LoaderCircle className="spin" aria-hidden="true" /> : <Save aria-hidden="true" />}
            {isNew ? t('common.create') : t('common.save')}
          </button>
        </>
      )}
    >
      <form id="venue-form" className="form-grid" onSubmit={submit} noValidate>
        {formError && <div className="callout callout--danger form-grid__full" role="alert">{formError}</div>}
        <Field label={t('admin.venues.name')} error={errors.name} className="form-grid__full">
          {(p) => <input {...p} className="input" value={form.name} onChange={set('name')} maxLength={120} data-autofocus data-testid="venue-name-input" />}
        </Field>
        <Field label={t('admin.venues.district')} error={errors.district}>
          {(p) => (
            <select {...p} className="select" value={form.district} onChange={set('district')} data-testid="venue-district">
              <option value="">{t('admin.venues.chooseDistrict')}</option>
              {DISTRICTS.map((d) => <option key={d} value={d}>{district(d)}</option>)}
            </select>
          )}
        </Field>
        <Field label={t('admin.venues.address')} error={errors.address}>
          {(p) => <input {...p} className="input" value={form.address} onChange={set('address')} maxLength={300} />}
        </Field>
        <Field label={t('admin.venues.latitude')} error={errors.latitude}>
          {(p) => <input {...p} className="input" inputMode="decimal" value={form.latitude} onChange={set('latitude')} placeholder="22.3964" data-testid="venue-lat" />}
        </Field>
        <Field label={t('admin.venues.longitude')} error={errors.longitude}>
          {(p) => <input {...p} className="input" inputMode="decimal" value={form.longitude} onChange={set('longitude')} placeholder="114.1095" data-testid="venue-lng" />}
        </Field>
        <div className="form-grid__full">
          <p className="field__hint" style={{ marginBottom: 6 }}>{t('admin.venues.pickOnMap')}</p>
          <div className="map-frame picker-map">
            <VenueMap
              venues={point}
              showHome={false}
              linkVenues={false}
              fitKey={existing ? existing.id : 'new'}
              fitPoints={point.length ? point : undefined}
              zoom={hasPoint ? 14 : 11}
              center={hasPoint ? [lat, lng] : undefined}
              onMapClick={(p) => setForm((f) => ({ ...f, latitude: p.latitude.toFixed(6), longitude: p.longitude.toFixed(6) }))}
            />
          </div>
        </div>
        <Field label={t('admin.venues.facilities')} hint={t('admin.venues.facilitiesHint')} className="form-grid__full">
          {(p) => <input {...p} className="input" value={form.facilities} onChange={set('facilities')} />}
        </Field>
        <Field label={t('admin.venues.openingHours')} className="form-grid__full">
          {(p) => <input {...p} className="input" value={form.openingHours} onChange={set('openingHours')} maxLength={500} />}
        </Field>
        <Field label={t('admin.venues.phone')}>
          {(p) => <input {...p} className="input" value={form.phone} onChange={set('phone')} maxLength={40} />}
        </Field>
        <Field label={t('admin.venues.email')} error={errors.email}>
          {(p) => <input {...p} className="input" type="email" value={form.email} onChange={set('email')} maxLength={120} />}
        </Field>
        <Field label={t('admin.venues.website')} error={errors.website} className="form-grid__full">
          {(p) => <input {...p} className="input" type="url" value={form.website} onChange={set('website')} maxLength={300} />}
        </Field>
      </form>
    </Drawer>
  );
}
