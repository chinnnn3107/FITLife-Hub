import {start,api,el,replaceChildren,text,input,select,field,section,button,table,branchSelector,formatCurrency,showError,action,localDay} from './ui.js';
const ctx=start('reports',['ADMIN','BRANCH_MANAGER']);
if(ctx) {
  const toolbar=el('div',{class:'retail-toolbar'}),results=el('div',{});
  const from=input('from','date',{value:localDay().slice(0,4)+'-01-01'}),to=input('to','date',{value:localDay()}),granularity=select('granularity',['DAY','MONTH','QUARTER','YEAR'].map(k=>[k,text(k)]));
  let branch;const refresh=button('refresh',()=>action(refresh,load));ctx.root.append(toolbar,results);
  async function load() {
    const query={branchId:branch.value||undefined,from:from.value,to:to.value,granularity:granularity.value};
    const [revenue,best,comparison,topPackages]=await Promise.all([api.get('/reports/revenue',{query}),api.get('/reports/best-sellers',{query}),ctx.user.role==='ADMIN'?api.get('/reports/revenue/branch-comparison',{query}):[],ctx.user.role==='ADMIN'?api.get('/reports/top-packages',{query:{months:6,limit:10}}):[]]);
    replaceChildren(results,section('totalRevenue',table([['period',r=>r.period],['invoiceCount',r=>r.invoiceCount],['revenue',r=>formatCurrency(r.totalRevenue)]],revenue)),
      section('bestSellers',table([['name',r=>r.itemName],['quantity',r=>r.quantity],['revenue',r=>formatCurrency(r.revenue)]],best)),
      ctx.user.role==='ADMIN'?section('comparison',table([['branch',r=>r.branchName],['invoiceCount',r=>r.invoiceCount],['revenue',r=>formatCurrency(r.totalRevenue)],['share',r=>(r.share*100).toFixed(1)+'%']],comparison)):null,
      ctx.user.role==='ADMIN'?section('topPackages',table([['name',r=>r.packageName],['quantity',r=>r.quantity],['revenue',r=>formatCurrency(r.revenue)]],topPackages)):null);
  }
  (async()=>{try{branch=await branchSelector(ctx.user,{allowAll:true});toolbar.append(field('branch',branch),field('from',from),field('to',to),field('period',granularity),refresh);await load();}catch(e){showError(e);}})();
}
