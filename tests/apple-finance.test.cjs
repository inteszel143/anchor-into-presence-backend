const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const jwt = require('jsonwebtoken');
const { generateKeyPairSync } = require('node:crypto');
const { gzipSync } = require('node:zlib');
const { NextRequest } = require('next/server');
function load(file, mocks = {}, env = {}, fetcher = () => { throw Error('Unexpected network access'); }) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', 'process', 'fetch', code)(name => mocks[name] ?? require(name), mod, mod.exports, { env }, fetcher);
  return mod.exports;
}
const file = 'src/lib/marketing/appleFinance.ts';
const finance = load(file);
const columns = ['Start Date', 'End Date', 'Vendor Identifier', 'Quantity', 'Extended Partner Share', 'Partner Share Currency', 'Sale or Return', 'Customer Price', 'Customer Currency'];
const row = (overrides = {}) => ({ 'Start Date': '10/25/2026', 'End Date': '11/28/2026', 'Vendor Identifier': 'our.monthly', Quantity: '2', 'Extended Partner Share': '14.00', 'Partner Share Currency': 'USD', 'Sale or Return': 'S', 'Customer Price': '10.00', 'Customer Currency': 'USD', ...overrides });
const report = (...rows) => columns.join('\t') + '\n' + rows.map(r => columns.map(c => r[c]).join('\t')).join('\n');
const parse = (...rows) => finance.parseAppleFinance(report(...rows), '2026-11', ['our.monthly']);
test('financial report reconciles real gross, returns, deductions and proceeds', () => {
  const result = parse(row(), row({Quantity:'-1','Extended Partner Share':'-7.00','Sale or Return':'R','Customer Price':'-10.00'}));
  assert.deepEqual(result.rows[0], {customerCurrency:'USD',proceedsCurrency:'USD',gross:20,refunds:10,feesAndTaxes:3,netRevenue:7,sales:2,returns:1});
  assert.deepEqual(result.period, {start:'2026-10-25',end:'2026-11-28'});
});
test('other vendor products are excluded; empty scope is not accepted', () => {
  assert.equal(parse(row({'Vendor Identifier':'another.app'})).rows.length, 0);
  assert.throws(() => finance.parseAppleFinance(report(row()), '2026-11', []), /product IDs/);
});
test('currencies stay separate and cross-currency deductions are never invented', () => {
  const result = parse(row(), row({'Customer Currency':'PHP','Customer Price':'500.00','Partner Share Currency':'USD'}));
  assert.equal(result.rows.length,2);
  const php=result.rows.find(r=>r.customerCurrency==='PHP');
  assert.equal(php.gross,1000);assert.equal(php.netRevenue,14);assert.equal(php.feesAndTaxes,null);
});
test('small decimal amounts sum exactly without rounding each line', () => {
  const r=parse(...Array.from({length:10},()=>row({Quantity:'1','Customer Price':'0.1','Extended Partner Share':'0.07'}))).rows[0];
  assert.equal(r.gross,1);assert.equal(r.netRevenue,.7);assert.equal(r.feesAndTaxes,.3);
});
test('malformed, unsafe or inconsistent amounts and dates fail instead of showing partial results', () => {
  for (const invalid of [
    {'Customer Price':'NaN'}, {'Customer Price':'9007199254740991'}, {Quantity:'1.5'},
    {'Customer Currency':'bad'}, {'Sale or Return':'R'}, {'Start Date':'02/30/2026'},
    {'Extended Partner Share':'-1'}, {'Customer Price':'1.1234567'}
  ]) assert.throws(()=>parse(row(),row(invalid)));
  assert.throws(()=>parse(row(),row({'End Date':'12/01/2026'})),/periods/);
  assert.throws(()=>finance.parseAppleFinance('Unknown\tFormat\n1\t2','2026-11',['our.monthly']),/format/);
});
test('quoted TSV, BOM and CRLF are supported; broken quotes are rejected', () => {
  const text='\uFEFF'+report(row({'Vendor Identifier':'"our.monthly"'})).replaceAll('\n','\r\n');
  assert.equal(finance.parseAppleFinance(text,'2026-11',['our.monthly']).matchedRows,1);
  assert.throws(()=>finance.parseAppleFinance(report(row())+'\n"unfinished','2026-11',['our.monthly']));
});
test('invalid and future fiscal months are rejected before any upstream request', async()=>{
  for(const month of ['2026-13','2026-00','not-a-date','9999-01']) await assert.rejects(finance.getAppleFinance(month), /valid fiscal month/);
  await assert.rejects(finance.getAppleFinance('2025-01'),e=>e.code==='not_configured');
});
const { privateKey, publicKey } = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const env={APPLE_FINANCE_VENDOR_NUMBER:'123456',APPLE_FINANCE_ISSUER_ID:'issuer',APPLE_FINANCE_KEY_ID:'key',APPLE_FINANCE_PRIVATE_KEY_PATH:'/key.p8',APPLE_FINANCE_PRODUCT_IDS:'our.monthly'};
const mocks={'node:fs/promises':{readFile:async()=>privateKey.export({format:'pem',type:'pkcs8'})}};
test('connector requests only the selected fiscal report, accepts gzip and scopes products', async()=>{
  const api=load(file,mocks,env,async(url,options)=>{
    assert.equal(url.origin,'https://api.appstoreconnect.apple.com');
    assert.equal(url.searchParams.get('filter[regionCode]'),'ZZ');
    assert.equal(url.searchParams.get('filter[reportDate]'),'2025-04');
    assert.equal(url.searchParams.get('filter[vendorNumber]'),'123456');
    assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
    const payload=jwt.verify(options.headers.Authorization.slice(7),publicKey,{algorithms:['ES256'],audience:'appstoreconnect-v1'});
    assert.equal(payload.iss,'issuer');
    const january = {'Start Date':'12/29/2024','End Date':'02/01/2025'};
    return new Response(gzipSync(report(row(january),row({...january,'Vendor Identifier':'other'}))));
  });
  assert.equal((await api.getAppleFinance('2025-01')).matchedRows,1);
});
test('calendar month selections map to Apple fiscal periods across fiscal and calendar year boundaries', () => {
  const expected = ['2026-04','2026-05','2026-06','2026-07','2026-08','2026-09','2026-10','2026-11','2026-12','2027-01','2027-02','2027-03'];
  expected.forEach((period, index) => assert.equal(finance.appleFiscalReportDate(`2026-${String(index + 1).padStart(2,'0')}`),period));
  assert.equal(finance.appleFiscalReportDate('2025-12'),'2026-03');
  for (const invalid of ['2026-00','2026-13','2026-9','not-a-month']) assert.throws(()=>finance.appleFiscalReportDate(invalid));
});
test('September selection requests period 12 and retains September label with actual Apple coverage', async () => {
  const api=load(file,mocks,env,async(url)=>{
    assert.equal(url.searchParams.get('filter[reportDate]'),'2026-12');
    return new Response(gzipSync(report(row({'Start Date':'08/30/2026','End Date':'09/26/2026'}))));
  });
  const result=await api.getAppleFinance('2026-09');
  assert.equal(result.month,'2026-09');
  assert.deepEqual(result.period,{start:'2026-08-30',end:'2026-09-26'});
});
test('December selection uses next fiscal year period 03 and never falls back to September', async () => {
  const requests=[];
  const api=load(file,mocks,env,async(url)=>{
    requests.push(url.searchParams.get('filter[reportDate]'));
    return new Response('',{status:404});
  });
  await assert.rejects(api.getAppleFinance('2025-12'),e=>e.code==='not_ready');
  assert.deepEqual(requests,['2026-03']);
});
test('upstream failures produce safe errors and never zero totals or leaked response bodies',async()=>{
  for(const [status,code] of [[401,'access_denied'],[403,'access_denied'],[404,'not_ready'],[429,'upstream_error'],[500,'upstream_error']]) {
    const api=load(file,mocks,env,async()=>new Response('secret vendor detail',{status}));
    await assert.rejects(api.getAppleFinance('2025-01'),e=>e.code===code&&!e.message.includes('secret'));
  }
});
test('admin route rejects unauthorized requests before calling Apple and is never publicly cached',async()=>{
  let calls=0;
  const route=load('src/app/api/admin/marketing-analytics/finance/route.ts',{'@/lib/marketing/appleFinance':{...finance,getAppleFinance:async()=>{calls++;return {rows:[]};}}},{JWT_SECRET:'test-secret'});
  const request=role=>new NextRequest('http://localhost/api/admin/marketing-analytics/finance?month=2025-01',{headers:role?{cookie:`admin_session=${jwt.sign({role},'test-secret')}`}:{}});
  for(const role of [null,'user']) assert.equal((await route.GET(request(role))).status,401);
  assert.equal(calls,0);
  const response=await route.GET(request('admin'));
  assert.equal(response.status,200);assert.equal(calls,1);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
});

test('downloaded Apple ZZ header and country summary do not double-count revenue', () => {
  const text = report(row(),row({'Vendor Identifier':'other'})).replace('Sale or Return','Sales or Return') +
    '\nTotal_Rows\t2\nCountry Of Sale\tPartner Share Currency\tQuantity\tExtended Partner Share\nUS\tUSD\t4\t28.00\n';
  const result = finance.parseAppleFinance(text,'2026-11',['our.monthly']);
  assert.equal(result.matchedRows,1);
  assert.equal(result.rows[0].gross,20);
  assert.equal(result.rows[0].netRevenue,14);
});
test('footer count detects truncated transactions and unexpected trailing content', () => {
  for(const suffix of [
    '\nTotal_Rows\t2',
    '\nTotal_Rows\t1\nUnknown\tSummary',
    '\nTotal_Rows\t1\nCountry Of Sale\tPartner Share Currency\tQuantity\tExtended Partner Share\nUS\tUSD\t1\tNaN',
    '\nmalformed\ttransaction\nTotal_Rows\t2'
  ]) assert.throws(()=>finance.parseAppleFinance(report(row())+suffix,'2026-11',['our.monthly']));
  assert.equal(finance.parseAppleFinance(report(row())+'\nTotal_Rows\t1','2026-11',['our.monthly']).matchedRows,1);
});
test('canonical and alias column collisions are rejected', () => {
  assert.throws(()=>finance.parseAppleFinance(report(row()).replace('Sale or Return','Sale or Return\tSales or Return'),'2026-11',['our.monthly']),/format/);
});

const { netProceedsByCurrency } = load('src/lib/marketing/financeSummary.ts');
test('net revenue summary combines only settlement currencies and does not subtract refunds twice', () => {
  const result = parse(row(), row({Quantity:'-1','Extended Partner Share':'-7.00','Sale or Return':'R','Customer Price':'-10.00'}));
  assert.deepEqual(netProceedsByCurrency(result.rows),[{currency:'USD',netRevenue:7}]);
  assert.deepEqual(netProceedsByCurrency([
    {...result.rows[0],netRevenue:0.1},
    {...result.rows[0],customerCurrency:'PHP',netRevenue:0.2,feesAndTaxes:null},
    {...result.rows[0],customerCurrency:'EUR',proceedsCurrency:'EUR',netRevenue:-4},
  ]),[{currency:'EUR',netRevenue:-4},{currency:'USD',netRevenue:0.3}]);
});
test('net revenue summary keeps empty reports empty and rejects unsafe amounts', () => {
  assert.deepEqual(netProceedsByCurrency([]),[]);
  for (const netRevenue of [NaN, Infinity, Number.MAX_VALUE]) {
    assert.throws(()=>netProceedsByCurrency([{proceedsCurrency:'USD',netRevenue}]));
  }
  assert.throws(()=>netProceedsByCurrency([{proceedsCurrency:'invalid',netRevenue:1}]));
  assert.throws(()=>netProceedsByCurrency([{proceedsCurrency:'USD',netRevenue:5e9},{proceedsCurrency:'USD',netRevenue:5e9}]));
});
