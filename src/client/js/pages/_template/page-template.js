/**
 * COPY THIS FILE to js/pages/<portal>/<page>.js (same folder depth, imports work as-is)
 * It shows the standard pattern: mount shell -> show loading -> call API ->
 * render -> handle errors with showError().
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { statusBadge } from '../../components/badge.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

// 1. Shell + access guard. Change portal / active for your page.
const ctx = mountShell({ portal: 'management', active: 'dashboard' });

if (ctx) {
  const table = document.getElementById('list-table');
  const columns = [
    { key: 'name', label: t('template.cols.name') },
    { key: 'status', label: t('template.cols.status'), render: (row) => statusBadge(row.status) },
  ];

  // Mock rows until your API exists. Delete when the endpoint is ready.
  const MOCK_ROWS = [
    { name: '[Item A]', status: 'ACTIVE' },
    { name: '[Item B]', status: 'PENDING' },
  ];

  async function load() {
    renderTableLoading(table, columns);
    try {
      // 2. Real call. Path is relative to API_BASE_URL (/api/v1).
      const rows = ctx.session.mock ? MOCK_ROWS : await api.get('/your-resource');
      renderTable(table, columns, rows, { emptyText: t('template.empty') });
    } catch (err) {
      showError(err);
      renderTable(table, columns, [], { emptyText: t('template.loadError') });
    }
  }

  load();
}
