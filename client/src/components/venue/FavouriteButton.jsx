/*
 * client/src/components/venue/FavouriteButton.jsx
 * add a location to (or remove it from) the favourites list.
 */
import { useState } from 'react';
import { Heart } from 'lucide-react';
import { useToggleFavourite } from '../../hooks/queries.js';
import { useI18n } from '../../i18n/index.jsx';
import { useToast } from '../../providers/toast.jsx';

export default function FavouriteButton({ venue, variant = 'icon' }) {
  const { t, error: errorText } = useI18n();
  const toast = useToast();
  const toggle = useToggleFavourite();
  const [pop, setPop] = useState(false);
  const on = Boolean(venue.isFavourite);

  const click = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !on;
    if (next) {
      setPop(true);
      setTimeout(() => setPop(false), 340);
    }
    toggle.mutate({ venueId: venue.id, on: next }, {
      onSuccess: () => toast.show({ title: next ? t('favourites.added') : t('favourites.removed'), text: venue.name }),
      onError: (err) => toast.show({ kind: 'error', title: errorText(err) }),
    });
  };

  if (variant === 'button') {
    return (
      <button
        type="button"
        className={`btn ${on ? 'btn--quiet is-fav' : 'btn--quiet'}`}
        aria-pressed={on}
        onClick={click}
        data-testid="favourite-toggle"
      >
        <Heart aria-hidden="true" className={on ? 'heart-on' : ''} />
        {on ? t('venue.removeFav') : t('venue.addFav')}
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`fav-btn ${pop ? 'pop' : ''}`}
      aria-pressed={on}
      aria-label={`${on ? t('venue.removeFav') : t('venue.addFav')}: ${venue.name}`}
      title={on ? t('venue.removeFav') : t('venue.addFav')}
      onClick={click}
      data-testid={`fav-${venue.slug}`}
    >
      <Heart />
    </button>
  );
}
