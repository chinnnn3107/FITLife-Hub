import {start,api,el,replaceChildren,text,input,select,field,section,button,branchSelector,all,formatCurrency,showError,action} from './ui.js';
const ctx=start('products',['ADMIN']);
if(ctx) {
  const controls=el('div',{class:'retail-toolbar'}),list=el('div',{class:'retail-cards'}),editors=el('div',{});
  const search=input('q'),refresh=button('refresh',()=>action(refresh,load));
  ctx.root.append(el('p',{},text('counterOnly')),controls,list,editors);
  let branch,products=[];
  const isAdmin=ctx.user?.role==='ADMIN';
  async function load() {
    products=await all('/products',{q:search.value,branchId:branch.value||undefined,includeOffSale:isAdmin||undefined});
    replaceChildren(list,...products.map(p=>section('products',el('h3',{},p.productName),el('p',{},p.description||''),
      isAdmin?button('editProduct',()=>productForm(p)):null,
      ...p.variants.map(v=>el('article',{class:'retail-section'},v.imageUrl?el('img',{src:v.imageUrl,alt:p.productName,class:'retail-image',loading:'lazy',onError:e=>e.currentTarget.hidden=true}):null,
        el('p',{},[v.size,v.flavour,v.colour].filter(Boolean).join(' · ')),el('strong',{},formatCurrency(v.price)),
        branch.value?el('p',{class:v.isInStock?'':'retail-low'},text(v.isInStock?'stock':v.isStocked?'outOfStock':'notStocked')):null,
        isAdmin?button('editVariant',()=>variantForm(p,v)):null)),
      isAdmin?button('addVariant',()=>variantForm(p)):null)));
    if(!products.length)replaceChildren(list,text('noData'));
  }
  function productForm(p) {
    const form=el('form',{}),name=input('productName','text',{required:true,maxlength:100,value:p?.productName||''}),
      type=select('productType',['WheyProtein','WaterBottle','YogaMat'].map(k=>[k,k])),description=el('textarea',{name:'description',maxlength:500});
    type.value=p?.productType||'WheyProtein';description.value=p?.description||'';
    form.append(field('name',name),field('productType',type),field('description',description));
    const variant=p?null:variantFields();if(variant)form.append(variant.node);
    const save=el('button',{class:'btn btn--primary',type:'submit'},text('save'));
    form.append(save);
    form.addEventListener('submit',e=>{e.preventDefault();action(save,async()=>{
      const body={productName:name.value,productType:type.value,description:description.value||null};
      if(p)await api.patch('/products/'+p.productId,{body});else await api.post('/products',{body:{...body,variants:[variant.value()]}});
      replaceChildren(editors);await load();
    });});
    replaceChildren(editors,section(p?'editProduct':'newProduct',form));editors.scrollIntoView({behavior:'smooth'});
  }
  function variantFields(v) {
    const controls={};const node=el('div',{class:'retail-fields'});
    for(const name of ['size','flavour','colour','price']) {
      const i=input(name,name==='price'?'number':'text',{value:v?.[name]??'',...(name==='price'?{min:1,max:1000000000000,step:1,required:true}:{maxlength:name==='flavour'?50:20})});
      controls[name]=i;node.append(field(name==='price'?'price':name,i));
    }
    const sale=input('isOnSale','checkbox');sale.checked=v?.isOnSale??true;node.append(field('onSale',sale));
    return {node,value:()=>({...Object.fromEntries(Object.entries(controls).map(([k,c])=>[k,k==='price'?Number(c.value):c.value||null])),isOnSale:sale.checked})};
  }
  function variantForm(p,v) {
    const f=variantFields(v),form=el('form',{},f.node),save=el('button',{type:'submit',class:'btn btn--primary'},text('save'));
    form.append(save);form.addEventListener('submit',e=>{e.preventDefault();action(save,async()=>{
      if(v)await api.patch('/product-variants/'+v.variantId,{body:f.value()});
      else await api.post('/products/'+p.productId+'/variants',{body:f.value()});
      replaceChildren(editors);await load();
    });});
    const panel=section(v?'editVariant':'addVariant',el('p',{},p.productName),form);
    if(v) {
      const image=input('file','file',{accept:'image/png,image/jpeg,image/webp'}),upload=button('upload',()=>action(upload,async()=>{
        const body=new FormData();if(image.files[0])body.append('file',image.files[0]);
        await api.put(`/product-variants/${v.variantId}/image`,{body});await load();
      }));panel.append(field('image',image),el('p',{},text('chooseImage')),upload);
    }
    replaceChildren(editors,panel);editors.scrollIntoView({behavior:'smooth'});
  }
  (async()=>{try{branch=await branchSelector(ctx.user,{allowAll:true});controls.append(field('branch',branch),field('search',search),refresh);branch.addEventListener('change',()=>action(refresh,load));if(isAdmin)controls.append(button('newProduct',()=>productForm()));await load();}catch(e){showError(e);}})();
}
