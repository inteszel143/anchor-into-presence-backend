const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const jwt = require('jsonwebtoken');
const {NextRequest} = require('next/server');
function load(file, mocks = {}, env = {}) {
 const module = {exports:{}};
 const code = ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 new Function('require','module','exports','process',code)(name=>mocks[name] ?? require(name),module,module.exports,{env});
 return module.exports;
}
const plans = load('src/lib/subscriptionPlan.ts');
const {retentionSnapshot} = load('src/lib/marketing/retention.ts',{'../subscriptionPlan':plans});
const checkedAt = Date.parse('2026-12-06T00:00:00Z');
const sub = (id, patch={}) => ({originalTransactionId:id,productId:'com.mindfully.premium.monthly',status:'Active',autoRenewEnabled:true,expiresAt:checkedAt+86400000,...patch});
const account = (id, subscriptions, patch={}) => ({id,name:'private-name',email:'private-email',subscriptions,unavailablePurchases:0,conflict:false,...patch});
const report = subscribers => ({environment:'production',checkedAt,subscribers});
test('snapshot separates health states and renewal settings without inventing retention rates',()=>{
 const result = retentionSnapshot(report([account('a',[
  sub('1'),sub('2',{autoRenewEnabled:false}),sub('3',{status:'Grace period',autoRenewEnabled:null,expiresAt:checkedAt-1}),
  sub('4',{status:'Billing retry'}),sub('5',{status:'Expired'}),sub('6',{status:'Revoked'}),
  sub('7',{productId:'com.mindfull.premium.year',expiresAt:checkedAt+31*86400000}),
 ])]),new Set(['a']));
 assert.deepEqual(result.groups[0],{plan:'monthly',active:2,grace:1,retry:1,expired:1,revoked:1,autoRenewOn:1,autoRenewOff:1,autoRenewUnknown:1,endingSoon:2});
 assert.equal(result.groups[1].active,1);
 assert.equal(result.groups[1].endingSoon,0);
 assert.equal(result.confirmedAccounts,1);
 assert.equal(JSON.stringify(result).includes('private-'),false);
 assert.equal('retentionRate' in result,false);
});
test('snapshot excludes ineligible, conflicting and incomplete accounts; deduplicates chains',()=>{
 const result = retentionSnapshot(report([
  account('a',[sub('1'),sub('1'),sub('unknown',{productId:'not-known'})]),
  account('test',[sub('2')]),account('conflict',[sub('3')],{conflict:true}),
  account('partial',[sub('4')],{unavailablePurchases:1}),
 ]),new Set(['a','conflict','partial']));
 assert.equal(result.groups[0].active,1);
 assert.equal(result.reviewedAccounts,2);
 assert.equal(result.excludedAccounts,1);
 assert.equal(result.unsupportedSubscriptions,1);
});
test('ending period window includes exactly 30 days but excludes expired periods',()=>{
 const result = retentionSnapshot(report([account('a',[sub('1',{expiresAt:checkedAt}),sub('2',{expiresAt:checkedAt+30*86400000}),sub('3',{expiresAt:null})])]),new Set(['a']));
 assert.equal(result.groups[0].endingSoon,1);
});
function api({failure=false}={}) {
 let calls=0;
 const route=load('src/app/api/admin/marketing-analytics/retention/route.ts',{
  '@/lib/db':{connectDB:async()=>{calls++;}},mongoose:{connection:{readyState:1}},
  '@/lib/appleSubscribers':{getAppleSubscribers:async environment=>{assert.equal(environment,'production');if(failure)throw Error('private key');return report([account('a',[sub('1')]),account('test',[sub('2')])]);}},
  '@/models/User':{User:{find:filter=>{assert.equal(filter.isTestAccount.$ne,true);assert.equal(filter.deletionPending.$ne,true);return {select:()=>({maxTimeMS:()=>({lean:async()=>[{_id:'a'}]})})};}}},
  '@/lib/marketing/retention':{retentionSnapshot},
 },{JWT_SECRET:'test-secret'});
 return {calls:()=>calls,get:role=>route.GET(new NextRequest('http://localhost/api/admin/marketing-analytics/retention',{headers:role?{cookie:`admin_session=${jwt.sign({role},'test-secret')}`}:{}}))};
}
test('snapshot endpoint authenticates before store access and returns aggregate data only',async()=>{
 const route=api();
 assert.equal((await route.get(null)).status,401);
 assert.equal((await route.get('user')).status,401);
 assert.equal(route.calls(),0);
 const response=await route.get('admin');const data=await response.json();
 assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 assert.equal(data.groups[0].active,1);
 assert.equal(data.excludedAccounts,1);
 assert.equal('subscribers' in data,false);
 assert.equal(JSON.stringify(data).includes('private-'),false);
});
test('store failures return an error, not fake empty subscriber totals',async()=>{
 const response=await api({failure:true}).get('admin');
 assert.equal(response.status,503);
 const data=await response.json();assert.equal(data.groups,undefined);
 assert.equal(JSON.stringify(data).includes('private key'),false);
});
