// Invoices and daily revenue of a branch (UC 2.32). A Receptionist sees only today at their branch.
// Layout of the UI/UX Prototype "Hóa đơn & doanh thu": one card with the day's two KPI tiles and the invoice table.
import { start, api, el, replaceChildren, text, input, field, button, branchSelector, formatCurrency, invoiceView, showError, action, localDay } from './ui.js';
import { icon } from '../../components/icons.js';
import { formatDate, formatTime } from '../../utils/format.js';

const page = start('invoices', ['ADMIN', 'BRANCH_MANAGER', 'RECEPTIONIST']);
if (page) {
  setUpInvoicesPage(page);
}

function kpi(iconName, label, value, hint) {
  return el(
    'div',
    { class: 'stat' },
    el('span', { class: 'stat__icon' }, icon(iconName)),
    el('span', { class: 'stat__label' }, label),
    el('strong', { class: 'stat__value' }, value),
    el('span', { class: 'stat__meta' }, hint),
  );
}

function setUpInvoicesPage(page) {
  const isReceptionist = page.user.role === 'RECEPTIONIST';
  const toolbar = el('div', { class: 'retail-toolbar' });
  const cardTitle = el('h2', { class: 'card__title' });
  const cardSub = el('p', { class: 'u-muted' });
  const metrics = el('div', { class: 'retail-kpis' });
  const list = el('div', { class: 'table-wrap' });
  const paging = el('div', { class: 'retail-paging' });
  const detail = el('div', {});
  const dateInput = input('date', 'date', { value: localDay(), disabled: isReceptionist });
  let branchSelect;
  let pageNumber = 1;

  const refresh = button('refresh', function () {
    pageNumber = 1;
    action(refresh, loadInvoices);
  });

  page.root.append(
    el(
      'section',
      { class: 'card' },
      el('header', { class: 'card__header' }, el('div', {}, cardTitle, cardSub), isReceptionist ? null : toolbar),
      metrics,
      list,
      paging,
    ),
    detail,
  );

  async function showInvoice(invoiceId) {
    try {
      const invoice = await api.get('/invoices/' + invoiceId);
      replaceChildren(detail, invoiceView(invoice));
      detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      showError(err);
    }
  }

  function renderTable(rows) {
    const head = el('thead', {}, el('tr', {}, ['codeDate', 'colMember', 'branch', 'colAmount', 'colMethod', ''].map((k) => el('th', {}, k ? text(k) : ''))));
    const body = rows.length
      ? rows.map((invoice) => el(
        'tr',
        {},
        el('td', {}, el('b', {}, 'INV-' + invoice.invoiceId), el('small', {}, formatDate(invoice.issuedAt) + ' ' + formatTime(invoice.issuedAt))),
        el('td', {}, invoice.memberName || text('walkIn')),
        el('td', {}, invoice.branchName || (branchSelect.selectedOptions[0] || {}).textContent || '—'),
        el('td', {}, el('b', {}, formatCurrency(invoice.totalAmount))),
        el('td', {}, text(invoice.paymentMethod)),
        el('td', { class: 'table__cell--actions' }, el('button', { type: 'button', class: 'btn btn--outline btn--sm', onClick: () => showInvoice(invoice.invoiceId) }, text('viewShort'))),
      ))
      : el('tr', {}, el('td', { colspan: 6 }, text('noData')));
    replaceChildren(list, el('table', { class: 'table' }, head, el('tbody', {}, body)));
  }

  async function loadInvoices() {
    replaceChildren(detail); // B004: an opened invoice may belong to another branch or date
    if (!dateInput.value) dateInput.value = localDay(); // B044: a cleared date means today, also in the heading
    const query = { branchId: branchSelect.value, date: dateInput.value, page: pageNumber, pageSize: 20 };
    const [result, revenue] = await Promise.all([
      api.get('/invoices', { query: query, raw: true }),
      api.get('/branches/' + branchSelect.value + '/daily-revenue', { query: { date: dateInput.value } }),
    ]);

    const isToday = dateInput.value === localDay();
    const branchName = (branchSelect.selectedOptions[0] || {}).textContent || '';
    cardTitle.textContent = isToday ? text('invoicesToday') : text('invoicesOn').replace('{date}', formatDate(dateInput.value));
    cardSub.textContent = [branchName, formatDate(dateInput.value), isReceptionist ? text('ownBranchOnly') : null].filter(Boolean).join(' · ');

    replaceChildren(
      metrics,
      kpi('receipt', isToday ? text('revenueToday') : text('totalRevenue'), formatCurrency(revenue.totalRevenue), text('revenueHint')),
      kpi('users', text('invoiceCount'), String(revenue.invoiceCount), text('invoiceCountHint')),
    );

    renderTable(result.data);

    // Previous / next page.
    const totalPages = (result.meta && result.meta.totalPages) || 1;
    if (totalPages <= 1) {
      replaceChildren(paging);
      return;
    }
    const back = button('back', function () {
      pageNumber = pageNumber - 1;
      action(back, loadInvoices);
    });
    const next = button('next', function () {
      pageNumber = pageNumber + 1;
      action(next, loadInvoices);
    });
    back.disabled = pageNumber <= 1;
    next.disabled = pageNumber >= totalPages;
    replaceChildren(paging, back, el('span', { class: 'u-small u-muted' }, text('page') + ': ' + pageNumber + ' / ' + totalPages), next);
  }

  async function init() {
    try {
      branchSelect = await branchSelector(page.user);
      toolbar.append(field('branch', branchSelect), field('date', dateInput), refresh);
      await loadInvoices();
    } catch (err) {
      showError(err);
    }
  }

  init();
}
