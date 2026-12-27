// Helpers shared by the retail pages (products, packages, inventory, checkout, invoices, reports).
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { t, hasKey } from '../../i18n/index.js';
import { formatCurrency, formatDateTime } from '../../utils/format.js';
import { tierLabel } from '../../components/rewards.js';
import { showError } from '../../utils/errorDisplay.js';

// The pages import everything from this file.
export { api, el, replaceChildren, formatCurrency, showError };

// The translated text of a retail key, for example text('save').
export function text(key, values) {
  return t('retail.' + key, values);
}

// Today in Vietnam, "yyyy-MM-dd".
export function localDay() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

// Builds the page: menu, title, and a check that the user has one of the roles.
// Returns { root, portal, user, session, ... } or null when the user may not open the page.
export function start(active, roles) {
  let portal = 'staff';
  if (location.pathname.includes('/public/')) {
    portal = 'public';
  } else if (location.pathname.includes('/management/')) {
    portal = 'management';
  }

  const shell = mountShell({ portal: portal, active: active });
  const root = document.getElementById('retail');
  const title = hasKey('retail.title.' + active) ? text('title.' + active) : text(active);
  document.title = title + ' · FITLife';
  // Page head of the UI/UX Prototype: eyebrow "<area> / <branch>", title, one-line description.
  const branchName = shell && shell.user ? shell.user.branchName : null;
  const eyebrow = hasKey('retail.eyebrow.' + portal)
    ? text('eyebrow.' + portal) + ' / ' + (branchName || text('allBranches'))
    : null;
  const actions = el('div', { class: 'page__actions', id: 'retail-actions' });
  root.append(el('header', { class: 'page__header' },
    el('div', { class: 'page__heading' },
      eyebrow ? el('span', { class: 'u-label' }, eyebrow) : null,
      el('h1', { class: 'page__title' }, title),
      hasKey('retail.sub.' + active) ? el('p', {}, text('sub.' + active)) : null),
    actions));

  if (portal !== 'public') {
    const isMockSession = Boolean(shell && shell.session.mock);
    const hasRole = Boolean(shell && roles.includes(shell.user.role));
    if (!hasRole || isMockSession) {
      root.append(el('p', { role: 'alert' }, text(isMockSession ? 'realLogin' : 'accessDenied')));
      return null;
    }
  }

  return { ...shell, root: root, portal: portal };
}

// A button with a translated label.
export function button(key, onClick, primary) {
  const style = primary ? 'btn--primary' : 'btn--outline';
  return el('button', { type: 'button', class: 'btn ' + style, onClick: onClick }, text(key));
}

// An <input>. attrs are more attributes, for example { min: 1 }.
export function input(name, type, attrs) {
  const isBox = type === 'checkbox' || type === 'radio';
  return el('input', { class: isBox ? null : 'field__input', name: name, type: type || 'text', ...attrs });
}

// A <select>. options: [[value, label], ...]
export function select(name, options, attrs) {
  const optionElements = options.map(function (option) {
    return el('option', { value: option[0] }, option[1]);
  });
  return el('select', { class: 'field__select', name: name, ...attrs }, optionElements);
}

// A label with a control inside.
export function field(key, control) {
  return el('label', { class: 'field retail-field' }, el('span', { class: 'field__label' }, text(key)), control);
}

// A card with a title and some content.
export function section(key, ...children) {
  return el('section', { class: 'card retail-section' }, el('h2', { class: 'card__title' }, text(key)), ...children);
}

// A table. columns: [[headerKey, function (row) { return cell content }], ...]
export function table(columns, rows, { emptyKey = 'noData' } = {}) {
  const headerCells = columns.map(function (column) {
    return el('th', { scope: 'col' }, column[0] ? text(column[0]) : null);
  });

  let bodyRows;
  if (rows.length === 0) {
    bodyRows = el('tr', {}, el('td', { colspan: columns.length }, text(emptyKey)));
  } else {
    bodyRows = rows.map(function (row) {
      const cells = columns.map(function (column) {
        const render = column[1];
        return el('td', {}, render(row));
      });
      return el('tr', {}, cells);
    });
  }

  return el('div', { class: 'table-wrap' },
    el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, headerCells)),
      el('tbody', {}, bodyRows)));
}

// Shows a short status message inside a node.
export function notice(node, key) {
  replaceChildren(node, el('p', { role: 'status' }, text(key)));
}

// Runs work() while the button is disabled, so it cannot be clicked twice. Errors are shown on the screen.
export async function action(btn, work) {
  btn.disabled = true;
  try {
    return await work();
  } catch (err) {
    showError(err);
    return null;
  } finally {
    btn.disabled = false;
  }
}

// Reads every page of a paged list and returns all the items.
export async function all(path, query) {
  const first = await api.get(path, { query: { ...query, page: 1, pageSize: 100 }, raw: true });
  const items = first.data.slice();
  let totalPages = 1;
  if (first.meta && first.meta.totalPages) {
    totalPages = first.meta.totalPages;
  }
  for (let page = 2; page <= totalPages; page++) {
    const more = await api.get(path, { query: { ...query, page: page, pageSize: 100 } });
    items.push(...more);
  }
  return items;
}

// A branch <select>. Staff see only their own branch; the Admin sees all (and "All branches" when allowAll).
export async function branchSelector(user, options) {
  const allowAll = Boolean(options && options.allowAll);
  const branches = await api.get('/branches', { auth: false });
  const onlyOwnBranch = Boolean(user) && user.role !== 'ADMIN';

  const choices = [];
  if (allowAll && !onlyOwnBranch) {
    choices.push(['', text('allBranches')]);
  }
  for (const branch of branches) {
    if (!onlyOwnBranch || branch.branchId === user.branchId) {
      choices.push([branch.branchId, branch.branchName]);
    }
  }
  return select('branchId', choices, onlyOwnBranch ? { disabled: true } : {});
}

// The totals of a draft or an invoice.
export function totals(data) {
  const keys = ['subtotal', 'tierDiscountPercent', 'tierDiscountAmount', 'discountAmount', 'totalAmount', 'pointsToEarn'];
  const items = [];
  for (const key of keys) {
    let value;
    if (key === 'tierDiscountPercent') {
      value = data[key] + '%';
    } else if (key === 'pointsToEarn') {
      value = data[key];
    } else {
      value = formatCurrency(data[key]);
    }
    items.push(el('dt', {}, text(key)));
    items.push(el('dd', {}, value));
  }
  return el('dl', { class: 'retail-totals' }, items);
}

// The name of a variant: "Whey Protein · 2 kg · Chocolate"
export function variantName(productName, variant) {
  const parts = [productName, variant.size, variant.flavour, variant.colour];
  return parts.filter(Boolean).join(' · ');
}

// Shows an invoice: its lines, totals, the member's tier after the purchase.
export function invoiceView(result) {
  const invoice = result.invoice;

  const lines = [];
  for (const line of result.productLines) {
    const name = variantName(line.productName, line);
    lines.push({ name: name, quantity: line.quantity, price: line.unitPrice });
  }
  for (const pkg of result.purchasedPackages) {
    lines.push({ name: pkg.packageName, quantity: 1, price: pkg.pricePaid });
  }

  const linesTable = table([
    ['name', function (row) { return row.name; }],
    ['quantity', function (row) { return row.quantity; }],
    ['price', function (row) { return formatCurrency(row.price); }],
  ], lines);

  let tierLine = null;
  if (result.memberTierAfter) {
    const tierName = tierLabel(result.memberTierAfter);
    tierLine = el('p', {}, text('memberTierAfter') + ': ' + tierName);
  }

  let newMemberLine = null;
  if (result.newMember) {
    newMemberLine = el('p', {}, text('passwordRecovery'));
  }

  return section('details',
    el('p', {}, text('invoiceId') + ': ' + invoice.invoiceId),
    el('p', {}, text('issuedAt') + ': ' + formatDateTime(invoice.issuedAt)),
    linesTable,
    totals({ ...invoice, pointsToEarn: invoice.pointsEarned }),
    tierLine,
    newMemberLine);
}
