// Counter checkout (UC 2.31): the Receptionist builds the cart, previews the total, takes the payment
// and issues the invoice. The customer is an existing member, a new member, or a walk-in customer.
// Layout of the UI/UX Prototype "Bán hàng tại quầy (POS)": package / product tabs, a card picker and
// the cart on the left, the customer and payment form with the totals on the right.
import { start, api, el, replaceChildren, text, input, select, field, invoiceView, all, formatCurrency, showError, variantName } from './ui.js';
import { createCheckoutState } from './checkoutState.js';
import { appUrl } from '../../core/paths.js';
import { tierLabel } from '../../components/rewards.js';

const page = start('checkout', ['RECEPTIONIST']);
if (page) {
  setUpCheckoutPage(page);
}

function setUpCheckoutPage(page) {
  const state = createCheckoutState();
  let selectedMember = null;
  let packages = [];
  let products = [];
  let tab = 'packages';
  const chosenVariant = new Map(); // productId -> variantId picked with the chips

  replaceChildren(
    document.getElementById('retail-actions'),
    el('a', { class: 'btn btn--outline', href: appUrl('pages/staff/checkin.html') }, text('backToDesk')),
  );

  // ---------- Tabs: packages / products ----------

  const tabButtons = {};
  const tabs = el('div', { class: 'pos-tabs', role: 'group', 'aria-label': text('saleType') });
  for (const key of ['packages', 'products']) {
    tabButtons[key] = el('button', { type: 'button', 'aria-pressed': String(key === tab), onClick: () => setTab(key) }, text('tab.' + key));
    tabs.append(tabButtons[key]);
  }

  const sectionTitle = el('h2', { class: 'card__title' });
  const sectionSub = el('p', { class: 'u-muted' });

  function setTab(key) {
    tab = key;
    for (const [name, btn] of Object.entries(tabButtons)) {
      btn.setAttribute('aria-pressed', String(name === key));
    }
    sectionTitle.textContent = text('tab.' + key);
    sectionSub.textContent = text('tabSub.' + key);
    renderPicker();
  }

  // ---------- Customer ----------

  const mode = select('mode', [
    ['member', text('member')],
    ['newMember', text('newMember')],
    ['walkIn', text('walkIn')],
  ]);

  // Existing member: search by QR code, member id or phone number.
  const lookup = input('lookup', 'text', { autocomplete: 'off' });
  const foundList = el('div', {});
  const selectedText = el('p', { class: 'u-small u-muted', role: 'status' });
  const searchBox = el('div', { class: 'pos-receipt' }, field('lookup', lookup), foundList, selectedText);

  // New member: the fields of the new profile.
  const newMemberFields = el('div', { class: 'retail-fields', hidden: true });
  const inputTypes = { fullName: 'text', phoneNumber: 'text', nationalId: 'text', email: 'email', dateOfBirth: 'date' };
  for (const name of Object.keys(inputTypes)) {
    newMemberFields.append(field(name, input(name, inputTypes[name])));
  }
  newMemberFields.append(field('gender', select('gender', [['MALE', text('MALE')], ['FEMALE', text('FEMALE')]])));

  // UC 2.1 alt. flows 1 and 2: highlight the new-member values the API refuses, already used (409) or
  // invalid (422) (details field "newMember.phoneNumber", ...). Typing in a field clears its mark.
  function markUsedValues(err, moveFocus = true) {
    let first = null;
    for (const detail of err.details || []) {
      const name = String(detail.field || '').replace('newMember.', '');
      const control = newMemberFields.querySelector('[name="' + name + '"]');
      if (control) {
        control.setAttribute('aria-invalid', 'true');
        control.closest('.field')?.classList.add('is-invalid');
        if (!first) first = control;
      }
    }
    if (first && moveFocus) first.focus();
  }
  newMemberFields.addEventListener('input', function (event) {
    event.target.removeAttribute('aria-invalid');
    event.target.closest('.field')?.classList.remove('is-invalid');
  });

  async function findMembers() {
    const value = lookup.value.trim();
    if (!value) return;
    try {
      // A QR code looks like "FL-00128" (or "FITLIFE:MEMBER:12", "member:12"); a short number is a member id; else a phone number.
      const qrMatch = /^(?:FL-?|FITLIFE:MEMBER:|member:)0*(\d+)$/i.exec(value);
      let query;
      if (qrMatch) {
        query = { memberId: Number(qrMatch[1]) };
      } else if (/^\d{1,8}$/.test(value)) {
        query = { memberId: Number(value) };
      } else {
        query = { phone: value };
      }

      const members = await api.get('/members', { query: query });
      if (members.length === 1) {
        selectMember(members[0]);
        return;
      }
      if (members.length === 0) {
        replaceChildren(foundList, el('p', { class: 'u-small u-muted' }, text('noData')));
        return;
      }
      replaceChildren(foundList, members.map((member) => el(
        'div',
        { class: 'retail-choice' },
        el('span', {}, member.fullName + ' · ' + member.phoneNumber),
        el('button', { type: 'button', class: 'btn btn--outline btn--sm', onClick: () => selectMember(member) }, text('selectMember')),
      )));
    } catch (err) {
      showError(err);
    }
  }

  function selectMember(member) {
    selectedMember = member;
    const tierName = member.tier ? tierLabel(member.tier) : '';
    replaceChildren(selectedText, el('b', {}, member.fullName), [member.phoneNumber, tierName].filter(Boolean).map((part) => ' · ' + part).join(''));
    replaceChildren(foundList);
    invalidate();
  }

  // The customer part of the request.
  function customer() {
    if (mode.value === 'member') {
      if (!selectedMember) {
        throw new Error(text('memberRequired'));
      }
      return { memberId: selectedMember.memberId };
    }
    if (mode.value === 'newMember') {
      const newMember = {};
      for (const control of newMemberFields.querySelectorAll('[name]')) {
        newMember[control.name] = control.value;
      }
      return { newMember: newMember };
    }
    return {}; // walk-in customer
  }

  // ---------- Picker (prototype .product-picker / .pos-card) ----------

  const picker = el('div', { class: 'product-picker' });

  function addLine(line) {
    if (state.pending) return;
    state.add(line);
    renderCart();
    invalidate();
  }

  function packageCard(pkg) {
    const meta = [pkg.durationDays ? text('days', { n: pkg.durationDays }) : null, pkg.totalSessions ? text('sessions', { n: pkg.totalSessions }) : null]
      .filter(Boolean)
      .join(' · ');
    return el(
      'article',
      { class: 'pos-card' },
      el('span', { class: 'u-label' }, text('packageOf') + ' ' + (text('type.' + pkg.packageType) || pkg.packageType)),
      el('b', {}, pkg.packageName),
      el('span', { class: 'pos-price' }, formatCurrency(pkg.price)),
      meta ? el('small', {}, meta) : null,
      el('button', { type: 'button', class: 'btn btn--primary pos-add', disabled: mode.value === 'walkIn', onClick: () => addLine({ type: 'PACKAGE', packageId: pkg.packageId }) }, text('addToInvoice')),
    );
  }

  function stockBadge(variant) {
    if (!variant.isStocked) return el('span', { class: 'pos-stock out' }, text('notStockedShort'));
    if (!variant.isInStock) return el('span', { class: 'pos-stock out' }, text('outOfStock'));
    const low = variant.minimumQuantity != null && variant.quantityOnHand <= variant.minimumQuantity;
    return el('span', { class: `pos-stock ${low ? 'low' : 'ok'}` }, text('left').replace('{n}', variant.quantityOnHand));
  }

  function productCard(product) {
    const variants = product.variants || [];
    if (!chosenVariant.has(product.productId)) {
      const firstInStock = variants.find((v) => v.isInStock) || variants[0];
      if (firstInStock) chosenVariant.set(product.productId, firstInStock.variantId);
    }
    const variant = variants.find((v) => v.variantId === chosenVariant.get(product.productId));
    if (!variant) return null;
    const qty = input('qty', 'number', { min: 1, max: 10000, value: 1, class: 'field__input pos-qty', 'aria-label': text('quantity') });
    return el(
      'article',
      { class: 'pos-card' },
      el('div', { class: 'pos-card__top' }, el('span', { class: 'u-label' }, text(product.productType) || product.productType), stockBadge(variant)),
      el('b', {}, product.productName),
      el(
        'div',
        { class: 'pos-chips', role: 'group', 'aria-label': text('chooseVariant') },
        variants.map((v) => el(
          'button',
          {
            type: 'button',
            'aria-pressed': String(v.variantId === variant.variantId),
            disabled: !v.isInStock,
            onClick: () => {
              chosenVariant.set(product.productId, v.variantId);
              renderPicker();
            },
          },
          [v.size, v.flavour, v.colour].filter(Boolean).join(' · ') || product.productName,
        )),
      ),
      el('div', { class: 'pos-card__top' }, el('span', { class: 'pos-price' }, formatCurrency(variant.price)), qty),
      el('button', {
        type: 'button',
        class: 'btn btn--primary pos-add',
        disabled: !variant.isInStock,
        onClick: () => {
          const quantity = Number(qty.value);
          if (Number.isInteger(quantity) && quantity > 0) addLine({ type: 'PRODUCT', variantId: variant.variantId, quantity: quantity });
        },
      }, text('addToInvoice')),
    );
  }

  function renderPicker() {
    const cards = tab === 'packages' ? packages.map(packageCard) : products.map(productCard);
    replaceChildren(picker, cards.filter(Boolean).length ? cards : el('p', { class: 'u-muted' }, text('noData')));
  }

  // ---------- Cart (prototype table under the picker) ----------

  const cart = el('div', { class: 'table-wrap' });

  function lineInfo(line) {
    if (line.type === 'PACKAGE') {
      const pkg = packages.find((p) => p.packageId === line.packageId);
      return { name: pkg ? pkg.packageName : '', price: pkg ? pkg.price : 0 };
    }
    for (const product of products) {
      const variant = product.variants.find((v) => v.variantId === line.variantId);
      if (variant) {
        return { name: variantName(product.productName, variant), price: variant.price };
      }
    }
    return { name: '', price: 0 };
  }

  function renderCart() {
    const head = el('thead', {}, el('tr', {}, ['line', 'unitPrice', 'qty', 'lineTotal', ''].map((k) => el('th', {}, k ? text(k) : ''))));
    const rows = state.lines.length
      ? state.lines.map((line, index) => {
        const info = lineInfo(line);
        const qty = line.quantity || 1;
        return el(
          'tr',
          {},
          el('td', {}, el('b', {}, info.name)),
          el('td', {}, formatCurrency(info.price)),
          el('td', {}, String(qty)),
          el('td', {}, el('b', {}, formatCurrency(info.price * qty))),
          el('td', { class: 'table__cell--actions' }, el('button', {
            type: 'button',
            class: 'btn btn--outline btn--sm',
            disabled: Boolean(state.pending),
            onClick: () => {
              state.remove(index);
              renderCart();
              invalidate();
            },
          }, text('remove'))),
        );
      })
      : el('tr', {}, el('td', { colspan: 5 }, text('cartHint')));
    replaceChildren(cart, el('table', { class: 'table' }, head, el('tbody', {}, rows)));
  }

  // ---------- Totals: previewed by the server whenever the cart or the customer changes ----------

  const discount = input('discountAmount', 'number', { min: 0, value: '', step: 1000 });
  const summary = el('dl', { class: 'summary-list', 'aria-live': 'polite' });
  const totalText = el('strong', {}, formatCurrency(0));
  const statusText = el('p', { class: 'pos-status', role: 'alert' });
  const paidCheckbox = input('paid', 'checkbox');
  const paidLabel = el('span', {}, text('receivedAll').replace('{amount}', formatCurrency(0)));
  const paymentMethod = select('paymentMethod', ['CASH', 'CARD', 'VNPAY'].map((method) => [method, text(method)]));
  const issueButton = el('button', { type: 'button', class: 'btn btn--primary btn--block', disabled: true, onClick: issueInvoice }, text('issue'));

  function renderTotals(draft) {
    const d = draft || { subtotal: 0, tierDiscountPercent: 0, tierDiscountAmount: 0, discountAmount: 0, totalAmount: 0 };
    replaceChildren(
      summary,
      el('dt', {}, text('subtotal')), el('dd', {}, formatCurrency(d.subtotal)),
      el('dt', {}, text('tierDiscountLine').replace('{percent}', d.tierDiscountPercent || 0)), el('dd', {}, '−' + formatCurrency(d.tierDiscountAmount)),
      el('dt', {}, text('manualDiscount')), el('dd', {}, '−' + formatCurrency(d.discountAmount)),
    );
    totalText.textContent = formatCurrency(d.totalAmount);
    paidLabel.textContent = text('receivedAll').replace('{amount}', formatCurrency(d.totalAmount));
    updateIssueButton();
  }

  function updateIssueButton() {
    issueButton.disabled = !state.pending && !(state.draft && paidCheckbox.checked);
  }

  let previewTimer = null;
  let previewRun = 0;

  // Something changed: the draft total must be calculated again.
  function invalidate() {
    if (state.pending) {
      return;
    }
    state.invalidate();
    paidCheckbox.checked = false;
    statusText.textContent = '';
    renderTotals(null);
    clearTimeout(previewTimer);
    previewTimer = setTimeout(preview, 300);
  }

  async function preview() {
    if (!state.lines.length) return;
    let body;
    try {
      body = { ...customer(), discountAmount: Number(discount.value) || 0, lines: state.lines };
    } catch (err) {
      statusText.textContent = err.message;
      return;
    }
    const run = ++previewRun;
    try {
      const draft = await api.post('/invoices/preview', { body: body });
      if (run !== previewRun) return;
      state.setDraft(draft);
      renderTotals(draft);
    } catch (err) {
      if (run !== previewRun) return;
      state.draft = null;
      renderTotals(null);
      statusText.textContent = err.message;
      markUsedValues(err, false);
    }
  }

  // ---------- Payment and invoice ----------

  const receipt = el('div', { 'aria-live': 'polite' });

  // Disables every control of the form. Returns a function that puts them back as they were.
  function disableForm(root) {
    const controls = Array.from(root.querySelectorAll('button,input,select'));
    const wasDisabled = controls.map((control) => control.disabled);
    for (const control of controls) {
      control.disabled = true;
    }
    return function restore(keepDisabled) {
      for (let i = 0; i < controls.length; i++) {
        controls[i].disabled = keepDisabled ? true : wasDisabled[i];
      }
    };
  }

  async function issueInvoice() {
    // INV-01: the invoice is created only after the full payment, and after a fresh preview.
    if (!state.pending && !paidCheckbox.checked) {
      statusText.textContent = text('paymentRequired');
      return;
    }
    if (!state.pending && !state.draft) {
      statusText.textContent = text('previewRequired');
      return;
    }

    let request;
    try {
      request = state.pending || state.request(customer(), paymentMethod.value, Number(discount.value) || 0);
    } catch (err) {
      statusText.textContent = err.message;
      return;
    }

    const restore = disableForm(sectionCard);
    try {
      const result = await api.post('/invoices', { body: request.body, idempotencyKey: request.key });

      // A new member is now an existing member: select them for the next sale.
      if (result.newMember) {
        selectedMember = { memberId: result.newMember.memberId, ...request.body.newMember };
        mode.value = 'member';
        searchBox.hidden = false;
        newMemberFields.hidden = true;
        selectedText.textContent = selectedMember.fullName;
      }

      state.completed();
      paidCheckbox.checked = false;
      discount.value = '';
      renderTotals(null);
      renderCart();
      replaceChildren(receipt, invoiceView(result));
      statusText.textContent = '';
      try {
        await loadCatalog(); // the stock has changed
      } catch (err) {
        showError(err);
      }
    } catch (err) {
      // status 0 (no network) or 5xx: the invoice may or may not exist. Keep the request to send it again.
      const uncertain = err.status === 0 || err.status >= 500;
      state.failed(uncertain);
      if (uncertain) {
        statusText.textContent = text('networkPending');
      } else if (err.code === 'PRICE_CHANGED') {
        statusText.textContent = text('priceChanged');
      } else {
        statusText.textContent = err.message || text('previewRequired');
      }
      if (!uncertain) {
        paidCheckbox.checked = false;
        renderTotals(null);
      }
      markUsedValues(err);
      showError(err);
      if (err.code === 'PRICE_CHANGED') {
        // UC 2.31 AF2 (B003): reload the prices and preview again, so the cart and the total show the revised amount.
        loadCatalog().then(() => { renderCart(); return preview(); }).catch(showError);
      }
    } finally {
      // While a request is pending, the cart must not change.
      restore(Boolean(state.pending));
      issueButton.textContent = text(state.pending ? 'retry' : 'issue');
      updateIssueButton();
    }
  }

  // ---------- Page layout and events ----------

  const form = el(
    'form',
    { class: 'pos-receipt', onSubmit: (event) => event.preventDefault() },
    el('h3', {}, text('customerAndPayment')),
    field('customerType', mode),
    searchBox,
    newMemberFields,
    field('discountAmount', discount),
    field('paymentMethod', paymentMethod),
    summary,
    el('div', { class: 'pos-total' }, el('span', {}, text('totalAmount')), totalText),
    el('label', { class: 'consent' }, paidCheckbox, paidLabel),
    statusText,
    issueButton,
    el('p', { class: 'pos-note' }, text('posNote')),
  );

  const sectionCard = el(
    'section',
    { class: 'card' },
    el('header', { class: 'card__header' }, el('div', {}, sectionTitle, sectionSub), el('span', { class: 'badge badge--info' }, text('counterPayment'))),
    el('div', { class: 'pos-layout' }, el('div', {}, picker, cart), form),
  );

  page.root.append(tabs, sectionCard, receipt);

  mode.addEventListener('change', function () {
    searchBox.hidden = mode.value !== 'member';
    newMemberFields.hidden = mode.value !== 'newMember';
    // A walk-in customer buys products only and gets no discount.
    discount.disabled = mode.value === 'walkIn';
    if (discount.disabled) {
      discount.value = '';
    }
    tabButtons.packages.disabled = mode.value === 'walkIn';
    if (mode.value === 'walkIn' && tab === 'packages') {
      setTab('products');
    } else {
      renderPicker();
    }
    invalidate();
  });

  discount.addEventListener('input', invalidate);
  newMemberFields.addEventListener('input', invalidate);
  paidCheckbox.addEventListener('change', updateIssueButton);
  lookup.addEventListener('input', function () {
    selectedMember = null;
    selectedText.textContent = '';
    replaceChildren(foundList);
    invalidate();
  });
  lookup.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      findMembers();
    }
  });
  lookup.addEventListener('change', findMembers);

  async function loadCatalog() {
    packages = await api.get('/packages');
    products = await all('/products', { branchId: page.user.branchId });
    renderPicker();
  }

  async function init() {
    // UC 2.5 AF3 (B013): the Members page opens checkout.html?customer=new to sell a package to a new customer.
    if (new URLSearchParams(window.location.search).get('customer') === 'new') {
      mode.value = 'newMember';
      mode.dispatchEvent(new Event('change'));
    }
    setTab('packages');
    renderCart();
    renderTotals(null);
    try {
      await loadCatalog();
    } catch (err) {
      showError(err);
    }
  }

  init();
}
