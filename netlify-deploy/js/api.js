/* ==========================================================================
   MediCore HMS — API client.  Loaded after config.js and before shared.js.
   api.get('/patients', {q:'khalil'})   api.post('/patients', {...})
   api.put(path, body)   api.del(path)   api.download('/settings/export', 'backup.json')
   Failed requests throw ApiError { status, message, errors{field:[msg]} }.
   ========================================================================== */
(function () {
  'use strict';
  const TOKEN_KEY = 'mc-token', USER_KEY = 'mc-user', URL_KEY = 'mc-api-url';
  const DEFAULT_URL = (window.MC_CONFIG && window.MC_CONFIG.API_URL) || 'http://localhost:8000/api';
  let override = null;
  try { override = localStorage.getItem(URL_KEY); } catch (e) { /* private mode */ }
  // The sign-in page lets people point the app at another server; that choice is kept in the browser.
  const BASE = (override || DEFAULT_URL).replace(/\/+$/, '');

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };

  class ApiError extends Error {
    constructor(status, data) {
      super((data && data.message) || ('Request failed (' + status + ')'));
      this.name = 'ApiError';
      this.status = status;
      this.errors = (data && data.errors) || {};
    }
  }

  function goToLogin() {
    if (/login\.html$/.test(location.pathname)) return;
    const here = location.pathname.split('/').pop() + location.search;
    location.replace('login.html?next=' + encodeURIComponent(here));
  }

  async function request(method, path, opts) {
    opts = opts || {};
    let url = BASE + path;
    if (opts.params) {
      const qs = new URLSearchParams();
      Object.keys(opts.params).forEach(function (k) {
        const v = opts.params[k];
        if (v !== undefined && v !== null && v !== '') qs.append(k, v);
      });
      const s = qs.toString();
      if (s) url += (url.indexOf('?') === -1 ? '?' : '&') + s;
    }
    const headers = { Accept: 'application/json' };
    const t = ls.get(TOKEN_KEY);
    if (t) headers.Authorization = 'Bearer ' + t;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    let res;
    try {
      res = await fetch(url, { method: method, headers: headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
    } catch (e) {
      throw new ApiError(0, { message: 'Cannot reach the server. Make sure the API is running at ' + BASE });
    }

    if (res.status === 401 && path.indexOf('/auth/login') !== 0) {
      ls.del(TOKEN_KEY); ls.del(USER_KEY);
      goToLogin();
      throw new ApiError(401, { message: 'Your session has expired. Please sign in again.' });
    }
    if (opts.raw) return res;
    if (res.status === 204) return null;

    let data = null;
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok) throw new ApiError(res.status, data);
    // The backend wraps every success in { success, message, data } — callers just receive `data`.
    if (data && typeof data === 'object' && data.success === true && 'data' in data) return data.data;
    return data;
  }

  window.ApiError = ApiError;
  window.api = {
    base: BASE,
    defaultBase: DEFAULT_URL.replace(/\/+$/, ''),
    setBase: function (url) { if (url) ls.set(URL_KEY, url.replace(/\/+$/, '')); else ls.del(URL_KEY); },
    token: function () { return ls.get(TOKEN_KEY); },
    user: function () { try { return JSON.parse(ls.get(USER_KEY) || 'null'); } catch (e) { return null; } },
    setSession: function (token, user) { ls.set(TOKEN_KEY, token); ls.set(USER_KEY, JSON.stringify(user)); },
    setUser: function (user) { ls.set(USER_KEY, JSON.stringify(user)); },
    clear: function () { ls.del(TOKEN_KEY); ls.del(USER_KEY); },
    goToLogin: goToLogin,
    get: function (p, params) { return request('GET', p, { params: params }); },
    post: function (p, body) { return request('POST', p, { body: body === undefined ? {} : body }); },
    put: function (p, body) { return request('PUT', p, { body: body === undefined ? {} : body }); },
    del: function (p) { return request('DELETE', p); },
    download: async function (p, filename) {
      const res = await request('GET', p, { raw: true });
      if (!res.ok) { let d = null; try { d = await res.json(); } catch (e) { /* ignore */ } throw new ApiError(res.status, d); }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    },
  };
})();
