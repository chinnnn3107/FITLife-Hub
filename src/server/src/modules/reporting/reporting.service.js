"use strict";
// Revenue reports (UC 2.32, UC 2.33). Revenue is always computed from the invoices; nothing is stored (REV-03).
const reportingRepository = require("./reporting.repository");
const analyticsRepository = require("./analytics.repository");
const { scope, today, fail } = require("../../shared/salesUtils");

// Works out the branch and the dates a user may see (REV-04).
//   query: { date?, from?, to?, branchId? }  (send one date, or a range from-to; the default is today)
// Returns { branchId, from, to }. branchId null means "all branches" (Admin only).
function filters(user, query) {
  if (!query) query = {};

  if (query.date && (query.from || query.to))
    fail(
      422,
      "VALIDATION_ERROR",
      "Chọn ngày hoặc khoảng ngày.",
      "Choose a date or a date range.",
    );

  const from = query.date || query.from || today();
  const to = query.date || query.to || today();
  if (from > to) {
    fail(
      422,
      "VALIDATION_ERROR",
      "Khoảng ngày không hợp lệ.",
      "Invalid date range.",
    );
  }

  let branchId = query.branchId;
  if (branchId === undefined || branchId === null) {
    if (user.role === "ADMIN") branchId = null;
    else branchId = user.branchId;
  }

  // Receptionists and Branch Managers only see their own branch.
  if (user.role !== "ADMIN") {
    if (!branchId) {
      fail(
        403,
        "FORBIDDEN",
        "Chưa có phân công chi nhánh.",
        "No active branch assignment.",
      );
    }
    scope(user, branchId);
  }

  // Receptionists only see today.
  if (user.role === "RECEPTIONIST" && (from !== today() || to !== today())) {
    fail(
      403,
      "FORBIDDEN",
      "Lễ tân chỉ xem dữ liệu hôm nay.",
      "Receptionists can view today only.",
    );
  }

  return { branchId: branchId, from: from, to: to };
}

// The same day, `months` months earlier. When that month is shorter, the last day of the month is used
// (31 August - 6 months = 28 or 29 February).
function monthsAgo(date, months) {
  const d = new Date(date + "T00:00:00Z");
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const lastDayOfMonth = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, lastDayOfMonth));
  return d.toISOString().slice(0, 10);
}

function analyticsFilters(user, query = {}) {
  const to = query.to ?? today();
  return filters(user, { ...query, to, from: query.from ?? monthsAgo(to, 6) });
}

function retention(user, query) {
  return analyticsRepository.retention(filters(user, { branchId: query.branchId }), query);
}

// GET /branches/{branchId}/daily-revenue
function daily(user, branchId, date) {
  return reportingRepository.daily(
    filters(user, { branchId: branchId, date: date }),
  );
}

// GET /reports/revenue
function revenue(user, query) {
  return reportingRepository.revenue(filters(user, query), query);
}

// GET /reports/revenue/branch-comparison
function comparison(user, query) {
  return reportingRepository.comparison(filters(user, query));
}

// GET /reports/best-sellers
function bestSellers(user, query) {
  return reportingRepository.bestSellers(filters(user, query), query);
}

// GET /reports/top-packages: packages with the highest revenue in the last months (default 6), all branches.
function topPackages(user, query) {
  if (!query) query = {};

  if (user.role !== "ADMIN") {
    fail(
      403,
      "FORBIDDEN",
      "Chỉ Admin được xem báo cáo này.",
      "Only Admin can view top packages.",
    );
  }
  const months = query.months ?? 6;
  const to = today();
  const from = monthsAgo(to, months);
  return reportingRepository.topPackages(
    { branchId: null, from: from, to: to },
    query,
  );
}

module.exports = {
  filters,
  analyticsFilters,
  retention,
  monthsAgo,
  daily,
  revenue,
  comparison,
  bestSellers,
  topPackages,
};
