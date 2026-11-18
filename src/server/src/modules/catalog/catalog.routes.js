"use strict";
// Endpoints of the retail catalog (API Contract v1.2, Table 14; UC 2.7, UC 2.30).
// Reading products is public. Every change is for the Admin only.
// The package list and package changes are in the catalogue module (/packages); only the package image is here.
const { Router } = require("express");
const schemas = require("../../shared/salesSchemas");
const { validate } = require("../../middleware/validate");
const { authenticate, allow } = require("../../middleware/authenticate");
const { ok, created } = require("../../shared/response");
const { notFound } = require("../../shared/errors");
const { pageMeta } = require("../../shared/salesUtils");
const catalogRepository = require("./catalog.repository");
const catalogService = require("./catalog.service");
const images = require("./images");

const router = Router();
const onlyAdmin = allow("ADMIN");

const productIdParams = schemas.z.object({ productId: schemas.id });
const variantIdParams = schemas.z.object({ variantId: schemas.id });
const packageIdParams = schemas.z.object({ packageId: schemas.id });

// Everybody may read the products on sale. Off-sale products (?includeOffSale=true) are for the Admin only.
function checkOffSaleAccess(req, res, next) {
  if (!req.validatedQuery.includeOffSale) return next();

  authenticate(req, res, function (err) {
    if (err) return next(err);

    onlyAdmin(req, res, next);
  });
}

// GET /products
async function listProducts(req, res) {
  const filters = req.validatedQuery;
  const result = await catalogRepository.products(null, filters);
  ok(res, result.data, pageMeta(filters.page, filters.pageSize, result.total));
}

// GET /products/{productId}
async function getProduct(req, res) {
  const filters = req.validatedQuery;
  const product = await catalogRepository.productDetails(
    null,
    req.params.productId,
    filters.branchId,
    filters.includeOffSale,
  );
  // A product without any variant on sale is hidden like a product that does not exist.
  if (!product || product.variants.length === 0) throw notFound("product");

  ok(res, product);
}

// POST /products
async function createProduct(req, res) {
  const product = await catalogService.createProduct(req.body);
  created(res, product);
}

// PATCH /products/{productId}
async function updateProduct(req, res) {
  const product = await catalogService.updateProduct(
    req.params.productId,
    req.body,
  );
  ok(res, product);
}

// POST /products/{productId}/variants
async function addVariant(req, res) {
  const variant = await catalogService.addVariant(
    req.params.productId,
    req.body,
  );
  created(res, variant);
}

// PATCH /product-variants/{variantId}
async function updateVariant(req, res) {
  const variant = await catalogService.updateVariant(
    req.params.variantId,
    req.body,
  );
  ok(res, variant);
}

// PUT /product-variants/{variantId}/image
async function uploadVariantImage(req, res) {
  const variantId = req.params.variantId;
  const variant = await catalogRepository.getVariant(null, variantId);
  if (!variant) throw notFound("variant");

  const image = await images.store(req.file);
  try {
    await catalogService.updateVariant(variantId, { imageUrl: image.imageUrl });
  } catch (err) {
    await image.remove(); // the URL was not saved, so the file is not needed
    throw err;
  }
  ok(res, { imageUrl: image.imageUrl });
}

// PUT /packages/{packageId}/image
async function uploadPackageImage(req, res) {
  const packageId = req.params.packageId;
  const pkg = await catalogRepository.getPackage(null, packageId);
  if (!pkg) throw notFound("package");

  const image = await images.store(req.file);
  try {
    await catalogRepository.updatePackageImage(null, packageId, image.imageUrl);
  } catch (err) {
    await image.remove();
    throw err;
  }
  ok(res, { imageUrl: image.imageUrl });
}

router.get(
  "/products",
  validate({ query: schemas.list }),
  checkOffSaleAccess,
  listProducts,
);
router.get(
  "/products/:productId",
  validate({ params: productIdParams, query: schemas.list }),
  checkOffSaleAccess,
  getProduct,
);
router.post(
  "/products",
  authenticate,
  onlyAdmin,
  validate({ body: schemas.product }),
  createProduct,
);
router.patch(
  "/products/:productId",
  authenticate,
  onlyAdmin,
  validate({ params: productIdParams, body: schemas.productPatch }),
  updateProduct,
);
router.post(
  "/products/:productId/variants",
  authenticate,
  onlyAdmin,
  validate({ params: productIdParams, body: schemas.variant }),
  addVariant,
);
router.patch(
  "/product-variants/:variantId",
  authenticate,
  onlyAdmin,
  validate({ params: variantIdParams, body: schemas.variantPatch }),
  updateVariant,
);
router.put(
  "/product-variants/:variantId/image",
  authenticate,
  onlyAdmin,
  validate({ params: variantIdParams }),
  images.receive,
  uploadVariantImage,
);
router.put(
  "/packages/:packageId/image",
  authenticate,
  onlyAdmin,
  validate({ params: packageIdParams }),
  images.receive,
  uploadPackageImage,
);

module.exports = router;
