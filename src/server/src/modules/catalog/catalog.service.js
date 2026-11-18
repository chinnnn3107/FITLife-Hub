"use strict";
// Business rules of the retail catalog (UC 2.30): only the Admin calls these functions (see catalog.routes.js).
const catalogRepository = require("./catalog.repository");
const unitOfWork = require("../../db/unitOfWork");
const { notFound } = require("../../shared/errors");

// POST /products: creates the product and its first variants in one transaction.
async function createProduct(body) {
  return unitOfWork.withTransaction(async function (tx) {
    const product = await catalogRepository.insertProduct(tx, body);
    for (const variant of body.variants)
      await catalogRepository.insertVariant(tx, product.productId, variant);
    // Return the product with all its variants, also the off-sale ones.
    return catalogRepository.productDetails(tx, product.productId, null, true);
  });
}

// PATCH /products/{id}
async function updateProduct(productId, body) {
  return unitOfWork.withTransaction(async function (tx) {
    const product = await catalogRepository.getProduct(tx, productId);
    if (!product) throw notFound("product");
    return catalogRepository.updateProduct(tx, productId, body);
  });
}

// POST /products/{id}/variants
async function addVariant(productId, body) {
  return unitOfWork.withTransaction(async function (tx) {
    const product = await catalogRepository.getProduct(tx, productId);
    if (!product) throw notFound("product");

    return catalogRepository.insertVariant(tx, productId, body);
  });
}

// PATCH /product-variants/{id}
async function updateVariant(variantId, body) {
  return unitOfWork.withTransaction(async function (tx) {
    const variant = await catalogRepository.getVariant(tx, variantId, true);
    if (!variant) throw notFound("variant");

    return catalogRepository.updateVariant(tx, variantId, body);
  });
}

module.exports = { createProduct, updateProduct, addVariant, updateVariant };
