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
  let busy = false;
  let suggestionButtons = [];
  const suggestionKeys = ['packages', 'remaining', 'points', 'pt', 'branches', 'products', 'tiers', 'promotions'];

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

  function renderSuggestions() {
    suggestionButtons = suggestionKeys.map((key) => {
      const question = t(`chat.suggestions.${key}`);
      const button = el('button', {
        class: 'btn btn--outline btn--sm chat-widget__suggestion',
        type: 'button',
        onClick: async () => {
          await send(question);
          if (!panel.hidden) input.focus();
        },
      }, question);
      button.disabled = busy;
      return button;
    });
    return el('li', { class: 'chat-widget__suggestions' },
      el('details', { open: !history.length },
        el('summary', {}, t('chat.suggestionsTitle')),
        el('div', { class: 'chat-widget__suggestion-list' }, suggestionButtons),
      ),
    );
  }

  function renderHistory() {
    if (!history.length) {
      replaceChildren(list, el('li', { class: 'chat-widget__hint' }, t('chat.intro')), renderSuggestions());
      return;
    }
    replaceChildren(list, history.map((m) => el('li', { class: `chat-widget__msg chat-widget__msg--${m.role}` },
      el('div', {}, m.text),
      m.mode ? el('small', {}, t('chat.mode', { mode: m.mode }), ' · ',
        t(m.isRefused ? 'chat.refused' : m.mode === 'FALLBACK' ? 'chat.fallback' : 'chat.answered')) : null,
      m.sources?.length ? el('small', {}, t('chat.source', { source: m.sources.join(', ') })) : null,
      m.suggestedScreen ? el('p', {}, t('chat.action')) : null,
    )), renderSuggestions());
    list.scrollTop = list.scrollHeight;
  }

  /** Send one question; returns the API data, or null on error (already shown by showError). */
  async function send(text) {
    const message = String(text || '').trim();
    if (!message || busy || message.length > 500) return null;
    setBusy(true);
    history.push({ role: 'user', text: message });
    renderHistory();
    try {
      const data = mock
        ? { answer: t('chat.mockAnswer'), mode: 'FALLBACK', sources: [], isRefused: false }
        : await api.post('/ai/chat', { body: { message, conversationId: conversationId ?? undefined, language: getLang() } });
      if (data?.conversationId) conversationId = data.conversationId;
      history.push({ ...data, role: 'assistant', text: data?.answer || '' });
      renderHistory();
      return data;
    } catch (err) {
      showError(err);
      if (err.status === 404) conversationId = null;
      return null;
    } finally {
      setBusy(false);
    }
  }

  const status = el('p', { role: 'status', class: 'chat-widget__hint', hidden: true }, t('chat.loading'));
  const clearBtn = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', onClick: clearConversation }, t('chat.clear'));
  function setBusy(value) {
    busy = value;
    input.disabled = value;
    clearBtn.disabled = value;
    suggestionButtons.forEach((button) => { button.disabled = value; });
    setLoading(sendBtn, value);
    status.hidden = !value;
    list.setAttribute('aria-busy', String(value));
  }
  async function clearConversation() {
    if (busy) return;
    setBusy(true);
    try {
      if (!mock && conversationId !== null) await api.delete(`/ai/conversations/${conversationId}`);
      conversationId = null;
      history.length = 0;
      renderHistory();
    } catch (err) {
      if (err.status === 404) {
        conversationId = null;
        history.length = 0;
        renderHistory();
      } else showError(err);
    } finally { setBusy(false); }
  }

  const panel = el(
    'section',
    { class: 'chat-widget__panel', id: 'chat-widget-panel', role: 'dialog', 'aria-label': t('chat.title'), hidden: true },
    el(
      'header',
      { class: 'chat-widget__header' },
      el('strong', {}, t('chat.title')),
      clearBtn,
      el('button', { class: 'btn btn--ghost btn--icon', type: 'button', 'aria-label': t('common.close'), onClick: () => setOpen(false) }, icon('close')),
    ),
    list,
    status,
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
    if (!text.trim() || busy) return;
    input.value = '';
    await send(text);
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
  return { history, send, clear: clearConversation, open: () => setOpen(true), close: () => setOpen(false), element: root };
}
