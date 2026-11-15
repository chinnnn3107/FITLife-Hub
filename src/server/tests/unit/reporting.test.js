'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DB_SERVER:'unused',DB_USER:'unused',DB_PASSWORD:'unused',JWT_SECRET:'reporting-test-secret-'.repeat(3),LOG_LEVEL:'silent'});
const service=require('../../src/modules/reporting/reporting.service');
const repo=require('../../src/modules/reporting/reporting.repository');
const {today}=require('../../src/shared/salesUtils');
test('month windows clamp at month-end and handle leap years',()=>{
  assert.equal(service.monthsAgo('2026-08-31',6),'2026-02-28');
  assert.equal(service.monthsAgo('2024-08-31',6),'2024-02-29');
  assert.equal(service.monthsAgo('2026-01-15',6),'2025-07-15');
});
test('top packages defaults to six months across all branches for Admin',async t=>{
  let window;
  t.mock.method(repo,'topPackages',async(f)=>{window=f;return [{packageId:4,revenue:4000000,quantity:1}];});
  const data=await service.topPackages({role:'ADMIN'});
  assert.equal(window.branchId,null);assert.equal(window.to,today());assert.equal(window.from,service.monthsAgo(today(),6));assert.equal(data[0].packageId,4);
});
test('top packages rejects non-Admin roles',()=>{
  for(const role of ['BRANCH_MANAGER','RECEPTIONIST','MEMBER'])assert.throws(()=>service.topPackages({role}),{status:403});
});
