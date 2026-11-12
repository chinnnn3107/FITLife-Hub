/**
 * AI assistant chat widget - stub (SAD v0.3 4.7 and Figure 5: a PortalPage has
 * 0..1 ChatWidget { history, send(text) }, and the widget calls the API through
 * ApiClient). Member portal only: mountShell() mounts it when portal === 'member'.
 *
 * Backend: POST /api/v1/ai/chat. The full UI is EP-06's job; this gives the
 * structure to build on: a floating button bottom-right that opens a simple panel.
 *
 *   const chat = mountChatWidget();
 *   await chat.send('Giờ mở cửa chi nhánh Quận 5?');
 *   chat.history  // [{ role: 'user', text }, { role: 'assistant', text }]
 */
import { api } from '../api/apiClient.js';
import { icon } from './icons.js';
import { el, replaceChildren } from '../utils/dom.js';
import { setLoading } from '../utils/form.js';
import { showError } from '../utils/errorDisplay.js';
import { t, getLang } from '../i18n/index.js';

/**
 * @param {object} [opts]
 * @param {boolean} [opts.mock=false]  developer preview: answer locally, no API call
 */
export function mountChatWidget({ mock = false } = {}) {
  /** Messages of this page only (in memory, gone on reload). */
  const history = [];
  let conversationId = null;

  const list = el('ol', { class: 'chat-widget__messages', 'aria-live': 'polite' });
  const input = el('input', {
    class: 'field__input',
    id: 'chat-widget-input',
    name: 'message',
    type: 'text',
    maxlength: '500',
    autocomplete: 'off',
    placeholder: t('chat.placeholder'),
  });
  const sendBtn = el('button', { class: 'btn btn--primary btn--icon', type: 'submit', 'aria-label': t('chat.send') }, icon('chevronRight'));
  const form = el(
    'form',
    { class: 'chat-widget__form', novalidate: true },
    el('label', { class: 'u-sr-only', for: 'chat-widget-input' }, t('chat.inputLabel')),
    input,
    sendBtn,
  );

  function renderHistory() {
    if (!history.length) {
      replaceChildren(list, el('li', { class: 'chat-widget__hint' }, t('chat.intro')));
      return;
    }
    replaceChildren(list, history.map((m) => el('li', { class: `chat-widget__msg chat-widget__msg--${m.role}` }, m.text)));
    list.scrollTop = list.scrollHeight;
  }

  /** Send one question; returns the API data, or null on error (already shown by showError). */
  async function send(text) {
    const message = String(text || '').trim();
    if (!message) return null;
    history.push({ role: 'user', text: message });
    renderHistory();
    try {
      const data = mock
        ? { answer: t('chat.mockAnswer') }
        : await api.post('/ai/chat', { body: { message, conversationId: conversationId ?? undefined, language: getLang() } });
      if (data?.conversationId) conversationId = data.conversationId;
      history.push({ role: 'assistant', text: data?.answer || '' });
      renderHistory();
      return data;
    } catch (err) {
      showError(err);
      return null;
    }
  }

  const panel = el(
    'section',
    { class: 'chat-widget__panel', id: 'chat-widget-panel', role: 'dialog', 'aria-label': t('chat.title'), hidden: true },
    el(
      'header',
      { class: 'chat-widget__header' },
      el('strong', {}, t('chat.title')),
      el('button', { class: 'btn btn--ghost btn--icon', type: 'button', 'aria-label': t('common.close'), onClick: () => setOpen(false) }, icon('close')),
    ),
    list,
    form,
  );
  const toggle = el(
    'button',
    {
      class: 'btn btn--primary btn--icon chat-widget__toggle',
      type: 'button',
      'aria-label': t('chat.open'),
      'aria-controls': 'chat-widget-panel',
      'aria-expanded': 'false',
      onClick: () => setOpen(panel.hidden),
    },
    icon('message'),
  );
  const root = el('div', { class: 'chat-widget' }, panel, toggle);

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = input.value;
    if (!text.trim()) return;
    input.value = '';
    setLoading(sendBtn, true);
    await send(text);
    setLoading(sendBtn, false);
    input.focus();
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });

  renderHistory();
  document.body.append(root);
  return { history, send, open: () => setOpen(true), close: () => setOpen(false), element: root };
}
