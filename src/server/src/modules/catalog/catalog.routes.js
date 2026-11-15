'use strict';
const {Router}=require('express');
const s=require('../../shared/salesSchemas');
const {validate}=require('../../middleware/validate');
const {authenticate,allow}=require('../../middleware/authenticate');
const {ok,created}=require('../../shared/response');
const {notFound}=require('../../shared/errors');
const repo=require('./catalog.repository');
const service=require('./catalog.service');
const router=Router();
const images=require('./images');
// Public queries may opt into off-sale items only after Admin authentication.
const catalogAccess=(req,res,next)=>req.validatedQuery.includeOffSale?authenticate(req,res,err=>err?next(err):allow('ADMIN')(req,res,next)):next();
const params=(name)=>s.z.object({[name]:s.id});
// Package list, detail, create and update (UC 2.9) belong to the catalogue module of S3-16 (/packages).
router.get('/products',validate({query:s.list}),catalogAccess,async(req,res)=>{
  const q=req.validatedQuery,r=await repo.products(null,q);ok(res,r.data,{page:q.page,pageSize:q.pageSize,totalItems:r.total,totalPages:Math.ceil(r.total/q.pageSize)});
});
router.get('/products/:productId',validate({params:params('productId'),query:s.list}),catalogAccess,async(req,res)=>{
  const p=await repo.productDetails(null,req.params.productId,req.validatedQuery.branchId,req.validatedQuery.includeOffSale);
  if(!p||!p.variants.length)throw notFound('product');ok(res,p);
});
router.post('/products',authenticate,allow('ADMIN'),validate({body:s.product}),async(req,res)=>created(res,await service.createProduct(req.body)));
router.patch('/products/:productId',authenticate,allow('ADMIN'),validate({params:params('productId'),body:s.productPatch}),async(req,res)=>ok(res,await service.update('product',req.params.productId,req.body)));
router.post('/products/:productId/variants',authenticate,allow('ADMIN'),validate({params:params('productId'),body:s.variant}),async(req,res)=>created(res,await service.addVariant(req.params.productId,req.body)));
router.patch('/product-variants/:variantId',authenticate,allow('ADMIN'),validate({params:params('variantId'),body:s.variantPatch}),async(req,res)=>ok(res,await service.update('variant',req.params.variantId,req.body)));
for(const [resource,param,kind] of [['product-variants','variantId','variant'],['packages','packageId','package']]) {
  router.put(`/${resource}/:${param}/image`,authenticate,allow('ADMIN'),validate({params:params(param)}),images.receive,async(req,res)=>{
    if(!await repo.get(null,kind,req.params[param]))throw notFound(kind);
    const image=await images.store(req.file);
    try { await service.update(kind,req.params[param],{imageUrl:image.imageUrl}); }
    catch(err) {await image.remove();throw err;}
    ok(res,{imageUrl:image.imageUrl});
  });
}
module.exports=router;
