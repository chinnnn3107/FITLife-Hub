'use strict';
const {Router}=require('express');
const s=require('../../shared/salesSchemas');
const {authenticate,allow}=require('../../middleware/authenticate');
const {validate}=require('../../middleware/validate');
const {ok,created}=require('../../shared/response');
const service=require('./sales.service');
const repo=require('./sales.repository');
const {filters}=require('../reporting/reporting.service');
const {IdempotencyStore}=require('./idempotency');
const store=new IdempotencyStore();
const router=Router();
router.use('/invoices',authenticate);
router.post('/invoices/preview',allow('RECEPTIONIST'),validate({body:s.preview}),async(req,res)=>ok(res,await service.preview(req.user,req.body)));
router.post('/invoices',allow('RECEPTIONIST'),validate({body:s.checkout}),async(req,res)=>{
  const result=await store.run(req.user.accountId,req.get('Idempotency-Key'),req.body,()=>service.checkout(req.user,req.body));
  created(res,result,`/api/v1/invoices/${result.invoice.invoiceId}`);
});
router.get('/invoices',allow('RECEPTIONIST','BRANCH_MANAGER','ADMIN'),validate({query:s.invoiceQuery}),async(req,res)=>{
  const q=req.validatedQuery,r=await repo.list(null,{...q,...filters(req.user,q)});
  ok(res,r.data,{page:q.page,pageSize:q.pageSize,totalItems:r.total,totalPages:Math.ceil(r.total/q.pageSize)});
});
router.get('/invoices/:invoiceId',allow('RECEPTIONIST','BRANCH_MANAGER','ADMIN'),validate({params:s.z.object({invoiceId:s.id})}),async(req,res)=>ok(res,await service.detail(req.user,req.params.invoiceId)));
module.exports=router;
