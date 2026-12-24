/*
 * client/src/components/venue/EventCard.jsx
 * One event with programme details (title, venue, date/time,
 * description, presenter) and two extra features: Like and Book.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays, Check, Clock, ExternalLink, Heart, LoaderCircle, Repeat, Ticket, UsersRound, Wallet,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.jsx';
import { useBooking, useLike } from '../../hooks/queries.js';
import { useToast } from '../../providers/toast.jsx';
import { fmtDate, fmtDateRange } from '../../lib/format.js';
import { ConfirmDialog } from '../common.jsx';

export function LikeButton({ event }) {
  const { t, error: errorText } = useI18n();
  const toast = useToast();
  const like = useLike();
  const [bump, setBump] = useState(false);
  const click = () => {
    const on = !event.liked;
    if (on) {
      setBump(true);
      setTimeout(() => setBump(false), 450);
    }
    like.mutate({ eventId: event.id, on }, { onError: (err) => toast.show({ kind: 'error', title: errorText(err) }) });
  };
  return (
    <button
      type="button"
      className={`like-btn ${bump ? 'bump' : ''}`}
      aria-pressed={Boolean(event.liked)}
      aria-label={event.liked ? t('event.unlikeLabel', { title: event.title }) : t('event.likeLabel', { title: event.title })}
      onClick={click}
      data-testid="like-button"
    >
      <Heart aria-hidden="true" />
      <span className="num" data-testid="like-count">{event.likeCount}</span>
      <span className="like-btn__word">{t('event.like')}</span>
    </button>
  );
}

export function BookButton({ event }) {
  const { t, error: errorText } = useI18n();
  const toast = useToast();
  const booking = useBooking();
  const [confirming, setConfirming] = useState(false);
  const busy = booking.isPending;

  const book = () => booking.mutate({ eventId: event.id, on: true }, {
    onSuccess: () => toast.show({ title: t('event.bookedToast'), text: t('event.bookedText') }),
    onError: (err) => toast.show({ kind: 'error', title: errorText(err) }),
  });
  const cancel = () => booking.mutate({ eventId: event.id, on: false }, {
    onSuccess: () => {
      setConfirming(false);
      toast.show({ title: t('event.cancelledToast'), text: event.title });
    },
    onError: (err) => {
      setConfirming(false);
      toast.show({ kind: 'error', title: errorText(err) });
    },
  });

  if (event.booked) {
    return (
      <>
        <span className="booked-pill" data-testid="booked-state">
          <Check aria-hidden="true" /> {t('event.booked')}
        </span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirming(true)} disabled={busy}>
          {t('event.cancelBooking')}
        </button>
        {confirming && (
          <ConfirmDialog
            title={t('event.cancelBooking')}
            text={t('bookings.confirmCancel', { title: event.title })}
            confirmLabel={t('event.cancelBooking')}
            cancelLabel={t('bookings.keep')}
            busy={busy}
            onConfirm={cancel}
            onCancel={() => setConfirming(false)}
          />
        )}
      </>
    );
  }
  if (event.status === 'ended') {
    return <button type="button" className="btn btn--sm" disabled>{t('event.endedCannotBook')}</button>;
  }
  if (event.placesLeft <= 0) {
    return <button type="button" className="btn btn--sm" disabled>{t('event.fullyBooked')}</button>;
  }
  return (
    <button type="button" className="btn btn--primary btn--sm" onClick={book} disabled={busy} data-testid="book-button">
      {busy ? <LoaderCircle className="spin" aria-hidden="true" /> : <Ticket aria-hidden="true" />}
      {t('event.book')}
    </button>
  );
}

function Description({ event }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const long = event.description.length > 220;
  return (
    <div className="ecard__desc">
      <p className={!open && long ? 'clamp' : ''}>{event.description}</p>
      {long && (
        <button type="button" className="linklike" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? t('event.showLess') : t('event.showMore')}
        </button>
      )}
      {event.descriptionSource === 'constructed' && <p className="ecard__note">{t('event.constructedNote')}</p>}
    </div>
  );
}

export default function EventCard({ event, showVenue = false, extra = null, highlight = false, actions = true }) {
  const { t, lang, category, target, dayList, district } = useI18n();
  const ages = event.maxAge === null || event.maxAge === undefined
    ? (event.minAge > 0 ? t('event.agesFrom', { min: event.minAge }) : t('event.allAges'))
    : t('event.agesRange', { min: event.minAge, max: event.maxAge });
  const statusClass = { upcoming: 'tag--volt', ongoing: 'tag--ok', ended: 'tag--line' }[event.status];

  return (
    <article className={`ecard ${highlight ? 'is-highlight' : ''} ${event.status === 'ended' ? 'is-ended' : ''}`} id={`event-${event.id}`} data-testid="event-card">
      <div className="ecard__main">
        <div className="ecard__tags">
          <span className={`tag ${statusClass}`}>{t(`event.status.${event.status}`)}</span>
          <span className="tag tag--court">{category(event.category)}</span>
          {event.activityType && <span className="tag">{event.activityType}</span>}
          {event.origin === 'admin' && <span className="tag tag--line">{t('event.adminAdded')}</span>}
        </div>
        <h3 className="ecard__title">{event.title}</h3>
        {showVenue && event.venue && (
          <p className="ecard__venue">
            <Link to={`/venues/${event.venue.slug}#event-${event.id}`}>{event.venue.name}</Link>
            <span className="subtle"> {district(event.venue.district)}</span>
          </p>
        )}

        <ul className="ecard__facts">
          <li><CalendarDays aria-hidden="true" /><span>{fmtDateRange(event.startDate, event.endDate, lang)}</span></li>
          <li><Repeat aria-hidden="true" /><span>{dayList(event.days)}</span></li>
          <li><Clock aria-hidden="true" /><span className="num">{event.startTime}–{event.endTime}</span></li>
          <li><UsersRound aria-hidden="true" /><span>{target(event.targetGroup)}, {ages}</span></li>
          <li><Wallet aria-hidden="true" /><span>{event.fee > 0 ? t('event.fee', { fee: event.fee }) : t('event.free')}{event.enrolMethod ? `, ${t(`event.enrol.${event.enrolMethod}`)}` : ''}</span></li>
          <li>
            <Ticket aria-hidden="true" />
            <span data-testid="places-left">
              {event.placesLeft > 0 ? t('event.places', { left: event.placesLeft, quota: event.quota }) : t('event.full')}
            </span>
          </li>
        </ul>

        {event.status !== 'ended' && (
          <p className="ecard__next">
            {event.nextDate ? t('event.next', { date: fmtDate(event.nextDate, lang, { weekday: true }) }) : t('event.noNext')}
          </p>
        )}
        {event.excludedDates && event.excludedDates.length > 0 && (
          <p className="ecard__except">{t('event.except', { dates: event.excludedDates.map((d) => fmtDate(d, lang, { year: false })).join(', ') })}</p>
        )}

        <Description event={event} />
        <p className="ecard__presenter">{t('event.presenter', { name: event.presenter })}</p>
        {extra}
      </div>

      {actions && (
        <div className="ecard__actions">
          <LikeButton event={event} />
          <div className="ecard__book"><BookButton event={event} /></div>
          {event.url && (
            <a className="btn btn--ghost btn--sm" href={event.url} target="_blank" rel="noopener noreferrer">
              {t('event.smartplay')} <ExternalLink aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </article>
  );
}
