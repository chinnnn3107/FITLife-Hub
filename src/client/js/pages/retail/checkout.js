import { start,api,el,replaceChildren,text,input,select,field,section,button,table,totals,invoiceView,localDay,all,formatCurrency,showError } from './ui.js';
import { CheckoutState } from './checkoutState.js';
const ctx=start('checkout',['RECEPTIONIST']);
if(ctx) {
  const state=new CheckoutState();
  let selectedMember=null,packages=[],products=[];
  const form=el('form',{class:'retail-grid',onSubmit:e=>e.preventDefault()});
  const mode=select('mode',[['member',text('member')],['newMember',text('newMember')],['walkIn',text('walkIn')]]);
  const lookup=input('lookup','text',{autocomplete:'off'}),found=el('div',{}),selected=el('p',{role:'status'});
  const newFields=el('div',{class:'retail-fields',hidden:true});
  for(const name of ['fullName','phoneNumber','nationalId','email','dateOfBirth'])newFields.append(field(name,input(name,name==='dateOfBirth'?'date':name==='email'?'email':'text')));
  newFields.append(field('gender',select('gender',[['MALE',text('MALE')],['FEMALE',text('FEMALE')]])));
  const searchBox=el('div',{},field('lookup',lookup));
  const find=button('find',async()=>{
    try {
      const value=lookup.value.trim();
      const qr=/^(?:FITLIFE:MEMBER:|member:)(\d+)$/i.exec(value);
      const isId=qr||/^\d{1,8}$/.test(value);
      const matches=await api.get('/members',{query:isId?{memberId:Number(qr?.[1]||value)}:{phone:value}});
      replaceChildren(found,...matches.map(m=>button('selectMember',()=>{
        selectedMember=m;selected.textContent=`${m.fullName} · ${m.phoneNumber} · ${m.tierName}`;replaceChildren(found);invalidate();
      })).map((b,index)=>el('div',{class:'retail-choice'},el('span',{},`${matches[index].fullName} · ${matches[index].phoneNumber}`),b)));
      if(!matches.length)replaceChildren(found,text('noData'));
    }catch(e){showError(e);}
  });
  searchBox.append(find,found,selected);
  const item=select('item',[]),quantity=input('quantity','number',{min:1,max:10000,value:1});
  const trainer=select('trainerId',[['',text('choose')]]),startDate=input('startDate','date',{value:localDay(),min:localDay()});
  const packageFields=el('div',{class:'retail-fields'},field('trainer',trainer),field('startDate',startDate));
  const cart=el('div',{}),summary=el('div',{'aria-live':'polite'}),receipt=el('div',{'aria-live':'polite'}),status=el('p',{role:'status'});
  const discount=input('discountAmount','number',{min:0,value:0,step:1});
  const payment=select('paymentMethod',['CASH','VNPAY','CARD'].map(k=>[k,text(k)]));
  const paid=input('paid','checkbox');
  const issue=button('issue',()=>submit(),true);
  const preview=button('preview',async()=>{
    const controls=[...form.querySelectorAll('button,input,select')],before=controls.map(c=>c.disabled);
    controls.forEach(c=>c.disabled=true);
    try {
      const data=await api.post('/invoices/preview',{body:{...customer(),discountAmount:Number(discount.value),lines:state.lines}});
      state.setDraft(data);replaceChildren(summary,totals(data));paid.checked=false;status.textContent='';
    }catch(e){state.draft=null;replaceChildren(summary);status.textContent=e.message;showError(e);}
    finally{controls.forEach((c,i)=>c.disabled=before[i]);}
  });
  const add=button('add',()=>{
    try {
      const [type,id]=item.value.split(':');if(!id)return;
      const line=type==='PRODUCT'?{type,variantId:Number(id),quantity:Number(quantity.value)}:
        {type,packageId:Number(id),startDate:startDate.value,...(!trainer.disabled&&trainer.value?{trainerId:Number(trainer.value)}:{})};
      if(type==='PRODUCT'&&(!Number.isInteger(line.quantity)||line.quantity<=0))return;
      state.add(line);renderCart();invalidate();
    }catch(e){status.textContent=e.message;}
  });
  form.append(section('customer',field('customer',mode),searchBox,newFields),section('products',field('choose',item),field('quantity',quantity),packageFields,add),
    section('cart',cart,field('discountAmount',discount),preview,summary),section('paymentMethod',field('paymentMethod',payment),field('paid',paid),issue,status));
  ctx.root.append(form,receipt);
  function customer() {
    if(mode.value==='member') {
      if(!selectedMember)throw new Error(text('memberRequired'));
      return {memberId:selectedMember.memberId};
    }
    if(mode.value==='newMember')return {newMember:Object.fromEntries([...newFields.querySelectorAll('[name]')].map(i=>[i.name,i.value]))};
    return {};
  }
  function invalidate() {
    if(state.pending)return;
    state.invalidate();paid.checked=false;replaceChildren(summary);status.textContent='';
  }
  function renderCart() {
    replaceChildren(cart,table([['name',(l)=>{
      if(l.type==='PACKAGE')return packages.find(p=>p.packageId===l.packageId)?.packageName;
      for(const p of products){const v=p.variants.find(v=>v.variantId===l.variantId);if(v)return `${p.productName} · ${[v.size,v.flavour,v.colour].filter(Boolean).join(' · ')}`;}
    }],['quantity',l=>l.quantity||1],['remove',l=>button('remove',()=>{state.remove(state.lines.indexOf(l));renderCart();invalidate();})]],state.lines));
  }
  function fillItems() {
    replaceChildren(item,...packages.filter(()=>mode.value!=='walkIn').map(p=>el('option',{value:'PACKAGE:'+p.packageId},`${p.packageName} · ${formatCurrency(p.price)}`)),
      ...products.flatMap(p=>p.variants.map(v=>el('option',{value:'PRODUCT:'+v.variantId},`${p.productName} · ${[v.size,v.flavour,v.colour].filter(Boolean).join(' · ')} · ${formatCurrency(v.price)} · ${v.isInStock?v.quantityOnHand:text(v.isStocked?'outOfStock':'notStocked')}`))));
    updateItem();
  }
  function updateItem() {
    const isPackage=item.value.startsWith('PACKAGE:');packageFields.hidden=!isPackage;quantity.disabled=isPackage;
    trainer.disabled=!isPackage||packages.find(p=>p.packageId===Number(item.value.split(':')[1]))?.packageType!=='PT';
    if(trainer.disabled)trainer.value='';
  }
  item.addEventListener('change',updateItem);
  mode.addEventListener('change',()=>{searchBox.hidden=mode.value!=='member';newFields.hidden=mode.value!=='newMember';discount.disabled=mode.value==='walkIn';if(discount.disabled)discount.value=0;invalidate();fillItems();});
  discount.addEventListener('input',invalidate);newFields.addEventListener('input',invalidate);
  lookup.addEventListener('input',()=>{selectedMember=null;selected.textContent='';replaceChildren(found);invalidate();});
  async function submit() {
    if(!state.pending&&!paid.checked){status.textContent=text('paymentRequired');return;}
    if(!state.pending&&!state.draft){status.textContent=text('previewRequired');return;}
    let req;
    try {req=state.pending||state.request(customer(),payment.value,Number(discount.value));}catch(e){status.textContent=e.message;return;}
    const controls=[...form.querySelectorAll('button,input,select')];
    const before=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
    try {
      const result=await api.post('/invoices',{body:req.body,idempotencyKey:req.key});
      if(result.newMember){selectedMember={memberId:result.newMember.memberId,...req.body.newMember};mode.value='member';searchBox.hidden=false;newFields.hidden=true;selected.textContent=selectedMember.fullName;}
      state.completed();paid.checked=false;discount.value=0;replaceChildren(summary);renderCart();replaceChildren(receipt,invoiceView(result));status.textContent=text('receipt');
      await loadCatalog().catch(showError);
    }catch(e){
      const uncertain=e.status===0||e.status>=500;
      state.failed(uncertain);status.textContent=text(uncertain?'networkPending':e.code==='PRICE_CHANGED'?'priceChanged':'previewRequired');
      if(!uncertain){paid.checked=false;replaceChildren(summary);}showError(e);
    }finally {
      controls.forEach((c,i)=>c.disabled=state.pending?true:before[i]);
      if(!state.pending)updateItem();
      issue.disabled=false;issue.textContent=text(state.pending?'retry':'issue');
    }
  }
  async function loadCatalog() {
    [packages,products]=await Promise.all([api.get('/packages'),all('/products',{branchId:ctx.user.branchId})]);fillItems();
  }
  async function init() {
    try {
      const trainers=await api.get('/trainers');
      trainer.append(...trainers.map(t=>el('option',{value:t.trainerId},t.fullName)));
      await loadCatalog();renderCart();
    }catch(e){showError(e);}
  }
  init();
}
