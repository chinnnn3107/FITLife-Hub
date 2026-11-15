'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeService}=require('../../src/modules/sales/sales.service');
const user={role:'RECEPTIONIST',branchId:1,personId:2};
function fixture({failure,quantity=10,memberPoints=99,pointsYear=2026}={}) {
  const hashedValues=[];
  let db={invoices:[],packages:[],members:[{memberId:1,tierId:1,loyaltyPoints:memberPoints,pointsYear}],stock:quantity};
  const tiers=[{tierId:1,tierRank:1,minYearlyPoints:0,discountPercent:0},{tierId:2,tierRank:2,minYearlyPoints:100,discountPercent:5}];
  const repository={
    assignment:async()=>true,
    member:async(tx,id)=>structuredClone((tx||db).members.find(m=>m.memberId===id)),
    cart:async(tx)=>({packages:[{packageId:1,price:100000,packageType:'Gym',isOnSale:true},{packageId:2,price:100000,packageType:'PT',isOnSale:true}],variants:[{variantId:1,price:100000,isOnSale:true,quantityOnHand:tx.stock}],trainers:[{trainerId:3}],tiers}),
    createMember:async(tx)=>{tx.members.push({memberId:2,accountId:20,tierId:1,loyaltyPoints:0,pointsYear:2026});return {memberId:2,accountId:20,passwordHash:'stored-hash-sentinel',password:'must-not-be-returned'};},
    createInvoice:async(tx,u,b)=>{
      tx.invoices.push({invoiceId:1,memberId:b.memberId,totalAmount:b.expectedTotalAmount});
      tx.stock-=b.lines.filter(l=>l.type==='PRODUCT').reduce((s,l)=>s+l.quantity,0);
      tx.packages.push(...b.lines.filter(l=>l.type==='PACKAGE'));
      if(failure==='package')throw new Error('package failed');
      const m=tx.members.find(m=>m.memberId===b.memberId);if(m){m.loyaltyPoints+=Math.floor(b.expectedTotalAmount/100000);if(m.loyaltyPoints>=100)m.tierId=2;}
      if(failure==='loyalty')throw new Error('loyalty failed');return 1;
    },
    detail:async tx=>({invoice:tx.invoices.at(-1),productLines:[],purchasedPackages:tx.packages})
  };
  const service=makeService({repository,transaction:async work=>{const tx=structuredClone(db);const result=await work(tx);db=tx;return result;},hash:async value=>{hashedValues.push(value);return 'stored-hash-sentinel';},clock:()=> '2026-11-15'});
  return {service,repository,hashedValues,state:()=>structuredClone(db)};
}
const cart={memberId:1,discountAmount:0,lines:[{type:'PRODUCT',variantId:1,quantity:1}]};
const checkout={...cart,paymentMethod:'CASH',expectedTotalAmount:100000};
test('preview does not save any business data',async()=>{
  const f=fixture(),before=f.state();const draft=await f.service.preview(user,cart);assert.equal(draft.totalAmount,100000);assert.deepEqual(f.state(),before);
});
test('successful checkout commits once and raises tier after applying the old tier',async()=>{
  const f=fixture(),r=await f.service.checkout(user,checkout);assert.equal(r.pointsEarned,1);assert.equal(r.memberTierAfter.tierId,2);
  assert.equal(f.state().stock,9);assert.equal(f.state().invoices[0].totalAmount,100000);
  const next=await f.service.preview(user,cart);assert.equal(next.tierDiscountPercent,5);assert.equal(next.totalAmount,95000);
});
for(const failure of ['package','loyalty'])test(`injected ${failure} failure rolls back new member, invoice, stock, packages and points in transaction adapter`,async()=>{
  const f=fixture({failure}),before=f.state();
  const body={...checkout,memberId:undefined,newMember:{fullName:'New member',dateOfBirth:'2000-01-01',gender:'MALE'},lines:[{type:'PRODUCT',variantId:1,quantity:1},{type:'PACKAGE',packageId:1,startDate:'2026-11-15'}],expectedTotalAmount:200000};
  await assert.rejects(f.service.checkout(user,body),new RegExp(failure));assert.deepEqual(f.state(),before);
});
test('price change is rejected before any data is written',async()=>{
  const f=fixture(),before=f.state();await assert.rejects(f.service.checkout(user,{...checkout,expectedTotalAmount:99999}),{code:'PRICE_CHANGED'});assert.deepEqual(f.state(),before);
});
test('insufficient stock is rejected',async()=>{const f=fixture({quantity:0});await assert.rejects(f.service.preview(user,cart),{code:'INSUFFICIENT_STOCK'});});
test('walk-in can buy products without discount or points',async()=>{
  const f=fixture(),r=await f.service.checkout(user,{...checkout,memberId:undefined});assert.equal(r.pointsEarned,0);assert.equal(r.memberTierAfter,null);
});
test('walk-in cannot get any discount',async()=>{await assert.rejects(fixture().service.preview(user,{...cart,memberId:undefined,discountAmount:1}),{status:422});});
test('package without a member is rejected',async()=>{await assert.rejects(fixture().service.preview(user,{discountAmount:0,lines:[{type:'PACKAGE',packageId:1,startDate:'2026-11-15'}]}),{code:'MEMBER_REQUIRED'});});
test('new customer buying only products is rejected',async()=>{await assert.rejects(fixture().service.preview(user,{...cart,memberId:undefined,newMember:{}}),{code:'MEMBER_REQUIRED'});});
test('PT package needs a working assigned PT',async()=>{
  const f=fixture(),body={...cart,lines:[{type:'PACKAGE',packageId:2,startDate:'2026-11-15'}]};
  await assert.rejects(f.service.preview(user,body),{code:'TRAINER_NOT_ELIGIBLE'});assert.equal((await f.service.preview(user,{...body,lines:[{...body.lines[0],trainerId:3}]})).totalAmount,100000);
});
test('package start date cannot be in the past',async()=>{await assert.rejects(fixture().service.preview(user,{...cart,lines:[{type:'PACKAGE',packageId:1,startDate:'2026-11-14'}]}),{status:422});});
test('assignment revoked between login and checkout is rejected',async()=>{
  const f=fixture();f.repository.assignment=async()=>false;await assert.rejects(f.service.checkout(user,checkout),{status:403});
});
test('repeated variants are combined before stock validation',async()=>{
  const f=fixture({quantity:1});await assert.rejects(f.service.preview(user,{...cart,lines:[...cart.lines,...cart.lines]}),{code:'INSUFFICIENT_STOCK'});
});
test('year-start preview uses last year points without changing member',async()=>{
  const f=fixture({memberPoints:100,pointsYear:2025}),before=f.state();const r=await f.service.preview(user,cart);assert.equal(r.tierDiscountPercent,5);assert.deepEqual(f.state(),before);
});
test('a missed loyalty year resets effective preview tier to the lowest',async()=>{
  assert.equal((await fixture({memberPoints:100,pointsYear:2024}).service.preview(user,cart)).tierDiscountPercent,0);
});
test('new-member checkout returns identifiers only, never a password or password hash',async()=>{
  const f=fixture();
  const result=await f.service.checkout(user,{discountAmount:0,paymentMethod:'CASH',expectedTotalAmount:100000,
    newMember:{fullName:'New member',dateOfBirth:'2000-01-01',gender:'MALE'},lines:[{type:'PACKAGE',packageId:1,startDate:'2026-11-15'}]});
  assert.deepEqual(result.newMember,{memberId:2,accountId:20});assert.equal(f.hashedValues.length,1);
  const response=JSON.stringify(result);
  assert.equal(response.includes(f.hashedValues[0]),false);assert.equal(response.includes('stored-hash-sentinel'),false);
  assert.equal(response.includes('must-not-be-returned'),false);
});
test('a database-calculated total different from the confirmed amount rolls back every write',async()=>{
  const f=fixture(),before=f.state(),original=f.repository.detail;
  f.repository.detail=async tx=>{const result=await original(tx);return {...result,invoice:{...result.invoice,totalAmount:100001}};};
  await assert.rejects(f.service.checkout(user,checkout),{code:'PRICE_CHANGED'});assert.deepEqual(f.state(),before);
});
