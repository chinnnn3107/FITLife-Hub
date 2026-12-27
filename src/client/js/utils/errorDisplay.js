/**
 * One way to show errors across the whole app.
 *
 *   try { ... } catch (err) { showError(err, { form }); }
 *
 * - VALIDATION_ERROR with details + a form -> inline field errors
 * - everything else -> a toast with a user-friendly message
 * - non-ApiError (a bug in our JS) -> generic toast + console.error
 *
 * Error codes follow API Contract v1.1 (Table 5). Texts come from the `errors`
 * section of js/i18n/<lang>.js. The server's own
 * message (sent in the user's language thanks to the Accept-Language header)
 * wins for 4xx and 503 errors because it is more specific; other 5xx always use ours.
 */
import { ApiError } from '../api/apiClient.js';
import { toast } from '../components/toast.js';
import { t, hasKey } from '../i18n/index.js';
import { showFieldErrors } from './form.js';

const errorText = (code) => (hasKey(`errors.${code}`) ? t(`errors.${code}`) : t('errors.BAD_REQUEST'));
const errorTitle = (code) => (hasKey(`errors.titles.${code}`) ? t(`errors.titles.${code}`) : t('errors.titles.default'));

/** The text to show the user for any error. */
export function getErrorMessage(err) {
  if (err instanceof ApiError) {
    // B012: every 503 of the API is a written AppError (mail server down, busy, not configured), safe to show.
    // A 503 without a JSON body (a proxy) has no message and gets our text.
    if (err.status === 503) return err.message || errorText('SERVICE_UNAVAILABLE');
    // Other 5xx messages may leak internals: always use our own text.
    if (err.status >= 500) return errorText('INTERNAL_ERROR');
    return err.message || errorText(err.code);
  }
  return t('errors.unexpected');
}

export function showError(err, { form = null, title } = {}) {
  if (err?.name === 'AbortError') return; // request cancelled on purpose
  if (!(err instanceof ApiError)) {
    console.error(err); // eslint-disable-line no-console
    toast.error(getErrorMessage(err), { title: title || t('errors.titles.default') });
    return;
  }

  if (err.status === 401) return; // UNAUTHENTICATED / TOKEN_EXPIRED: apiClient already redirects to login

  if (form && err.details.length) {
    const unmatched = showFieldErrors(form, err.details);
    if (unmatched.length === 0) {
      toast.error(getErrorMessage(err), { title: title || errorTitle('VALIDATION_ERROR') });
      return;
    }
  }

  const ref = err.requestId ? ` ${t('errors.reference', { id: err.requestId })}` : '';
  toast.error(getErrorMessage(err) + ref, { title: title || errorTitle(err.code) });
}
