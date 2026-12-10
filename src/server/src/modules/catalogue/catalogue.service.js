"use strict";
// Packages: the public list (UC 2.7) and package management by the Admin (UC 2.9).
// Rules PKG-01 to PKG-03 and PRC-01.
const unitOfWork = require("../../db/unitOfWork");
const { msg, notFound, conflict, validation } = require("../../shared/errors");
const catalogueRepository = require("./catalogue.repository");

// PKG-02: only PT and Spa packages have a session quota.
function checkSessions(packageType, totalSessions) {
  const hasQuota = packageType === "PT" || packageType === "SPA";
  if (hasQuota && (!Number.isInteger(totalSessions) || totalSessions <= 0))
    throw validation([
      {
        field: "totalSessions",
        code: "REQUIRED",
        message: msg("Gói PT và Spa phải có số buổi (PKG-02).", "totalSessions is required for PT and Spa packages (PKG-02)."),
      },
    ]);

  if (!hasQuota && totalSessions != null)
    throw validation([
      {
        field: "totalSessions",
        code: "NOT_ALLOWED",
        message: msg("Chỉ gói PT và Spa mới có số buổi (PKG-02).", "Only PT and Spa packages have totalSessions (PKG-02)."),
      },
    ]);
}

function isAdmin(user) {
  return Boolean(user) && user.role === "ADMIN";
}

// GET /packages. Only the Admin may see the packages that are no longer on sale.
async function list(query, user) {
  const includeOffSale = Boolean(query.includeOffSale) && isAdmin(user);
  return catalogueRepository.listPackages(null, {
    packageType: query.packageType,
    includeOffSale: includeOffSale,
  });
}

// GET /packages/{id}
async function get(packageId, user) {
  const pkg = await catalogueRepository.findPackage(null, packageId);
  if (!pkg) {
    throw notFound("package");
  }
  if (!pkg.isOnSale && !isAdmin(user)) {
    throw notFound("package");
  }
  return pkg;
}

// POST /packages (Admin)
async function create(body) {
  checkSessions(body.packageType, body.totalSessions);
  const packageId = await catalogueRepository.insertPackage(null, body);
  return catalogueRepository.findPackage(null, packageId);
}

// PATCH /packages/{id} (Admin). A new price applies only to later invoices (PRC-01).
async function update(packageId, body) {
  return unitOfWork.withTransaction(async function (tx) {
    const pkg = await catalogueRepository.findPackage(tx, packageId, {
      lock: true,
    });
    if (!pkg) {
      throw notFound("package");
    }

    const durationChanges =
      body.durationDays !== undefined && body.durationDays !== pkg.durationDays;
    const sessionsChange =
      body.totalSessions !== undefined &&
      body.totalSessions !== pkg.totalSessions;

    // PKG-03: once sold, the duration and the number of sessions never change; create a new package instead.
    if ((durationChanges || sessionsChange) && pkg.isSold) {
      throw conflict(
        "PACKAGE_ALREADY_SOLD",
        msg(
          "Gói đã được bán nên không đổi được thời hạn hoặc số buổi; hãy tạo gói mới.",
          "The package has been sold, so its duration and number of sessions cannot change; create a new package.",
        ),
      );
    }
    if (body.totalSessions !== undefined) {
      checkSessions(pkg.packageType, body.totalSessions);
    }

    await catalogueRepository.updatePackage(tx, packageId, body);
    return catalogueRepository.findPackage(tx, packageId);
  });
}

module.exports = { list, get, create, update };
