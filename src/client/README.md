# FITLife Frontend (`src/client`)

Vanilla **HTML + CSS + JavaScript (ES modules)**. No framework, no build step, no npm install.
Visual direction follows the approved UI prototype (FITLife PA1 Wireframes): grey-white ground, white cards, one teal accent, lime for positive status, *Plus Jakarta Sans* + *IBM Plex Mono*.

> Started in SCRUM-69 / S3-07 (frontend shell and shared UI components); every module adds its own screens. Status: Sprint 4, Build 2.

---

## 1. Run it locally

ES modules do **not** work from `file://`, so serve the folder over HTTP.

**Recommended: through the API.** Outside production the Express API serves this folder, so start the backend ([backend README](../server/README.md)) and open http://localhost:3000. Then run `localStorage.setItem('fitlife.apiBaseUrl', '/api/v1')` once in the browser console so the public pages also use the real API (see below).

**Frontend only** (UI work with mock data). Pick one:

| Tool | Command |
|---|---|
| VS Code **Live Server** extension | Right-click `src/client/index.html` → *Open with Live Server* |
| Python | `cd src/client` → `python -m http.server 5500` → open http://localhost:5500 |
| Node | `npx serve src/client` |

On `localhost` the login page shows a **Developer preview** panel: click a role to open its portal with a mock user (no backend needed). The component gallery is at `pages/dev/components.html`.

### Integrated Assistant demo (SCRUM-70 / S3-08)

From the repository root, run `python src/server/assistant/server.py` and open [http://127.0.0.1:8080](http://127.0.0.1:8080). This serves the shared frontend and the synthetic Assistant API on the same origin. Use the regular login form with `an@fitlife.demo` or `binh@fitlife.demo`, password `demo123`; Developer preview uses local sample answers instead of the Assistant API.

The existing Member shell mounts the widget without a shell change. The widget now supports source/refusal labels, loading, safe answer rendering, conversation continuation and deletion. Its API calls still go through ApiClient; labels use the shared VI/EN dictionaries. This demo uses opaque server-session tokens, while the production contract targets JWTs.

If a previous backend URL override is set on this origin, remove it with `localStorage.removeItem('fitlife.apiBaseUrl')` and reload. The Python demo does not support a separately hosted frontend through CORS, nor every endpoint referenced by the other portal pages.

See the [Assistant guide](../server/assistant/README.md) for supported endpoints and fixture behavior, and [test instructions](../server/assistant/TESTING.md) for automated coverage and the browser checks still outstanding.

> `pages/dev/components.html` is a **developer-only** page (not part of the product, not linked from any portal), so it stays in English and does not use i18n.

When the backend is running on another port, point the frontend at it (no code change):

```js
// in the browser console
localStorage.setItem('fitlife.apiBaseUrl', 'http://localhost:3000/api/v1');
```

---

## 2. Folder structure

Follows Master Plan §13.2.

```text
src/client/
├── index.html                  # Login (UC 2.2) + dev preview panel
├── assets/                     # images, logos (icons are inline SVG in js/components/icons.js)
├── css/
│   ├── main.css                # ← the ONLY stylesheet a page links (imports everything below)
│   ├── tokens.css              # colours, type, spacing, radii, shadows (CSS variables)
│   ├── base.css                # reset, element defaults, .u-* utilities
│   ├── layout.css              # app shell (sidebar / top bar / bottom nav) + .page layout
│   ├── components/             # button, form, table, modal, card, feedback (badge/alert/toast)
│   └── pages/                  # page-only styles: <portal>-<page>.css
├── js/
│   ├── config.js               # API_BASE_URL, ROLES, PORTALS, DEV_MODE
│   ├── i18n/                   # index.js (t, applyTranslations, setLang) + vi.js / en.js dictionaries
│   ├── api/apiClient.js        # the only place that calls fetch()
│   ├── core/                   # session.js (JWT + user), paths.js (URLs), devSession.js (mock users)
│   ├── layout/                 # shell.js (mountShell), navConfig.js (menus per portal/role)
│   ├── components/             # toast, modal, table, badge, icons, chatWidget (Member AI assistant)
│   ├── utils/                  # dom (el), format (VND, dates), form, errorDisplay (showError)
│   ├── vendor/                 # jsQR (camera QR scan) and qrcode (member QR code), with licences
│   └── pages/<portal>/<page>.js  # plus pages/retail/ (checkout, invoices, inventory, products, packages, reports)
└── pages/
    ├── public/                 # Public pages, NO login (visitors): packages, branches, products – UC 2.6
    ├── member/                 # Member portal       (role MEMBER)
    ├── staff/                  # Staff portal        (RECEPTIONIST, PT, INSTRUCTOR)
    ├── management/             # Management portal   (BRANCH_MANAGER, ADMIN)
    ├── account/                # Account settings, every role (password change)
    ├── dev/components.html     # component gallery (living documentation)
    └── _template/              # copy this to start a new screen
```

---

## 3. Conventions

**Files & names**
- Files and folders: `kebab-case` (`book-pt.html`, `book-pt.js`). Page script mirrors the page path: `pages/member/book-pt.html` → `js/pages/member/book-pt.js`.
- JS: `camelCase` functions/variables, `PascalCase` classes, `UPPER_SNAKE` constants. ES modules only (`import`/`export`), no globals on `window`.
- CSS: **BEM** – `.block`, `.block__element`, `.block--modifier`. State classes start with `is-` (`.is-invalid`, `.is-loading`). Utilities start with `u-`.

**Rules**
1. No hex / `rgba()` colours or px font sizes outside `css/tokens.css` – use tokens (`var(--color-primary)`, `var(--space-4)`). Need a new value? Add a token. (Only exception: colours inside an SVG `data:` URI, e.g. the select arrow in `form.css`, since CSS variables don't work there.)
2. No `fetch()` outside `js/api/apiClient.js`.
3. No `innerHTML` with API data – build DOM with `el()` (`js/utils/dom.js`). It escapes text, so names like `<script>` render as text (XSS-safe).
4. Every user-facing error goes through `showError(err, { form })`.
5. Touch targets ≥ 44px (already built into `.btn`, `.field__input`, nav links). Every input has a `<label>`; icon-only buttons have `aria-label`.
6. Format at render time: `formatCurrency`, `formatDate`, `formatDateTime` (VN formats: `1.250.000 ₫`, `08/11/2026`).
7. **No hard-coded UI text** in HTML or JS – every visible string (and `aria-label`, `placeholder`, `<title>`) comes from `js/i18n/vi.js` + `en.js`. See §7.
8. Headings and big numbers use `line-height: var(--leading-tight)` (1.2) or more, never lower: stacked Vietnamese diacritics (ễ, ổ, Ữ) touch the line above otherwise.

**Branches & commits** (same as the rest of the repo): `feat/SCRUM-<id>-short-name`, Conventional Commits (`feat(client): …`, `fix(client): …`).

---

## 4. Add a new screen (module owners)

1. Copy `pages/_template/page-template.html` → `pages/<portal>/<page>.html`.
2. Copy `js/pages/_template/page-template.js` → `js/pages/<portal>/<page>.js`, fix the `<script src>` in the HTML.
3. In the JS, set `mountShell({ portal: '<portal>', active: '<nav-id>' })`.
4. Add / check the menu item in `js/layout/navConfig.js` (`roles` limits who sees it).
5. Need page-only styles? Create `css/pages/<portal>-<page>.css` and link it after `main.css`.
6. Add your texts to **both** `js/i18n/vi.js` and `js/i18n/en.js` (§7), then check the screen in both languages at 390px and desktop.

`mountShell()` wraps your `<main id="main">` with the right header/sidebar/bottom-nav and guards access:
no session → login; wrong role → that role's own portal; on localhost with no session → mock user of that portal.

**Public portal** (`pages/public/`, `mountShell({ portal: 'public' })`): pages for visitors (branches, packages, products – UC 2.6, SAD 4.7). The shell skips the session/role check, shows the Member-style top menu and a **Log in** button (or **Go to portal** when already logged in). Call public endpoints with `api.get('/packages', { auth: false })`. On localhost these pages use mock data (`PUBLIC_MOCK_DATA` in `config.js`) until you set `fitlife.apiBaseUrl`. Copy `pages/public/packages.html` + `js/pages/public/packages.js` as the template.

---

## 5. Components cheat-sheet

Full live examples: **`pages/dev/components.html`**. Markup for each block is also in the comment at the top of its CSS file.

| Need | Use |
|---|---|
| Button | `<button class="btn btn--primary">` · variants `--dark --outline --ghost --danger` · sizes `--sm --lg` · `--block --icon` · `setLoading(btn, true)` |
| Form field | `.field` > `.field__label` + `.field__input / __select / __textarea` + `.field__hint` + `.field__error` |
| Search bar | `.search` > `.search__icon` + `.search__input` + button |
| Table | `<div class="table-wrap"><table class="table">` + `renderTable(table, columns, rows)` / `renderTableLoading(table, columns)` |
| Modal | native `<dialog class="modal">` + `openModal(id)`; quick yes/no → `await confirmDialog({ title, message, danger })` |
| Toast | `toast.success(msg)` · `toast.error(msg, { title })` · `.warning` · `.info` |
| Badge | `statusBadge('ACTIVE')` (map in `js/components/badge.js`) or `badge(text, 'success')` |
| Alert | `.alert.alert--danger|warning|info|success` > `.alert__title` + `.alert__text` |
| Card / KPI | `.card` > `.card__header` > `.card__title` · `.stat` (`.stat--highlight` for the teal one) · `.empty-state` |
| Layout | `.page` > `.page__header` (`.page__heading`, `.page__title`, `.page__actions`) · `.page__split` (main + aside) · `.u-grid` · `.u-stack` · `.u-row` |
| Icon | `icon('calendar')` – names in `js/components/icons.js` |
| Chat widget | `mountChatWidget()` (`js/components/chatWidget.js`) – mounted by `mountShell()` on the **Member portal only**; `history`, `send(text)`, `clear()`, `open()` and `close()`; uses `POST /ai/chat` and `DELETE /ai/conversations/{id}`, with source/refusal and loading states |

---

## 6. API integration conventions (API Contract Specification v1.2)

The source of truth is `docs/analysis and design/FITLife_API_Contract_Specification_v1.2.docx` (Sections 2–4). This section is the short version for screen authors; `js/api/apiClient.js` already implements it.

**Base URL**: `/api/v1` (`API_BASE_URL` in `js/config.js`; development backend `http://localhost:3000/api/v1`, set it with `localStorage.setItem('fitlife.apiBaseUrl', …)`).
**Paths**: plural kebab-case nouns (`/pt-appointments`), `me` for the logged-in person (`/members/me`), state changes as `POST /resource/{id}/action` (`/pt-appointments/{id}/cancel`). Fields are camelCase, enumerations UPPER_SNAKE_CASE (`BOOKED`, `ON_SALE`).

**Auth**: log in with `POST /auth/login { email, password }` → `{ accessToken, tokenType, expiresIn, user: { accountId, role, personId, fullName, branchId } }`. `login.js` then calls `GET /auth/me` for `branchName` and stores `{ token, user }` in `sessionStorage` (the session ends when the tab closes, no "remember me", SAD 4.7). Every other call sends `Authorization: Bearer <JWT>`; public calls (`/branches`, `/packages`, `/products`, …) pass `{ auth: false }`. The token lives 8 hours, there is no refresh token. Logout calls `POST /auth/logout` (204) and clears the session.

**Roles** (`ROLES` in `config.js`, same strings as the JWT `role` claim): `MEMBER, RECEPTIONIST, PT, INSTRUCTOR, BRANCH_MANAGER, ADMIN`. Hiding a menu item is only a convenience: the API checks role and branch again (permission matrix: API Contract Table 11).

**Headers** sent by `apiClient`: `Accept-Language: vi|en` (the user's language), `Authorization`, `Content-Type`. Pass `{ idempotencyKey: true }` on `POST /invoices` and `POST /purchased-packages/{id}/spa-visits` (sends a new `Idempotency-Key`; pass the same string again to retry safely).

**Success** – `api.get()` returns `data`. Use `{ raw: true }` to also read `meta` (paging):
```json
{ "data": [ ... ], "meta": { "page": 1, "pageSize": 20, "totalItems": 134, "totalPages": 7 } }
```
Lists take `page` (default 1) and `pageSize` (default 20, max 100), filters by field name (`status=BOOKED`, `branchId=3`, `from`/`to` = `yyyy-MM-dd`), `q` for text search, `sort=-field` for descending. Short lists (branches, packages, time slots, tiers) come without `meta`. To count rows, ask for `pageSize: 1` with `raw: true` and read `meta.totalItems`.

**Data types**: ids are integers, dates `yyyy-MM-dd` (`toIsoDate()` in `utils/format.js`), times `HH:mm`, date-times ISO 8601 with `+07:00`, money is an integer number of VND. Derived values (purchased package state, points, invoice totals, net pay) come from the server – never compute or send them.

**Error** – every failure becomes one `ApiError { status, code, message, details, requestId }`:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some fields are not valid.",
    "details": [{ "field": "phone", "code": "INVALID_FORMAT", "message": "Phone number must have 10 digits." }],
    "requestId": "7c1f3a2e-5d4b-4c0e-9a77-2f1b8d6e0a11"
  }
}
```
`details[].field` must equal the input's `name` – then `showError(err, { form })` marks that field red automatically.

| HTTP | `code` (API Contract Table 5) | Frontend behaviour |
|---|---|---|
| 400 | `BAD_REQUEST` | toast |
| 401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `SESSION_REVOKED` | `apiClient` clears the session → login page ("session expired"); `showError` stays silent. `SESSION_REVOKED`: the account was locked, the employee left, or the role or password changed |
| 401 | `INVALID_CREDENTIALS` | login page only: "wrong email or password" |
| 403 | `FORBIDDEN`, `BRANCH_SCOPE_VIOLATION`, `ACCOUNT_DISABLED` | toast "no permission" / "account locked" |
| 404 | `NOT_FOUND` | toast |
| 409 | `DUPLICATE_VALUE`, `BRANCH_SUSPENDED`, `INSUFFICIENT_STOCK`, … + workflow codes (`PT_SLOT_TAKEN`, `SESSION_FULL`, …) | toast with the server message |
| 422 | `VALIDATION_ERROR` | inline field errors + toast |
| 429 | `RATE_LIMITED` | toast "wait a moment" |
| 500 / 503 | `INTERNAL_ERROR` / `SERVICE_UNAVAILABLE` | our own text + `requestId`; the server text is **never** shown |
| – | `NETWORK_ERROR` / `TIMEOUT` (client side) | "cannot reach server" / "took too long" (timeout 15 s) |

For a 4xx the server's message (already in the user's language) is shown; add a fallback text for every new code under `errors` in `js/i18n/vi.js` + `en.js`. Handle workflow codes in your page before falling back: `if (err.code === 'PT_SLOT_TAKEN') { … } else showError(err, { form })`.

**Usage**
```js
import { api } from '../../api/apiClient.js';
import { showError } from '../../utils/errorDisplay.js';
import { setLoading, serializeForm, clearFieldErrors } from '../../utils/form.js';
import { toast } from '../../components/toast.js';
import { t } from '../../i18n/index.js';

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearFieldErrors(form);
  setLoading(submitBtn, true);
  try {
    const member = await api.post('/members', { body: serializeForm(form) });
    toast.success(t('staff.members.created', { name: member.fullName }));
  } catch (err) {
    showError(err, { form });
  } finally {
    setLoading(submitBtn, false);
  }
});
```

The home pages show the real endpoints: `member/home.js` (`/members/me/loyalty`, `/pt-appointments`, `/pt-booking-requests`, `/group-sessions`, `/branches/{id}/occupancy`), `staff/home.js` (`/check-ins`, `/pt-appointments`, `/group-sessions`, `/pt-commissions`, `/branches/{id}/daily-revenue`, `/branches/{id}/occupancy`) and `management/dashboard.js` (`/reports/revenue`, `/reports/best-sellers`, `/branches/{id}/occupancy`). Public pages call `/packages`, `/branches` and `/products` with `{ auth: false }`.

---

## 7. Languages (Vietnamese / English)

Default language is **Vietnamese**. Users switch with the globe button (user menu, or top of the login page); the choice is saved in `localStorage` (`fitlife.lang`), the page reloads, and `<html lang>` is updated. Every request also sends `Accept-Language: vi|en` so the backend can return messages in the same language.

**Add a text – 3 steps**

1. Add the key to **both** dictionaries, in the section of your screen:
   ```js
   // js/i18n/vi.js                              // js/i18n/en.js
   staff: {                                       staff: {
     checkin: {                                     checkin: {
       title: 'Check-in hội viên',                    title: 'Member check-in',
       searchPlaceholder: 'Tên, SĐT hoặc mã HV',      searchPlaceholder: 'Name, phone or member ID',
       checkedInAt: 'Đã check-in lúc {time}',         checkedInAt: 'Checked in at {time}',
     },                                             },
   },                                             },
   ```
2. Static text in HTML → `data-i18n` (text) or `data-i18n-attr` (attributes). Keep the Vietnamese text inside as a fallback:
   ```html
   <h1 class="page__title" data-i18n="staff.checkin.title">Check-in hội viên</h1>
   <input class="search__input" data-i18n-attr="placeholder:staff.checkin.searchPlaceholder">
   <title data-i18n="staff.checkin.pageTitle">Check-in · FITLife</title>
   ```
   `mountShell()` translates these automatically (pages without the shell call `applyTranslations()`).
3. Text built in JS → `t()`, with `{placeholders}` for values:
   ```js
   import { t } from '../../i18n/index.js';
   toast.success(t('staff.checkin.checkedInAt', { time: formatTime(now) }));
   const columns = [{ key: 'name', label: t('staff.checkin.cols.name') }];
   ```

**Key naming**: `<portal>.<page>.<thing>` for screen texts; shared ones live in `common`, `roles`, `status`, `errors`, `nav`.
- Menu items: `nav.<portal>.<id in camelCase>` (e.g. id `pt-absence` → `nav.staff.ptAbsence`).
- Badges: `statusBadge('EXPIRED')` reads `status.EXPIRED`; add new statuses to `status` + `STATUS_VARIANTS` in `js/components/badge.js`.
- Errors: `errors.<CODE>` / `errors.titles.<CODE>` – add your module's error codes (e.g. `SLOT_TAKEN`) there.

**Rules**
- A key missing in Vietnamese falls back to English, then to the key itself, with a `[i18n] missing …` warning in the console on localhost – check the console before opening a PR.
- Don't concatenate translated pieces (`t('a') + name + t('b')`) – word order differs between languages; use one key with `{name}`.
- Vietnamese is usually 20–40% longer. Buttons, menus, badges and table headers don't wrap (`nowrap`), so keep those labels short and test both languages at **390px** and **desktop** (Component gallery has a language switch for this).
- Data from the API (member names, branch names, package names) is not translated.

## 8. Screens and design

The target design of every screen is the interactive [UI/UX Prototype](../../docs/analysis%20and%20design/FITLife_UI_UX_Prototype.html). The [UI Design Document v1.1](../../docs/analysis%20and%20design/UI_Design/FITLife_UI_Design_v1.1.docx) records the chosen option of each screen; its screenshots are in [`UI_Design/screens/`](../../docs/analysis%20and%20design/UI_Design/screens/) and the compared options in [`UI_Design/mockups/`](../../docs/analysis%20and%20design/UI_Design/mockups/).

Before opening a PR for a screen, compare it with the prototype in both languages at **390px** and desktop width.
