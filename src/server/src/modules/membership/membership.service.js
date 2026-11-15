'use strict';
/**
 * MembershipService - purchased packages (UC 2.8; PKG-04..PKG-07, PT-01, CHK-03).
 *
 * Used by other modules (through this service only, never the repository):
 *  - POS checkout (S3-17):  createForInvoice(tx, { invoiceId, invoiceDate, lines })
 *  - Check-in (S3-18):      getValidPackages(memberId, date) / hasValidPackage(memberId, date)
 *  - PT booking (booking):  getForUpdate(tx, id)
 */
const { offsetOf, buildMeta } = require('../../shared/pagination');
const { msg, notFound, conflict, validation, branchScopeViolation } = require('../../shared/errors');
const { today } = require('../../shared/dates');
const repo = require('./membership.repository');

/** GET /members/{memberId}/purchased-packages - MEM (me only), REC, BM, ADM. */
async function listForMember(memberId, q, user) {
  // A member asking for another member's packages gets 404 (the record is not revealed).
  if (user.role === 'MEMBER' && memberId !== user.personId) throw notFound('member');
  const page = await repo.list(null, { memberId, state: q.state, packageType: q.packageType }, offsetOf(q));
  return { data: page.items, meta: buildMeta(q, page.totalItems) };
}

/** GET /purchased-packages - BM (packages whose trainer works at their branch), ADM. */
async function list(q, user) {
  let { branchId } = q;
  if (user.role === 'BRANCH_MANAGER') {
    if (branchId && branchId !== user.branchId) throw branchScopeViolation();
    branchId = user.branchId;
  }
  const page = await repo.list(null, { ...q, branchId }, offsetOf(q));
  return { data: page.items, meta: buildMeta(q, page.totalItems) };
}

/** GET /purchased-packages/{id} - MEM (own), PT (own), REC, BM, ADM. */
async function get(purchasedPackageId, user) {
  const pp = await repo.findById(null, purchasedPackageId);
  if (!pp) throw notFound('purchasedPackage');
  if (user.role === 'MEMBER' && pp.member.memberId !== user.personId) throw notFound('purchasedPackage');
  if (user.role === 'PT' && pp.trainer?.trainerId !== user.personId) throw notFound('purchasedPackage');
  return pp;
}

/** Reads a purchased package inside a transaction after locking its row (booking, reassignment). */
async function getForUpdate(tx, purchasedPackageId, asOf = null) {
  await repo.lock(tx, purchasedPackageId);
  return repo.findById(tx, purchasedPackageId, asOf);
}

/** Validity check (CHK-03, PT-02): packages whose period covers the date, any state but NotStarted/Expired. */
async function getValidPackages(memberId, date = today(), { packageType, executor = null } = {}) {
  return repo.validOn(executor, memberId, date, packageType);
}

async function hasValidPackage(memberId, date = today(), opts) {
  return (await getValidPackages(memberId, date, opts)).length > 0;
}

/**
 * Creates the purchased packages of an invoice, inside the POS invoice transaction (S3-17).
 *   lines: [{ packageId, trainerId?, startDate? }]   one purchased package per package bought (PKG-04)
 * Price paid = current package price (PRC-02); start date = invoice date or later (PKG-04);
 * a PT package needs a working PT (PT-01, PKG-07) and starts with RemainingSessions = TotalSessions (PKG-05).
 * The member is the member of the invoice (walk-in invoices cannot carry packages: INV-06, checked by the caller and the DB).
 * Returns the created purchased packages.
 */
async function createForInvoice(tx, { invoiceId, invoiceDate, lines }) {
  if (!lines?.length) return [];
  const packages = new Map((await repo.findPackagesForSale(tx, [...new Set(lines.map((l) => l.packageId))])).map((p) => [p.PackageID, p]));
  const ptIds = [...new Set(lines.map((l) => l.trainerId).filter(Boolean))];
  const workingPts = new Set(await repo.findWorkingTrainers(tx, ptIds));

  const details = [];
  const rows = lines.map((line, i) => {
    const p = packages.get(line.packageId);
    if (!p || !p.IsOnSale) {
      throw conflict('ITEM_NOT_FOR_SALE', msg('Gói không tồn tại hoặc đã ngừng bán.', 'The package does not exist or is not on sale.'));
    }
    const startDate = line.startDate || invoiceDate;
    if (startDate < invoiceDate) {
      details.push({ field: `packages.${i}.startDate`, code: 'OUT_OF_RANGE', message: 'The start date is on or after the invoice date (PKG-04).' });
    }
    const isPt = p.PackageType === 'PT';
    if (isPt && !line.trainerId) {
      details.push({ field: `packages.${i}.trainerId`, code: 'REQUIRED', message: 'A PT package needs an assigned PT (PT-01).' });
    }
    if (isPt && line.trainerId && !workingPts.has(line.trainerId)) {
      throw conflict('TRAINER_NOT_ELIGIBLE', msg('PT được chọn không còn làm việc.', 'The chosen trainer is not a working PT.'));
    }
    return {
      invoiceId,
      packageId: p.PackageID,
      trainerId: isPt ? line.trainerId : null,
      pricePaid: Number(p.Price),
      startDate,
      remainingSessions: isPt ? p.TotalSessions : null,
    };
  });
  if (details.length) throw validation(details);

  const created = [];
  for (const row of rows) {
    const id = await repo.insert(tx, row);
    created.push(await repo.findById(tx, id));
  }
  return created;
}

module.exports = { listForMember, list, get, getForUpdate, getValidPackages, hasValidPackage, createForInvoice };
