// Invoices and daily revenue of a branch (UC 2.32). A Receptionist sees only today at their branch.
import { start, api, el, replaceChildren, text, input, field, section, button, table, branchSelector, formatCurrency, invoiceView, showError, action, localDay } from './ui.js';

const page = start('invoices', ['ADMIN', 'BRANCH_MANAGER', 'RECEPTIONIST']);
if (page) {
  setUpInvoicesPage(page);
}

function setUpInvoicesPage(page) {
  const toolbar = el('div', { class: 'retail-toolbar' });
  const list = el('div', {});
  const revenueBox = el('div', {});
  const detail = el('div', {});
  const paging = el('div', { class: 'retail-toolbar' });
  const dateInput = input('date', 'date', { value: localDay(), disabled: page.user.role === 'RECEPTIONIST' });
  let branchSelect;
  let pageNumber = 1;

  const refresh = button('refresh', function () {
    pageNumber = 1;
    action(refresh, loadInvoices);
  });

  page.root.append(toolbar, revenueBox, list, paging, detail);

  async function showInvoice(invoiceId) {
    try {
      const invoice = await api.get('/invoices/' + invoiceId);
      replaceChildren(detail, invoiceView(invoice));
    } catch (err) {
      showError(err);
    }
  }

  async function loadInvoices() {
    const query = { branchId: branchSelect.value, date: dateInput.value, page: pageNumber, pageSize: 20 };
    const result = await api.get('/invoices', { query: query, raw: true });
    const revenue = await api.get('/branches/' + branchSelect.value + '/daily-revenue', { query: { date: dateInput.value } });

    replaceChildren(revenueBox, section('totalRevenue',
      el('strong', {}, formatCurrency(revenue.totalRevenue)),
      el('p', {}, text('invoiceCount') + ': ' + revenue.invoiceCount)));

    const columns = [
      ['invoiceId', function (invoice) { return invoice.invoiceId; }],
      ['issuedAt', function (invoice) { return new Date(invoice.issuedAt).toLocaleString(); }],
      ['customer', function (invoice) { return invoice.memberName || text('walkIn'); }],
      ['paymentMethod', function (invoice) { return text(invoice.paymentMethod); }],
      ['totalAmount', function (invoice) { return formatCurrency(invoice.totalAmount); }],
      ['view', function (invoice) {
        return button('view', function () { showInvoice(invoice.invoiceId); });
      }],
    ];
    replaceChildren(list, table(columns, result.data));

    // Previous / next page.
    const back = button('back', function () {
      pageNumber = pageNumber - 1;
      action(back, loadInvoices);
    });
    const next = button('next', function () {
      pageNumber = pageNumber + 1;
      action(next, loadInvoices);
    });
    back.disabled = pageNumber <= 1;
    next.disabled = pageNumber >= result.meta.totalPages;
    replaceChildren(paging, back, el('span', {}, text('page') + ': ' + pageNumber), next);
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
