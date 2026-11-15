'use strict';
// Narrow read adapters for POS until Membership / Branch / PT modules are integrated.
const {Router}=require('express');
const repo=require('./lookup.repository');
const {ok}=require('../../shared/response');
const {authenticate,allow}=require('../../middleware/authenticate');
const {validate}=require('../../middleware/validate');
const s=require('../../shared/salesSchemas');
const router=Router();
router.get('/branches',async(_req,res)=>ok(res,await repo.branches()));
router.get('/members',authenticate,allow('RECEPTIONIST','BRANCH_MANAGER','ADMIN'),validate({query:s.z.object({...s.page,phone:s.z.string().max(15).optional(),memberId:s.id.optional(),q:s.z.string().max(100).optional()})}),async(req,res)=>{
  const q=req.validatedQuery;
  const r=await repo.members(q);
  ok(res,r.data,{page:q.page,pageSize:q.pageSize,totalItems:r.total,totalPages:Math.ceil(r.total/q.pageSize)});
});
router.get('/trainers',authenticate,allow('RECEPTIONIST','BRANCH_MANAGER','ADMIN'),async(_req,res)=>ok(res,await repo.trainers()));
module.exports=router;
