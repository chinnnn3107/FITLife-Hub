/**
 * One way to show errors across the whole app.
 *
 *   try { ... } catch (err) { showError(err, { form }); }
 *
 * - VALIDATION_ERROR with details + a form -> inline field errors
 * - everything else -> a toast with a user-friendly message
 * - non-ApiError (a bug in our JS) -> generic toast + console.error
 */
import { ApiError } from '../api/apiClient.js';
import { toast } from '../components/toast.js';
import { showFieldErrors } from './form.js';

/** Fallback text per error code, used when the server sends no message. */
const MESSAGES = {
  NETWORK_ERROR: 'Cannot reach the server. Check your connection and try again.',
  TIMEOUT: 'The server took too long to respond. Please try again.',
  BAD_REQUEST: 'The request was not valid.',
  VALIDATION_ERROR: 'Some fields need your attention.',
  UNAUTHORIZED: 'Your session has expired. Please log in again.',
  FORBIDDEN: 'You do not have permission to do this.',
  NOT_FOUND: 'We could not find what you were looking for.',
  CONFLICT: 'This was changed by someone else. Refresh and try again.',
  TOO_MANY_REQUESTS: 'Too many attempts. Please wait a moment.',
  SERVER_ERROR: 'Something went wrong on our side. Please try again later.',
};

const TITLES = {
  NETWORK_ERROR: 'Offline',
  TIMEOUT: 'Timed out',
  FORBIDDEN: 'Access denied',
  SERVER_ERROR: 'Server error',
  VALIDATION_ERROR: 'Check the form',
};

/** The text to show the user for any error. */
export function getErrorMessage(err) {
  if (err instanceof ApiError) {
    // 5xx messages may leak internals: always use our own text.
    if (err.status >= 500) return MESSAGES.SERVER_ERROR;
    return err.message || MESSAGES[err.code] || MESSAGES.BAD_REQUEST;
  }
  return 'Unexpected error. Please reload the page.';
}

export function showError(err, { form = null, title } = {}) {
  if (err?.name === 'AbortError') return; // request cancelled on purpose
  if (!(err instanceof ApiError)) {
    console.error(err); // eslint-disable-line no-console
    toast.error(getErrorMessage(err), { title: title || 'Error' });
    return;
  }

  if (err.code === 'UNAUTHORIZED') return; // apiClient already redirects to login

  if (form && err.details.length) {
    const unmatched = showFieldErrors(form, err.details);
    if (unmatched.length === 0) {
      toast.error(getErrorMessage(err), { title: title || TITLES.VALIDATION_ERROR });
      return;
    }
  }

  const ref = err.requestId ? ` (ref ${err.requestId})` : '';
  toast.error(getErrorMessage(err) + ref, { title: title || TITLES[err.code] || 'Error' });
}
