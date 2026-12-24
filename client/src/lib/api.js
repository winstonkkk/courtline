/*
 * client/src/lib/api.js
 * Thin wrapper around fetch() for our JSON API. It sends the session cookie,
 * adds the X-Requested-With header the server requires for writes (CSRF
 * defence), and turns error responses into ApiError objects.
 */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details || [];
  }

  /** { fieldName: message } for showing errors next to form fields. */
  fieldErrors() {
    const out = {};
    for (const d of this.details) if (d.field && !out[d.field]) out[d.field] = d.message;
    return out;
  }
}

let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json', 'X-Requested-With': 'Courtline' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'network', 'Cannot reach the server. Check that it is still running.');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data && data.error) || {};
    const error = new ApiError(res.status, e.code || 'error', e.message || res.statusText, e.details);
    if (res.status === 401 && onUnauthorized && !path.startsWith('/auth/')) onUnauthorized(error);
    throw error;
  }
  return data;
}

api.get = (path, opts) => api(path, opts);
api.post = (path, body) => api(path, { method: 'POST', body: body ?? {} });
api.put = (path, body) => api(path, { method: 'PUT', body: body ?? {} });
api.patch = (path, body) => api(path, { method: 'PATCH', body: body ?? {} });
api.del = (path) => api(path, { method: 'DELETE' });
