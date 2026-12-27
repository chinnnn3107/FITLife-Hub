/**
 * The ONLY place the frontend calls fetch(). Every module goes through this.
 *
 *   import { api } from '../../api/apiClient.js';
 *   const members = await api.get('/members', { query: { page: 1, q: 'an' } });
 *   const created = await api.post('/members', { body: formData });
 *
 * Follows FITLife API Contract Specification v1.1, Section 2:
 * - Prefixes API_BASE_URL (/api/v1), adds JSON headers, `Accept-Language` and
 *   `Authorization: Bearer <JWT>`.
 * - A success body is { data, meta? }: returns `data`. Pass { raw: true } to get
 *   the whole body (e.g. `meta` = { page, pageSize, totalItems, totalPages }).
 * - An error body is { error: { code, message, details[{ field, code, message }], requestId } }.
 *   Every failure (HTTP error, network down, timeout) becomes one ApiError, so
 *   callers need only one try/catch. Show it with showError() from js/utils/errorDisplay.js.
 * - On 401 (UNAUTHENTICATED / TOKEN_EXPIRED) the session is cleared and the user
 *   is sent to the login page.
 * - { idempotencyKey: true } sends a new `Idempotency-Key` (required on POST /invoices
 *   and POST /subscriptions/{id}/spa-visits). Reuse the same string to retry safely.
 */
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from '../config.js';
import { getToken, getSession, clearSession } from '../core/session.js';
import { goTo } from '../core/paths.js';
import { getLang } from '../i18n/index.js';

export class ApiError extends Error {
  /**
   * @param {object} p
   * @param {number} p.status   HTTP status, 0 for network/timeout
   * @param {string} p.code     machine code, e.g. 'VALIDATION_ERROR'
   * @param {string} p.message  message safe to show the user
   * @param {Array<{field:string,code?:string,message:string}>} [p.details] field errors
   * @param {string} [p.requestId] same value as the X-Request-Id header, for support
   * @param {number} [p.retryAfter] seconds of the Retry-After header (429)
   */
  constructor({ status, code, message, details = [], requestId = null, retryAfter = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    this.retryAfter = retryAfter;
  }
}

/** Default code when the server sends none (API Contract Table 5). */
const CODE_BY_STATUS = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

// A page sends several requests at once. Only the first 401 may choose the login message: by the next one
// the session is already cleared, so it would always say "session expired".
let sentToLogin = false;

function newRequestKey() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

function buildUrl(path, query) {
  const base = API_BASE_URL.replace(/\/+$/, '');
  const url = new URL(base + (path.startsWith('/') ? path : `/${path}`), window.location.origin);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') return;
      if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, v));
      else url.searchParams.set(key, value);
    });
  }
  return url.href;
}

async function parseBody(response) {
  if (response.status === 204) return null;
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  const text = await response.text();
  return text || null;
}

function toApiError(response, body) {
  const { status } = response;
  const err = body && typeof body === 'object' && body.error ? body.error : {};
  return new ApiError({
    status,
    code: err.code || CODE_BY_STATUS[status] || (status >= 500 ? 'INTERNAL_ERROR' : 'HTTP_ERROR'),
    message: err.message || '',
    details: Array.isArray(err.details) ? err.details : [],
    requestId: err.requestId || response.headers.get('X-Request-Id') || null,
    retryAfter: Number(response.headers.get('Retry-After')) || null,
  });
}

/**
 * @param {string} method
 * @param {string} path     e.g. '/members/42'
 * @param {object} [opts]
 * @param {object} [opts.query]   query-string params
 * @param {object|FormData} [opts.body]
 * @param {object} [opts.headers]
 * @param {boolean} [opts.auth=true]        send the JWT
 * @param {boolean} [opts.raw=false]        return full envelope instead of data
 * @param {boolean} [opts.redirectOn401=true]
 * @param {boolean|string} [opts.idempotencyKey]  true = new key, string = reuse that key
 * @param {AbortSignal} [opts.signal]
 * @param {number} [opts.timeout]
 */
export async function request(method, path, opts = {}) {
  const {
    query,
    body,
    headers = {},
    auth = true,
    raw = false,
    redirectOn401 = true,
    idempotencyKey,
    signal,
    timeout = REQUEST_TIMEOUT_MS,
  } = opts;

  // Accept-Language lets the backend localise its error messages (vi | en).
  const finalHeaders = { Accept: 'application/json', 'Accept-Language': getLang(), ...headers };
  if (idempotencyKey) finalHeaders['Idempotency-Key'] = idempotencyKey === true ? newRequestKey() : idempotencyKey;
  let payload;
  if (body instanceof FormData) {
    payload = body; // browser sets multipart boundary
  } else if (body !== undefined) {
    finalHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const token = auth ? getToken() : null;
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  // DEV ONLY: a mock session tells a backend started with DEV_AUTH=true who is calling,
  // until the real login (S3-15) exists. See src/server/src/middleware/devAuth.js.
  const session = auth ? getSession() : null;
  if (session?.mock) {
    const { accountId, role, personId, branchId } = session.user;
    finalHeaders['X-Dev-User'] = JSON.stringify({ accountId, role, personId, branchId });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeout);
  if (signal) signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });

  let response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers: finalHeaders,
      body: payload,
      signal: controller.signal,
    });
  } catch (cause) {
    const timedOut = controller.signal.reason === 'timeout';
    if (!timedOut && signal?.aborted) throw cause; // caller cancelled: let it bubble as AbortError
    throw new ApiError({
      status: 0,
      code: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
      message: '',
    });
  } finally {
    clearTimeout(timer);
  }

  const data = await parseBody(response);

  if (!response.ok) {
    const error = toApiError(response, data);
    if (error.status === 401 && redirectOn401 && !sentToLogin) {
      sentToLogin = true;
      // A dev preview (mock) session was never logged in: ask to log in instead of "session expired".
      const neverLoggedIn = Boolean(getSession()?.mock);
      clearSession();
      const page = (window.location.pathname.split('/pages/')[1] || '').replace(/\.html$/, '');
      goTo(neverLoggedIn ? `index.html?reason=login-required&page=${encodeURIComponent(page)}` : 'index.html?reason=session-expired');
    }
    throw error;
  }

  if (raw) return data;
  // Unwrap the { data, meta } envelope; tolerate plain JSON too.
  return data && typeof data === 'object' && 'data' in data ? data.data : data;
}

export const api = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, opts) => request('POST', path, opts),
  put: (path, opts) => request('PUT', path, opts),
  patch: (path, opts) => request('PATCH', path, opts),
  delete: (path, opts) => request('DELETE', path, opts),
};
