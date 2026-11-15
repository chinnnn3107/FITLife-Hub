import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { t } from '../../i18n/index.js';
import { formatCurrency } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
export { api, el, replaceChildren, formatCurrency, showError };
export const text = (key) => t('retail.' + key);
export const localDay = () => new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date());
export function start(active,roles) {
  const portal=location.pathname.includes('/public/')?'public':location.pathname.includes('/management/')?'management':'staff';
  const ctx=mountShell({portal,active});
  const root=document.getElementById('retail');
  document.title=text(active)+' · FITLife';
  root.append(el('header',{class:'page__header'},el('h1',{class:'page__title u-display'},text(active))));
  if(portal!=='public' && (!ctx||!roles.includes(ctx.user.role)||ctx.session.mock)) {
    root.append(el('p',{role:'alert'},text(ctx?.session.mock?'realLogin':'accessDenied')));
    return null;
  }
  return {root,portal,...ctx};
}
export const button=(key,onClick,primary=false)=>el('button',{type:'button',class:'btn '+(primary?'btn--primary':'btn--outline'),onClick},text(key));
export const input=(name,type='text',attrs={})=>el('input',{class:'input',name,type,...attrs});
export function select(name,options,attrs={}) {
  return el('select',{class:'input',name,...attrs},options.map(([value,label])=>el('option',{value},label)));
}
export const field=(key,control)=>el('label',{class:'retail-field'},el('span',{},text(key)),control);
export const section=(key,...children)=>el('section',{class:'card retail-section'},el('h2',{class:'card__title'},text(key)),...children);
export function table(columns,data) {
  return el('div',{class:'table-wrap'},el('table',{class:'table'},el('thead',{},el('tr',{},columns.map(([key])=>el('th',{},text(key))))),
    el('tbody',{},data.length?data.map(row=>el('tr',{},columns.map(([,render])=>el('td',{},render(row))))):el('tr',{},el('td',{colspan:columns.length},text('noData'))))));
}
export function notice(node,key) {replaceChildren(node,el('p',{role:'status'},text(key)));}
export async function action(btn,work) {
  btn.disabled=true;
  try {return await work();} catch(err) {showError(err);return null;} finally {btn.disabled=false;}
}
export async function all(path,query={}) {
  const first=await api.get(path,{query:{...query,page:1,pageSize:100},raw:true});
  const data=[...first.data];
  for(let page=2;page<=(first.meta?.totalPages||1);page++)data.push(...await api.get(path,{query:{...query,page,pageSize:100}}));
  return data;
}
export async function branchSelector(user,{allowAll=false}={}) {
  const branches=await api.get('/branches',{auth:false});
  const own=user&&user.role!=='ADMIN';
  return select('branchId',[
    ...(allowAll&&!own?[['',text('allBranches')]]:[]),
    ...branches.filter(b=>!own||b.branchId===user.branchId).map(b=>[b.branchId,b.branchName])
  ],own?{disabled:true}:{});
}
export function totals(data) {
  return el('dl',{class:'retail-totals'},['subtotal','tierDiscountPercent','tierDiscountAmount','discountAmount','amountBeforeVat','vatPercent','vatAmount','totalAmount','pointsToEarn'].map(key=>[
    el('dt',{},text(key)),el('dd',{},key.endsWith('Percent')?data[key]+'%':key==='pointsToEarn'?data[key]:formatCurrency(data[key]))
  ]));
}
export function invoiceView(result) {
  const i=result.invoice;
  return section('details',el('p',{},text('invoiceId')+': '+i.invoiceId),el('p',{},text('issuedAt')+': '+new Date(i.issuedAt).toLocaleString()),
    table([['name',r=>r.name],['quantity',r=>r.quantity],['price',r=>formatCurrency(r.price)]],[
      ...result.productLines.map(l=>({name:[l.productName,l.size,l.flavour,l.colour].filter(Boolean).join(' · '),quantity:l.quantity,price:l.unitPrice})),
      ...result.purchasedPackages.map(p=>({name:p.packageName,quantity:1,price:p.pricePaid}))
    ]),totals({...i,pointsToEarn:i.pointsEarned}),
    result.memberTierAfter?el('p',{},text('memberTierAfter')+': '+(result.memberTierAfter.tierName||result.memberTierAfter.tierId)):null,
    result.newMember?.initialPassword?el('p',{class:'retail-password'},text('temporaryPassword')+': '+result.newMember.initialPassword):null);
}
