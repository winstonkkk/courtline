/*
 * client/src/hooks/admin.js - data hooks for the admin console.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';

export const useAdminStats = () => useQuery({ queryKey: ['admin', 'stats'], queryFn: () => api.get('/admin/stats') });

export const useAdminEvents = (params) => useQuery({
  queryKey: ['admin', 'events', params],
  queryFn: () => api.get(`/admin/events?${new URLSearchParams(params)}`),
  placeholderData: (prev) => prev,
});

export const useAdminEvent = (id) => useQuery({
  queryKey: ['admin', 'event', id],
  queryFn: () => api.get(`/admin/events/${id}`).then((d) => d.event),
  enabled: Boolean(id),
});

export const useAdminVenues = () => useQuery({ queryKey: ['admin', 'venues'], queryFn: () => api.get('/admin/venues').then((d) => d.venues) });

export const useAdminUsers = () => useQuery({ queryKey: ['admin', 'users'], queryFn: () => api.get('/admin/users').then((d) => d.users) });

/** Generic create/update/delete with cache refresh afterwards. */
export function useAdminMutation(kind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ action, id, body }) => {
      const base = `/admin/${kind}`;
      if (action === 'create') return api.post(base, body);
      if (action === 'update') return api.put(`${base}/${id}`, body);
      return api.del(`${base}/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin'] });
      if (kind !== 'users') {
        queryClient.invalidateQueries({ queryKey: ['venues'] });
        queryClient.invalidateQueries({ queryKey: ['venue'] });
        queryClient.invalidateQueries({ queryKey: ['events'] });
        queryClient.invalidateQueries({ queryKey: ['meta'] });
      }
    },
  });
}
