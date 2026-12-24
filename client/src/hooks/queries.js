/*
 * client/src/hooks/queries.js
 * Data hooks built on TanStack Query: cached fetching, background refresh
 * and optimistic updates (the heart fills before the server replies).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { useAuth } from '../providers/auth.jsx';

// ---------- Reads ----------

export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: () => api.get('/meta'), staleTime: 60_000 });

export const useVenues = () => useQuery({
  queryKey: ['venues'],
  queryFn: () => api.get('/venues').then((d) => d.venues),
});

export const useVenue = (slug) => useQuery({
  queryKey: ['venue', slug],
  queryFn: () => api.get(`/venues/${encodeURIComponent(slug)}`),
  enabled: Boolean(slug),
  retry: (count, err) => err.status >= 500 && count < 2,
});

export const useComments = (slug) => useQuery({
  queryKey: ['comments', slug],
  queryFn: () => api.get(`/venues/${encodeURIComponent(slug)}/comments`),
  enabled: Boolean(slug),
});

export const useFavourites = () => useQuery({ queryKey: ['favourites'], queryFn: () => api.get('/me/favourites').then((d) => d.venues) });

export const useEvents = (params) => useQuery({
  queryKey: ['events', params],
  queryFn: () => api.get(`/events?${new URLSearchParams(params)}`),
  placeholderData: (prev) => prev,
});

export const useTrending = () => useQuery({ queryKey: ['trending'], queryFn: () => api.get('/events/trending').then((d) => d.items) });

export const useBookings = () => useQuery({ queryKey: ['bookings'], queryFn: () => api.get('/me/bookings').then((d) => d.bookings) });

export const useWeather = (district) => useQuery({
  queryKey: ['weather', district],
  queryFn: () => api.get(`/weather?district=${encodeURIComponent(district)}`),
  enabled: Boolean(district),
  staleTime: 5 * 60_000,
  retry: false,
});

// ---------- Cache patching (also used by live updates) ----------

/** Apply `patch` to every cached copy of one event, whatever list it sits in. */
export function patchEventEverywhere(queryClient, eventId, patch) {
  queryClient.getQueryCache().findAll().forEach((query) => {
    const data = query.state.data;
    if (!data || typeof data !== 'object') return;
    let changed = false;
    const apply = (e) => {
      if (!e || e.id !== eventId) return e;
      changed = true;
      return { ...e, ...(typeof patch === 'function' ? patch(e) : patch) };
    };
    const applyWrapped = (x) => (x && x.event ? { ...x, event: apply(x.event) } : apply(x));
    let next;
    if (Array.isArray(data)) {
      next = data.map(applyWrapped);
    } else {
      next = { ...data };
      for (const key of ['events', 'items', 'topLiked', 'results', 'bookings']) {
        if (Array.isArray(data[key])) next[key] = data[key].map(applyWrapped);
      }
      if (data.event) next.event = apply(data.event);
    }
    if (changed) queryClient.setQueryData(query.queryKey, next);
  });
}

function patchVenueEverywhere(queryClient, venueId, patch) {
  queryClient.setQueryData(['venues'], (list) => list && list.map((v) => (v.id === venueId ? { ...v, ...patch } : v)));
  queryClient.getQueryCache().findAll({ queryKey: ['venue'] }).forEach((q) => {
    const d = q.state.data;
    if (d && d.venue && d.venue.id === venueId) queryClient.setQueryData(q.queryKey, { ...d, venue: { ...d.venue, ...patch } });
  });
}

// ---------- Writes ----------

export function useToggleFavourite() {
  const queryClient = useQueryClient();
  const { updateUser } = useAuth();
  return useMutation({
    mutationFn: ({ venueId, on }) => (on ? api.put(`/me/favourites/${venueId}`) : api.del(`/me/favourites/${venueId}`)),
    onMutate: ({ venueId, on }) => {
      patchVenueEverywhere(queryClient, venueId, { isFavourite: on });
      if (!on) queryClient.setQueryData(['favourites'], (list) => list && list.filter((v) => v.id !== venueId));
    },
    onSuccess: ({ favourites }) => {
      updateUser({ favourites });
      queryClient.invalidateQueries({ queryKey: ['favourites'] });
    },
    onError: (err, { venueId, on }) => patchVenueEverywhere(queryClient, venueId, { isFavourite: !on }),
  });
}

export function useLike() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, on }) => (on ? api.post(`/events/${eventId}/like`) : api.del(`/events/${eventId}/like`)),
    onMutate: ({ eventId, on }) => patchEventEverywhere(queryClient, eventId, (e) => ({
      liked: on,
      likeCount: Math.max(0, (e.likeCount || 0) + (on === e.liked ? 0 : on ? 1 : -1)),
    })),
    onSuccess: ({ liked, likeCount }, { eventId }) => {
      patchEventEverywhere(queryClient, eventId, { liked, likeCount });
      queryClient.invalidateQueries({ queryKey: ['trending'] });
    },
    onError: (err, { eventId, on }) => patchEventEverywhere(queryClient, eventId, (e) => ({
      liked: !on,
      likeCount: Math.max(0, (e.likeCount || 0) + (on ? -1 : 1)),
    })),
  });
}

export function useBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, on }) => (on ? api.post(`/events/${eventId}/booking`) : api.del(`/events/${eventId}/booking`)),
    onSuccess: ({ booked, placesLeft }, { eventId }) => {
      patchEventEverywhere(queryClient, eventId, (e) => ({ booked, placesLeft: placesLeft ?? e.placesLeft }));
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function usePostComment(slug) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => api.post(`/venues/${encodeURIComponent(slug)}/comments`, { body }),
    onSuccess: ({ comment }) => {
      queryClient.setQueryData(['comments', slug], (old) => {
        const list = old ? old.comments : [];
        return { comments: list.some((c) => c.id === comment.id) ? list : [comment, ...list] };
      });
      queryClient.invalidateQueries({ queryKey: ['venues'] });
    },
  });
}

export function useDeleteComment(slug) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.del(`/comments/${id}`),
    onSuccess: (data, id) => {
      queryClient.setQueryData(['comments', slug], (old) => old && { comments: old.comments.filter((c) => c.id !== id) });
      queryClient.invalidateQueries({ queryKey: ['venues'] });
    },
  });
}
