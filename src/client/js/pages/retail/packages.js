// Package management (UC 2.9): the Admin adds packages, changes them, stops selling them and adds an image.
import { start, api, el, replaceChildren, text, input, select, field, section, button, table, formatCurrency, showError, action } from './ui.js';
import { badge } from '../../components/badge.js';

// On its own page the module mounts the shell itself; the merged screen
// "Gói, sản phẩm & kho" (pages/management/catalog.html, <body data-retail-hub>) calls setUpPackagesPage() with its own section.
if (!document.body.hasAttribute('data-retail-hub')) {
  const page = start('packages', ['ADMIN']);
  if (page) {
    setUpPackagesPage(page);
  }
}

export function setUpPackagesPage(page) {
  const list = el('div', {});
  const editor = el('div', {});
  const newButton = el('button', { type: 'button', class: 'btn btn--primary', onClick: function () { showPackageForm(null); } }, text('newPackageButton'));
  const head = document.getElementById('packages-actions');
  if (head) {
    head.append(newButton); // merged screen: the button sits in the card head, as in the prototype
    page.root.append(list, editor);
  } else {
    page.root.append(newButton, list, editor);
  }

  // Prototype table: package, type, duration, sessions, price, on sale, edit.
  async function loadPackages() {
    const packages = await api.get('/packages', { query: { includeOffSale: true } });
    replaceChildren(list, table([
      ['name', function (pkg) { return [el('b', {}, pkg.packageName), el('small', {}, '#' + pkg.packageId)]; }],
      ['packageType', function (pkg) { return text('type.' + pkg.packageType); }],
      ['durationDays', function (pkg) { return text('days').replace('{n}', pkg.durationDays); }],
      ['totalSessions', function (pkg) { return pkg.totalSessions ? String(pkg.totalSessions) : '—'; }],
      ['price', function (pkg) { return formatCurrency(pkg.price); }],
      ['onSale', function (pkg) { return badge(text(pkg.isOnSale ? 'yes' : 'no'), pkg.isOnSale ? 'success' : 'neutral'); }],
      ['', function (pkg) {
        return el('button', { type: 'button', class: 'btn btn--outline btn--sm', onClick: function () { showPackageForm(pkg); } }, text('editShort'));
      }],
    ], packages));
  }

  // pkg = null: a new package.
  function showPackageForm(pkg) {
    const form = el('form', { class: 'retail-fields' });

    const nameInput = input('packageName', 'text', { required: true, value: pkg ? pkg.packageName : '' });
    const priceInput = input('price', 'number', { required: true, min: 1, step: 1, value: pkg ? pkg.price : '' });
    const durationInput = input('durationDays', 'number', { required: true, min: 1, step: 1, value: pkg ? pkg.durationDays : 30 });
    const sessionsInput = input('totalSessions', 'number', { min: 1, step: 1, value: pkg && pkg.totalSessions ? pkg.totalSessions : '' });
    form.append(field('name', nameInput), field('price', priceInput), field('durationDays', durationInput), field('totalSessions', sessionsInput));

    const typeSelect = select('packageType', [['GYM', 'Gym'], ['GROUP_CLASS', 'Group class'], ['PT', 'PT'], ['SPA', 'Spa']]);
    typeSelect.value = pkg ? pkg.packageType : 'GYM';
    typeSelect.disabled = Boolean(pkg);
    const hasQuota = () => ['PT', 'SPA'].includes(typeSelect.value);
    function updateQuotaField() {
      sessionsInput.disabled = !hasQuota();
      sessionsInput.required = hasQuota();
    }
    typeSelect.addEventListener('change', updateQuotaField);
    updateQuotaField();
    form.append(field('packageType', typeSelect));

    const onSale = input('isOnSale', 'checkbox');
    onSale.checked = pkg ? pkg.isOnSale : true;
    form.append(field('onSale', onSale));

    const save = el('button', { type: 'submit', class: 'btn btn--primary' }, text('save'));
    form.append(save);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      action(save, async function () {
        const body = {
          packageName: nameInput.value,
          price: Number(priceInput.value),
          durationDays: Number(durationInput.value),
          totalSessions: hasQuota() ? Number(sessionsInput.value) : null,
          isOnSale: onSale.checked,
        };
        if (pkg) {
          await api.patch('/packages/' + pkg.packageId, { body: body });
        } else {
          await api.post('/packages', { body: { ...body, packageType: typeSelect.value } });
        }
        replaceChildren(editor);
        await loadPackages();
      });
    });

    const panel = section(pkg ? 'editPackage' : 'newPackage', form);

    // An existing package can get an image.
    if (pkg) {
      const imageInput = input('file', 'file', { accept: 'image/png,image/jpeg,image/webp' });
      const upload = button('upload', function () {
        action(upload, async function () {
          const body = new FormData();
          if (imageInput.files[0]) {
            body.append('file', imageInput.files[0]);
          }
          await api.put('/packages/' + pkg.packageId + '/image', { body: body });
          await loadPackages();
        });
      });
      panel.append(field('image', imageInput), upload);
    }

    replaceChildren(editor, panel);
  }

  loadPackages().catch(showError);
}
