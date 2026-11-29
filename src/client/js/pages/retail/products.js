// Products page (UC 2.7, UC 2.30): the Admin sees every product and edits products, variants and images.
import { start, api, el, replaceChildren, text, input, select, field, section, button, branchSelector, all, formatCurrency, showError, action, variantName } from './ui.js';

// On its own page the module mounts the shell itself; the merged screen
// "Gói, sản phẩm & kho" (pages/management/catalog.html, <body data-retail-hub>) calls setUpProductsPage() with its own section.
if (!document.body.hasAttribute('data-retail-hub')) {
  const page = start('products', ['ADMIN']);
  if (page) {
    setUpProductsPage(page);
  }
}

export function setUpProductsPage(page) {
  const isAdmin = page.user && page.user.role === 'ADMIN';
  const toolbar = el('div', { class: 'retail-toolbar' });
  const list = el('div', { class: 'retail-cards' });
  const editors = el('div', {});
  const search = input('q');
  const refresh = button('refresh', function () {
    action(refresh, loadProducts);
  });
  let branchSelect;

  page.root.append(el('p', {}, text('counterOnly')), toolbar, list, editors);

  // ---------- The product list ----------

  async function loadProducts() {
    const products = await all('/products', {
      q: search.value,
      branchId: branchSelect.value || undefined,
      includeOffSale: isAdmin || undefined,
    });
    if (products.length === 0) {
      replaceChildren(list, text('noData'));
      return;
    }
    replaceChildren(list, ...products.map(productCard));
  }

  function productCard(product) {
    const card = section('products', el('h3', {}, product.productName), el('p', {}, product.description || ''));
    if (isAdmin) {
      card.append(button('editProduct', function () { showProductForm(product); }));
    }
    for (const variant of product.variants) {
      card.append(variantBox(product, variant));
    }
    if (isAdmin) {
      card.append(button('addVariant', function () { showVariantForm(product, null); }));
    }
    return card;
  }

  function variantBox(product, variant) {
    const box = el('article', { class: 'retail-section' });

    if (variant.imageUrl) {
      const image = el('img', { src: variant.imageUrl, alt: product.productName, class: 'retail-image', loading: 'lazy' });
      image.addEventListener('error', function () {
        image.hidden = true; // a broken image is hidden
      });
      box.append(image);
    }

    box.append(el('p', {}, variantName('', variant)));
    box.append(el('strong', {}, formatCurrency(variant.price)));

    // With a branch chosen, show the stock of that branch.
    if (branchSelect.value) {
      let stockKey = 'notStocked';
      if (variant.isInStock) {
        stockKey = 'stock';
      } else if (variant.isStocked) {
        stockKey = 'outOfStock';
      }
      box.append(el('p', { class: variant.isInStock ? '' : 'retail-low' }, text(stockKey)));
    }

    if (isAdmin) {
      box.append(button('editVariant', function () { showVariantForm(product, variant); }));
    }
    return box;
  }

  function closeEditorAndReload() {
    replaceChildren(editors);
    return loadProducts();
  }

  function showEditor(panel) {
    replaceChildren(editors, panel);
    editors.scrollIntoView({ behavior: 'smooth' });
  }

  // ---------- Product form (new product, or edit when product is given) ----------

  function showProductForm(product) {
    const form = el('form', {});
    const name = input('productName', 'text', { required: true, maxlength: 100, value: product ? product.productName : '' });
    const typeOptions = ['WHEY_PROTEIN', 'WATER_BOTTLE', 'YOGA_MAT'].map(function (type) {
      return [type, text(type)];
    });
    const type = select('productType', typeOptions);
    type.value = product ? product.productType : 'WHEY_PROTEIN';
    const description = el('textarea', { name: 'description', maxlength: 500 });
    description.value = product ? product.description || '' : '';

    form.append(field('name', name), field('productType', type), field('description', description));

    // A new product is created together with its first variant.
    let firstVariant = null;
    if (!product) {
      firstVariant = variantFields(null);
      form.append(firstVariant.node);
    }

    const save = el('button', { class: 'btn btn--primary', type: 'submit' }, text('save'));
    form.append(save);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      action(save, async function () {
        const body = { productName: name.value, productType: type.value, description: description.value || null };
        if (product) {
          await api.patch('/products/' + product.productId, { body: body });
        } else {
          body.variants = [firstVariant.value()];
          await api.post('/products', { body: body });
        }
        await closeEditorAndReload();
      });
    });

    showEditor(section(product ? 'editProduct' : 'newProduct', form));
  }

  // ---------- Variant fields and form ----------

  // The inputs of a variant. Returns { node, value() }.
  function variantFields(variant) {
    const node = el('div', { class: 'retail-fields' });
    const textLimits = { size: 20, flavour: 50, colour: 20 };
    const controls = {};

    for (const name of ['size', 'flavour', 'colour']) {
      const value = variant && variant[name] ? variant[name] : '';
      controls[name] = input(name, 'text', { value: value, maxlength: textLimits[name] });
      node.append(field(name, controls[name]));
    }

    const priceValue = variant ? variant.price : '';
    controls.price = input('price', 'number', { value: priceValue, min: 1, max: 1000000000000, step: 1, required: true });
    node.append(field('price', controls.price));

    const onSale = input('isOnSale', 'checkbox');
    onSale.checked = variant ? variant.isOnSale : true;
    node.append(field('onSale', onSale));

    function value() {
      return {
        size: controls.size.value || null,
        flavour: controls.flavour.value || null,
        colour: controls.colour.value || null,
        price: Number(controls.price.value),
        isOnSale: onSale.checked,
      };
    }
    return { node: node, value: value };
  }

  function showVariantForm(product, variant) {
    const fields = variantFields(variant);
    const form = el('form', {}, fields.node);
    const save = el('button', { type: 'submit', class: 'btn btn--primary' }, text('save'));
    form.append(save);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      action(save, async function () {
        if (variant) {
          await api.patch('/product-variants/' + variant.variantId, { body: fields.value() });
        } else {
          await api.post('/products/' + product.productId + '/variants', { body: fields.value() });
        }
        await closeEditorAndReload();
      });
    });

    const panel = section(variant ? 'editVariant' : 'addVariant', el('p', {}, product.productName), form);

    // An existing variant can get an image.
    if (variant) {
      const imageInput = input('file', 'file', { accept: 'image/png,image/jpeg,image/webp' });
      const upload = button('upload', function () {
        action(upload, async function () {
          const body = new FormData();
          if (imageInput.files[0]) {
            body.append('file', imageInput.files[0]);
          }
          await api.put('/product-variants/' + variant.variantId + '/image', { body: body });
          await loadProducts();
        });
      });
      panel.append(field('image', imageInput), el('p', {}, text('chooseImage')), upload);
    }

    showEditor(panel);
  }

  // ---------- Start ----------

  async function init() {
    try {
      branchSelect = await branchSelector(page.user, { allowAll: true });
      toolbar.append(field('branch', branchSelect), field('search', search), refresh);
      branchSelect.addEventListener('change', function () {
        action(refresh, loadProducts);
      });
      if (isAdmin) {
        toolbar.append(button('newProduct', function () { showProductForm(null); }));
      }
      await loadProducts();
    } catch (err) {
      showError(err);
    }
  }

  init();
}
