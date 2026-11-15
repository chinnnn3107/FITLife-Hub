'use strict';
const { z } = require('zod');
const id = z.coerce.number().int().positive().max(2147483647);
const money = z.number().int().min(0).max(1000000000000);
const date = z.iso.date();
const page = { page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20) };
const boolean = z.enum(['true','false']).transform(x=>x==='true');
const list = z.object({ ...page,q:z.string().max(100).optional(),branchId:id.optional(),includeOffSale:boolean.default(false),belowMinimum:boolean.optional() });
const option = (max) => z.string().trim().max(max).nullable().transform(v=>v||null);
const imageUrl = z.union([z.url().refine(v=>v.startsWith('https://'),'HTTPS URL required'),z.string().regex(/^\/uploads\/[A-Za-z0-9/_\-.]+$/)]).nullable();
const variantShape = { size:option(20).optional(),flavour:option(50).optional(),colour:option(20).optional(),price:money.refine(x=>x>0),imageUrl:imageUrl.optional(),isOnSale:z.boolean() };
const variant=z.object({...variantShape,isOnSale:z.boolean().default(true)});
const product=z.object({ productName:z.string().trim().min(1).max(100),productType:z.enum(['WheyProtein','WaterBottle','YogaMat']),description:z.string().trim().max(500).nullable().optional(),variants:z.array(variant).min(1).max(100) });
const nonempty = (schema) => schema.refine(v=>Object.keys(v).length>0,'Provide at least one field');
const packageShape = {packageName:z.string().trim().min(1).max(100),durationDays:z.number().int().min(1).max(3650),packageType:z.enum(['Gym','Yoga','PT','Spa']),totalSessions:z.number().int().positive().max(10000).nullable(),price:variantShape.price,isOnSale:z.boolean(),imageUrl:imageUrl.optional()};
const packageSchema=z.object({...packageShape,isOnSale:z.boolean().default(true)}).refine(p=>p.packageType==='PT'?p.totalSessions!==null:p.totalSessions===null,'Sessions are required only for PT');
const newMember=z.object({ fullName:z.string().trim().min(1).max(100),phoneNumber:z.string().regex(/^\+?\d{9,15}$/),nationalId:z.string().regex(/^\d{9,20}$/),gender:z.enum(['MALE','FEMALE']),dateOfBirth:date,email:z.email().max(100) });
const line=z.discriminatedUnion('type',[
  z.object({ type:z.literal('PRODUCT'),variantId:id,quantity:z.number().int().positive().max(10000) }),
  z.object({ type:z.literal('PACKAGE'),packageId:id,trainerId:id.optional(),startDate:date,quantity:z.literal(1).optional() })
]);
const cartShape={ memberId:id.optional(),newMember:newMember.optional(),discountAmount:money.default(0),lines:z.array(line).min(1).max(100) };
const refineCart=(schema)=>schema.refine(c=>!(c.memberId && c.newMember),'Choose memberId or newMember');
const preview=refineCart(z.object(cartShape));
const checkout=refineCart(z.object({...cartShape,paymentMethod:z.enum(['CASH','VNPAY','CARD']),expectedTotalAmount:money}));
const dates={from:date.optional(),to:date.optional(),date:date.optional(),branchId:id.optional(),memberId:id.optional()};
const invoiceQuery=z.object({...page,...dates});
const reportQuery=z.object({...dates,granularity:z.enum(['DAY','MONTH','QUARTER','YEAR']).default('DAY'),limit:z.coerce.number().int().positive().max(100).default(10)});
module.exports={z,id,money,date,page,list,variant,product,variantPatch:nonempty(z.object(variantShape).partial()),productPatch:nonempty(product.omit({variants:true}).partial()),packageSchema,packagePatch:nonempty(z.object(packageShape).partial()),preview,checkout,invoiceQuery,reportQuery};
