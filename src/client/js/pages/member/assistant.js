/**
 * "Hỏi đáp AI" of the member (UC 2.38, 2.39) - full-page version of the assistant of the UI/UX Prototype.
 * Same API as the floating widget (js/components/chatWidget.js):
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
import { t, getLang } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'assistant', chatWidget: false });
const $ = (id) => document.getElementById(id);
const tx = (key, values) => t(`member.assistant.${key}`, values);

const SUGGESTIONS = ['remaining', 'pt', 'points', 'branches', 'packages', 'tiers'];
const history = [];
let conversationId = null;
let busy = false;

function line(m) {
  const isUser = m.role === 'user';
  const sourceText = m.isRefused
    ? t('chat.refused')
    : m.sources?.length
      ? `✓ ${t('chat.source', { source: m.sources.join(', ') })}`
      : m.mode === 'FALLBACK'
        ? t('chat.fallback')
        : null;
  return el(
    'div',
    { class: `chat-line${isUser ? ' chat-line--user' : ''}` },
    el('span', { class: 'chat-line__avatar', 'aria-hidden': 'true' }, isUser ? initials(ctx.user.fullName) : '✧'),
    el(
      'div',
      {},
      isUser ? null : el('div', { class: 'chat-line__author' }, t('chat.title')),
      el('div', { class: 'message' }, m.text),
      sourceText ? el('small', { class: `chat-source${m.isRefused ? ' chat-source--refused' : ''}` }, sourceText) : null,
      m.suggestedScreen ? el('small', { class: 'chat-source' }, t('chat.action')) : null,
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
      : await api.post('/ai/chat', { body: { message, conversationId: conversationId ?? undefined, language: getLang() } });
    if (data?.conversationId) conversationId = data.conversationId;
    history.push({ ...data, role: 'assistant', text: data?.answer || '' });
    render();
  } catch (err) {
    showError(err);
    if (err.status === 404) conversationId = null;
  } finally {
    setBusy(false);
    $('question').focus();
  }
}

async function clearConversation() {
  if (busy) return;
  setBusy(true);
  try {
    if (!ctx.session.mock && conversationId !== null) await api.delete(`/ai/conversations/${conversationId}`);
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
