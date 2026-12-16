'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../helpers'); // safe environment values
const {filters}=require('../../src/modules/reporting/reporting.service');
const {today,camel}=require('../../src/shared/salesUtils');
test('Receptionist sees today at own branch only',()=>{
  const user={role:'RECEPTIONIST',branchId:1};assert.deepEqual(filters(user,{}),{branchId:1,from:today(),to:today()});
  assert.throws(()=>filters(user,{branchId:2}),{status:403});assert.throws(()=>filters(user,{date:'2020-01-01'}),{status:403});
});
test('Branch Manager cannot query another branch; Admin can query all',()=>{
  assert.throws(()=>filters({role:'BRANCH_MANAGER',branchId:1},{branchId:2}),{status:403});
  assert.equal(filters({role:'ADMIN'},{}).branchId,null);assert.equal(filters({role:'ADMIN'},{branchId:2}).branchId,2);
});
test('reject conflicting date filters and reversed ranges',()=>{
  assert.throws(()=>filters({role:'ADMIN'},{date:today(),from:today()}),{status:422});
  assert.throws(()=>filters({role:'ADMIN'},{from:'2026-02-01',to:'2026-01-01'}),{status:422});
});
test('SQL PascalCase identifiers map to API camelCase',()=>{
  assert.deepEqual(camel({AccountID:1,PersonID:2,IsOnSale:true,NationalID:'123'}),{accountId:1,personId:2,isOnSale:true,nationalId:'123'});
});
test('SQL BIGINT money is converted safely while national IDs remain strings',()=>{
  assert.deepEqual(camel({Price:'150000',TotalAmount:'162000',NationalID:'001234567890'}),{price:150000,totalAmount:162000,nationalId:'001234567890'});
  assert.throws(()=>camel({TotalAmount:'9007199254740993'}),{status:500});
});
