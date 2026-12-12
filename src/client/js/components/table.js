/**
 * Render rows into a .table without writing <tr> strings by hand.
 *
 *   const columns = [
 *     { key: 'name', label: t('template.cols.name') },   // labels come from the dictionary
 *     { key: 'status', label: 'Status', render: (row) => statusBadge(row.status) },
 *     { key: 'total', label: 'Total', align: 'num', render: (row) => formatCurrency(row.total) },
 *     { key: 'actions', label: '', align: 'actions', render: (row) => el('button', {...}, 'Edit') },
 *   ];
 *   renderTableLoading(table, columns);
 *   renderTable(table, columns, rows, { emptyText: 'No members yet' });
 *
 * `render` may return a string, number or DOM node. Strings are inserted as
 * text, never HTML.
 */
import { el, replaceChildren } from '../utils/dom.js';
import { t } from '../i18n/index.js';

const ALIGN_CLASS = { num: 'table__cell--num', actions: 'table__cell--actions' };

function ensureSection(table, tag) {
  let section = table.querySelector(tag);
  if (!section) {
    section = document.createElement(tag);
    table.append(section);
  }
  return section;
}

function renderHead(table, columns) {
  const thead = ensureSection(table, 'thead');
  replaceChildren(
    thead,
    el(
      'tr',
      {},
      columns.map((col) =>
        el('th', { scope: 'col', class: ALIGN_CLASS[col.align] || null }, col.label || el('span', { class: 'u-sr-only' }, col.key === 'actions' ? t('common.actions') : col.key)),
      ),
    ),
  );
}

export function renderTable(table, columns, rows, { emptyText = t('common.noData') } = {}) {
  renderHead(table, columns);
  const tbody = ensureSection(table, 'tbody');
  table.removeAttribute('aria-busy');

  if (!rows || rows.length === 0) {
    replaceChildren(tbody, el('tr', { class: 'table__empty' }, el('td', { colspan: columns.length }, emptyText)));
    return;
  }

  replaceChildren(
    tbody,
    rows.map((row) =>
      el(
        'tr',
        {},
        columns.map((col) => {
          const value = col.render ? col.render(row) : row[col.key];
          return el('td', { class: ALIGN_CLASS[col.align] || null }, value ?? '—');
        }),
      ),
    ),
  );
}

export function renderTableLoading(table, columns, rowCount = 4) {
  renderHead(table, columns);
  table.setAttribute('aria-busy', 'true');
  const tbody = ensureSection(table, 'tbody');
  replaceChildren(
    tbody,
    Array.from({ length: rowCount }, () =>
      el('tr', {}, columns.map(() => el('td', {}, el('span', { class: 'table__skeleton', 'aria-hidden': 'true' })))),
    ),
  );
}
