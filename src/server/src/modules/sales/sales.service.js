'use strict';
const {randomBytes}=require('node:crypto');
const {calculate}=require('./pricing');
const {fail,today,scope}=require('../../shared/salesUtils');
const {notFound}=require('../../shared/errors');
function normalize(body) {
  const products=new Map(),packages=[];
  for(const line of body.lines) {
    if(line.type==='PRODUCT') products.set(line.variantId,{...line,quantity:(products.get(line.variantId)?.quantity||0)+line.quantity});
    else packages.push(line);
  }
  return {...body,lines:[...products.values(),...packages]};
}
function makeService({repository,transaction=(work,opts)=>require('../../db/unitOfWork').withTransaction(work,opts),hash=(s)=>require('bcryptjs').hash(s,10),clock=today}={}) {
  repository=repository||new Proxy({}, {get:(_target,name)=>(...args)=>require('./sales.repository')[name](...args)});
  async function prepare(tx,user,input,lockedMember) {
    const body=normalize(input);
    if(!await repository.assignment(tx,user))fail(403,'FORBIDDEN','Bạn không có phân công lễ tân tại chi nhánh này.','No active receptionist assignment at this branch.');
    const hasPackage=body.lines.some(l=>l.type==='PACKAGE');
    if(!body.memberId && !body.newMember && hasPackage)fail(422,'MEMBER_REQUIRED','Hãy chọn hoặc tạo hội viên để mua gói tập.','A package requires a member.');
    if(body.newMember && !hasPackage)fail(422,'MEMBER_REQUIRED','Khách mới cần mua ít nhất một gói tập.','A new member must buy a package.');
    if(!body.memberId && !body.newMember && body.discountAmount)fail(422,'VALIDATION_ERROR','Khách vãng lai không được giảm giá.','Walk-in checkout has no discount.');
    const member=lockedMember||(body.memberId?await repository.member(tx,body.memberId):null);
    if(body.memberId && !member)throw notFound('member');
    const data=await repository.cart(tx,user.branchId,body);
    let tier=data.tiers[0];
    if(member) {
      const year=Number(clock().slice(0,4));
      tier=member.pointsYear<year
        ? data.tiers.filter(t=>t.minYearlyPoints<=(member.pointsYear===year-1?member.loyaltyPoints:0)).at(-1)
        : data.tiers.find(t=>t.tierId===member.tierId);
    }
    if(!tier)fail(503,'SERVICE_UNAVAILABLE','Chưa cấu hình hạng hội viên.','Member tiers are not configured.');
    const lines=body.lines.map(line=>{
      const item=line.type==='PRODUCT'?data.variants.find(v=>v.variantId===line.variantId):data.packages.find(p=>p.packageId===line.packageId);
      if(!item || !item.isOnSale)fail(409,'ITEM_NOT_FOR_SALE','Mặt hàng không còn được bán.','The item is not on sale.');
      if(line.type==='PRODUCT') {
        if(item.quantityOnHand===null || item.quantityOnHand===undefined)fail(409,'PRODUCT_NOT_STOCKED','Chi nhánh chưa nhập biến thể này.','The branch does not stock this variant.');
        if(item.quantityOnHand<line.quantity)fail(409,'INSUFFICIENT_STOCK','Không đủ hàng tại chi nhánh.','Insufficient stock at the branch.');
      } else {
        if(line.startDate<clock())fail(422,'VALIDATION_ERROR','Ngày bắt đầu không được trước ngày mua.','Start date cannot precede the invoice date.');
        if(item.packageType==='PT' && !data.trainers.some(t=>t.trainerId===line.trainerId))fail(409,'TRAINER_NOT_ELIGIBLE','Hãy chọn PT đang làm việc.','Choose an eligible working trainer.');
        if(item.packageType!=='PT' && line.trainerId)fail(422,'VALIDATION_ERROR','Gói này không có PT riêng.','Only a PT package accepts a trainer.');
      }
      return {...line,quantity:line.quantity||1,unitPrice:item.price,name:item.packageName||item.productName};
    });
    if(body.newMember && body.newMember.dateOfBirth>clock())fail(422,'VALIDATION_ERROR','Ngày sinh không hợp lệ.','Date of birth cannot be in the future.');
    return {lines,...calculate(lines,tier.discountPercent,body.discountAmount,Boolean(member||body.newMember))};
  }
  return {
    preview:(user,body)=>transaction(tx=>prepare(tx,user,body)),
    checkout:async(user,input)=>{
      const body=normalize(input);
      // Hash before opening the transaction; no mail/network calls inside a retryable transaction.
      // Only the hash of an unknown random password is persisted. No password is returned or logged.
      // New members set their password through the shared recovery flow.
      const passwordHash=body.newMember?await hash(randomBytes(32).toString('base64url')):null;
      return transaction(async tx=>{
        const locked=body.memberId?await repository.member(tx,body.memberId,true):null;
        const draft=await prepare(tx,user,body,locked);
        if(draft.totalAmount!==body.expectedTotalAmount)fail(409,'PRICE_CHANGED','Số tiền đã thay đổi. Hãy tính lại và xác nhận thanh toán.','The total changed. Preview and reconfirm payment.');
        let newMember;
        if(body.newMember) newMember=await repository.createMember(tx,body.newMember,passwordHash);
        const invoiceId=await repository.createInvoice(tx,user,{...body,memberId:newMember?.memberId??body.memberId});
        const detail=await repository.detail(tx,invoiceId);
        // Validate the persisted result before commit without extending the SQL procedure contract.
        if(detail.invoice.totalAmount!==draft.totalAmount)fail(409,'PRICE_CHANGED','Số tiền đã thay đổi. Hãy tính lại và xác nhận thanh toán.','The total changed. Preview and reconfirm payment.');
        const after=(newMember||body.memberId)?await repository.member(tx,newMember?.memberId??body.memberId):null;
        return {...detail,pointsEarned:draft.pointsToEarn,memberTierAfter:after?{tierId:after.tierId,tierName:after.tierName,loyaltyPoints:after.loyaltyPoints}:null,
          ...(newMember?{newMember:{memberId:newMember.memberId,accountId:newMember.accountId}}:{})};
      });
    },
    detail:async(user,id)=>{
      const data=await repository.detail(null,id);if(!data)throw notFound('invoice');
      scope(user,data.invoice.branchId);
      if(user.role==='RECEPTIONIST' && localInvoiceDate(data.invoice.issuedAt)!==clock())fail(403,'FORBIDDEN','Bạn chỉ được xem hóa đơn hôm nay.','Receptionists can view today’s invoices only.');
      return data;
    }
  };
}
function localInvoiceDate(value) {
  if(value instanceof Date)return `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`;
  return String(value).slice(0,10);
}
module.exports={...makeService(),makeService,normalize,localInvoiceDate};
