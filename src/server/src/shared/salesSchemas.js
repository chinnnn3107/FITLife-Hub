"use strict";
// Validation rules (zod schemas) of the retail requests: products, packages, checkout, invoices and reports.
// The middleware validate() checks a request with these rules and answers 422 when a field is wrong.
const { z } = require("zod");
const { ProductType, PackageType, PaymentMethod, Gender } = require("./enums");
const { today } = require("./salesUtils");

// ---------- Basic values ----------

// A database identifier: a whole number from 1 to the largest SQL int.
const id = z.coerce.number().int().positive().max(2147483647);

// An amount of money in VND: a whole number, never a decimal.
const money = z.number().int().min(0).max(1000000000000);

// A date "yyyy-MM-dd".
const date = z.iso.date();

// Paging of a list: ?page=1&pageSize=20
const page = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

// A query parameter "true" or "false" changed into a real boolean.
const booleanText = z.enum(["true", "false"]).transform(function (text) {
  return text === "true";
});

// Optional text: an empty text is saved as null.
function optionalText(maxLength) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .transform(function (text) {
      return text || null;
    });
}

// An image address: an https link, or a file uploaded to /uploads/.
const imageUrl = z
  .union([
    z.url().refine((link) => link.startsWith("https://"), "HTTPS URL required"),
    z.string().regex(/^\/uploads\/[A-Za-z0-9/_\-.]+$/),
  ])
  .nullable();

// The product type is sent with the API value (WHEY_PROTEIN) and saved with the database value (WheyProtein).
const productType = z.enum(ProductType.values).transform(ProductType.toDb);

// Wraps a schema so that an empty body {} is refused.
function notEmpty(schema) {
  return schema.refine(
    (body) => Object.keys(body).length > 0,
    "Provide at least one field",
  );
}

// ---------- Product list: GET /products, GET /branches/{id}/inventory ----------

const list = z.object({
  ...page,
  q: z.string().max(100).optional(),
  productType: productType.optional(),
  branchId: id.optional(),
  includeOffSale: booleanText.default(false),
  belowMinimum: booleanText.optional(),
});

// ---------- Products and variants ----------

const variantFields = {
  size: optionalText(20).optional(),
  flavour: optionalText(50).optional(),
  colour: optionalText(20).optional(),
  price: money.refine((price) => price > 0),
  imageUrl: imageUrl.optional(),
  isOnSale: z.boolean(),
};

// A new variant is on sale unless the Admin says otherwise.
const variant = z.object({
  ...variantFields,
  isOnSale: z.boolean().default(true),
});

const product = z.object({
  productName: z.string().trim().min(1).max(100),
  productType: productType,
  description: z.string().trim().max(500).nullable().optional(),
  variants: z.array(variant).min(1).max(100),
});

const variantPatch = notEmpty(z.object(variantFields).partial());
const productPatch = notEmpty(product.omit({ variants: true }).partial());

// ---------- Packages ----------

const packageFields = {
  packageName: z.string().trim().min(1).max(100),
  durationDays: z.number().int().min(1).max(3650),
  packageType: z.enum(PackageType.values),
  totalSessions: z.number().int().positive().max(10000).nullable(),
  price: variantFields.price,
  isOnSale: z.boolean(),
  imageUrl: imageUrl.optional(),
};

// PKG-02: PT and Spa packages have a number of sessions.
const packageSchema = z
  .object({ ...packageFields, isOnSale: z.boolean().default(true) })
  .refine(function (pkg) {
    const hasQuota = pkg.packageType === "PT" || pkg.packageType === "SPA";
    return hasQuota === (pkg.totalSessions !== null);
  }, "Sessions are required only for PT and Spa");

const packagePatch = notEmpty(z.object(packageFields).partial());

// ---------- Checkout: POST /invoices/preview and POST /invoices ----------

// A new customer created at the counter (UC 2.1).
const newMember = z.object({
  fullName: z.string().trim().min(1).max(100),
  phoneNumber: z.string().regex(/^\+?\d{9,15}$/),
  nationalId: z.string().regex(/^\d{12}$/, "National ID (CCCD) must have 12 digits."),
  gender: z.enum(Gender.values),
  // Checked here (not only in the service) so the 422 names the field and the counter can highlight it.
  dateOfBirth: date.refine(
    (day) => day >= "1900-01-01" && day <= today(),
    "Date of birth must be a past date.",
  ),
  email: z.email().max(100),
});

// One line of the cart: a product variant or a package.
const productLine = z.object({
  type: z.literal("PRODUCT"),
  variantId: id,
  quantity: z.number().int().positive().max(10000),
});
const packageLine = z.object({
  type: z.literal("PACKAGE"),
  packageId: id, // a PT package has no assigned PT (PKG-07)
  quantity: z.literal(1).optional(),
});
const line = z.discriminatedUnion("type", [productLine, packageLine]);

const cartFields = {
  memberId: id.optional(),
  newMember: newMember.optional(),
  discountAmount: money.default(0),
  lines: z.array(line).min(1).max(100),
};

// The customer is an existing member, a new member or a walk-in customer, never two of them.
function oneCustomerOnly(cart) {
  return !(cart.memberId && cart.newMember);
}

const preview = z
  .object(cartFields)
  .refine(oneCustomerOnly, "Choose memberId or newMember");

const checkout = z
  .object({
    ...cartFields,
    paymentMethod: z.enum(PaymentMethod.values),
    expectedTotalAmount: money,
  })
  .refine(oneCustomerOnly, "Choose memberId or newMember");

// ---------- Invoice list and reports ----------

const dateFilters = {
  from: date.optional(),
  to: date.optional(),
  date: date.optional(),
  branchId: id.optional(),
  memberId: id.optional(),
};

const invoiceQuery = z.object({ ...page, ...dateFilters });

const reportQuery = z.object({
  ...dateFilters,
  granularity: z.enum(["DAY", "MONTH", "QUARTER", "YEAR"]).default("DAY"),
  limit: z.coerce.number().int().positive().max(100).default(10),
});

module.exports = {
  z,
  id,
  money,
  date,
  page,
  list,
  variant,
  product,
  variantPatch,
  productPatch,
  packageSchema,
  packagePatch,
  preview,
  checkout,
  invoiceQuery,
  reportQuery,
};
