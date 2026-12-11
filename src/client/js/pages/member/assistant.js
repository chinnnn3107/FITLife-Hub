/**
 * "Hỏi đáp AI" of the member (UC 2.38, 2.39) - full-page version of the assistant of the UI/UX Prototype.
 * Same API and answer lines as the floating widget, from js/components/chatMessage.js:
 *   POST   /ai/chat { message, conversationId?, language } -> { conversationId, answer, mode, sources, isRefused, suggestedScreen }
 *   DELETE /ai/conversations/{id}
 * The member card reads GET /members/me/purchased-packages?packageType=PT.
 * The floating widget is not mounted on this page (mountShell chatWidget: false).
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { el, replaceChildren, initials } from '../../utils/dom.js';
import { formatDate } from '../../utils/format.js';
import { formatMemberCode } from '../../utils/memberCode.js';
import { setLoading } from '../../utils/form.js';
import { showError } from '../../utils/errorDisplay.js';
import { askAssistant, deleteConversation, chatErrorText, chatMeta } from '../../components/chatMessage.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'assistant', chatWidget: false });
const $ = (id) => document.getElementById(id);
const tx = (key, values) => t(`member.assistant.${key}`, values);

const SUGGESTIONS = ['remaining', 'pt', 'points', 'branches', 'packages', 'tiers'];
const history = [];
let conversationId = null;
let busy = false;

function line(m) {
  const isUser = m.role === 'user';
  const isError = m.role === 'error';
  return el(
    'div',
    { class: `chat-line${isUser ? ' chat-line--user' : ''}${isError ? ' chat-line--error' : ''}`, role: isError ? 'alert' : null },
    el('span', { class: 'chat-line__avatar', 'aria-hidden': 'true' }, isUser ? initials(ctx.user.fullName) : '✧'),
    el(
      'div',
      {},
      isUser ? null : el('div', { class: 'chat-line__author' }, t('chat.title')),
      el('div', { class: 'message' }, m.text),
      chatMeta(m, 'chat-source'),
    ),
  );
}

function render() {
  const greeting = { role: 'assistant', text: tx('greeting', { name: ctx.user.fullName.split(' ').pop() }) };
  replaceChildren($('chat'), [greeting, ...history].map(line));
  $('chat').scrollTop = $('chat').scrollHeight;
}

function setBusy(value) {
  busy = value;
  $('question').disabled = value;
  $('clear').disabled = value;
  $('prompts').querySelectorAll('button').forEach((b) => { b.disabled = value; });
  setLoading($('send'), value);
  $('status').hidden = !value;
  $('chat').setAttribute('aria-busy', String(value));
}

async function send(text) {
  const message = String(text || '').trim();
  if (!message || busy || message.length > 500) return;
  setBusy(true);
  history.push({ role: 'user', text: message });
  render();
  try {
    const data = ctx.session.mock
      ? { answer: t('chat.mockAnswer'), mode: 'FALLBACK', sources: [], isRefused: false }
      : await askAssistant(message, conversationId);
    if (data?.conversationId) conversationId = data.conversationId;
    history.push({ ...data, role: 'assistant', text: data?.answer || t('chat.errors.empty') });
    render();
  } catch (err) {
    if (err?.name === 'AbortError') return;
    if (err.status === 404) conversationId = null;
    history.push({ role: 'error', text: chatErrorText(err) });
    render();
    if (!$('question').value) $('question').value = message;
  } finally {
    setBusy(false);
    $('question').focus();
  }
}

async function clearConversation() {
  if (busy) return;
  setBusy(true);
  try {
    if (!ctx.session.mock && conversationId !== null) await deleteConversation(conversationId);
    conversationId = null;
    history.length = 0;
    render();
  } catch (err) {
    if (err.status === 404) {
      conversationId = null;
      history.length = 0;
      render();
    } else showError(err);
  } finally {
    setBusy(false);
  }
}

async function renderMember() {
  const { user } = ctx;
  $('member-code').textContent = formatMemberCode(user.personId);
  $('me-avatar').textContent = initials(user.fullName);
  $('me-name').textContent = user.fullName;
  $('me-sub').textContent = t('roles.MEMBER');
  const fact = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
  try {
    const packages = ctx.session.mock
      ? [{ package: { packageName: 'PT Foundation · 12 buổi' }, totalSessions: 12, remainingSessions: 6, endDate: '2026-12-30', state: 'VALID' }]
      : await api.get('/members/me/purchased-packages', { query: { packageType: 'PT', pageSize: 100 } });
    const pt = (packages || []).find((p) => p.state === 'VALID');
    replaceChildren(
      $('me-facts'),
      pt
        ? [
          fact(tx('ptPackage'), pt.package?.packageName ?? pt.package?.name ?? '—'),
          fact(tx('sessionsLeft'), tx('sessionsOf', { left: pt.remainingSessions ?? 0, total: pt.totalSessions ?? 0 })),
          fact(tx('validUntil'), formatDate(pt.endDate)),
        ]
        : fact(tx('ptPackage'), tx('noPt')),
    );
  } catch (err) {
    showError(err);
  }
}

if (ctx) {
  replaceChildren(
    $('prompts'),
    SUGGESTIONS.map((key) => {
      const question = t(`chat.suggestions.${key}`);
      return el('button', { class: 'prompt', type: 'button', onClick: () => send(question) }, `${question} ↗`);
    }),
  );
  $('ask').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = $('question').value;
    $('question').value = '';
    send(text);
  });
  $('clear').addEventListener('click', clearConversation);
  render();
  renderMember();
}
