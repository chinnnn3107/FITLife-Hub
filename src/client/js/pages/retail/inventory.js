// Branch stock (UC 2.30). Everybody sees the stock; the Branch Manager and the Admin restock or correct it.
import { start, api, el, replaceChildren, text, input, select, field, section, button, table, branchSelector, all, showError, action, variantName } from './ui.js';
import { badge } from '../../components/badge.js';

// On its own page the module mounts the shell itself; the merged screen
// "Gói, sản phẩm & kho" (pages/management/catalog.html, <body data-retail-hub>) calls setUpInventoryPage() with its own section.
if (!document.body.hasAttribute('data-retail-hub')) {
  const page = start('inventory', ['ADMIN', 'BRANCH_MANAGER', 'RECEPTIONIST']);
  if (page) {
    setUpInventoryPage(page);
  }
}

export function setUpInventoryPage(page) {
  const canChangeStock = page.user.role === 'BRANCH_MANAGER' || page.user.role === 'ADMIN';
  const toolbar = el('div', { class: 'retail-toolbar' });
  const list = el('div', {});
  const listCard = el(
    'section',
    { class: 'card' },
    el('header', { class: 'card__header' }, el('div', {}, el('h2', { class: 'card__title' }, text('stockTable')), el('p', { class: 'u-muted' }, text('stockTableSub')))),
    toolbar,
    list,
  );
  const editor = el('div', {});
  const search = input('q');
  const onlyLow = input('belowMinimum', 'checkbox');
  const refresh = button('refresh', function () {
    action(refresh, loadStock);
  });
  let branchSelect;

  page.root.append(listCard, editor);

  async function loadStock() {
    const rows = await all('/branches/' + branchSelect.value + '/inventory', { q: search.value, belowMinimum: onlyLow.checked });

    const columns = [
      ['variant', function (row) { return el('b', {}, variantName(row.productName, row)); }],
      ['quantity', function (row) { return String(row.quantityOnHand); }],
      ['minimum', function (row) { return String(row.minimumQuantity); }],
      ['state', function (row) {
        if (row.quantityOnHand <= 0) return badge(text('outOfStock'), 'danger');
        return row.isBelowMinimum ? badge(text('lowStockShort'), 'warning') : badge(text('stock'), 'success');
      }],
    ];
    if (canChangeStock) {
      columns.push(['restock', function (row) {
        return button('restock', function () { showStockForm(row, true); });
      }]);
      columns.push(['correctStock', function (row) {
        return button('correctStock', function () { showStockForm(row, false); });
      }]);
    }
    replaceChildren(list, table(columns, rows));
  }

  // restock = true: add goods; restock = false: set the counted quantity.
  // row = null: restock a variant that the branch does not have yet (choose it from the list).
  async function showStockForm(row, restock) {
    try {
      let variantSelect = null;
      if (!row) {
        const products = await all('/products');
        const options = [];
        for (const product of products) {
          for (const variant of product.variants) {
            options.push([variant.variantId, variantName(product.productName, variant)]);
          }
        }
        variantSelect = select('variantId', options);
      }

      let startQuantity = 1;
      if (!restock) {
        startQuantity = row ? row.quantityOnHand : 0;
      }
      const quantityInput = input('quantity', 'number', { min: restock ? 1 : 0, max: 2147483647, step: 1, required: true, value: startQuantity });
      const minimumInput = input('minimumQuantity', 'number', { min: 0, max: 2147483647, step: 1, required: true, value: row ? row.minimumQuantity : 0 });

      const form = el('form', {});
      if (variantSelect) {
        form.append(field('choose', variantSelect));
      } else {
        form.append(el('p', {}, row.productName));
      }
      form.append(field('quantity', quantityInput), field('minimum', minimumInput));
      const save = el('button', { type: 'submit', class: 'btn btn--primary' }, text('save'));
      form.append(save);

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        action(save, async function () {
          const variantId = row ? row.variantId : Number(variantSelect.value);
          const url = '/branches/' + branchSelect.value + '/inventory/' + variantId;
          if (restock) {
            await api.post(url + '/restock', { body: { quantity: Number(quantityInput.value), minimumQuantity: Number(minimumInput.value) } });
          } else {
            await api.put(url, { body: { quantityOnHand: Number(quantityInput.value), minimumQuantity: Number(minimumInput.value) } });
          }
          replaceChildren(editor);
          await loadStock();
        });
      });

      replaceChildren(editor, section(restock ? 'restock' : 'correctStock', form));
    } catch (err) {
      showError(err);
    }
  }

  async function init() {
    try {
      branchSelect = await branchSelector(page.user);
      toolbar.append(field('branch', branchSelect), field('search', search), field('onlyLow', onlyLow), refresh);
      if (canChangeStock) {
        toolbar.append(button('restock', function () { showStockForm(null, true); }));
      }
      branchSelect.addEventListener('change', function () {
        replaceChildren(editor);
        action(refresh, loadStock);
      });
      await loadStock();
    } catch (err) {
      showError(err);
    }
  }

  init();
}
