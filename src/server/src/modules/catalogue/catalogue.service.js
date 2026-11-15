'use strict';
/**
 * CatalogueService - packages (UC 2.7 public list, UC 2.9 package management by the Admin).
 * Rules: PKG-01..PKG-03, PRC-01. Products and variants (UC 2.30) are added by S3-17 in this module.
 */
const { withTransaction } = require('../../db/unitOfWork');
const { msg, notFound, conflict, validation } = require('../../shared/errors');
const repo = require('./catalogue.repository');

/** totalSessions is required for a PT package and empty for the other types (PKG-02). */
function checkSessions(packageType, totalSessions, field = 'totalSessions') {
  if (packageType === 'PT' && (totalSessions == null || totalSessions <= 0)) {
    throw validation([{ field, code: 'REQUIRED', message: 'totalSessions is required for a PT package (PKG-02).' }]);
  }
  if (packageType !== 'PT' && totalSessions != null) {
    throw validation([{ field, code: 'NOT_ALLOWED', message: 'Only PT packages have totalSessions (PKG-02).' }]);
  }
}

async function list({ packageType, includeOffSale }, user) {
  // Only the Admin sees packages that are no longer on sale.
  return repo.listPackages(null, { packageType, includeOffSale: Boolean(includeOffSale && user?.role === 'ADMIN') });
}

async function get(packageId, user) {
  const pkg = await repo.findPackage(null, packageId);
  if (!pkg || (!pkg.isOnSale && user?.role !== 'ADMIN')) throw notFound('package');
  return pkg;
}

async function create(body) {
  checkSessions(body.packageType, body.totalSessions);
  const id = await repo.insertPackage(null, body);
  return repo.findPackage(null, id);
}

async function update(packageId, body) {
  return withTransaction(async (tx) => {
    const pkg = await repo.findPackage(tx, packageId, { lock: true });
    if (!pkg) throw notFound('package');

    const changesTerms =
      (body.durationDays !== undefined && body.durationDays !== pkg.durationDays) ||
      (body.totalSessions !== undefined && body.totalSessions !== pkg.totalSessions);
    // PKG-03: once sold, the duration and the number of sessions never change; create a new package instead.
    if (changesTerms && pkg.isSold) {
      throw conflict(
        'PACKAGE_ALREADY_SOLD',
        msg(
          'Gói đã được bán nên không đổi được thời hạn hoặc số buổi; hãy tạo gói mới.',
          'The package has been sold, so its duration and number of sessions cannot change; create a new package.',
        ),
      );
    }
    if (body.totalSessions !== undefined) checkSessions(pkg.packageType, body.totalSessions);

    await repo.updatePackage(tx, packageId, body);
    return repo.findPackage(tx, packageId);
  });
}

module.exports = { list, get, create, update };
