const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const ts=require('typescript');
const {spawnSync}=require('node:child_process');
const {generateKeyPairSync}=require('node:crypto');
const jwt=require('jsonwebtoken');
const {NextRequest}=require('next/server');
function load(file,mocks={},env={}) {
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 new Function('require','module','exports','process',code)(name=>mocks[name]??require(name),module,module.exports,{env});return module.exports;
}
const finance=load('src/lib/marketing/googleFinance.ts');
const columns=['Description','Package ID','Transaction Type','Merchant Currency','Amount (Merchant Currency)'];
const csv=rows=>columns.join(',')+'\n'+rows.map(([type,value,app='com.anchor.app',currency='USD'])=>`"Order, with ""quote""",${app},${type},${currency},${value}`).join('\n');
const parse=rows=>finance.parseGoogleFinance([csv(rows)],'2026-11','com.anchor.app');
function archive(text,encoding='utf-16',extra=false) {
 const script=`import io,sys,zipfile,json\nx=json.load(sys.stdin)\nb=io.BytesIO()\nwith zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:\n z.writestr('earnings.csv',x['text'].encode(x['encoding']))\n if x['extra']: z.writestr('extra.csv',b'other')\nsys.stdout.buffer.write(b.getvalue())`;
 const r=spawnSync('python3',['-c',script],{input:JSON.stringify({text,encoding,extra}),maxBuffer:25*1024*1024});
 assert.equal(r.status,0);return r.stdout;
}
test('Google earnings reconcile signed charges, refunds, fee refunds, taxes and adjustments',()=>{
 const report=parse([['Charge','100'],['Charge refund','-20'],['Google fee','-15'],['Google fee refund','3'],['Tax','-5'],['Tax refund','1'],['Adjustment','-2'],['Charge rebill','10'],['Google fee rebill','-1.5'],['Tax rebill','-0.5']]);
 assert.deepEqual(report.rows,[{currency:'USD',charges:110,refunds:20,fees:13.5,taxes:4.5,adjustments:-2,netRevenue:70,lines:10}]);
 assert.equal(report.rows[0].charges-report.rows[0].refunds-report.rows[0].fees-report.rows[0].taxes+report.rows[0].adjustments,report.rows[0].netRevenue);
 assert.equal(JSON.stringify(report).includes('Order,'),false);
});
test('app scope, account-level exclusions, currencies and negative earnings stay explicit',()=>{
 const report=parse([['Charge','0.1'],['Charge','0.2'],['Charge refund','-4','com.anchor.app','EUR'],['Adjustment','-99',''],['Charge','900','com.other.app']]);
 assert.equal(report.rows[0].currency,'EUR');assert.equal(report.rows[0].netRevenue,-4);
 assert.equal(report.rows[1].netRevenue,0.3);assert.equal(report.unallocatedRows,1);assert.equal(report.otherAppRows,1);
 assert.equal(parse([['Charge','99','com.other.app']]).rows.length,0);
});
test('additional adjustment files are added once and extra optional columns are accepted',()=>{
 const report=finance.parseGoogleFinance([csv([['Charge','10']]),csv([['Adjustment','-2']])],'2026-11','com.anchor.app',['base.zip','adjustments.zip']);
 assert.equal(report.rows[0].netRevenue,8);
 const optional=csv([['Charge','10']]).split('\n').map((line,i)=>line+(i===0?',New field':',anything')).join('\n');
 assert.equal(finance.parseGoogleFinance([optional],'2026-11','com.anchor.app').rows[0].netRevenue,10);
});
test('malformed, unknown, unsafe and mismatched-sign financial data never becomes partial totals',()=>{
 for(const rows of [[['Charge','NaN']],[['Unknown','3']],[['Charge','-1']],[['Charge refund','1']],[['Tax','1e8']],[['Charge','99999999999999999']],[['Charge','1','com.anchor.app','bad']]])assert.throws(()=>parse(rows));
 for(const text of ['wrong,header\n1,2',csv([['Charge','1']])+'\n"broken',columns.join(',')+'\nshort,row',columns.join(',')+',Package ID\n'])assert.throws(()=>finance.parseGoogleFinance([text],'2026-11','com.anchor.app'));
 assert.throws(()=>finance.googleFinanceMonth('2099-01'));
 assert.throws(()=>finance.googleFinanceMonth('2026-13'));
});
test('ZIP decoding supports Google UTF16 and UTF8 and rejects corrupt or multiple-file archives',async()=>{
 const text=csv([['Charge','10']]);
 for(const encoding of ['utf-16','utf-16-be','utf-8-sig']) assert.equal(await finance.decodeGoogleArchive(archive(text,encoding)),text);
 await assert.rejects(()=>finance.decodeGoogleArchive(Buffer.from('not zip')));
 await assert.rejects(()=>finance.decodeGoogleArchive(archive(text,'utf-16',true)));
});
const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
async function setup(run) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'google-finance-test-'));
 const keyPath=path.join(dir,'key.json');
 fs.writeFileSync(keyPath,JSON.stringify({type:'service_account',client_email:'test@example.invalid',private_key:key}),{mode:0o600});
 try {await run({GOOGLE_PLAY_FINANCE_BUCKET:'gs://pubsite_prod_123/earnings/',GOOGLE_PLAY_PACKAGE_NAME:'com.anchor.app',GOOGLE_PLAY_FINANCE_SERVICE_ACCOUNT_PATH:keyPath});}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
}
test('connector uses read-only scoped auth, fixed storage host, encoded object names and all files',async()=>setup(async env=>{
 const calls=[];
 const request=async(url,options)=>{
  const u=new URL(url);calls.push(u);
  assert.equal(options.redirect,'error');
  if(u.hostname==='oauth2.googleapis.com'){
   const payload=jwt.decode(options.body.get('assertion'));
   assert.equal(payload.scope,'https://www.googleapis.com/auth/devstorage.read_only');
   return json({access_token:'private-token'});
  }
  assert.equal(u.hostname,'storage.googleapis.com');assert.equal(options.headers.Authorization,'Bearer private-token');
  assert.equal(u.searchParams.has('access_token'),false);
  if(u.searchParams.get('alt')==='media')return new Response(archive(csv([[u.pathname.includes('adjustment')?'Adjustment':'Charge',u.pathname.includes('adjustment')?'-2':'10']])));
  assert.equal(u.searchParams.get('prefix'),'earnings/earnings_202611');
  return json({items:[{name:'earnings/earnings_202611.zip'},{name:'earnings/earnings_202611_adjustment.zip'}]});
 };
 const report=await finance.getGoogleFinance('2026-11',request,env);
 assert.equal(report.rows[0].netRevenue,8);assert.equal(report.files.length,2);assert.equal(calls.length,4);
 assert.equal(JSON.stringify(report).includes('private-token'),false);
}));
test('missing reports and access errors are distinct; unexpected and duplicate files fail',async()=>setup(async env=>{
 for(const [listing,status,code] of [[{},200,'not_ready'],[{},403,'access_denied'],[{},429,'rate_limited'],[{items:[{name:'evil.zip'}]},200,'finance_error'],[{items:[{name:'earnings/earnings_202611.zip'},{name:'earnings/earnings_202611.zip'}]},200,'finance_error']]) {
  const request=async url=>String(url).includes('oauth2')?json({access_token:'secret'}):json(listing,status);
  await assert.rejects(()=>finance.getGoogleFinance('2026-11',request,env),e=>e.code===code&&!e.message.includes('secret'));
 }
}));
test('invalid month and missing configuration stop before external requests',async()=>{
 const unexpected=()=>{throw Error('Network must not run');};
 await assert.rejects(()=>finance.getGoogleFinance('bad',unexpected,{}),e=>e.code==='invalid_month');
 await assert.rejects(()=>finance.getGoogleFinance('2026-11',unexpected,{}),e=>e.code==='not_configured');
});
test('Google financial endpoint is admin-only and returns safe failures',async()=>{
 let calls=0;
 const route=load('src/app/api/admin/marketing-analytics/google-finance/route.ts',{'@/lib/marketing/googleFinance':{GoogleFinanceError:finance.GoogleFinanceError,getGoogleFinance:async()=>{calls++;throw Error('private-key-material');}}},{JWT_SECRET:'test-secret'});
 const req=role=>new NextRequest('http://localhost/api/admin/marketing-analytics/google-finance?month=2026-11',{headers:role?{cookie:`admin_session=${jwt.sign({role},'test-secret')}`}:{}});
 assert.equal((await route.GET(req(null))).status,401);assert.equal((await route.GET(req('user'))).status,401);assert.equal(calls,0);
 const response=await route.GET(req('admin'));assert.equal(response.status,503);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 const body=await response.json();assert.equal(body.rows,undefined);assert.equal(JSON.stringify(body).includes('private-key'),false);
});
