/*
 * client/src/pages/BookingsPage.jsx  (route: /bookings)
 * Extra feature: the user's bookings as tickets, with cancellation and an
 * iCalendar (.ics) download that adds every session to a calendar app.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Clock, MapPin, Repeat, Ticket } from 'lucide-react';
import { useBookings, useBooking } from '../hooks/queries.js';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../providers/toast.jsx';
import { fmtDate, fmtDateRange, fmtDateTime } from '../lib/format.js';
import { ConfirmDialog, EmptyState, ErrorState, Loader } from '../components/common.jsx';

function TicketCard({ booking }) {
  const { t, lang, dayList, district, error: errorText } = useI18n();
  const toast = useToast();
  const cancel = useBooking();
  const [confirming, setConfirming] = useState(false);
  const e = booking.event;
  const next = e.nextDate;
  const [day, month] = next ? fmtDate(next, lang, { year: false }).split(' ') : ['–', ''];

  const doCancel = () => cancel.mutate({ eventId: e.id, on: false }, {
    onSuccess: () => {
      setConfirming(false);
      toast.show({ title: t('event.cancelledToast'), text: e.title });
    },
    onError: (err) => {
      setConfirming(false);
      toast.show({ kind: 'error', title: errorText(err) });
    },
  });

  return (
    <li className={`ticket ${e.status === 'ended' ? 'is-ended' : ''}`} data-testid="booking">
      <div className="ticket__stub" aria-hidden={!next}>
        <span className="ticket__stub-label">{next ? t('bookings.nextSession') : t('bookings.noMore')}</span>
        {next && (
          <>
            <span className="ticket__day num">{lang === 'zh' ? fmtDate(next, lang, { year: false }) : day}</span>
            {lang !== 'zh' && <span className="ticket__month">{month}</span>}
            <span className="ticket__time num">{e.startTime}</span>
          </>
        )}
      </div>
      <div className="ticket__body">
        <div className="ecard__tags">
          <span className={`tag ${e.status === 'ended' ? 'tag--line' : e.status === 'ongoing' ? 'tag--ok' : 'tag--volt'}`}>{t(`event.status.${e.status}`)}</span>
          <span className="tag">{e.activityType}</span>
        </div>
        <h2 className="ticket__title">
          <Link to={`/venues/${e.venue.slug}#event-${e.id}`}>{e.title}</Link>
        </h2>
        <ul className="ecard__facts">
          <li><MapPin aria-hidden="true" /><span>{e.venue.name}, {district(e.venue.district)}</span></li>
          <li><Repeat aria-hidden="true" /><span>{dayList(e.days)}, {fmtDateRange(e.startDate, e.endDate, lang)}</span></li>
          <li><Clock aria-hidden="true" /><span className="num">{e.startTime}–{e.endTime}</span></li>
        </ul>
        <p className="subtle ticket__booked">{t('bookings.bookedOn', { date: fmtDateTime(booking.createdAt, lang) })}</p>
      </div>
      <div className="ticket__actions">
        <button type="button" className="btn btn--quiet btn--sm" onClick={() => setConfirming(true)} data-testid="cancel-booking">
          {t('event.cancelBooking')}
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={t('event.cancelBooking')}
          text={t('bookings.confirmCancel', { title: e.title })}
          confirmLabel={t('event.cancelBooking')}
          cancelLabel={t('bookings.keep')}
          busy={cancel.isPending}
          onConfirm={doCancel}
          onCancel={() => setConfirming(false)}
        />
      )}
    </li>
  );
}

export default function BookingsPage() {
  const { t } = useI18n();
  const { data, isLoading, error, refetch } = useBookings();

  useEffect(() => {
    document.title = `${t('bookings.title')} | Courtline`;
  }, [t]);

  return (
    <div className="page page--narrow">
      <header className="page-head">
        <div>
          <h1 className="page-head__title">{t('bookings.title')}</h1>
          <p className="page-head__sub">{t('bookings.sub')}</p>
        </div>
        {data && data.length > 0 && (
          <a className="btn btn--primary" href="/api/me/bookings.ics" download="courtline-bookings.ics" data-testid="ics-download">
            <CalendarPlus aria-hidden="true" /> {t('bookings.download')}
          </a>
        )}
      </header>
      <div className="court-rule" aria-hidden="true" />
      {isLoading && <Loader />}
      {error && <ErrorState error={error} onRetry={refetch} />}
      {data && data.length === 0 && (
        <EmptyState
          icon={Ticket}
          title={t('bookings.empty')}
          text={t('bookings.emptyText')}
          action={<Link className="btn btn--primary" to="/programmes">{t('bookings.cta')}</Link>}
        />
      )}
      {data && data.length > 0 && (
        <>
          <p className="results-bar__count" style={{ marginBottom: 12 }}>{t('bookings.count', { n: data.length })}</p>
          <ul className="tickets" data-testid="booking-list">
            {data.map((b) => <TicketCard key={b.id} booking={b} />)}
          </ul>
        </>
      )}
    </div>
  );
}
