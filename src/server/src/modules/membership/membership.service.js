'use strict';
// Purchased packages (UC 2.8; PKG-04 to PKG-07, CHK-03). A PT package has no assigned PT (PKG-07).
// Other modules use this service (never the repository directly): PT booking calls getForUpdate(tx, id).
const { offsetOf, buildMeta } = require('../../shared/pagination');
const { notFound } = require('../../shared/errors');
const membershipRepository = require('./membership.repository');

// A Branch Manager sees only the packages sold at their branch: the branch of the package's invoice.
// (Receptionists see every package, because a member may use any branch, CHK-03.)
function isSoldAtOtherBranch(pkg, user) {
  return user.role === 'BRANCH_MANAGER' && pkg.soldAtBranchId !== user.branchId;
}

// GET /members/{memberId}/purchased-packages (MEM: own only; REC, ADM: all; BM: sold at their branch)
async function listForMember(memberId, query, user) {
  // A member asking for another member's packages gets 404 (the record is not revealed).
  if (user.role === 'MEMBER' && memberId !== user.personId) {
    throw notFound('member');
  }
  const filters = { memberId: memberId, state: query.state, packageType: query.packageType };
  if (user.role === 'BRANCH_MANAGER') {
    filters.soldAtBranchId = user.branchId;
  }
  const page = await membershipRepository.list(null, filters, offsetOf(query));
  return { data: page.items, meta: buildMeta(query, page.totalItems) };
}

// GET /purchased-packages/{id}
// (MEM: own; PT: a package they taught or are booked to teach; BM: sold at their branch; REC, ADM: all)
// A package outside the caller's scope is 404, so its existence is not revealed.
async function get(purchasedPackageId, user) {
  const pkg = await membershipRepository.findById(null, purchasedPackageId);
  if (!pkg) {
    throw notFound('purchasedPackage');
  }
  if (user.role === 'MEMBER' && pkg.member.memberId !== user.personId) {
    throw notFound('purchasedPackage');
  }
  if (isSoldAtOtherBranch(pkg, user)) {
    throw notFound('purchasedPackage');
  }
  if (user.role === 'PT') {
    const activity = await membershipRepository.trainerActivity(null, purchasedPackageId, user.personId);
    if (!activity.taught && !activity.booked) {
      throw notFound('purchasedPackage');
    }
  }
  return pkg;
}

// Reads a purchased package inside a transaction, after locking its row (booking, cancellation).
async function getForUpdate(tx, purchasedPackageId) {
  await membershipRepository.lock(tx, purchasedPackageId);
  return membershipRepository.findById(tx, purchasedPackageId, null);
}

function confirmSpaVisit(purchasedPackageId) {
  return membershipRepository.confirmSpaVisit(purchasedPackageId);
}

module.exports = { listForMember, get, getForUpdate, confirmSpaVisit };
