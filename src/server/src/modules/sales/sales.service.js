"use strict";
// Counter checkout (UC 2.31, INV-01 to INV-10) and invoice detail (UC 2.32).
//
// The checkout has two calls:
//   1. preview():  calculates the draft total. Nothing is saved.
//   2. checkout(): after the customer has paid, creates the invoice in ONE transaction.
//                  If any step fails, nothing is saved (no member, no invoice, no stock change, no points).
const { randomBytes } = require("node:crypto");
const salesRepository = require("./sales.repository");
const memberRepository = require("../member/member.repository");
const pricing = require("./pricing");
const passwordHasher = require("../identity/passwordHasher");
const unitOfWork = require("../../db/unitOfWork");
const salesUtils = require("../../shared/salesUtils");
const { AppError, msg, notFound } = require("../../shared/errors");

const fail = salesUtils.fail;

// The same variant sent on two lines becomes one line with the total quantity (INV-07).
// Product lines come first, then the package lines.
function normalize(body) {
  const productLines = [];
  const packageLines = [];

  for (const line of body.lines) {
    if (line.type === "PRODUCT") {
      const sameVariant = productLines.find(
        (l) => l.variantId === line.variantId,
      );

      if (sameVariant)
        sameVariant.quantity = sameVariant.quantity + line.quantity;
      else productLines.push({ ...line });
    } else packageLines.push(line);
  }
  return { ...body, lines: productLines.concat(packageLines) };
}

// The tier whose discount applies to this invoice.
// LOY-06: when the member's points are from an earlier year, the year-start rule is used first:
// the tier is chosen again from last year's points (0 points if the member skipped a whole year).
function findInvoiceTier(member, tiers) {
  const currentYear = Number(salesUtils.today().slice(0, 4));

  if (member.pointsYear >= currentYear)
    return tiers.find((tier) => tier.tierId === member.tierId);

  let lastYearPoints = 0;
  if (member.pointsYear === currentYear - 1)
    lastYearPoints = member.loyaltyPoints;

  // tiers are sorted by minYearlyPoints, so the last tier that is reached is the highest one.
  let result;
  for (const tier of tiers)
    if (tier.minYearlyPoints <= lastYearPoints) result = tier;
  return result;
}

// Checks one cart line against the catalog and returns it with its unit price.
function priceLine(line, cartData) {
  let item;
  if (line.type === "PRODUCT")
    item = cartData.variants.find((v) => v.variantId === line.variantId);
  else item = cartData.packages.find((p) => p.packageId === line.packageId);

  if (!item || !item.isOnSale) {
    fail(
      409,
      "ITEM_NOT_FOR_SALE",
      "Mặt hàng không còn được bán.",
      "The item is not on sale.",
    );
  }

  if (line.type === "PRODUCT") {
    // STK-01 / STK-02: the branch must sell the variant and have enough of it.
    if (item.quantityOnHand === null || item.quantityOnHand === undefined) {
      fail(
        409,
        "PRODUCT_NOT_STOCKED",
        "Chi nhánh chưa nhập biến thể này.",
        "The branch does not stock this variant.",
      );
    }
    if (item.quantityOnHand < line.quantity) {
      fail(
        409,
        "INSUFFICIENT_STOCK",
        "Không đủ hàng tại chi nhánh.",
        "Insufficient stock at the branch.",
      );
    }
  }

  return {
    ...line,
    quantity: line.quantity || 1,
    unitPrice: item.price,
    name: item.packageName || item.productName,
  };
}

// Checks the whole cart and calculates the totals. Used by preview() and checkout().
// lockedMember: the member already read (and locked) by checkout(), or null.
async function prepareInvoice(tx, user, input, lockedMember) {
  const body = normalize(input);

  // INV-05: only a Receptionist assigned to the branch today.
  const isAssigned = await salesRepository.assignment(tx, user);
  if (!isAssigned) {
    fail(
      403,
      "FORBIDDEN",
      "Bạn không có phân công lễ tân tại chi nhánh này.",
      "No active receptionist assignment at this branch.",
    );
  }

  // INV-06: a package is sold only to a member; a walk-in customer buys products only, without discount.
  const hasPackage = body.lines.some((line) => line.type === "PACKAGE");
  const isWalkIn = !body.memberId && !body.newMember;
  if (isWalkIn && hasPackage) {
    fail(
      422,
      "MEMBER_REQUIRED",
      "Hãy chọn hoặc tạo hội viên để mua gói tập.",
      "A package requires a member.",
    );
  }
  if (body.newMember && !hasPackage) {
    fail(
      422,
      "MEMBER_REQUIRED",
      "Khách mới cần mua ít nhất một gói tập.",
      "A new member must buy a package.",
    );
  }
  if (isWalkIn && body.discountAmount) {
    fail(
      422,
      "VALIDATION_ERROR",
      "Khách vãng lai không được giảm giá.",
      "Walk-in checkout has no discount.",
    );
  }

  let member = lockedMember;
  if (!member && body.memberId)
    member = await salesRepository.member(tx, body.memberId);

  if (body.memberId && !member) throw notFound("member");

  // A locked member cannot buy a new package or renew one until the Admin unlocks the account (UC 2.5).
  // Retail products are still sold, like to a walk-in customer.
  // salesRepository.member returns API values (camel + ENUM_COLUMNS): 'ACTIVE' or 'DISABLED'.
  if (member && hasPackage && member.accountStatus !== "ACTIVE") {
    fail(
      409,
      "MEMBER_ACCOUNT_DISABLED",
      "Tài khoản hội viên đã bị khóa, không thể mua hoặc gia hạn gói tập.",
      "The member account is disabled and cannot buy or renew a package.",
    );
  }

  const cartData = await salesRepository.cart(tx, user.branchId, body);

  // A walk-in customer or a new member gets the lowest tier (no discount).
  let tier = cartData.tiers[0];
  if (member) tier = findInvoiceTier(member, cartData.tiers);

  if (!tier) {
    fail(
      503,
      "SERVICE_UNAVAILABLE",
      "Chưa cấu hình hạng hội viên.",
      "Member tiers are not configured.",
    );
  }

  const pricedLines = body.lines.map((line) => priceLine(line, cartData));

  if (body.newMember && body.newMember.dateOfBirth > salesUtils.today()) {
    fail(
      422,
      "VALIDATION_ERROR",
      "Ngày sinh không hợp lệ.",
      "Date of birth cannot be in the future.",
    );
  }

  // UC 2.1 alt. flow 1: name the value of the new member that is already used (ACC-01, ACC-05),
  // so the counter can highlight it. Ids 0 match no member and no account.
  if (body.newMember) {
    const used = await memberRepository.findProfileDuplicates(tx, body.newMember, 0, 0);
    const details = [];
    if (used.phone) details.push({ field: "newMember.phoneNumber", code: "DUPLICATE_VALUE" });
    if (used.nationalId) details.push({ field: "newMember.nationalId", code: "DUPLICATE_VALUE" });
    if (used.email) details.push({ field: "newMember.email", code: "DUPLICATE_VALUE" });
    if (details.length > 0) {
      throw new AppError(
        409,
        "DUPLICATE_VALUE",
        msg(
          "Số điện thoại, CCCD hoặc email đã thuộc hồ sơ hoặc tài khoản khác.",
          "The phone number, national ID or email already belongs to another profile or account.",
        ),
        details,
      );
    }
  }

  const isMember = Boolean(member || body.newMember);
  const totals = pricing.calculate(
    pricedLines,
    tier.discountPercent,
    body.discountAmount,
    isMember,
  );
  return { lines: pricedLines, ...totals };
}

// UC 2.31 AF2: the refusal carries the revised total so the screen can show it for reconfirmation.
function priceChanged(totalAmount) {
  throw new AppError(
    409,
    "PRICE_CHANGED",
    msg(
      "Số tiền đã thay đổi. Hãy tính lại và xác nhận thanh toán.",
      "The total changed. Preview and reconfirm payment.",
    ),
    totalAmount === undefined ? undefined : [{ field: "expectedTotalAmount", code: "PRICE_CHANGED", totalAmount: totalAmount }],
  );
}

// POST /invoices/preview: the draft total. The transaction only reads, nothing is saved.
async function preview(user, body) {
  return unitOfWork.withTransaction(async function (tx) {
    return prepareInvoice(tx, user, body, null);
  });
}

// POST /invoices: creates the invoice after the customer has paid in full (Table 26 of the API Contract).
async function checkout(user, input) {
  const body = normalize(input);

  // A new member gets a random password that nobody knows; they set their own with "forgot password".
  // The hash is made BEFORE the transaction, because it is slow and the transaction may be run twice.
  let passwordHash = null;
  if (body.newMember) {
    const randomPassword = randomBytes(32).toString("base64url");
    passwordHash = await passwordHasher.hash(randomPassword);
  }

  return unitOfWork.withTransaction(async function (tx) {
    // Lock the member: their points are changed by this invoice.
    let lockedMember = null;
    if (body.memberId)
      lockedMember = await salesRepository.member(tx, body.memberId, true);

    // Steps 1-2: check and price the cart. The total must be the one the customer paid.
    const draft = await prepareInvoice(tx, user, body, lockedMember);
    if (draft.totalAmount !== body.expectedTotalAmount) priceChanged(draft.totalAmount);

    // Step 1: create the new member and their account.
    let newMember = null;
    if (body.newMember) {
      newMember = await salesRepository.createMember(
        tx,
        body.newMember,
        passwordHash,
      );
    }

    // Steps 3-7: the stored procedure writes the invoice, lines, stock, packages, points and tier.
    let memberId = body.memberId;
    if (newMember) memberId = newMember.memberId;

    const invoiceId = await salesRepository.createInvoice(tx, user, {
      ...body,
      memberId: memberId,
    });
    const invoiceDetail = await salesRepository.detail(tx, invoiceId);

    // The database must have calculated the same total; otherwise everything is rolled back.
    if (invoiceDetail.invoice.totalAmount !== draft.totalAmount) priceChanged();

    // The tier of the member after the points were added (INV-09: it applies from the next invoice).
    let memberTierAfter = null;
    if (memberId) {
      const memberAfter = await salesRepository.member(tx, memberId);
      memberTierAfter = {
        tierId: memberAfter.tierId,
        tierName: memberAfter.tierName,
        tierRank: memberAfter.tierRank,
        loyaltyPoints: memberAfter.loyaltyPoints,
      };
    }

    const response = {
      ...invoiceDetail,
      pointsEarned: draft.pointsToEarn,
      memberTierAfter: memberTierAfter,
    };
    // Only the identifiers of the new member are returned, never a password or a hash.
    if (newMember) {
      response.newMember = {
        memberId: newMember.memberId,
        accountId: newMember.accountId,
      };
    }
    return response;
  });
}

// The date "yyyy-MM-dd" of an invoice time.
function localInvoiceDate(value) {
  if (value instanceof Date) {
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return value.getFullYear() + "-" + month + "-" + day;
  }
  return String(value).slice(0, 10);
}

// GET /invoices/{id}: REC and BM see only their branch; a Receptionist only sees today's invoices.
async function detail(user, invoiceId) {
  const invoiceDetail = await salesRepository.detail(null, invoiceId);
  if (!invoiceDetail) throw notFound("invoice");

  salesUtils.scope(user, invoiceDetail.invoice.branchId);
  if (
    user.role === "RECEPTIONIST" &&
    localInvoiceDate(invoiceDetail.invoice.issuedAt) !== salesUtils.today()
  ) {
    fail(
      403,
      "FORBIDDEN",
      "Bạn chỉ được xem hóa đơn hôm nay.",
      "Receptionists can view today’s invoices only.",
    );
  }
  return invoiceDetail;
}

module.exports = { preview, checkout, detail, normalize, localInvoiceDate };
