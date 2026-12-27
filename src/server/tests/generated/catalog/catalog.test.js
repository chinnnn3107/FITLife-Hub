'use strict';
// Unit tests of the catalog module (S5-19, SCRUM-150): one block for each component, with the use case in the test names.
// images.js comes first: its settings are read when the module is loaded. Then the repositories: recordQueries() replaces query() before they are loaded.
const { describe } = require('node:test');

describe('images.js', () => {
  // (UC 2.30 product and package images). Files go to a temp folder.
  const { assert, rejectsWith } = require('../../helpers');
  const { describe, it, before, after } = require('node:test');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fitlife-images-'));
  process.env.IMAGE_UPLOAD_DIR = folder;
  const images = require('../../../src/modules/catalog/images');
  const express = require('express');

  const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]);
  const JPG = Buffer.from([255, 216, 255, 224, 0]);
  const WEBP = Buffer.from('RIFF1234WEBPdata');
  after(() => fs.rmSync(folder, { recursive: true, force: true }));

  describe('store', () => {
    it('saves PNG, JPG and WebP under a random name with the extension of the real type', async () => {
      for (const [buffer, type] of [[PNG, 'png'], [JPG, 'jpg'], [WEBP, 'webp']]) {
        const image = await images.store({ buffer, originalname: 'virus.exe' });
        assert.match(image.imageUrl, new RegExp(`^/uploads/[0-9a-f-]{36}\\.${type}$`));
        const file = path.join(folder, path.basename(image.imageUrl));
        assert.deepEqual(fs.readFileSync(file), buffer);
        await image.remove();
        assert.equal(fs.existsSync(file), false);
        await image.remove(); // a second removal is ignored
      }
    });

    it('refuses a missing file and a file whose bytes are not an image (422)', async () => {
      await rejectsWith(images.store(undefined), 422, 'VALIDATION_ERROR');
      await rejectsWith(images.store({ buffer: Buffer.from('<svg onload=alert(1)>'), mimetype: 'image/png' }), 422, 'VALIDATION_ERROR');
      assert.deepEqual(fs.readdirSync(folder), []);
    });

    it('in production without IMAGE_UPLOAD_DIR the upload is 503', async () => {
      // config/env is frozen, so the module is loaded a second time with a production copy of it.
      const envPath = require.resolve('../../../src/config/env');
      const imagesPath = require.resolve('../../../src/modules/catalog/images');
      const [envModule, imagesModule] = [require.cache[envPath], require.cache[imagesPath]];
      require.cache[envPath] = { ...envModule, exports: { ...envModule.exports, isProd: true } };
      delete require.cache[imagesPath];
      delete process.env.IMAGE_UPLOAD_DIR;
      try {
        const production = require(imagesPath);
        await rejectsWith(production.store({ buffer: PNG }), 503, 'SERVICE_UNAVAILABLE');
      } finally {
        process.env.IMAGE_UPLOAD_DIR = folder;
        require.cache[envPath] = envModule;
        require.cache[imagesPath] = imagesModule;
      }
    });
  });

  describe('receive (BVA: 3 MB)', () => {
    let server;
    before(async () => {
      const app = express();
      app.post('/', images.receive, (req, res) => res.json({ size: req.file ? req.file.size : null }));
      app.use((err, _req, res, _next) => res.status(err.status).json({ code: err.code }));
      server = app.listen(0, '127.0.0.1');
      await new Promise((resolve) => server.once('listening', resolve));
    });
    after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));

    const send = async (...sizes) => {
      const form = new FormData();
      for (const size of sizes) form.append('file', new Blob([Buffer.alloc(size)]), 'a.png');
      const res = await fetch(`http://127.0.0.1:${server.address().port}/`, { method: 'POST', body: form });
      return [res.status, await res.json()];
    };
    const MB3 = 3 * 1024 * 1024;

    it('accepts one byte below 3 MB and refuses one byte above', async () => {
      assert.deepEqual(await send(MB3 - 1), [200, { size: MB3 - 1 }]);
      assert.deepEqual(await send(MB3 + 1), [422, { code: 'VALIDATION_ERROR' }]);
    });

    // The screen says "up to 3 MB", but multer refuses a file as soon as it reaches limits.fileSize.
    it('accepts exactly 3 MB, the maximum shown on the screen', async () => {
      assert.deepEqual(await send(MB3), [200, { size: MB3 }]);
    });

    it('refuses two files in one request', async () => {
      assert.deepEqual(await send(10, 10), [422, { code: 'VALIDATION_ERROR' }]);
    });
  });
});

describe('catalog.repository.js', () => {
  // (): SQL parameters and row mapping, no database.
  const { assert } = require('../../helpers');
  const { describe, it, beforeEach } = require('node:test');
  const db = require('../support').recordQueries();
  const repo = require('../../../src/modules/catalog/catalog.repository');

  const TX = { fake: 'tx' };
  beforeEach(() => db.reset());

  describe('catalog repository: reading', () => {
    it('getProduct, getVariant and getPackage return the mapped row of the id, or undefined', async () => {
      db.reply([{ ProductID: 3, ProductName: 'Whey', ProductType: 'WheyProtein' }]);
      assert.deepEqual(await repo.getProduct(TX, 3), { productId: 3, productName: 'Whey', productType: 'WHEY_PROTEIN' });
      assert.equal(db.last().tx, TX);
      assert.equal(db.value('productId'), 3);
      db.reply([{ PackageID: 2, PackageType: 'GroupClass', Price: '900000' }]);
      assert.deepEqual(await repo.getPackage(null, 2), { packageId: 2, packageType: 'GROUP_CLASS', price: 900000 });
      assert.equal(await repo.getVariant(null, 404), undefined);
      assert.equal(db.value('variantId'), 404);
    });

    it('getVariant locks the row only when it is asked to', async () => {
      await repo.getVariant(TX, 1, true);
      assert.match(db.last().text, /UPDLOCK/);
      await repo.getVariant(TX, 1);
      assert.doesNotMatch(db.last().text, /UPDLOCK/);
    });

    it('UC 2.7: products returns one page and gives each product only its own variants', async () => {
      db.reply([{ Total: 7 }], [{ ProductID: 1, ProductName: 'Whey' }, { ProductID: 2, ProductName: 'Mat' }]);
      db.reply([
        { VariantID: 10, ProductID: 1, Price: '650000', IsInStock: true },
        { VariantID: 11, ProductID: 2, Price: '250000', IsInStock: false },
        { VariantID: 12, ProductID: 1, Price: '700000', IsInStock: true },
      ]);
      const result = await repo.products(null, { q: 'e', productType: 'WheyProtein', branchId: 2, page: 3, pageSize: 2 });
      assert.equal(result.total, 7);
      assert.deepEqual(result.data.map((p) => p.variants.map((v) => v.variantId)), [[10, 12], [11]]);
      assert.equal(result.data[0].variants[0].price, 650000);
      assert.deepEqual(db.calls[0].params, { q: '%e%', productType: 'WheyProtein', includeOffSale: false, skip: 4, pageSize: 2 });
      assert.deepEqual(db.calls[1].params, { productIds: '[1,2]', branchId: 2, includeOffSale: false });
    });

    it('UC 2.7: an empty product list does not read any variant and uses the default page (1, 20)', async () => {
      db.reply([{ Total: 0 }], []);
      assert.deepEqual(await repo.products(null, {}), { data: [], total: 0 });
      assert.equal(db.calls.length, 1);
      assert.deepEqual([db.value('q'), db.value('skip'), db.value('pageSize'), db.value('productType')], ['%%', 0, 20, null]);
    });

    it('productDetails returns the product with its variants, and undefined for an unknown id', async () => {
      db.reply([{ ProductID: 1 }]);
      db.reply([{ VariantID: 5, ProductID: 1 }]);
      assert.deepEqual(await repo.productDetails(null, 1, 2, true), { productId: 1, variants: [{ variantId: 5, productId: 1 }] });
      assert.deepEqual(db.last().params, { productIds: '[1]', branchId: 2, includeOffSale: true });
      assert.equal(await repo.productDetails(null, 404), undefined);
    });
  });

  describe('catalog repository: writing (UC 2.30)', () => {
    it('insertProduct and insertVariant save missing optional fields as NULL', async () => {
      db.reply([{ ProductID: 9 }]);
      assert.deepEqual(await repo.insertProduct(TX, { productName: 'Towel', productType: 'YogaMat' }), { productId: 9 });
      assert.deepEqual(db.last().params, { productName: 'Towel', productType: 'YogaMat', description: null });
      db.reply([{ VariantID: 4, Price: '90000' }]);
      assert.deepEqual(await repo.insertVariant(TX, 9, { price: 90000, isOnSale: true }), { variantId: 4, price: 90000 });
      assert.deepEqual(db.last().params, { productId: 9, size: null, flavour: null, colour: null, price: 90000, imageUrl: null, isOnSale: true });
    });

    it('updateVariant changes only the fields that were sent, false and null included', async () => {
      db.reply([{ VariantID: 4, IsOnSale: false }]);
      assert.deepEqual(await repo.updateVariant(TX, 4, { isOnSale: false, size: null, unknown: 'x' }), { variantId: 4, isOnSale: false });
      assert.match(db.last().text, /SET Size = @size, IsOnSale = @isOnSale WHERE VariantID = @id/);
      assert.deepEqual(db.last().params, { id: 4, size: null, isOnSale: false });
    });

    it('updateProduct without a known field only reads the row again', async () => {
      db.reply([{ ProductID: 9 }]);
      assert.deepEqual(await repo.updateProduct(TX, 9, {}), { productId: 9 });
      assert.doesNotMatch(db.last().text, /UPDATE/);
    });

    it('updatePackageImage saves the address on the package', async () => {
      db.reply([{ PackageID: 2, ImageUrl: '/uploads/a.png' }]);
      assert.equal((await repo.updatePackageImage(null, 2, '/uploads/a.png')).imageUrl, '/uploads/a.png');
      assert.match(db.last().text, /UPDATE dbo\.PACKAGE SET ImageUrl = @imageUrl WHERE PackageID = @id/);
    });
  });
});

describe('catalog.routes.js', () => {
  // (UC 2.7, 2.30): access, validation and answers.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { describe, it, before, after, afterEach } = require('node:test');
  const { startApp } = require('../support');
  const repo = require('../../../src/modules/catalog/catalog.repository');
  const service = require('../../../src/modules/catalog/catalog.service');
  const images = require('../../../src/modules/catalog/images');
  const routes = require('../../../src/modules/catalog/catalog.routes');

  let api;
  before(async () => { api = await startApp((app) => app.use(routes)); });
  after(() => api.stop());
  afterEach(() => restoreFakes());

  const PRODUCT = { productName: 'Towel', productType: 'YOGA_MAT', variants: [{ price: 90000 }] };

  describe('UC 2.7: reading products', () => {
    it('is public and answers one page with its meta', async () => {
      let filters;
      useFakes(repo, { products: async (_tx, f) => { filters = f; return { data: [{ productId: 1 }], total: 41 }; } });
      const res = await api.call('GET', '/products?page=2&pageSize=20&branchId=3');
      assert.equal(res.status, 200);
      assert.deepEqual(res.meta, { page: 2, pageSize: 20, totalItems: 41, totalPages: 3 });
      assert.equal(filters.branchId, 3);
      assert.equal(filters.includeOffSale, false);
    });

    it('off-sale products are for the Admin only: 401, 403, 200', async () => {
      useFakes(repo, { products: async () => ({ data: [], total: 0 }) });
      assert.equal((await api.call('GET', '/products?includeOffSale=true')).status, 401);
      assert.equal((await api.call('GET', '/products?includeOffSale=true', { role: 'RECEPTIONIST' })).status, 403);
      assert.equal((await api.call('GET', '/products?includeOffSale=true', { role: 'ADMIN' })).status, 200);
    });

    it('BVA: pageSize 100 is accepted; 0 and 101 are 422', async () => {
      useFakes(repo, { products: async () => ({ data: [], total: 0 }) });
      for (const [size, status] of [[0, 422], [1, 200], [100, 200], [101, 422]]) {
        assert.equal((await api.call('GET', `/products?pageSize=${size}`)).status, status, `pageSize ${size}`);
      }
    });

    it('one product: 200 with variants on sale, 404 when it is unknown or has none', async () => {
      const found = { 1: { productId: 1, variants: [{ variantId: 1 }] }, 2: { productId: 2, variants: [] } };
      useFakes(repo, { productDetails: async (_tx, id) => found[id] });
      assert.equal((await api.call('GET', '/products/1')).data.productId, 1);
      assert.equal((await api.call('GET', '/products/2')).status, 404);
      assert.equal((await api.call('GET', '/products/3')).code, 'NOT_FOUND');
    });
  });

  describe('UC 2.30: changing products', () => {
    it('every change needs the Admin: 401 without a login, 403 for a Branch Manager', async () => {
      const changes = [['POST', '/products'], ['PATCH', '/products/1'], ['POST', '/products/1/variants'], ['PATCH', '/product-variants/1'],
        ['PUT', '/product-variants/1/image'], ['PUT', '/packages/1/image']];
      for (const [method, path] of changes) {
        assert.equal((await api.call(method, path, { body: {} })).status, 401, path);
        assert.equal((await api.call(method, path, { role: 'BRANCH_MANAGER', body: {} })).status, 403, path);
      }
    });

    it('creates a product (201); the variant is on sale by default and the type is the database value', async () => {
      let body;
      useFakes(service, { createProduct: async (b) => { body = b; return { productId: 9 }; } });
      const res = await api.call('POST', '/products', { role: 'ADMIN', body: PRODUCT });
      assert.equal(res.status, 201);
      assert.deepEqual(res.data, { productId: 9 });
      assert.equal(body.productType, 'YogaMat');
      assert.equal(body.variants[0].isOnSale, true);
    });

    it('refuses a blank name, no variant, and a price of 0 (422) before the service', async () => {
      let reached = false;
      useFakes(service, { createProduct: async () => { reached = true; } });
      for (const wrong of [{ productName: ' ' }, { variants: [] }, { variants: [{ price: 0 }] }, { variants: [{ price: 1.5 }] }]) {
        assert.equal((await api.call('POST', '/products', { role: 'ADMIN', body: { ...PRODUCT, ...wrong } })).status, 422, JSON.stringify(wrong));
      }
      assert.equal(reached, false);
    });

    it('updates a product, adds a variant and updates a variant; an empty change is 422', async () => {
      useFakes(service, {
        updateProduct: async (id, b) => ({ id, ...b }),
        addVariant: async (id, b) => ({ id, price: b.price }),
        updateVariant: async (id, b) => ({ id, ...b }),
      });
      assert.deepEqual((await api.call('PATCH', '/products/1', { role: 'ADMIN', body: { productName: 'A' } })).data, { id: 1, productName: 'A' });
      const added = await api.call('POST', '/products/1/variants', { role: 'ADMIN', body: { price: 5 } });
      assert.deepEqual([added.status, added.data], [201, { id: 1, price: 5 }]);
      assert.deepEqual((await api.call('PATCH', '/product-variants/7', { role: 'ADMIN', body: { isOnSale: false } })).data, { id: 7, isOnSale: false });
      assert.equal((await api.call('PATCH', '/product-variants/7', { role: 'ADMIN', body: {} })).status, 422);
    });
  });

  describe('UC 2.30, 2.9: images', () => {
    const form = () => { const f = new FormData(); f.append('file', new Blob(['x']), 'a.png'); return f; };
    for (const [path, saver] of [['/product-variants/1/image', 'variant'], ['/packages/1/image', 'package']]) {
      const fakeSave = (save) => {
        useFakes(repo, { getVariant: async () => ({ variantId: 1 }), getPackage: async () => ({ packageId: 1 }), updatePackageImage: save });
        useFakes(service, { updateVariant: save });
      };

      it(`${saver}: the new address is saved and returned`, async () => {
        let saved = false;
        fakeSave(async () => { saved = true; });
        useFakes(images, { store: async (file) => { assert.equal(file.size, 1); return { imageUrl: '/uploads/a.png', remove: async () => {} }; } });
        const res = await api.call('PUT', path, { role: 'ADMIN', form: form() });
        assert.deepEqual([res.status, res.data, saved], [200, { imageUrl: '/uploads/a.png' }, true]);
      });

      it(`${saver}: the file is deleted again when the address cannot be saved`, async () => {
        let removed = false;
        fakeSave(async () => { throw new Error('database'); });
        useFakes(images, { store: async () => ({ imageUrl: '/uploads/a.png', remove: async () => { removed = true; } }) });
        assert.equal((await api.call('PUT', path, { role: 'ADMIN', form: form() })).status, 500);
        assert.equal(removed, true);
      });

      it(`${saver}: an unknown id is 404 and no file is stored`, async () => {
        let stored = false;
        useFakes(repo, { getVariant: async () => undefined, getPackage: async () => undefined });
        useFakes(images, { store: async () => { stored = true; } });
        assert.equal((await api.call('PUT', path, { role: 'ADMIN', form: form() })).status, 404);
        assert.equal(stored, false);
      });
    }
  });
});

describe('catalog.service.js', () => {
  // (UC 2.30).
  const { assert, rejectsWith, fakeTransaction, useFakes, restoreFakes } = require('../../helpers');
  const { describe, it, beforeEach, afterEach } = require('node:test');
  const unitOfWork = require('../../../src/db/unitOfWork');
  const repo = require('../../../src/modules/catalog/catalog.repository');
  const service = require('../../../src/modules/catalog/catalog.service');

  beforeEach(() => useFakes(unitOfWork, { withTransaction: fakeTransaction }));
  afterEach(() => restoreFakes());

  describe('UC 2.30: the Admin manages products', () => {
    it('creates the product and every variant in one transaction, and returns them with the off-sale ones', async () => {
      const saved = [];
      let detail;
      useFakes(repo, {
        insertProduct: async (tx, body) => { assert.deepEqual(tx, { fake: 'tx' }); return { productId: 9, productName: body.productName }; },
        insertVariant: async (tx, productId, variant) => saved.push([productId, variant.price]),
        productDetails: async (...args) => { detail = args; return { productId: 9, variants: [{}, {}] }; },
      });
      const product = await service.createProduct({ productName: 'Towel', variants: [{ price: 1 }, { price: 2 }] });
      assert.deepEqual(saved, [[9, 1], [9, 2]]);
      assert.equal(product.variants.length, 2);
      assert.deepEqual(detail, [{ fake: 'tx' }, 9, null, true]);
    });

    it('a variant that cannot be saved fails the whole creation', async () => {
      let read = false;
      useFakes(repo, {
        insertProduct: async () => ({ productId: 9 }),
        insertVariant: async () => { throw new Error('constraint'); },
        productDetails: async () => { read = true; },
      });
      await assert.rejects(service.createProduct({ variants: [{ price: 1 }] }), /constraint/);
      assert.equal(read, false);
    });

    it('updateProduct, addVariant and updateVariant change an existing record', async () => {
      useFakes(repo, {
        getProduct: async () => ({ productId: 9 }),
        getVariant: async (_tx, _id, lock) => { assert.equal(lock, true); return { variantId: 4 }; },
        updateProduct: async (_tx, id, body) => ({ id, ...body }),
        insertVariant: async (_tx, productId, body) => ({ productId, ...body }),
        updateVariant: async (_tx, id, body) => ({ id, ...body }),
      });
      assert.deepEqual(await service.updateProduct(9, { productName: 'New' }), { id: 9, productName: 'New' });
      assert.deepEqual(await service.addVariant(9, { price: 5 }), { productId: 9, price: 5 });
      assert.deepEqual(await service.updateVariant(4, { isOnSale: false }), { id: 4, isOnSale: false });
    });

    it('an unknown product or variant is 404 and nothing is written', async () => {
      let written = 0;
      const write = async () => { written += 1; };
      useFakes(repo, { getProduct: async () => undefined, getVariant: async () => undefined, updateProduct: write, insertVariant: write, updateVariant: write });
      await rejectsWith(service.updateProduct(1, {}), 404, 'NOT_FOUND');
      await rejectsWith(service.addVariant(1, {}), 404, 'NOT_FOUND');
      await rejectsWith(service.updateVariant(1, {}), 404, 'NOT_FOUND');
      assert.equal(written, 0);
    });
  });
});
