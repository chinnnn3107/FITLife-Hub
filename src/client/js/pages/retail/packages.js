// Package management (UC 2.9): the Admin adds packages, changes them, stops selling them and adds an image.
import { start, api, el, replaceChildren, text, input, select, field, section, button, formatCurrency, showError, action } from './ui.js';

const page = start('packages', ['ADMIN']);
if (page) {
  setUpPackagesPage(page);
}

function setUpPackagesPage(page) {
  const list = el('div', { class: 'retail-cards' });
  const editor = el('div', {});
  page.root.append(button('newPackage', function () { showPackageForm(null); }), list, editor);

  async function loadPackages() {
    const packages = await api.get('/packages', { query: { includeOffSale: true } });
    const cards = packages.map(function (pkg) {
      return section('packages',
        el('h3', {}, pkg.packageName),
        el('p', {}, formatCurrency(pkg.price)),
        el('p', {}, text('onSale') + ': ' + pkg.isOnSale),
        button('editPackage', function () { showPackageForm(pkg); }));
    });
    replaceChildren(list, ...cards);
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
