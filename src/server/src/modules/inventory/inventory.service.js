'use strict';
const repo=require('./inventory.repository');
const catalog=require('../catalog/catalog.repository');
const {withTransaction,query}=require('../../db/unitOfWork');
const {scope,fail}=require('../../shared/salesUtils');
const {notFound}=require('../../shared/errors');
function makeService({repository=repo,catalogRepository=catalog,transaction=withTransaction,execute=query}={}) {
return {change:(user,branchId,variantId,body,restock)=>transaction(async tx=>{
  if(!['BRANCH_MANAGER','ADMIN'].includes(user.role))fail(403,'FORBIDDEN','Bạn không có quyền cập nhật kho.','Only Branch Managers and Admins can update stock.');
  scope(user,branchId);
  // Recheck the active actor inside the transaction. Admin is not branch-scoped.
  const assigned=await execute(tx,user.role==='ADMIN'?`SELECT e.EmployeeID FROM dbo.EMPLOYEE e WITH (HOLDLOCK)
    JOIN dbo.ACCOUNT a WITH (HOLDLOCK) ON a.AccountID=e.AccountID
    WHERE e.EmployeeID=@employeeId AND e.Role='Admin' AND e.Status='Working' AND a.Status='Active'`:
    `SELECT ba.BranchAssignmentID FROM dbo.BRANCH_ASSIGNMENT ba WITH (HOLDLOCK)
    JOIN dbo.EMPLOYEE e WITH (HOLDLOCK) ON e.EmployeeID=ba.EmployeeID
    JOIN dbo.ACCOUNT a WITH (HOLDLOCK) ON a.AccountID=e.AccountID
    WHERE ba.EmployeeID=@employeeId AND ba.BranchID=@branchId AND e.Role='BranchManager' AND e.Status='Working' AND a.Status='Active'
    AND ba.StartDate<=CAST(GETDATE() AS date)
    AND (ba.EndDate IS NULL OR CAST(GETDATE() AS date)<ba.EndDate)`,{employeeId:user.personId,branchId});
  if(!assigned.recordset.length)fail(403,'FORBIDDEN','Tài khoản hoặc phân công không còn hiệu lực.','The account or branch assignment is no longer active.');
  if(user.role==='ADMIN' && !(await execute(tx,'SELECT BranchID FROM dbo.BRANCH WITH (HOLDLOCK) WHERE BranchID=@branchId',{branchId})).recordset.length)throw notFound('branch');
  if(!await catalogRepository.get(tx,'variant',variantId))throw notFound('variant');
  const old=await repository.get(tx,branchId,variantId,true);
  const previousQuantity=old?.quantityOnHand||0;
  const newQuantity=restock?previousQuantity+body.quantity:body.quantityOnHand;
  if(newQuantity>2147483647)fail(422,'VALIDATION_ERROR','Tồn kho vượt giới hạn.','Stock exceeds the supported limit.');
  await repository.save(tx,branchId,variantId,newQuantity,body.minimumQuantity??old?.minimumQuantity??0,Boolean(old));
  return {previousQuantity,newQuantity};
},{isolation:'SERIALIZABLE'})};
}
module.exports={...makeService(),makeService};
