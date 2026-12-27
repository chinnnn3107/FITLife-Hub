/**
 * Shared by the floating chat widget (chatWidget.js) and the member assistant page (pages/member/assistant.js):
 * the AI assistant API (UC 2.38, 2.39) and how one answer is shown.
 *   POST   /ai/chat { message, language, conversationId? } -> { conversationId, answer, mode, sources, isRefused, suggestedScreen }
 *   DELETE /ai/conversations/{id}
 */
import { api, ApiError } from '../api/apiClient.js';
import { appUrl } from '../core/paths.js';
import { el } from '../utils/dom.js';
import { getErrorMessage } from '../utils/errorDisplay.js';
import { t, hasKey, getLang } from '../i18n/index.js';

/** suggestedScreen of the API -> the member page it opens. */
const SCREENS = { OPEN_BOOKINGS: 'pages/member/bookings.html' };

/** Ask one question in the current UI language. A conversation that expired on the server (404) is restarted once. */
export async function askAssistant(message, conversationId) {
  const post = (id) => api.post('/ai/chat', { body: { message, conversationId: id ?? undefined, language: getLang() } });
  try {
    return await post(conversationId);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404 && conversationId != null) return post(null);
    throw err;
  }
}

export const deleteConversation = (conversationId) => api.delete(`/ai/conversations/${conversationId}`);

/** 'view:PACKAGE' -> 'Gói tập', 'faq:3' -> 'Câu hỏi thường gặp'; an unknown source is shown as it is. */
export function sourceLabels(sources = []) {
  const labels = sources.map((source) => {
    const key = source.startsWith('faq:') ? 'faq' : source.replace(/^view:/, '');
    return hasKey(`chat.sources.${key}`) ? t(`chat.sources.${key}`) : source;
  });
  return [...new Set(labels)];
}

/** The text shown in the chat when a question fails; the chat never stays blank. */
export function chatErrorText(err) {
  if (!(err instanceof ApiError)) return t('chat.errors.network');
  if (err.status === 0) return t('chat.errors.network');
  if (err.status === 422) return t('chat.errors.invalid');
  if (err.status === 429) return err.retryAfter ? t('chat.errors.rateLimitedIn', { seconds: err.retryAfter }) : t('chat.errors.rateLimited');
  if (err.status === 503) return err.message || t('chat.errors.unavailable');
  return getErrorMessage(err);
}

/**
 * The lines under one assistant answer: mode (AI or fallback) and status, sources, and the suggested screen link.
 * @param {object} m   a history entry { mode, sources, isRefused, suggestedScreen }
 * @param {string} cls class of each line
 */
export function chatMeta(m, cls) {
  if (!m.mode) return [];
  const mode = hasKey(`chat.modes.${m.mode}`) ? t(`chat.modes.${m.mode}`) : m.mode;
  const status = t(m.isRefused ? 'chat.refused' : 'chat.answered');
  const labels = sourceLabels(m.sources);
  const screen = SCREENS[m.suggestedScreen];
  return [
    el('small', { class: `${cls}${m.isRefused ? ` ${cls}--refused` : ''}` }, t('chat.mode', { mode }), ' · ', status),
    labels.length ? el('small', { class: cls }, `✓ ${t('chat.source', { source: labels.join(', ') })}`) : null,
    screen
      ? el('a', { class: `${cls} chat-link`, href: appUrl(screen) }, t(`chat.screens.${m.suggestedScreen}`))
      : m.suggestedScreen
        ? el('small', { class: cls }, t('chat.action'))
        : null,
  ];
}
