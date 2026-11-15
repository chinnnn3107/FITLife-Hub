import {start,api,el,replaceChildren,text,input,select,field,section,button,table,branchSelector,all,showError,action} from './ui.js';
const ctx=start('inventory',['ADMIN','BRANCH_MANAGER','RECEPTIONIST']);
if(ctx) {
  const toolbar=el('div',{class:'retail-toolbar'}),list=el('div',{}),editor=el('div',{}),search=input('q'),low=input('belowMinimum','checkbox');
  const refresh=button('refresh',()=>action(refresh,load));let branch;
  ctx.root.append(toolbar,list,editor);
  async function load() {
    const data=await all(`/branches/${branch.value}/inventory`,{q:search.value,belowMinimum:low.checked});
    replaceChildren(list,table([['name',r=>[r.productName,r.size,r.flavour,r.colour].filter(Boolean).join(' · ')],['quantity',r=>r.quantityOnHand],['minimum',r=>r.minimumQuantity],['lowStock',r=>el('span',{class:r.isBelowMinimum?'retail-low':''},r.isBelowMinimum?'●':'')],
      ...(['BRANCH_MANAGER','ADMIN'].includes(ctx.user.role)?[['restock',r=>button('restock',()=>edit(r,true))],['correctStock',r=>button('correctStock',()=>edit(r,false))]]:[])],data));
  }
  async function edit(row,restock) {
    try {
      let variant;
      if(!row){const products=await all('/products');variant=select('variantId',products.flatMap(p=>p.variants.map(v=>[v.variantId,[p.productName,v.size,v.flavour,v.colour].filter(Boolean).join(' · ')])));}
      const qty=input('quantity','number',{min:restock?1:0,max:2147483647,step:1,required:true,value:restock?1:row?.quantityOnHand??0}),minimum=input('minimumQuantity','number',{min:0,max:2147483647,step:1,value:row?.minimumQuantity??0,required:true});
      const form=el('form',{},variant?field('choose',variant):el('p',{},row.productName),field('quantity',qty),field('minimum',minimum));
      const save=el('button',{type:'submit',class:'btn btn--primary'},text('save'));form.append(save);
      form.addEventListener('submit',e=>{e.preventDefault();action(save,async()=>{
        const id=row?.variantId||Number(variant.value),url=`/branches/${branch.value}/inventory/${id}`;
        await (restock?api.post(url+'/restock',{body:{quantity:Number(qty.value),minimumQuantity:Number(minimum.value)}}):api.put(url,{body:{quantityOnHand:Number(qty.value),minimumQuantity:Number(minimum.value)}}));
        replaceChildren(editor);await load();
      });});replaceChildren(editor,section(restock?'restock':'correctStock',form));
    }catch(e){showError(e);}
  }
  (async()=>{try{branch=await branchSelector(ctx.user);toolbar.append(field('branch',branch),field('search',search),field('onlyLow',low),refresh);if(['BRANCH_MANAGER','ADMIN'].includes(ctx.user.role))toolbar.append(button('restock',()=>edit(null,true)));branch.addEventListener('change',()=>{replaceChildren(editor);action(refresh,load);});await load();}catch(e){showError(e);}})();
}
