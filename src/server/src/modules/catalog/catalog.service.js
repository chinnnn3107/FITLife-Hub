'use strict';
const repo=require('./catalog.repository');
const {withTransaction}=require('../../db/unitOfWork');
const {notFound}=require('../../shared/errors');
exports.createProduct=(body)=>withTransaction(async tx=>{
  const p=await repo.insert(tx,'product',body);
  for(const variant of body.variants) await repo.insert(tx,'variant',variant,{ProductID:p.productId});
  return repo.productDetails(tx,p.productId,null,true);
});
exports.update=(kind,id,body)=>withTransaction(async tx=>{
  const existing=await repo.get(tx,kind,id,true);if(!existing)throw notFound(kind);
  const merged={...existing,...body};
  if(kind==='package') {
    const checked=require('../../shared/salesSchemas').packageSchema.safeParse(merged);
    if(!checked.success) throw require('../../shared/errors').validation(checked.error.issues.map(i=>({field:i.path.join('.'),code:'INVALID_VALUE',message:i.message})));
  }
  return repo.update(tx,kind,id,body);
});
exports.addVariant=(id,body)=>withTransaction(async tx=>{
  if(!await repo.get(tx,'product',id,true))throw notFound('product');
  return repo.insert(tx,'variant',body,{ProductID:id});
});
