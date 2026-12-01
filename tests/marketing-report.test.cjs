const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { NextRequest } = require('next/server');
const jwt = require('jsonwebtoken');
function load(file, mocks = {}, env = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', 'process', code)(name => mocks[name] ?? require(name), module, module.exports, { env });
  return module.exports;
}
const report = load('src/lib/marketing/report.ts');
const queries = load('src/lib/marketing/reportQueries.ts');
const range = { start: '2026-11-01', end: '2026-11-30' };
test('dates reject impossible, reversed, future and excessive ranges', () => {
  const now = new Date('2026-12-02T00:00:00Z');
  for (const r of [{ start: '2026-02-30', end: '2026-03-01' }, { start: range.end, end: range.start }, { start: '2026-12-03', end: '2026-12-03' }, { start: '2025-01-01', end: '2026-01-02' }]) assert.ok(report.dateRangeError(r, now));
  assert.equal(report.dateRangeError({start:'2024-01-01',end:'2024-12-31'}, now),null);
  assert.equal(report.dateRangeError(range, now),null);
  assert.deepEqual(queries.reportBounds(range), {start:Date.parse('2026-11-01T00:00:00Z'),endExclusive:Date.parse('2026-12-01T00:00:00Z')});
  assert.equal(report.reportPeriods(new Date('2026-01-01T01:00:00Z')).previous.start,'2025-12-01');
});
test('revenue totals reject mixed currencies and include renewals separately', () => {
  const rows = [{currency:'USD',renewal:false,payments:1,gross:10},{currency:'USD',renewal:true,payments:2,gross:20}];
  assert.deepEqual(report.paymentTotals(rows),{payments:3,initialPayments:1,renewalPayments:2,gross:30,initialGross:10,renewalGross:20});
  assert.throws(()=>report.paymentTotals([...rows,{currency:'PHP',renewal:false,payments:1,gross:500}]),/currencies/);
});
test('query excludes free, sandbox and test records without filtering Meta delivery state', () => {
  const pipeline=queries.paymentReportPipeline(range,'users');
  assert.equal(pipeline[0].$match.production,true);
  assert.equal(pipeline[0].$match.value.$gt,0);
  assert.equal('state' in pipeline[0].$match,false);
  assert.equal(pipeline[2].$match['owner.isTestAccount'].$ne,true);
  assert.equal(pipeline[2].$match['owner.deletionPending'].$ne,true);
  assert.equal(pipeline[3].$facet.summary[0].$group._id,'$userId');
  assert.equal(pipeline[3].$facet.groups[0].$group._id.currency,'$currency');
  assert.equal(queries.registrationFilter(range).isVerified,true);
});
function api({connected=true,fail=false,groups=[],summary=[]}={}) {
  let calls=0;
  const route=load('src/app/api/admin/marketing-analytics/route.ts',{
    '@/lib/marketing/report':report,'@/lib/marketing/reportQueries':queries,
    '@/lib/db':{connectDB:async()=>{calls++;}},mongoose:{connection:{readyState:connected?1:0}},
    '@/models/User':{User:{collection:{name:'users'},countDocuments:()=>({maxTimeMS:async()=>7})}},
    '@/models/Advertising':{AdPayment:{aggregate:()=>({option:async()=>{if(fail)throw Error('private error');return [{groups,summary}];}})}},
  },{JWT_SECRET:'test-secret',AD_MEASUREMENT_ENABLED:'false'});
  return {calls:()=>calls,get:(role='admin',query='start=2026-11-01&end=2026-11-30')=>route.GET(new NextRequest(`http://localhost/api/admin/marketing-analytics?${query}`,{headers:role?{cookie:`admin_session=${jwt.sign({role},'test-secret')}`}:{}}))};
}
test('admin authentication and range validation precede database access',async()=>{
  const route=api();
  for(const role of [null,'user'])assert.equal((await route.get(role)).status,401);
  assert.equal((await route.get('admin','start=bad')).status,400);
  assert.equal(route.calls(),0);
});
test('empty report returns real zero counts but unavailable attribution and no currency',async()=>{
  const response=await api().get(); const data=await response.json();
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  assert.equal(data.verifiedRegistrations,7);assert.equal(data.summary.payments,0);
  assert.deepEqual(data.currencies,[]);assert.equal(data.availability.attribution,false);
  assert.equal(data.measurementEnabled,false);
});
test('route returns only aggregate records and preserves separate currencies',async()=>{
  const groups=['USD','PHP'].map(currency=>({store:'ios',plan:'monthly',currency,renewal:false,payments:1,gross:'10.50',userId:'private'}));
  const response=await api({groups,summary:[{payments:2,payingAccounts:1,initialPayments:2,renewalPayments:0,latestPaymentAt:Date.parse('2026-11-10')}]}).get();
  const data=await response.json();assert.equal(data.summary.payingAccounts,1);assert.deepEqual(data.currencies,['PHP','USD']);
  assert.equal(data.groups[0].gross,10.5);assert.equal(JSON.stringify(data).includes('private'),false);
});
test('database failures cannot masquerade as successful empty reports',async()=>{
  for (const options of [{connected:false},{fail:true}]) {
    const response=await api(options).get();assert.equal(response.status,503);
    const data=await response.json();assert.ok(data.error);assert.equal(data.summary,undefined);assert.equal(JSON.stringify(data).includes('private error'),false);
  }
});
