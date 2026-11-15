'use strict';
const {scope,today,fail}=require('../../shared/salesUtils');
function filters(user,q={}) {
  if(q.date && (q.from||q.to))fail(422,'VALIDATION_ERROR','Chọn ngày hoặc khoảng ngày.','Choose a date or a date range.');
  const from=q.date||q.from||today(),to=q.date||q.to||today();
  if(from>to)fail(422,'VALIDATION_ERROR','Khoảng ngày không hợp lệ.','Invalid date range.');
  let branchId=q.branchId??(user.role==='ADMIN'?null:user.branchId);
  if(user.role!=='ADMIN') {
    if(!branchId)fail(403,'FORBIDDEN','Chưa có phân công chi nhánh.','No active branch assignment.');
    scope(user,branchId);
  }
  if(user.role==='RECEPTIONIST' && (from!==today()||to!==today()))fail(403,'FORBIDDEN','Lễ tân chỉ xem dữ liệu hôm nay.','Receptionists can view today only.');
  return {branchId,from,to};
}
const repo=()=>require('./reporting.repository');
module.exports={filters,daily:(u,b,d)=>repo().daily(filters(u,{branchId:b,date:d})),revenue:(u,q)=>repo().revenue(filters(u,q),q),comparison:(u,q)=>repo().comparison(filters(u,q)),bestSellers:(u,q)=>repo().bestSellers(filters(u,q),q)};
