'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {calculate}=require('../../src/modules/sales/pricing');
test('8% VAT applies after tier and additional discounts; points use the paid amount',()=>{
  assert.deepEqual(calculate([{unitPrice:1050000,quantity:1}],5,50000,true),{
    subtotal:1050000,tierDiscountPercent:5,tierDiscountAmount:52500,discountAmount:50000,
    amountBeforeVat:947500,vatPercent:8,vatAmount:75800,totalAmount:1023300,pointsToEarn:10
  });
});
test('walk-in earns no points or tier discount',()=>{
  const p=calculate([{unitPrice:150000,quantity:2}],10,0,false);
  assert.equal(p.totalAmount,324000);assert.equal(p.tierDiscountPercent,0);assert.equal(p.pointsToEarn,0);
});
for(const [price,points] of [[92592,0],[92593,1],[185184,1],[185185,2]])test(`points boundary at ${price} VND before VAT`,()=>{
  assert.equal(calculate([{unitPrice:price,quantity:1}],0,0,true).pointsToEarn,points);
});
test('round tier and VAT to whole VND using half-up rounding',()=>{
  const p=calculate([{unitPrice:101,quantity:1}],50,0,true);
  assert.equal(p.tierDiscountAmount,51);assert.equal(p.amountBeforeVat,50);assert.equal(p.vatAmount,4);
});
test('fully discounted invoice has zero VAT and points',()=>{
  const p=calculate([{unitPrice:100000,quantity:1}],0,100000,true);assert.equal(p.totalAmount,0);assert.equal(p.vatAmount,0);assert.equal(p.pointsToEarn,0);
});
test('reject excessive discounts',()=>assert.throws(()=>calculate([{unitPrice:100000,quantity:1}],10,90001,true),{code:'DISCOUNT_EXCEEDS_SUBTOTAL'}));
for(const quantity of [0,-1,1.5,NaN])test(`reject invalid quantity ${quantity}`,()=>assert.throws(()=>calculate([{unitPrice:1,quantity}]),{code:'VALIDATION_ERROR'}));
test('large intermediate amounts retain exact VND rounding',()=>{
  const p=calculate([{unitPrice:999999999999,quantity:1}],100,0,true);assert.equal(p.totalAmount,0);assert.equal(p.tierDiscountAmount,999999999999);
});
test('reject unsupported large final totals and fractional VND',()=>{
  assert.throws(()=>calculate([{unitPrice:1000000000000,quantity:100}]));
  assert.throws(()=>calculate([{unitPrice:1.1,quantity:1}]));
});
