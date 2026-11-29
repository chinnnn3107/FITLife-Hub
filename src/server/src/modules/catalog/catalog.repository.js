"use strict";
// SQL of the retail catalog: products, product variants and the image of a package.
// Every function takes `tx`: the transaction to use, or null to use the connection pool.
const { query } = require("../../db/unitOfWork");
const { rows, camel } = require("../../shared/salesUtils");

// ---------- Read ----------

async function getProduct(tx, productId) {
  const result = await query(
    tx,
    "SELECT * FROM dbo.PRODUCT WHERE ProductID = @productId",
    { productId: productId },
  );
  return rows(result)[0];
}

// lock = true keeps the row locked until the transaction ends, so nobody changes it at the same time.
async function getVariant(tx, variantId, lock) {
  const lockHint = lock ? "WITH (UPDLOCK, HOLDLOCK)" : "";
  const result = await query(
    tx,
    `SELECT * FROM dbo.PRODUCT_VARIANT ${lockHint} WHERE VariantID = @variantId`,
    {
      variantId: variantId,
    },
  );
  return rows(result)[0];
}

async function getPackage(tx, packageId) {
  const result = await query(
    tx,
    "SELECT * FROM dbo.PACKAGE WHERE PackageID = @packageId",
    { packageId: packageId },
  );
  return rows(result)[0];
}

// The variants of some products, with the stock of one branch (branchId may be null: no stock).
// Every variant gets isStocked (the branch sells it) and isInStock (quantity above 0).
async function getVariantsOfProducts(tx, productIds, branchId, includeOffSale) {
  const sql = `
    SELECT v.*, i.QuantityOnHand, i.MinimumQuantity,
           CAST(CASE WHEN i.VariantID IS NOT NULL THEN 1 ELSE 0 END AS bit) AS IsStocked,
           CAST(CASE WHEN i.QuantityOnHand > 0 THEN 1 ELSE 0 END AS bit) AS IsInStock
    FROM dbo.PRODUCT_VARIANT v
    LEFT JOIN dbo.BRANCH_INVENTORY i ON i.VariantID = v.VariantID AND i.BranchID = @branchId
    WHERE v.ProductID IN (SELECT CAST(value AS int) FROM OPENJSON(@productIds))
      AND (@includeOffSale = 1 OR v.IsOnSale = 1)
    ORDER BY v.VariantID`;
  const result = await query(tx, sql, {
    productIds: JSON.stringify(productIds),
    branchId: branchId,
    includeOffSale: includeOffSale,
  });
  return rows(result);
}

// GET /products: one page of products, each with its variants.
// Returns { data: [products], total: number of products of every page }.
async function products(tx, filters) {
  const q = filters.q || "";
  const productType = filters.productType || null;
  const branchId = filters.branchId || null;
  const includeOffSale = filters.includeOffSale || false;
  const page = filters.page || 1;
  const pageSize = filters.pageSize || 20;

  // A product is listed when at least one of its variants is on sale (or includeOffSale is true).
  const where = `
    p.ProductName LIKE @q
    AND (@productType IS NULL OR p.ProductType = @productType)
    AND (@includeOffSale = 1 OR EXISTS (
      SELECT 1 FROM dbo.PRODUCT_VARIANT v WHERE v.ProductID = p.ProductID AND v.IsOnSale = 1))`;

  const sql = `
    SELECT COUNT(*) AS Total FROM dbo.PRODUCT p WHERE ${where};
    SELECT p.* FROM dbo.PRODUCT p WHERE ${where}
    ORDER BY p.ProductID
    OFFSET @skip ROWS FETCH NEXT @pageSize ROWS ONLY;`;

  const result = await query(tx, sql, {
    q: "%" + q + "%",
    productType: productType,
    includeOffSale: includeOffSale,
    skip: (page - 1) * pageSize,
    pageSize: pageSize,
  });

  const total = result.recordsets[0][0].Total;
  const productList = result.recordsets[1].map(camel);

  // Read the variants of all the products in one query (not one query per product).
  if (productList.length > 0) {
    const productIds = productList.map((p) => p.productId);
    const variants = await getVariantsOfProducts(
      tx,
      productIds,
      branchId,
      includeOffSale,
    );
    for (const p of productList)
      p.variants = variants.filter((v) => v.productId === p.productId);
  }

  return { data: productList, total: total };
}

// GET /products/{id}: one product with its variants, or undefined.
async function productDetails(tx, productId, branchId, includeOffSale) {
  const product = await getProduct(tx, productId);
  if (!product) return undefined;

  product.variants = await getVariantsOfProducts(
    tx,
    [productId],
    branchId || null,
    includeOffSale || false,
  );
  return product;
}

// ---------- Write ----------

async function insertProduct(tx, data) {
  const sql = `
    INSERT dbo.PRODUCT (ProductName, ProductType, Description)
    OUTPUT inserted.*
    VALUES (@productName, @productType, @description)`;
  const result = await query(tx, sql, {
    productName: data.productName,
    productType: data.productType,
    description: data.description ?? null,
  });
  return rows(result)[0];
}

async function insertVariant(tx, productId, data) {
  const sql = `
    INSERT dbo.PRODUCT_VARIANT (ProductID, Size, Flavour, Colour, Price, ImageUrl, IsOnSale)
    OUTPUT inserted.*
    VALUES (@productId, @size, @flavour, @colour, @price, @imageUrl, @isOnSale)`;
  const result = await query(tx, sql, {
    productId: productId,
    size: data.size ?? null,
    flavour: data.flavour ?? null,
    colour: data.colour ?? null,
    price: data.price,
    imageUrl: data.imageUrl ?? null,
    isOnSale: data.isOnSale,
  });
  return rows(result)[0];
}

// Updates only the fields that were sent. `columns` lists the columns that may change:
// { apiFieldName: 'DatabaseColumn' }.
async function updateRow(tx, table, idColumn, idValue, columns, data) {
  const setParts = [];
  const params = { id: idValue };
  for (const field of Object.keys(columns)) {
    if (data[field] !== undefined) {
      setParts.push(columns[field] + " = @" + field);
      params[field] = data[field];
    }
  }
  // UPDATE first, then read the row again. (OUTPUT inserted.* cannot be used: some tables, such as PACKAGE,
  // have triggers, and SQL Server refuses OUTPUT on a table with a trigger.)
  let sql = "";
  if (setParts.length > 0)
    sql = `UPDATE dbo.${table} SET ${setParts.join(", ")} WHERE ${idColumn} = @id;`;
  sql = sql + `SELECT * FROM dbo.${table} WHERE ${idColumn} = @id;`;
  const result = await query(tx, sql, params);
  return rows(result)[0];
}

function updateProduct(tx, productId, data) {
  const columns = {
    productName: "ProductName",
    productType: "ProductType",
    description: "Description",
  };
  return updateRow(tx, "PRODUCT", "ProductID", productId, columns, data);
}

function updateVariant(tx, variantId, data) {
  const columns = {
    size: "Size",
    flavour: "Flavour",
    colour: "Colour",
    price: "Price",
    imageUrl: "ImageUrl",
    isOnSale: "IsOnSale",
  };
  return updateRow(
    tx,
    "PRODUCT_VARIANT",
    "VariantID",
    variantId,
    columns,
    data,
  );
}

function updatePackageImage(tx, packageId, imageUrl) {
  return updateRow(
    tx,
    "PACKAGE",
    "PackageID",
    packageId,
    { imageUrl: "ImageUrl" },
    { imageUrl: imageUrl },
  );
}

module.exports = {
  getProduct,
  getVariant,
  getPackage,
  products,
  productDetails,
  insertProduct,
  insertVariant,
  updateProduct,
  updateVariant,
  updatePackageImage,
};
