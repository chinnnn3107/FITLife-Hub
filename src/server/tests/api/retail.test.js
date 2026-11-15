'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
// These are fake connection settings: this HTTP suite stubs repositories and never opens SQL.
Object.assign(process.env,{NODE_ENV:'test',DB_SERVER:'unused',DB_USER:'unused',DB_PASSWORD:'unused',JWT_SECRET:'retail-test-secret-'.repeat(4),LOG_LEVEL:'silent'});
test('retail HTTP contracts and authorization',async t=>{
  const jwt=require('jsonwebtoken');
  const identity=require('../../src/modules/identity/identity.repository');
  const catalog=require('../../src/modules/catalog/catalog.repository');
  const catalogService=require('../../src/modules/catalog/catalog.service');
  const inventory=require('../../src/modules/inventory/inventory.repository');
  const sales=require('../../src/modules/sales/sales.service');
  const reporting=require('../../src/modules/reporting/reporting.repository');
  const s=require('../../src/shared/salesSchemas');
  const users={1:{dbRole:'Receptionist',branchId:1},2:{dbRole:'BranchManager',branchId:1},3:{dbRole:'Admin',branchId:null},4:{dbRole:'Member'},5:{dbRole:'Receptionist',accountStatus:'Disabled'},6:{dbRole:'PT',branchId:1}};
  t.mock.method(identity,'byId',async id=>users[id]?{accountId:id,personId:id,fullName:'Test',accountStatus:'Active',employeeStatus:'Working',...users[id]}:null);
  t.mock.method(catalog,'packages',async()=>[{packageId:1,packageName:'Gym',price:100000,isOnSale:true}]);
  t.mock.method(catalog,'products',async()=>({data:[],total:0}));
  t.mock.method(catalogService,'createProduct',async()=>({productId:1}));
  t.mock.method(inventory,'list',async()=>({data:[],total:0}));
  t.mock.method(reporting,'daily',async f=>({branchId:f.branchId,date:f.from,totalRevenue:0,invoiceCount:0}));
  t.mock.method(reporting,'comparison',async()=>[]);
  let checkouts=0;
  t.mock.method(sales,'checkout',async()=>{checkouts++;await new Promise(r=>setTimeout(r,15));return {invoice:{invoiceId:99,totalAmount:108000},productLines:[],purchasedPackages:[]};});
  const app=require('../../src/app');
  const server=await new Promise(resolve=>{const x=app.listen(0,'127.0.0.1',()=>resolve(x));});
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const url='http://127.0.0.1:'+server.address().port+'/api/v1';
  async function request(method,path,{user,body,key,token}={}) {
    const headers={'Content-Type':'application/json','Accept-Language':'en'};
    if(user)headers.Authorization='Bearer '+jwt.sign({},process.env.JWT_SECRET,{subject:String(user),expiresIn:'1h'});
    if(token)headers.Authorization='Bearer '+token;
    if(key)headers['Idempotency-Key']=key;
    const res=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
    return {status:res.status,body:await res.json()};
  }
  const body={paymentMethod:'CASH',discountAmount:0,expectedTotalAmount:108000,lines:[{type:'PRODUCT',variantId:1,quantity:1}]};
  await t.test('browser can load login modules with its same-origin Origin header',async()=>{
    const origin='http://127.0.0.1:'+server.address().port;
    for(const file of ['/js/pages/login.js','/js/config.js','/js/i18n/index.js']) {
      const response=await fetch(origin+file,{headers:{Origin:origin}});
      assert.equal(response.status,200,file);assert.match(response.headers.get('content-type'),/javascript/);
    }
    const rejected=await fetch(origin+'/js/pages/login.js',{headers:{Origin:'https://untrusted.example'}});
    assert.equal(rejected.status,403);
  });
  await t.test('public catalog is readable without authentication',async()=>assert.equal((await request('GET','/packages')).status,200));
  await t.test('off-sale catalog requires Admin authentication',async()=>{
    assert.equal((await request('GET','/products?includeOffSale=true')).status,401);
    assert.equal((await request('GET','/products?includeOffSale=true',{user:2})).status,403);
    assert.equal((await request('GET','/products?includeOffSale=true',{user:3})).status,200);
  });
  await t.test('invoice creation requires authentication and Receptionist role',async()=>{
    assert.equal((await request('POST','/invoices',{body})).status,401);
    for(const user of [2,3,4,6])assert.equal((await request('POST','/invoices',{user,body})).status,403);
    assert.equal((await request('POST','/invoices',{user:5,body})).status,401);
  });
  await t.test('tampered JWT is rejected',async()=>assert.equal((await request('GET','/auth/me',{token:'invalid.jwt.value'})).status,401));
  await t.test('invalid quantities and payment methods return validation errors',async()=>{
    for(const patch of [{paymentMethod:'ONLINE'},{lines:[{type:'PRODUCT',variantId:1,quantity:-1}]},{expectedTotalAmount:-1}]){
      const r=await request('POST','/invoices',{user:1,body:{...body,...patch},key:'valid-key-001'});
      assert.equal(r.status,422);assert.equal(r.body.error.code,'VALIDATION_ERROR');assert.ok(r.body.error.requestId);
    }
  });
  await t.test('missing idempotency key rejected',async()=>assert.equal((await request('POST','/invoices',{user:1,body})).status,422));
  await t.test('concurrent HTTP retries create a single invoice',async()=>{
    const [a,b]=await Promise.all([request('POST','/invoices',{user:1,body,key:'checkout-retry-001'}),request('POST','/invoices',{user:1,body,key:'checkout-retry-001'})]);
    assert.equal(a.status,201);assert.equal(b.status,201);assert.equal(checkouts,1);assert.deepEqual(a.body,b.body);
    assert.equal((await request('POST','/invoices',{user:1,body:{...body,expectedTotalAmount:2},key:'checkout-retry-001'})).status,409);
  });
  await t.test('branch inventory and revenue are scoped to assignment',async()=>{
    assert.equal((await request('GET','/branches/2/inventory',{user:1})).status,403);
    assert.equal((await request('GET','/branches/1/inventory',{user:1})).status,200);
    assert.equal((await request('GET','/branches/2/daily-revenue',{user:2})).status,403);
    assert.equal((await request('GET','/branches/1/daily-revenue?date=2020-01-01',{user:1})).status,403);
  });
  await t.test('only Branch Manager can adjust stock',async()=>{
    for(const user of [1,3])assert.equal((await request('POST','/branches/1/inventory/1/restock',{user,body:{quantity:1}})).status,403);
    assert.equal((await request('POST','/branches/1/inventory/1/restock',{user:2,body:{quantity:0}})).status,422);
  });
  await t.test('Admin alone manages products and compares branches',async()=>{
    const product={productName:'Bottle',productType:'WaterBottle',variants:[{price:100000}]};
    assert.equal((await request('POST','/products',{user:2,body:product})).status,403);
    assert.equal((await request('POST','/products',{user:3,body:product})).status,201);
    assert.equal((await request('GET','/reports/revenue/branch-comparison',{user:2})).status,403);
    assert.equal((await request('GET','/reports/revenue/branch-comparison',{user:3})).status,200);
  });
  await t.test('partial price update never silently reopens an off-sale variant',()=>{
    assert.deepEqual(s.variantPatch.parse({price:200000}),{price:200000});assert.equal(s.variantPatch.safeParse({}).success,false);
    assert.deepEqual(s.packagePatch.parse({price:200000}),{price:200000});
  });
});
