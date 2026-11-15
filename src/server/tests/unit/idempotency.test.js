'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {IdempotencyStore}=require('../../src/modules/sales/idempotency');
test('concurrent requests with the same key share one operation',async()=>{
  const store=new IdempotencyStore();let calls=0,resolve;
  const work=()=>{calls++;return new Promise(r=>resolve=r);};
  const a=store.run(1,'checkout-01',{a:1,b:2},work),b=store.run(1,'checkout-01',{b:2,a:1},work);
  await Promise.resolve();assert.equal(calls,1);resolve({invoiceId:1});assert.deepEqual(await a,await b);
});
test('different payload cannot reuse the key',async()=>{
  const store=new IdempotencyStore();await store.run(1,'checkout-01',{a:1},()=>1);
  assert.throws(()=>store.run(1,'checkout-01',{a:2},()=>2),{code:'IDEMPOTENCY_CONFLICT'});
});
test('a failed operation can be retried',async()=>{
  const store=new IdempotencyStore();await assert.rejects(store.run(1,'checkout-01',{},()=>{throw new Error('rollback');}));
  assert.equal(await store.run(1,'checkout-01',{},()=>7),7);
});
test('successful entry expires after ten minutes; pending entry never expires',async()=>{
  let now=0,finish;const store=new IdempotencyStore({clock:()=>now});
  const pending=store.run(1,'checkout-01',{},()=>new Promise(r=>finish=r));await Promise.resolve();now=900000;
  assert.equal(store.run(1,'checkout-01',{},()=>2),pending);finish(1);await pending;
  now+=599999;assert.equal(await store.run(1,'checkout-01',{},()=>2),1);
  now+=1;assert.equal(await store.run(1,'checkout-01',{},()=>2),2);
});
test('key is scoped to the authenticated account',async()=>{
  const s=new IdempotencyStore();assert.equal(await s.run(1,'checkout-01',{},()=>1),1);assert.equal(await s.run(2,'checkout-01',{},()=>2),2);
});
test('missing key rejected and bounded storage never evicts in-flight operations',async()=>{
  const s=new IdempotencyStore({max:1});assert.throws(()=>s.run(1,'',{},()=>1),{status:422});
  await s.run(1,'checkout-01',{},()=>1);assert.throws(()=>s.run(1,'checkout-02',{},()=>2),{status:503});
});
