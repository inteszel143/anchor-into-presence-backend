const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const jwt=require('jsonwebtoken');
const {NextRequest}=require('next/server');
function load(file,mocks={},env={},fetcher=globalThis.fetch){
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 new Function('require','module','exports','process','fetch',code)(name=>mocks[name]??require(name),module,module.exports,{env},fetcher);return module.exports;
}
const connector=load('src/lib/marketing/metaReporting.ts');
const metrics=load('src/lib/marketing/metaReport.ts');
const dates=load('src/lib/marketing/report.ts');
const config={token:'never-print-this',accountId:'123',appId:'456',version:'v27.0'};
const range={start:'2026-11-01',end:'2026-11-30'};
const account={id:'act_123',name:'Test account',currency:'USD',timezone_name:'America/New_York'};
const appSet={id:'10',campaign_id:'20',promoted_object:{application_id:'456'}};
const row={account_id:'123',account_currency:'USD',adset_id:'10',campaign_id:'20',campaign_name:'App campaign',adset_name:'App set',ad_id:'30',ad_name:'App ad',publisher_platform:'facebook',spend:'12.50',impressions:'100',clicks:'5',actions:[{action_type:'mobile_app_install',value:'2'},{action_type:'app_custom_event.fb_mobile_purchase',value:'1'},{action_type:'omni_purchase',value:'1'},{action_type:'purchase',value:'1'}],action_values:[{action_type:'app_custom_event.fb_mobile_purchase',value:'9.99'},{action_type:'omni_purchase',value:'9.99'}]};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function fixture({sets=[appSet],rows=[row],insights}={}){
 const calls=[];return {calls,request:async(url,options)=>{url=new URL(url);calls.push({url,options});if(url.pathname.endsWith('/adsets'))return json({data:sets});if(url.pathname.endsWith('/insights'))return insights?insights(url):json({data:rows});return json(account);}};
}
test('configuration requires a separate reporting token and validates IDs/version',()=>{
 assert.throws(()=>connector.metaReportingConfiguration({META_APP_ACCESS_TOKEN:'event-token'}),e=>e.code==='not_configured');
 assert.throws(()=>connector.metaReportingConfiguration({META_ADS_ACCESS_TOKEN:'token',META_AD_ACCOUNT_ID:'../../other',META_APP_ID:'456'}));
 assert.deepEqual(connector.metaReportingConfiguration({META_ADS_ACCESS_TOKEN:'token',META_AD_ACCOUNT_ID:'act_123',META_APP_ID:'456'}),{token:'token',accountId:'123',appId:'456',version:'v27.0'});
});
test('reads only the configured app and account; aliases never double-count purchases',async()=>{
 const f=fixture({sets:[appSet,{id:'11',campaign_id:'21',promoted_object:{application_id:'999'}},{id:'12',campaign_id:'22'}]});
 const result=await connector.fetchMetaReport(config,range,f.request);
 assert.equal(result.matchingAdSets,1);assert.equal(result.excludedAdSets,2);assert.equal(result.rows[0].purchases,1);assert.equal(result.rows[0].purchaseValue,9.99);
 const query=f.calls.find(c=>c.url.pathname.endsWith('/insights')).url;
 assert.deepEqual(JSON.parse(query.searchParams.get('filtering')),[{field:'adset.id',operator:'IN',value:['10']}]);
 assert.equal(query.searchParams.get('breakdowns'),'publisher_platform');
 assert.equal(result.account.timezone,'America/New_York');
 for(const call of f.calls){assert.equal(call.url.searchParams.has('access_token'),false);assert.equal(call.options.headers.Authorization,'Bearer never-print-this');assert.equal(call.options.redirect,'error');}
 assert.equal(JSON.stringify(result).includes(config.token),false);
});
test('no app-linked sets is a successful empty connection, not all-account reporting',async()=>{
 const f=fixture({sets:[]});const result=await connector.fetchMetaReport(config,range,f.request);
 assert.equal(result.matchingAdSets,0);assert.deepEqual(result.rows,[]);assert.equal(f.calls.length,2);
});
test('missing metrics remain null; explicit zero is preserved and zero spend has no ROAS',async()=>{
 const f=fixture({rows:[{...row,spend:'0',actions:[{action_type:'mobile_app_install',value:'0'}],action_values:undefined}]});
 const result=await connector.fetchMetaReport(config,range,f.request);const r=result.rows[0];
 assert.equal(r.installs,0);assert.equal(r.purchases,null);assert.equal(r.purchaseValue,null);assert.equal(metrics.metaRoas(r),null);
 const total=metrics.metaTotals([r,{...r,purchases:2}]);assert.equal(total.purchases,null);assert.equal(total.spend,0);
 assert.equal(metrics.metaTotals([]).spend,null);
});
test('pagination rebuilds trusted URLs and collects all adsets and insight pages',async()=>{
 const seen=[];
 const request=async(url)=>{url=new URL(url);seen.push(url);
  if(url.pathname.endsWith('/adsets'))return json(url.searchParams.has('after')?{data:[{id:'11',campaign_id:'20',promoted_object:{application_id:'456'}}]}:{data:[appSet],paging:{next:'https://evil.invalid/?access_token=leak',cursors:{after:'next-set'}}});
  if(url.pathname.endsWith('/insights'))return json(url.searchParams.has('after')?{data:[{...row,adset_id:'11',ad_id:'31',publisher_platform:'instagram'}]}:{data:[row],paging:{next:'https://evil.invalid',cursors:{after:'next-row'}}});
  return json(account);
 };
 const result=await connector.fetchMetaReport(config,range,request);assert.equal(result.rows.length,2);assert.equal(result.matchingAdSets,2);
 assert.ok(seen.every(url=>url.hostname==='graph.facebook.com'));
});
test('incomplete or repeated cursors never return partial totals',async()=>{
 for(const paging of [{next:'https://graph.facebook.com/next'},{next:'https://graph.facebook.com/next',cursors:{after:'repeat'}}]){
 const f=fixture({insights:()=>json({data:[row],paging})});await assert.rejects(()=>connector.fetchMetaReport(config,range,f.request),e=>e.code==='pagination_error');
 }
});
test('wrong account, currency, app scope, duplicate rows and bad amounts fail closed',async()=>{
 for(const patch of [{account_id:'999'},{account_currency:'PHP'},{adset_id:'99'},{campaign_id:'99'},{spend:'NaN'}]){
  const f=fixture({rows:[{...row,...patch}]});await assert.rejects(()=>connector.fetchMetaReport(config,range,f.request));
 }
 const f=fixture({rows:[row,row]});await assert.rejects(()=>connector.fetchMetaReport(config,range,f.request),e=>e.code==='duplicate_rows');
});
test('Meta errors are safe and distinguish token, permissions and throttling',async()=>{
 for(const [code,expected] of [[190,'token_invalid'],[200,'access_denied'],[4,'rate_limited'],[100,'meta_rejected']]){
  await assert.rejects(()=>connector.fetchMetaReport(config,range,async()=>json({error:{code,message:config.token}},400)),e=>e.code===expected&&!e.message.includes(config.token));
 }
 await assert.rejects(()=>connector.fetchMetaReport(config,range,async()=>{throw Error(config.token)}),e=>e.code==='network_error'&&!e.message.includes(config.token));
});
test('credential rejection without an expiry diagnosis is reported accurately',async()=>{
 for(const error of [{code:190},{code:190,error_subcode:467},{}]){
  await assert.rejects(()=>connector.fetchMetaReport(config,range,async()=>json({error:{...error,message:config.token}},401)),e=>{
   assert.equal(e.code,'token_invalid');
   assert.match(e.message,/does not confirm that the token expired/);
   assert.equal(e.message.includes(config.token),false);
   return true;
  });
 }
});
test('platform grouping keeps other placements distinct and uses safe labels',()=>{
 assert.equal(metrics.platformName('instagram'),'Instagram');assert.equal(metrics.platformName('audience_network'),'Audience Network');
 assert.equal(metrics.platformName('constructor'),'Other Meta placement (constructor)');
 const totals=metrics.metaTotals([{spend:10,impressions:100,clicks:10,installs:1,purchases:1,purchaseValue:20},{spend:20,impressions:200,clicks:20,installs:2,purchases:2,purchaseValue:40}]);assert.equal(metrics.metaRoas(totals),2);
});
function route(get){return load('src/app/api/admin/marketing-analytics/meta/route.ts',{'@/lib/marketing/report':dates,'@/lib/marketing/metaReporting':{...connector,getMetaReport:get}},{JWT_SECRET:'local-test'});}
function req(role='admin',query='start=2026-11-01&end=2026-11-30'){return new NextRequest(`http://localhost/api/admin/marketing-analytics/meta?${query}`,{headers:role?{cookie:`admin_session=${jwt.sign({role},'local-test')}`}:{}})}
test('API authenticates admins and validates dates before any Meta request',async()=>{
 let calls=0;const r=route(async()=>{calls++;return {rows:[]}});
 assert.equal((await r.GET(req(null))).status,401);assert.equal((await r.GET(req('user'))).status,401);
 assert.equal((await r.GET(req('admin','start=bad'))).status,400);assert.equal(calls,0);
 const res=await r.GET(req());assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'private, no-store');assert.equal(calls,1);
});
test('API errors never expose secret-bearing exceptions or fake zero metrics',async()=>{
 for(const error of [new Error(config.token),new connector.MetaReportingError('token_invalid','Reporting credential needs updating.')]){
  const res=await route(async()=>{throw error}).GET(req());const data=await res.json();
  assert.ok(res.status>=500);assert.equal(data.rows,undefined);assert.equal(JSON.stringify(data).includes(config.token),false);
 }
});

test('campaign efficiency uses weighted totals and preserves missing and zero metrics', () => {
 const first = {spend:10,impressions:100,clicks:10,installs:2,purchases:1,purchaseValue:20};
 const second = {spend:90,impressions:900,clicks:20,installs:8,purchases:4,purchaseValue:180};
 const total = metrics.metaTotals([first,second]);
 assert.deepEqual(metrics.metaEfficiency(total),{ctr:3,cpc:100/30,cpm:100,cpi:10,costPerPurchase:20});
 assert.equal(metrics.metaRoas(total),2);
 assert.equal(metrics.metaEfficiency({...first,spend:0}).cpc,0);
 assert.equal(metrics.metaEfficiency({...first,clicks:0}).ctr,0);
 assert.equal(metrics.metaEfficiency({...first,clicks:0}).cpc,null);
 assert.equal(metrics.metaEfficiency({...first,impressions:0}).cpm,null);
 assert.equal(metrics.metaEfficiency({...first,installs:null}).cpi,null);
 assert.equal(metrics.metaEfficiency({...first,purchases:0}).costPerPurchase,null);
 assert.deepEqual(metrics.metaEfficiency(metrics.metaTotals([])),{ctr:null,cpc:null,cpm:null,cpi:null,costPerPurchase:null});
 const incomplete = metrics.metaTotals([first,{...second,clicks:null}]);
 assert.equal(metrics.metaEfficiency(incomplete).ctr,null);
 assert.equal(metrics.metaEfficiency(incomplete).cpc,null);
});

test('retrieval labels cached reports and explicit refresh bypasses cache with concurrent deduplication',async()=>{
 const f=fixture();
 const service=load('src/lib/marketing/metaReporting.ts',{}, {META_ADS_ACCESS_TOKEN:config.token,META_AD_ACCOUNT_ID:'123',META_APP_ID:'456'},f.request);
 const initial=await service.getMetaReport(range);
 assert.equal(initial.retrieval.source,'meta');
 assert.equal(f.calls.length,3);
 const cached=await service.getMetaReport(range);
 assert.equal(cached.retrieval.source,'cache');
 assert.equal(cached.fetchedAt,initial.fetchedAt);
 assert.equal(f.calls.length,3);
 const refreshed=await Promise.all([service.getMetaReport(range,true),service.getMetaReport(range,true)]);
 assert.equal(f.calls.length,6);
 assert.ok(refreshed.every(report=>report.retrieval.source==='meta'));
 assert.equal(JSON.stringify(refreshed).includes(config.token),false);
});
test('explicit Meta refresh is validated and forwarded only for authenticated requests',async()=>{
 let seen=[];
 const r=route(async(...args)=>{seen.push(args);return {};});
 assert.equal((await r.GET(req('admin','start=2026-11-01&end=2026-11-30&refresh=invalid'))).status,400);
 assert.equal(seen.length,0);
 assert.equal((await r.GET(req('admin','start=2026-11-01&end=2026-11-30&refresh=true'))).status,200);
 assert.equal(seen[0][1],true);
});
