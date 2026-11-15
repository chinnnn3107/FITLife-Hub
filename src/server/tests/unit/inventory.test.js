'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DB_SERVER:'unused',DB_USER:'unused',DB_PASSWORD:'unused',JWT_SECRET:'inventory-test-secret-'.repeat(3),LOG_LEVEL:'silent'});
const {makeService}=require('../../src/modules/inventory/inventory.service');
function fixture({active=true,branchExists=true}={}) {
  let stock=4;
  const service=makeService({
    repository:{get:async()=>({quantityOnHand:stock,minimumQuantity:2}),save:async(_tx,_branch,_variant,quantity)=>{stock=quantity;}},
    catalogRepository:{get:async()=>({variantId:1})},transaction:async work=>work({}),
    execute:async(_tx,sql)=>({recordset:(sql.includes('FROM dbo.BRANCH WITH')?branchExists:active)?[{}]:[]})
  });
  return {service,stock:()=>stock};
}
test('Admin can restock and correct a branch without an assignment there',async()=>{
  const f=fixture(),admin={role:'ADMIN',personId:6,branchId:null};
  assert.deepEqual(await f.service.change(admin,2,1,{quantity:3},true),{previousQuantity:4,newQuantity:7});
  assert.deepEqual(await f.service.change(admin,2,1,{quantityOnHand:0,minimumQuantity:0},false),{previousQuantity:7,newQuantity:0});
});
test('Branch Manager can change own stock but cannot change another branch',async()=>{
  const f=fixture(),manager={role:'BRANCH_MANAGER',personId:1,branchId:1};
  await f.service.change(manager,1,1,{quantity:2},true);assert.equal(f.stock(),6);
  await assert.rejects(f.service.change(manager,2,1,{quantity:2},true),{status:403});assert.equal(f.stock(),6);
});
test('inactive Admin and expired manager assignment cannot mutate stock',async()=>{
  for(const user of [{role:'ADMIN',personId:6},{role:'BRANCH_MANAGER',personId:1,branchId:1}]) {
    const f=fixture({active:false});await assert.rejects(f.service.change(user,1,1,{quantity:1},true),{status:403});assert.equal(f.stock(),4);
  }
});
test('Admin gets NOT_FOUND for a missing branch without writing stock',async()=>{
  const f=fixture({branchExists:false});await assert.rejects(f.service.change({role:'ADMIN',personId:6},99,1,{quantity:1},true),{status:404});assert.equal(f.stock(),4);
});
test('Receptionist and Member cannot directly invoke stock mutations',async()=>{
  for(const role of ['RECEPTIONIST','MEMBER']) {
    const f=fixture();await assert.rejects(f.service.change({role,branchId:1},1,1,{quantity:1},true),{status:403});assert.equal(f.stock(),4);
  }
});
