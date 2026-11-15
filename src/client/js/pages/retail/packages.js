import {start,api,el,replaceChildren,text,input,select,field,section,button,formatCurrency,showError,action} from './ui.js';
const ctx=start('packages',['ADMIN']);
if(ctx) {
  const list=el('div',{class:'retail-cards'}),editor=el('div',{});
  ctx.root.append(button('newPackage',()=>edit()),list,editor);
  async function load() {
    const packages=await api.get('/packages',{query:{includeOffSale:true}});
    replaceChildren(list,...packages.map(p=>section('packages',el('h3',{},p.packageName),el('p',{},formatCurrency(p.price)),el('p',{},text('onSale')+': '+p.isOnSale),button('editPackage',()=>edit(p)))));
  }
  function edit(p) {
    const f=el('form',{class:'retail-fields'}),controls={};
    for(const [name,key,type,value] of [['packageName','name','text',p?.packageName||''],['price','price','number',p?.price||''],['durationDays','durationDays','number',p?.durationDays||30],['totalSessions','totalSessions','number',p?.totalSessions||'']]) {
      controls[name]=input(name,type,{value,required:name!=='totalSessions',...(type==='number'?{min:1,step:1}:{} )});f.append(field(key,controls[name]));
    }
    const type=select('packageType',[['GYM','Gym'],['YOGA','Yoga'],['PT','PT'],['SPA','Spa']]);type.value=p?.packageType||'GYM';f.append(field('packageType',type));
    const sale=input('isOnSale','checkbox');sale.checked=p?.isOnSale??true;f.append(field('onSale',sale));
    const save=el('button',{type:'submit',class:'btn btn--primary'},text('save'));f.append(save);
    f.addEventListener('submit',e=>{e.preventDefault();action(save,async()=>{
      const body={packageName:controls.packageName.value,price:Number(controls.price.value),durationDays:Number(controls.durationDays.value),totalSessions:type.value==='PT'?Number(controls.totalSessions.value):null,packageType:type.value,isOnSale:sale.checked};
      if(p)await api.patch('/packages/'+p.packageId,{body});else await api.post('/packages',{body});
      replaceChildren(editor);await load();
    });});
    const panel=section(p?'editPackage':'newPackage',f);
    if(p){const image=input('file','file',{accept:'image/png,image/jpeg,image/webp'}),upload=button('upload',()=>action(upload,async()=>{const body=new FormData();if(image.files[0])body.append('file',image.files[0]);await api.put(`/packages/${p.packageId}/image`,{body});await load();}));panel.append(field('image',image),upload);}
    replaceChildren(editor,panel);
  }
  load().catch(showError);
}
