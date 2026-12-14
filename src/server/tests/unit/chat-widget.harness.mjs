// Run alone: node --experimental-vm-modules tests/unit/chat-widget.harness.mjs (npm test runs it through chat-widget.test.js)
// Minimal DOM harness: tests actual ES modules and ApiClient, not browser layout.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

class DomNode {
  constructor(tag = '', text = '') {
    this.tag = tag; this.text = text; this.children = []; this.attrs = {}; this.events = {};
    this.style = {}; this.dataset = {}; this.hidden = false; this.disabled = false; this.value = '';
    this.classList = { toggle() {}, add() {}, remove() {} };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(key, value) { this.attrs[key] = String(value); if (key === 'hidden') this.hidden = true; }
  removeAttribute(key) { delete this.attrs[key]; }
  querySelector(tag) { return this.children.find(child => child.tag === tag) ?? null; }
  getAttribute(key) { return this.attrs[key]; }
  toggleAttribute(key, value) { if (value) this.attrs[key] = ''; else delete this.attrs[key]; }
  addEventListener(key, callback) { this.events[key] = callback; }
  focus() { document.activeElement = this; }
  contains(node) { return this === node || this.children.some(c => c.contains?.(node)); }
  set textContent(value) { this.text = String(value); this.children = []; }
  get textContent() { return this.text + this.children.map(c => c.textContent ?? '').join(''); }
}
const document = {
  body: new DomNode('body'), documentElement: {}, activeElement: null,
  createElement: tag => new DomNode(tag), createElementNS: (_, tag) => new DomNode(tag),
  createTextNode: text => new DomNode('#text', text),
};
function storage() {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) };
}
let navigation = null;
const window = { location: { hostname: 'localhost', origin: 'http://localhost:8080', pathname: '/pages/member/home.html', assign: url => { navigation = url; } }, localStorage: storage(), sessionStorage: storage(), crypto: { randomUUID: () => 'test-id' } };
let fetchImpl;
const calls = [];
const context = vm.createContext({ window, document, Node: DomNode, URL, FormData, AbortController, console, setTimeout: () => 0, clearTimeout() {}, fetch: async (...args) => { calls.push(args); return fetchImpl(...args); } });
const modules = new Map();
function getModule(url) {
  if (modules.has(url)) return modules.get(url);
  const module = new vm.SourceTextModule(readFileSync(fileURLToPath(url), 'utf8'), { context, identifier: url, initializeImportMeta: meta => { meta.url = url; } });
  modules.set(url, module);
  return module;
}
const widgetUrl = new URL('../../../client/js/components/chatWidget.js', import.meta.url).href;
const root = getModule(widgetUrl);
await root.link((specifier, parent) => getModule(new URL(specifier, parent.identifier).href));
await root.evaluate();
const apiModule = modules.get(new URL('../../../client/js/api/apiClient.js', import.meta.url).href).namespace;
const sessionModule = modules.get(new URL('../../../client/js/core/session.js', import.meta.url).href).namespace;
const en = modules.get(new URL('../../../client/js/i18n/en.js', import.meta.url).href).namespace.default;
const vi = modules.get(new URL('../../../client/js/i18n/vi.js', import.meta.url).href).namespace.default;
const response = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'test-request' } });
const data = (extra = {}) => ({ conversationId: 42, answer: '<img src=x onerror=alert(1)>', mode: 'FALLBACK', sources: ['view:PACKAGE'], isRefused: false, suggestedScreen: null, ...extra });
const find = (node, predicate) => predicate(node) ? node : node.children.map(c => find(c, predicate)).find(Boolean);
const widget = root.namespace.mountChatWidget();
const input = find(widget.element, n => n.tag === 'input');
const panel = find(widget.element, n => n.attrs.role === 'dialog');
const loading = find(widget.element, n => n.attrs.role === 'status');
let passed = 0;
async function test(name, run) { await run(); passed++; console.log('PASS', name); }

await test('Login response, auth/me and shared session headers', async () => {
  fetchImpl = async () => response(200, { data: { accessToken: 'demo-token', tokenType: 'Bearer', expiresIn: 28800, user: { role: 'MEMBER', personId: 1 } } });
  const login = await apiModule.api.post('/auth/login', { body: { email: 'an@fitlife.demo', password: 'demo123' }, auth: false });
  assert.equal(login.accessToken, 'demo-token');
  sessionModule.setSession({ token: login.accessToken, user: login.user });
  fetchImpl = async () => response(200, { data: login.user });
  assert.equal((await apiModule.api.get('/auth/me')).personId, 1);
  assert.equal(calls.at(-1)[1].headers.Authorization, 'Bearer demo-token');
});
await test('Open/close, focus and safe rendering with FALLBACK label', async () => {
  widget.open(); assert.equal(panel.hidden, false); assert.equal(document.activeElement, input);
  fetchImpl = async () => response(200, { data: data() });
  await widget.send('package prices');
  assert.equal(widget.history.length, 2);
  assert.ok(widget.element.textContent.includes('<img src=x onerror=alert(1)>'));
  assert.ok(widget.element.textContent.includes(vi.chat.modes.FALLBACK));
  assert.ok(widget.element.textContent.includes(vi.chat.sources.PACKAGE));
  assert.equal(widget.history.at(-1).mode, 'FALLBACK');
  assert.equal(widget.history.at(-1).source, undefined);
  assert.ok(!find(widget.element, n => n.tag === 'img'));
  const payload = JSON.parse(calls.at(-1)[1].body);
  assert.equal(payload.language, 'vi'); assert.equal(payload.conversationId, undefined);
  widget.close(); assert.equal(panel.hidden, true);
});
await test('Conversation continuation and refused request metadata', async () => {
  fetchImpl = async () => response(200, { data: data({ isRefused: true, suggestedScreen: 'OPEN_BOOKINGS' }) });
  await widget.send('Huy lich PT giup toi');
  assert.equal(JSON.parse(calls.at(-1)[1].body).conversationId, 42);
  assert.ok(widget.element.textContent.includes(vi.chat.refused));
  const link = find(widget.element, n => n.tag === 'a');
  assert.ok(link.attrs.href.endsWith('/pages/member/bookings.html'));
  assert.equal(link.textContent, vi.chat.screens.OPEN_BOOKINGS);
});
await test('Loading disables input and prevents concurrent send/clear', async () => {
  let resolve;
  fetchImpl = () => new Promise(r => { resolve = r; });
  const pending = widget.send('my bookings');
  const count = calls.length;
  assert.equal(input.disabled, true); assert.equal(loading.hidden, false);
  await widget.send('duplicate'); await widget.clear();
  assert.equal(calls.length, count);
  resolve(response(200, { data: data() })); await pending;
  assert.equal(input.disabled, false); assert.equal(loading.hidden, true);
});
await test('Delete conversation accepts 204 and resets ID/history', async () => {
  fetchImpl = async () => response(204);
  await widget.clear();
  assert.ok(calls.at(-1)[0].endsWith('/ai/conversations/42'));
  assert.equal(calls.at(-1)[1].method, 'DELETE'); assert.equal(widget.history.length, 0);
  fetchImpl = async () => response(200, { data: data() });
  await widget.send('hello'); assert.equal(JSON.parse(calls.at(-1)[1].body).conversationId, undefined);
});
await test('Input length and empty message guards', async () => {
  const count = calls.length;
  await widget.send(' '); await widget.send('x'.repeat(501));
  assert.equal(calls.length, count); assert.equal(input.attrs.maxlength, '500');
});
await test('API failure releases loading; expired conversation can restart', async () => {
  fetchImpl = async () => response(404, { error: { code: 'NOT_FOUND', message: 'Conversation expired', details: [], requestId: 'test-request' } });
  await widget.send('hello'); assert.equal(input.disabled, false);
  assert.equal(widget.history.at(-1).role, 'error');
  fetchImpl = async () => response(200, { data: data() });
  await widget.send('hello'); assert.equal(JSON.parse(calls.at(-1)[1].body).conversationId, undefined);
});
await test('A conversation that expired on the server is restarted once without losing the question', async () => {
  const bodies = [];
  fetchImpl = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    return bodies.length === 1
      ? response(404, { error: { code: 'NOT_FOUND', message: 'Conversation expired', details: [], requestId: 'r' } })
      : response(200, { data: data({ conversationId: 77 }) });
  };
  await widget.send('my points');
  assert.equal(bodies[0].conversationId, 42);
  assert.equal(bodies[1].conversationId, undefined);
  assert.equal(widget.history.at(-1).role, 'assistant');
});
await test('422, 429, 503 and network errors are shown in the chat; the question goes back to the input', async () => {
  const cases = [
    [async () => response(422, { error: { code: 'VALIDATION_ERROR', message: 'x', details: [], requestId: 'r' } }), vi.chat.errors.invalid],
    [async () => new Response(JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'x', details: [] } }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '45' } }),
      vi.chat.errors.rateLimitedIn.replace('{seconds}', '45')],
    [async () => response(503, { error: { code: 'SERVICE_UNAVAILABLE', message: '', details: [] } }), vi.chat.errors.unavailable],
    [async () => { throw new TypeError('Failed to fetch'); }, vi.chat.errors.network],
  ];
  for (const [impl, text] of cases) {
    fetchImpl = impl;
    input.value = '';
    await widget.send('Gói 3 tháng giá bao nhiêu?');
    const last = widget.history.at(-1);
    assert.equal(last.role, 'error');
    assert.equal(last.text, text);
    assert.ok(widget.element.textContent.includes(text));
    assert.equal(input.value, 'Gói 3 tháng giá bao nhiêu?');
    assert.equal(input.disabled, false);
    assert.equal(loading.hidden, true);
  }
  input.value = '';
});
await test('Expired token clears shared session and redirects to login', async () => {
  fetchImpl = async () => response(401, { error: { code: 'TOKEN_EXPIRED', message: 'Expired', details: [], requestId: 'test-request' } });
  await widget.send('my points');
  assert.equal(sessionModule.getSession(), null);
  assert.ok(navigation.endsWith('index.html?reason=session-expired'));
});
await test('VI/EN labels exist and contain valid Vietnamese characters', async () => {
  for (const key of ['clear','loading','mode','source','refused','fallback','action']) {
    assert.equal(typeof en.chat[key], 'string'); assert.equal(typeof vi.chat[key], 'string');
    assert.ok(!vi.chat[key].includes('?'));
  }
  // Every chat text exists in both languages (no [i18n] missing warning).
  const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
  assert.deepEqual(keys(vi.chat).sort(), keys(en.chat).sort());
});
await test('Suggested question sends once, reuses conversation and returns after clearing', async () => {
  const suggestion = () => find(widget.element, n => n.className?.split(' ').includes('chat-widget__suggestion'));
  widget.open();
  let resolve;
  fetchImpl = () => new Promise(r => { resolve = r; });
  const count = calls.length;
  const selected = suggestion();
  assert.equal(selected.textContent, vi.chat.suggestions.packages);
  const pending = selected.events.click();
  assert.equal(suggestion().disabled, true);
  await suggestion().events.click();
  assert.equal(calls.length, count + 1);
  assert.equal(JSON.parse(calls.at(-1)[1].body).message, vi.chat.suggestions.packages);
  resolve(response(200, { data: data() }));
  await pending;
  assert.equal(suggestion().disabled, false);
  fetchImpl = async () => response(200, { data: data() });
  await suggestion().events.click();
  assert.equal(JSON.parse(calls.at(-1)[1].body).conversationId, 42);
  fetchImpl = async () => response(204);
  await widget.clear();
  assert.ok(find(widget.element, n => n.tag === 'details').attrs.open !== undefined);
  assert.equal(suggestion().disabled, false);
  assert.equal(vi.chat.suggestions.yoga, undefined);
  assert.equal(en.chat.suggestions.yoga, undefined);
  for (const key of Object.keys(vi.chat.suggestions)) {
    assert.ok(vi.chat.suggestions[key].length <= 500);
    assert.ok(en.chat.suggestions[key]?.length <= 500);
  }
});
await test('API v1.2 LLM mode and sources render separately', async () => {
  fetchImpl = async () => response(200, { data: data({ mode: 'LLM', sources: ['faq:3', 'view:PACKAGE'] }) });
  await widget.send('How do I register?');
  assert.equal(widget.history.at(-1).mode, 'LLM');
  assert.ok(widget.element.textContent.includes(`${vi.chat.mode.replace('{mode}', vi.chat.modes.LLM)}`));
  assert.ok(widget.element.textContent.includes(`${vi.chat.sources.faq}, ${vi.chat.sources.PACKAGE}`));
});
await test('Member home uses purchased packages and stored loyalty points', async () => {
  const ids = new Map();
  document.getElementById = id => {
    if (!ids.has(id)) ids.set(id, new DomNode('div'));
    return ids.get(id);
  };
  document.querySelector = () => null;
  const seen = [];
  fetchImpl = async url => {
    const path = new URL(url).pathname;
    seen.push(path);
    if (path.endsWith('/members/me/purchased-packages')) {
      assert.equal(new URL(url).searchParams.get('pageSize'), '100');
      return response(200, { data: [{ purchasedPackageId: 2, invoiceId: 9, pricePaid: 4000000,
        package: { packageId: 2, name: '10-Session PT', packageType: 'PT' },
        remainingSessions: 7, totalSessions: 10, state: 'VALID', startDate: '2026-10-01', endDate: '2027-01-29' }],
        meta: { totalItems: 1, totalPages: 1 } });
    }
    if (path.endsWith('/members/me/loyalty')) return response(200, { data: { tier: 'SILVER', loyaltyPoints: 93 } });
    // The other cards of the dashboard (PT agenda, group classes, occupancy, booking requests) may be empty.
    return response(200, { data: [] });
  };
  const home = getModule(new URL('../../../client/js/pages/member/home.js', import.meta.url).href);
  const shell = new vm.SyntheticModule(['mountShell'], function () {
    this.setExport('mountShell', () => ({ user: { fullName: 'Member An', personId: 1 }, session: { mock: false } }));
  }, { context });
  await home.link((specifier, parent) => specifier.endsWith('/layout/shell.js')
    ? shell : getModule(new URL(specifier, parent.identifier).href));
  await home.evaluate();
  for (let i = 0; i < 30; i += 1) await new Promise(resolve => setImmediate(resolve));
  assert.ok(seen.some(p => p.endsWith('/members/me/purchased-packages')));
  assert.ok(seen.some(p => p.endsWith('/members/me/loyalty')));
  assert.ok(ids.get('tier-sub').textContent.includes('93'));
  assert.ok(ids.get('packages').textContent.includes('10-Session PT'));
  assert.equal(ids.get('member-code').textContent, 'FL-00001');
});
console.log(`${passed} widget/ApiClient tests passed (DOM harness; no browser layout).`);
