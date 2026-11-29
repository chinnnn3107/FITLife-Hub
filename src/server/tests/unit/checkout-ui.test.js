'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const stateModule=fs.readFile(path.join(__dirname,'../../../client/js/pages/retail/checkoutState.js'),'utf8').then(s=>import('data:text/javascript;base64,'+Buffer.from(s).toString('base64')));
test('editing the cart invalidates the payment preview',async()=>{
  const {createCheckoutState}=await stateModule,s=createCheckoutState();s.setDraft({totalAmount:1});s.add({type:'PRODUCT',variantId:1,quantity:1});assert.equal(s.draft,null);
});
test('network failure preserves the exact body and idempotency key',async()=>{
  const {createCheckoutState}=await stateModule,s=createCheckoutState(()=> 'stable-key');s.add({type:'PRODUCT',variantId:1,quantity:1});s.setDraft({totalAmount:108000});
  const req=s.request({memberId:1},'CASH',0);s.failed(true);
  assert.equal(s.request({memberId:2},'CARD',500),req);assert.equal(req.body.memberId,1);assert.equal(req.key,'stable-key');
  assert.throws(()=>s.add({}),/CHECKOUT_PENDING/);
});
test('a business rejection clears the preview; success clears the cart',async()=>{
  const {createCheckoutState}=await stateModule,s=createCheckoutState(()=> 'stable-key');s.add({type:'PRODUCT',variantId:1,quantity:1});s.setDraft({totalAmount:1});s.request({},'CASH',0);
  s.failed(false);assert.equal(s.pending,null);assert.equal(s.draft,null);assert.equal(s.lines.length,1);
  s.setDraft({totalAmount:1});s.request({},'CASH',0);s.completed();assert.equal(s.lines.length,0);
});
