"use strict";
// Business rules of the branch stock (UC 2.30, STK-01 to STK-03).
// Only a Branch Manager (own branch) or the Admin (every branch) may change the stock.
const inventoryRepository = require("./inventory.repository");
const catalogRepository = require("../catalog/catalog.repository");
const unitOfWork = require("../../db/unitOfWork");
const { scope, fail } = require("../../shared/salesUtils");
const { notFound } = require("../../shared/errors");

const LARGEST_SQL_INT = 2147483647;

// Changes the stock of one variant at one branch.
//   restock = true:  POST /branches/{b}/inventory/{v}/restock, body { quantity, minimumQuantity? } adds goods
//   restock = false: PUT  /branches/{b}/inventory/{v},         body { quantityOnHand, minimumQuantity } sets the count
// Returns { previousQuantity, newQuantity }.
async function change(user, branchId, variantId, body, restock) {
  if (user.role !== "BRANCH_MANAGER" && user.role !== "ADMIN") {
    fail(
      403,
      "FORBIDDEN",
      "Bạn không có quyền cập nhật kho.",
      "Only Branch Managers and Admins can update stock.",
    );
  }
  scope(user, branchId);

  // SERIALIZABLE: two managers changing the same stock at the same time cannot both read the old quantity.
  return unitOfWork.withTransaction(
    async function (tx) {
      // Check again inside the transaction that the user is still allowed (account or assignment may have changed).
      let allowed;
      if (user.role === "ADMIN")
        allowed = await inventoryRepository.isActiveAdmin(tx, user.personId);
      else
        allowed = await inventoryRepository.isActiveManagerOfBranch(
          tx,
          user.personId,
          branchId,
        );

      if (!allowed) {
        fail(
          403,
          "FORBIDDEN",
          "Tài khoản hoặc phân công không còn hiệu lực.",
          "The account or branch assignment is no longer active.",
        );
      }

      if (user.role === "ADMIN") {
        const exists = await inventoryRepository.branchExists(tx, branchId);
        if (!exists) throw notFound("branch");
      }

      const variant = await catalogRepository.getVariant(tx, variantId);
      if (!variant) throw notFound("variant");

      // The stock row may not exist yet: then the branch had 0 of this variant.
      const oldStock = await inventoryRepository.get(
        tx,
        branchId,
        variantId,
        true,
      );
      let previousQuantity = 0;
      let minimumQuantity = 0;

      if (oldStock) {
        previousQuantity = oldStock.quantityOnHand;
        minimumQuantity = oldStock.minimumQuantity;
      }

      if (body.minimumQuantity !== undefined) {
        minimumQuantity = body.minimumQuantity;
      }

      let newQuantity;
      if (restock) newQuantity = previousQuantity + body.quantity;
      else newQuantity = body.quantityOnHand;

      if (newQuantity > LARGEST_SQL_INT) {
        fail(
          422,
          "VALIDATION_ERROR",
          "Tồn kho vượt giới hạn.",
          "Stock exceeds the supported limit.",
        );
      }

      const rowExists = Boolean(oldStock);
      await inventoryRepository.save(
        tx,
        branchId,
        variantId,
        newQuantity,
        minimumQuantity,
        rowExists,
      );
      return { previousQuantity: previousQuantity, newQuantity: newQuantity };
    },
    { isolation: "SERIALIZABLE" },
  );
}

module.exports = { change };
