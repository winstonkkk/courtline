/*
 * client/src/providers/live.jsx
 * Extra feature: live updates over Server-Sent Events. One EventSource per
 * signed-in tab; incoming messages patch the cached data, so comments, like
 * counts and places left change on screen without a reload, and admin edits
 * refresh every open browser.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth.jsx';
import { useToast } from './toast.jsx';
import { useI18n } from '../i18n/index.jsx';
import { patchEventEverywhere } from '../hooks/queries.js';
import { api } from '../lib/api.js';

const LiveContext = createContext({ connected: false, online: 0 });

export function LiveProvider({ children }) {
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t: translate } = useI18n();
  // Handlers are registered once per sign-in; read the current language through a ref.
  const tRef = useRef(translate);
  tRef.current = translate;
  const t = (...args) => tRef.current(...args);
  const [state, setState] = useState({ connected: false, online: 0 });
  const [attempt, setAttempt] = useState(0);
  const userId = user ? user.id : null;
  const username = user ? user.username : null;

  useEffect(() => {
    if (!userId) return undefined;
    const es = new EventSource('/api/live');
    let retryTimer = null;
    const on = (type, fn) => es.addEventListener(type, (e) => {
      try {
        fn(JSON.parse(e.data || '{}'));
      } catch {
        /* ignore malformed messages */
      }
    });

    on('hello', (d) => setState({ connected: true, online: d.online || 0 }));
    es.onerror = () => {
      setState((s) => ({ ...s, connected: false }));
      // The browser does not retry a refused stream (for example when the account
      // was deleted before the stream opened), so ask whether the session is valid.
      if (es.readyState === EventSource.CLOSED) {
        api.get('/auth/me').then((d) => {
          if (!d || !d.user) logout('sessionEnded');
          else retryTimer = setTimeout(() => setAttempt((n) => n + 1), 5000); // still signed in: open a new stream
        }).catch(() => {
          retryTimer = setTimeout(() => setAttempt((n) => n + 1), 5000);
        });
      }
    };

    on('comment:new', ({ venueSlug, venueName, comment }) => {
      queryClient.setQueryData(['comments', venueSlug], (old) => {
        if (!old || old.comments.some((c) => c.id === comment.id)) return old;
        return { comments: [{ ...comment, fresh: true }, ...old.comments] };
      });
      queryClient.invalidateQueries({ queryKey: ['venues'] });
      if (comment.author.id !== userId) {
        toast.show({
          kind: 'live',
          title: t('comments.live', { user: comment.author.username, venue: venueName }),
          text: comment.body.length > 90 ? `${comment.body.slice(0, 90)}…` : comment.body,
          action: <Link to={`/venues/${venueSlug}#comments`}>{t('comments.liveAction')}</Link>,
          duration: 6000,
        });
      }
    });

    on('comment:deleted', ({ commentId }) => {
      queryClient.getQueryCache().findAll({ queryKey: ['comments'] }).forEach((q) => {
        const d = q.state.data;
        if (d && d.comments.some((c) => c.id === commentId)) {
          queryClient.setQueryData(q.queryKey, { comments: d.comments.filter((c) => c.id !== commentId) });
        }
      });
      queryClient.invalidateQueries({ queryKey: ['venues'] });
    });

    on('event:likes', ({ eventId, likeCount }) => {
      patchEventEverywhere(queryClient, eventId, { likeCount });
      queryClient.invalidateQueries({ queryKey: ['trending'] });
    });

    on('event:places', ({ eventId, placesLeft }) => patchEventEverywhere(queryClient, eventId, { placesLeft }));

    on('data:changed', (d) => {
      queryClient.invalidateQueries();
      if (d.by !== username) {
        toast.show({
          kind: 'live',
          title: t('live.dataChanged'),
          text: t('admin.liveChange', {
            by: d.by,
            action: t(`admin.action.${d.action}`),
            entity: t(`admin.entity.${d.entity}`),
            label: d.label,
          }),
          duration: 6000,
        });
      }
    });

    on('data:refresh', () => queryClient.invalidateQueries());

    on('session-ended', () => {
      es.close();
      logout('accountRemoved');
    });

    return () => {
      clearTimeout(retryTimer);
      es.close();
    };
  }, [userId, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  return <LiveContext.Provider value={state}>{children}</LiveContext.Provider>;
}

export const useLive = () => useContext(LiveContext);
