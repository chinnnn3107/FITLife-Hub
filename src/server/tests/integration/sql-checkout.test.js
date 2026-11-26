'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
test('real SQL Server checkout, concurrency, rollback, snapshots and revenue', {skip:process.env.SQL_TEST_ENABLED!=='1',timeout:120000},async t=>{
  require('dotenv').config({quiet:true});
  process.env.JWT_SECRET=require('node:crypto').randomBytes(48).toString('hex');
  // Never rebuild the configured application DB. Own a brand-new, uniquely named test DB.
  const database=`FITLifeRetail_Test_${process.pid}_${Date.now()}`;
  process.env.DB_NAME=database;
  const env=require('../../src/config/env');
  const sql=require('mssql');
  const config={server:env.db.server,port:env.db.port,user:env.db.user,password:env.db.password,
    options:{encrypt:env.db.encrypt,trustServerCertificate:env.db.trustServerCertificate,instanceName:env.db.instanceName,enableArithAbort:true,useUTC:false},requestTimeout:30000};
  const master=await new sql.ConnectionPool({...config,database:'master'}).connect();
  let owned=false,pool,httpServer;
  try {
    assert.match(database,/^FITLifeRetail_Test_\d+_\d+$/);
    await master.request().query(`CREATE DATABASE [${database}]`);owned=true;
    pool=await new sql.ConnectionPool({...config,database}).connect();
    const dbRoot=path.resolve(__dirname,'../../../database');
    for(const folder of ['schema','triggers','views','procedures','seed']) {
      for(const file of (await fs.readdir(path.join(dbRoot,folder))).filter(x=>x.endsWith('.sql')).sort()) {
        const source=(await fs.readFile(path.join(dbRoot,folder,file),'utf8'))
          .replace(/^\uFEFF/, '')
          .replace(/USE FITLifeDB;/g,`USE [${database}];`);
        for(const batch of source.split(/^\s*GO\s*$/gmi))if(batch.trim())await pool.request().batch(batch);
      }
    }
    const service=require('../../src/modules/sales/sales.service');
    const inventory=require('../../src/modules/inventory/inventory.service');
    const reporting=require('../../src/modules/reporting/reporting.service');
    const catalog=require('../../src/modules/catalog/catalog.service');
    const {today}=require('../../src/shared/salesUtils');
    const rec={role:'RECEPTIONIST',personId:2,branchId:1,accountId:2},manager={role:'BRANCH_MANAGER',personId:1,branchId:1};
    const cart={memberId:1,discountAmount:0,lines:[{type:'PRODUCT',variantId:5,quantity:1}]};
    const checkout=async(body=cart)=>{
      const draft=await service.preview(rec,body);
      return service.checkout(rec,{...body,paymentMethod:'CASH',expectedTotalAmount:draft.totalAmount});
    };
    const state=async()=>JSON.stringify((await pool.request().query(`SELECT (SELECT COUNT(*) FROM dbo.INVOICE) AS Invoices,
      (SELECT COUNT(*) FROM dbo.INVOICE_PRODUCT_LINE) AS Lines,(SELECT COUNT(*) FROM dbo.PURCHASED_PACKAGE) AS Packages,
      (SELECT COUNT(*) FROM dbo.ACCOUNT) AS Accounts,(SELECT COUNT(*) FROM dbo.MEMBER) AS Members,
      (SELECT SUM(CAST(QuantityOnHand AS bigint)) FROM dbo.BRANCH_INVENTORY) AS Stock,
      (SELECT SUM(CAST(LoyaltyPoints AS bigint)) FROM dbo.MEMBER) AS Points`)).recordset);
    await t.test('approved schema needs no VAT columns and preview writes nothing',async()=>{
      assert.equal((await pool.request().query("SELECT COL_LENGTH('dbo.INVOICE','VatAmount') AS VatColumn")).recordset[0].VatColumn,null);
      const before=await state();await service.preview(rec,cart);assert.equal(await state(),before);
    });
    let issued;
    await t.test('successful checkout saves stock, points and price snapshots without tax',async()=>{
      const before=(await pool.request().query('SELECT QuantityOnHand FROM dbo.BRANCH_INVENTORY WHERE BranchID=1 AND VariantID=5')).recordset[0].QuantityOnHand;
      issued=await checkout();assert.equal('vatPercent' in issued.invoice,false);assert.equal('vatAmount' in issued.invoice,false);
      assert.equal(issued.invoice.totalAmount,issued.invoice.subtotal-issued.invoice.tierDiscountAmount-issued.invoice.discountAmount);
      assert.equal(issued.pointsEarned,Math.floor(issued.invoice.totalAmount/100000));
      assert.equal((await pool.request().query('SELECT QuantityOnHand FROM dbo.BRANCH_INVENTORY WHERE BranchID=1 AND VariantID=5')).recordset[0].QuantityOnHand,before-1);
      const old=issued.productLines[0].unitPrice;
      await pool.request().query('UPDATE dbo.PRODUCT_VARIANT SET Price=Price+1000 WHERE VariantID=5');
      assert.equal((await service.detail(rec,issued.invoice.invoiceId)).productLines[0].unitPrice,old);
      await pool.request().query('UPDATE dbo.PRODUCT_VARIANT SET Price=Price-1000 WHERE VariantID=5');
    });
    await t.test('changed price or total rejects checkout with no writes',async()=>{
      const before=await state();await assert.rejects(service.checkout(rec,{...cart,paymentMethod:'CASH',expectedTotalAmount:1}),{code:'PRICE_CHANGED'});assert.equal(await state(),before);
    });
    await t.test('SQL failure after new account, invoice, stock and package insert rolls everything back',async()=>{
      await pool.request().batch(`CREATE TRIGGER dbo.TR_Test_LoyaltyFailure ON dbo.MEMBER AFTER UPDATE AS
        BEGIN IF UPDATE(LoyaltyPoints) AND EXISTS(SELECT 1 FROM inserted WHERE FullName=N'Rollback candidate') THROW 50990,'Injected loyalty failure',1; END;`);
      const before=await state();
      const body={discountAmount:0,newMember:{fullName:'Rollback candidate',phoneNumber:'0909999000',nationalId:'079999999000',gender:'MALE',dateOfBirth:'2000-01-01',email:'rollback@example.test'},
        lines:[...cart.lines,{type:'PACKAGE',packageId:1}]};
      await assert.rejects(checkout(body));assert.equal(await state(),before);
      assert.equal((await pool.request().query("SELECT COUNT(*) AS n FROM dbo.ACCOUNT WHERE Email='rollback@example.test'")).recordset[0].n,0);
      await pool.request().batch('DROP TRIGGER dbo.TR_Test_LoyaltyFailure;');
    });
    await t.test('last product sold concurrently succeeds exactly once and never goes negative',async()=>{
      await inventory.change(manager,1,5,{quantityOnHand:1,minimumQuantity:0},false);
      const body={...cart,memberId:undefined,paymentMethod:'CASH',expectedTotalAmount:150000};
      const results=await Promise.allSettled([service.checkout(rec,body),service.checkout(rec,body)]);
      assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
      assert.equal((await pool.request().query('SELECT QuantityOnHand FROM dbo.BRANCH_INVENTORY WHERE BranchID=1 AND VariantID=5')).recordset[0].QuantityOnHand,0);
    });
    await t.test('restock creates missing branch stock and correction can set it to zero',async()=>{
      assert.deepEqual(await inventory.change(manager,1,2,{quantity:2,minimumQuantity:1},true),{previousQuantity:0,newQuantity:2});
      assert.deepEqual(await inventory.change(manager,1,2,{quantityOnHand:0,minimumQuantity:1},false),{previousQuantity:2,newQuantity:0});
      await inventory.change(manager,1,5,{quantity:30},true);
    });
    await t.test('SQL unique constraint rejects duplicate null variant attributes',async()=>{
      await assert.rejects(catalog.addVariant(2,{size:'1L',flavour:null,colour:'Black',price:150000,isOnSale:true}),{code:'DUPLICATE_VALUE'});
    });
    await t.test('new member, PT purchased package and points commit together',async()=>{
      const result=await checkout({discountAmount:0,newMember:{fullName:'Checkout candidate',phoneNumber:'0909999001',nationalId:'079999999001',gender:'FEMALE',dateOfBirth:'2000-01-01',email:'new@example.test'},lines:[{type:'PACKAGE',packageId:4,trainerId:3}]});
      assert.ok(result.newMember.memberId);assert.deepEqual(Object.keys(result.newMember).sort(),['accountId','memberId']);assert.equal(result.purchasedPackages[0].remainingSessions,10);assert.equal(result.purchasedPackages[0].pricePaid,4000000);
      assert.equal(result.pointsEarned,40);
    });
    await t.test('invoice, product line and package price snapshots cannot be rewritten',async()=>{
      await assert.rejects(pool.request().query(`UPDATE dbo.INVOICE SET TotalAmount=1 WHERE InvoiceID=${issued.invoice.invoiceId}`));
      await assert.rejects(pool.request().query(`UPDATE dbo.INVOICE_PRODUCT_LINE SET UnitPrice=1 WHERE InvoiceID=${issued.invoice.invoiceId}`));
      assert.equal((await pool.request().query('SELECT COUNT(*) AS n FROM dbo.vw_Invoice_Inconsistent')).recordset[0].n,0);
    });
    await t.test('real database day revenue and best sellers reconcile with final invoice totals',async()=>{
      const r=await reporting.daily(rec,1,today());
      const expected=(await pool.request().query('SELECT ISNULL(SUM(TotalAmount),0) AS Revenue FROM dbo.INVOICE WHERE BranchID=1 AND CAST(IssuedAt AS date)=CAST(GETDATE() AS date)')).recordset[0].Revenue;
      assert.equal(r.totalRevenue,Number(expected));
      const best=await reporting.bestSellers(manager,{date:today(),limit:100});assert.equal(best.reduce((sum,i)=>sum+Number(i.revenue),0),Number(expected));
    });
    await t.test('Spa visits deduct once and enforce type, date, account status and quota', async () => {
      const catalogue = require('../../src/modules/catalogue/catalogue.service');
      const membership = require('../../src/modules/membership/membership.service');
      const packageRow = await catalogue.create({
        packageName: 'Test Spa pass', packageType: 'SPA', durationDays: 30, totalSessions: 3, price: 100000,
      });
      const result = await checkout({ memberId: 1, lines: [{ type: 'PACKAGE', packageId: packageRow.packageId }] });
      const packageId = result.purchasedPackages[0].purchasedPackageId;
      const confirm = () => membership.confirmSpaVisit(packageId);
      assert.deepEqual(await confirm(), { purchasedPackageId: packageId, remainingSessions: 2 });
      await assert.rejects(membership.confirmSpaVisit(1), { code: 'NOT_A_SPA_PACKAGE' });
      await assert.rejects(pool.request().input('id', sql.Int, packageId)
        .query("EXEC dbo.sp_ConfirmSpaVisit @PurchasedPackageID = @id, @Now = '2099-12-31'"), { number: 50153 });

      const setStatus = (status) => pool.request().input('status', sql.VarChar(10), status).query(`
        UPDATE a SET Status = @status FROM dbo.ACCOUNT a
        JOIN dbo.MEMBER m ON m.AccountID = a.AccountID WHERE m.MemberID = 1;
      `);
      await setStatus('Disabled');
      try {
        await assert.rejects(confirm(), { code: 'MEMBER_ACCOUNT_DISABLED' });
        assert.equal((await membership.get(packageId, rec)).remainingSessions, 2);
      } finally {
        await setStatus('Active');
      }
      assert.equal((await confirm()).remainingSessions, 1);
      const attempts = await Promise.allSettled([confirm(), confirm()]);
      assert.equal(attempts.filter((item) => item.status === 'fulfilled').length, 1);
      assert.equal(attempts.find((item) => item.status === 'rejected').reason.code, 'NO_SESSIONS_LEFT');
      assert.equal((await membership.get(packageId, rec)).remainingSessions, 0);
    });
    await t.test('analytics queries run against the approved schema', async () => {
      const analytics = require('../../src/modules/reporting/analytics.repository');
      const allBranches = { branchId: null, from: '2026-01-01', to: '2026-12-31' };
      const oneBranch = { ...allBranches, branchId: 1 };
      const growth = await analytics.growth(allBranches);
      assert.ok(growth.months.some((item) => item.newMembers > 0));
      assert.ok(Number.isInteger(growth.validPurchasedPackages));
      assert.deepEqual(growth.branches.map((branch) => branch.branchId), [1, 2]);
      assert.equal(growth.branches.reduce((count, branch) => count + branch.newMembers, 0),
        growth.months.reduce((count, month) => count + month.newMembers, 0));
      assert.ok((await analytics.tiers()).length > 0);
      assert.ok((await analytics.ratings(oneBranch)).some((item) => item.hasReviews && item.distribution[5] > 0));
      const occupancy = await analytics.occupancy({ ...oneBranch, from: '2026-11-02', to: '2026-11-02' });
      assert.equal(occupancy.length, 16);
      assert.equal(occupancy.reduce((count, row) => count + row.checkInCount, 0), 1);
      for (const report of [analytics.utilisation, analytics.demand, analytics.groupFill]) {
        assert.ok(Array.isArray(await report(oneBranch)));
      }
    });
    await t.test('retention separates expiring and inactive members and excludes expired and other-branch purchases', async () => {
      const analytics = require('../../src/modules/reporting/analytics.repository');
      const scope = { branchId: manager.branchId, to: '2026-11-15' };
      const options = { endsWithinDays: 90, inactiveDays: 5, page: 1, pageSize: 20 };
      const ids = (result) => result.items.map((entry) => entry.member.memberId).sort((a, b) => a - b);
      const expiring = await analytics.retention(scope, { ...options, kind: 'EXPIRING' });
      const inactive = await analytics.retention(scope, { ...options, kind: 'INACTIVE' });
      const all = await analytics.retention({ ...scope, branchId: null }, { ...options, kind: 'INACTIVE' });
      assert.deepEqual(ids(expiring), [2]);
      assert.deepEqual(ids(inactive), [1, 2]);
      assert.deepEqual(ids(all), [1, 2, 4]);
      assert.deepEqual(await analytics.retention(scope, { ...options, kind: 'INACTIVE', page: 2 }), { items: [], total: 2 });
    });
    await t.test('HTTP checkout response completes below one second with warmed SQL connection pool',async()=>{
      const app=require('../../src/app');
      httpServer=await new Promise(resolve=>{const server=app.listen(0,'127.0.0.1',()=>resolve(server));});
      const identity=require('../../src/modules/identity/identity.repository');
      const actor=await identity.findAccountById(2);
      const token=require('../../src/modules/identity/tokenService').signAccessToken({accountId:2,personId:2,role:'RECEPTIONIST',branchId:1,passwordHash:actor.PasswordHash}).accessToken;
      const draft=await service.preview(rec,cart);
      const httpCheckout=async()=>{
        const response=await fetch(`http://127.0.0.1:${httpServer.address().port}/api/v1/invoices`,{method:'POST',headers:{
          'Content-Type':'application/json',Authorization:'Bearer '+token,'Idempotency-Key':require('node:crypto').randomUUID()
        },body:JSON.stringify({...cart,paymentMethod:'CASH',expectedTotalAmount:draft.totalAmount})});
        const body=await response.json();assert.equal(response.status,201,JSON.stringify(body));return body;
      };
      await httpCheckout();const durations=[];
      for(let i=0;i<6;i++){const begin=performance.now();await httpCheckout();durations.push(performance.now()-begin);}
      durations.sort((a,b)=>a-b);t.diagnostic(JSON.stringify({samples:durations.length,medianMs:durations[3],p95Ms:durations.at(-1)}));
      assert.ok(durations.at(-1)<1000,`Slowest checkout: ${durations.at(-1).toFixed(1)} ms`);
    });
  } finally {
    if(httpServer)await new Promise(resolve=>{httpServer.closeAllConnections();httpServer.close(resolve);});
    await require('../../src/db/pool').closePool().catch(()=>{});
    if(pool)await pool.close();
    if(owned){assert.match(database,/^FITLifeRetail_Test_\d+_\d+$/);await master.request().query(`ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${database}];`);}
    await master.close();
  }
});
