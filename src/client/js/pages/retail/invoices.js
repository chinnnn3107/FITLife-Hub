import {start,api,el,replaceChildren,text,input,field,section,button,table,branchSelector,formatCurrency,invoiceView,showError,action,localDay} from './ui.js';
const ctx=start('invoices',['ADMIN','BRANCH_MANAGER','RECEPTIONIST']);
if(ctx) {
  const toolbar=el('div',{class:'retail-toolbar'}),list=el('div',{}),revenue=el('div',{}),detail=el('div',{}),paging=el('div',{class:'retail-toolbar'});
  const date=input('date','date',{value:localDay(),...(ctx.user.role==='RECEPTIONIST'?{disabled:true}:{})});
  const refresh=button('refresh',()=>{page=1;action(refresh,load);});let branch,page=1;
  ctx.root.append(toolbar,revenue,list,paging,detail);
  async function load() {
    const q={branchId:branch.value,date:date.value,page,pageSize:20};
    const [result,totals]=await Promise.all([api.get('/invoices',{query:q,raw:true}),api.get(`/branches/${branch.value}/daily-revenue`,{query:{date:date.value}})]);
    replaceChildren(revenue,section('totalRevenue',el('strong',{},formatCurrency(totals.totalRevenue)),el('p',{},text('invoiceCount')+': '+totals.invoiceCount)));
    replaceChildren(list,table([['invoiceId',i=>i.invoiceId],['issuedAt',i=>new Date(i.issuedAt).toLocaleString()],['customer',i=>i.memberName||text('walkIn')],['paymentMethod',i=>text({Cash:'CASH',VNPay:'VNPAY',Card:'CARD'}[i.paymentMethod]||i.paymentMethod)],['totalAmount',i=>formatCurrency(i.totalAmount)],['view',i=>button('view',async()=>{try{replaceChildren(detail,invoiceView(await api.get('/invoices/'+i.invoiceId)));}catch(e){showError(e);}})]],result.data));
    const back=button('back',()=>{page--;action(back,load);}),next=button('next',()=>{page++;action(next,load);});back.disabled=page<=1;next.disabled=page>=result.meta.totalPages;
    replaceChildren(paging,back,el('span',{},text('page')+': '+page),next);
  }
  (async()=>{try{branch=await branchSelector(ctx.user);toolbar.append(field('branch',branch),field('date',date),refresh);await load();}catch(e){showError(e);}})();
}
