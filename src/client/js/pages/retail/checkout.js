// Counter checkout (UC 2.31): the Receptionist builds the cart, previews the total, takes the payment
// and issues the invoice. The customer is an existing member, a new member, or a walk-in customer.
import { start, api, el, replaceChildren, text, input, select, field, section, button, table, totals, invoiceView, localDay, all, formatCurrency, showError, variantName } from './ui.js';
import { createCheckoutState } from './checkoutState.js';

const page = start('checkout', ['RECEPTIONIST']);
if (page) {
  setUpCheckoutPage(page);
}

function setUpCheckoutPage(page) {
  const state = createCheckoutState();
  let selectedMember = null;
  let packages = [];
  let products = [];

  const form = el('form', { class: 'retail-grid' });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
  });

  // ---------- Customer ----------

  const mode = select('mode', [
    ['member', text('member')],
    ['newMember', text('newMember')],
    ['walkIn', text('walkIn')],
  ]);

  // Existing member: search by QR code, member id or phone number.
  const lookup = input('lookup', 'text', { autocomplete: 'off' });
  const foundList = el('div', {});
  const selectedText = el('p', { role: 'status' });
  const searchBox = el('div', {}, field('lookup', lookup));
  const findButton = button('find', findMembers);
  searchBox.append(findButton, foundList, selectedText);

  // New member: the fields of the new profile.
  const newMemberFields = el('div', { class: 'retail-fields', hidden: true });
  const inputTypes = { fullName: 'text', phoneNumber: 'text', nationalId: 'text', email: 'email', dateOfBirth: 'date' };
  for (const name of Object.keys(inputTypes)) {
    newMemberFields.append(field(name, input(name, inputTypes[name])));
  }
  newMemberFields.append(field('gender', select('gender', [['MALE', text('MALE')], ['FEMALE', text('FEMALE')]])));

  async function findMembers() {
    try {
      const value = lookup.value.trim();
      // A QR code looks like "FITLIFE:MEMBER:12" or "member:12"; a short number is a member id; else a phone number.
      const qrMatch = /^(?:FITLIFE:MEMBER:|member:)(\d+)$/i.exec(value);
      let query;
      if (qrMatch) {
        query = { memberId: Number(qrMatch[1]) };
      } else if (/^\d{1,8}$/.test(value)) {
        query = { memberId: Number(value) };
      } else {
        query = { phone: value };
      }

      const members = await api.get('/members', { query: query });
      if (members.length === 0) {
        replaceChildren(foundList, text('noData'));
        return;
      }
      const rows = members.map(function (member) {
        const choose = button('selectMember', function () {
          selectMember(member);
        });
        return el('div', { class: 'retail-choice' }, el('span', {}, member.fullName + ' · ' + member.phoneNumber), choose);
      });
      replaceChildren(foundList, ...rows);
    } catch (err) {
      showError(err);
    }
  }

  function selectMember(member) {
    selectedMember = member;
    const tierName = member.tier ? member.tier.tierName : '';
    selectedText.textContent = member.fullName + ' · ' + member.phoneNumber + ' · ' + tierName;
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

  // ---------- Items ----------

  const itemSelect = select('item', []);
  const quantity = input('quantity', 'number', { min: 1, max: 10000, value: 1 });

  // The options of the item list: packages (not for walk-in customers) and product variants.
  // Each option value is "PACKAGE:<id>" or "PRODUCT:<variantId>".
  function fillItems() {
    const options = [];
    if (mode.value !== 'walkIn') {
      for (const pkg of packages) {
        options.push(el('option', { value: 'PACKAGE:' + pkg.packageId }, pkg.packageName + ' · ' + formatCurrency(pkg.price)));
      }
    }
    for (const product of products) {
      for (const variant of product.variants) {
        let stock = variant.quantityOnHand;
        if (!variant.isInStock) {
          stock = text(variant.isStocked ? 'outOfStock' : 'notStocked');
        }
        const label = variantName(product.productName, variant) + ' · ' + formatCurrency(variant.price) + ' · ' + stock;
        options.push(el('option', { value: 'PRODUCT:' + variant.variantId }, label));
      }
    }
    replaceChildren(itemSelect, ...options);
    updateItemFields();
  }

  // A product needs a quantity; a package is always one. A PT package has no assigned PT (PKG-07):
  // the member books any working PT later (UC 2.11).
  function updateItemFields() {
    quantity.disabled = itemSelect.value.startsWith('PACKAGE:');
  }

  const addButton = button('add', function () {
    try {
      const parts = itemSelect.value.split(':');
      const type = parts[0];
      const id = Number(parts[1]);
      if (!parts[1]) {
        return;
      }

      let line;
      if (type === 'PRODUCT') {
        line = { type: 'PRODUCT', variantId: id, quantity: Number(quantity.value) };
        if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
          return;
        }
      } else {
        line = { type: 'PACKAGE', packageId: id };
      }

      state.add(line);
      renderCart();
      invalidate();
    } catch (err) {
      statusText.textContent = err.message;
    }
  });

  // ---------- Cart and totals ----------

  const cart = el('div', {});
  const summary = el('div', { 'aria-live': 'polite' });
  const receipt = el('div', { 'aria-live': 'polite' });
  const statusText = el('p', { role: 'status' });
  const discount = input('discountAmount', 'number', { min: 0, value: 0, step: 1 });

  function lineName(line) {
    if (line.type === 'PACKAGE') {
      const pkg = packages.find((p) => p.packageId === line.packageId);
      return pkg ? pkg.packageName : '';
    }
    for (const product of products) {
      const variant = product.variants.find((v) => v.variantId === line.variantId);
      if (variant) {
        return variantName(product.productName, variant);
      }
    }
    return '';
  }

  function renderCart() {
    const columns = [
      ['name', lineName],
      ['quantity', function (line) { return line.quantity || 1; }],
      ['remove', function (line) {
        return button('remove', function () {
          state.remove(state.lines.indexOf(line));
          renderCart();
          invalidate();
        });
      }],
    ];
    replaceChildren(cart, table(columns, state.lines));
  }

  // Something changed: the draft total must be calculated again.
  function invalidate() {
    if (state.pending) {
      return;
    }
    state.invalidate();
    paidCheckbox.checked = false;
    replaceChildren(summary);
    statusText.textContent = '';
  }

  // Disables every control of the form. Returns a function that puts them back as they were.
  function disableForm() {
    const controls = Array.from(form.querySelectorAll('button,input,select'));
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

  const previewButton = button('preview', async function () {
    const restore = disableForm();
    try {
      const body = { ...customer(), discountAmount: Number(discount.value), lines: state.lines };
      const draft = await api.post('/invoices/preview', { body: body });
      state.setDraft(draft);
      replaceChildren(summary, totals(draft));
      paidCheckbox.checked = false;
      statusText.textContent = '';
    } catch (err) {
      state.draft = null;
      replaceChildren(summary);
      statusText.textContent = err.message;
      showError(err);
    } finally {
      restore(false);
    }
  });

  // ---------- Payment and invoice ----------

  const paymentMethod = select('paymentMethod', ['CASH', 'VNPAY', 'CARD'].map((method) => [method, text(method)]));
  const paidCheckbox = input('paid', 'checkbox');
  const issueButton = button('issue', issueInvoice, true);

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
      request = state.pending || state.request(customer(), paymentMethod.value, Number(discount.value));
    } catch (err) {
      statusText.textContent = err.message;
      return;
    }

    const restore = disableForm();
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
      discount.value = 0;
      replaceChildren(summary);
      renderCart();
      replaceChildren(receipt, invoiceView(result));
      statusText.textContent = text('receipt');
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
        statusText.textContent = text('previewRequired');
      }
      if (!uncertain) {
        paidCheckbox.checked = false;
        replaceChildren(summary);
      }
      showError(err);
    } finally {
      // While a request is pending, the cart must not change.
      restore(Boolean(state.pending));
      if (!state.pending) {
        updateItemFields();
      }
      issueButton.disabled = false;
      issueButton.textContent = text(state.pending ? 'retry' : 'issue');
    }
  }

  // ---------- Page layout and events ----------

  form.append(
    section('customer', field('customer', mode), searchBox, newMemberFields),
    section('products', field('choose', itemSelect), field('quantity', quantity), addButton),
    section('cart', cart, field('discountAmount', discount), previewButton, summary),
    section('paymentMethod', field('paymentMethod', paymentMethod), field('paid', paidCheckbox), issueButton, statusText),
  );
  page.root.append(form, receipt);

  itemSelect.addEventListener('change', updateItemFields);

  mode.addEventListener('change', function () {
    searchBox.hidden = mode.value !== 'member';
    newMemberFields.hidden = mode.value !== 'newMember';
    // A walk-in customer gets no discount.
    discount.disabled = mode.value === 'walkIn';
    if (discount.disabled) {
      discount.value = 0;
    }
    invalidate();
    fillItems();
  });

  discount.addEventListener('input', invalidate);
  newMemberFields.addEventListener('input', invalidate);
  lookup.addEventListener('input', function () {
    selectedMember = null;
    selectedText.textContent = '';
    replaceChildren(foundList);
    invalidate();
  });

  async function loadCatalog() {
    packages = await api.get('/packages');
    products = await all('/products', { branchId: page.user.branchId });
    fillItems();
  }

  async function init() {
    try {
      await loadCatalog();
      renderCart();
    } catch (err) {
      showError(err);
    }
  }

  init();
}
