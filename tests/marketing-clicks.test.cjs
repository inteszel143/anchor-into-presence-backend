const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const jwt = require('jsonwebtoken');
const { NextRequest } = require('next/server');

function load(file, mocks = {}, env = {}, globals = {}) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  new Function('require', 'module', 'exports', 'process', ...Object.keys(globals), code)(
    name => mocks[name] ?? require(name), mod, mod.exports, { env }, ...Object.values(globals));
  return mod.exports;
}
const env = { NODE_ENV: 'production', JWT_SECRET: 'admin-only-test-secret', MARKETING_CLICK_MEASUREMENT_ENABLED: 'true', MARKETING_CLICK_MEASUREMENT_SECRET: 'measurement-test-secret-at-least-32-characters' };
const clicks = load('src/lib/marketing/clickMeasurement.ts', {}, env);
const links = load('src/lib/marketing/links.ts');
const dates = load('src/lib/marketing/report.ts');
const id = '0123456789abcdef01234567';
const url = 'https://admin.anchorintopresence.com/download?utm_source=newsletter&utm_campaign=december&utm_medium=email#begin';
const common = {
  '@/lib/marketing/clickMeasurement': clicks, '@/lib/marketing/links': links, '@/lib/marketing/report': dates,
};
const post = (body, origin = 'https://admin.anchorintopresence.com') => new NextRequest('http://localhost:3022/api/marketing/link-measurement', {
  method: 'POST', headers: { origin, host: 'admin.anchorintopresence.com', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('measurement URLs only support saved first-party downloads and preserve campaign tags', () => {
  const measured = new URL(links.downloadMeasurementUrl({ id, url }));
  assert.equal(measured.searchParams.get('aip_link'), id);
  assert.equal(measured.searchParams.get('utm_campaign'), 'december');
  assert.equal(measured.hash, '#begin');
  assert.equal(new URL(links.downloadMeasurementUrl({ id, url: url.replace('/download', '/') })).pathname, '/download');
  for (const bad of ['https://example.com/download', 'http://admin.anchorintopresence.com/download', 'https://admin.anchorintopresence.com/account', 'https://user:pass@admin.anchorintopresence.com/download']) {
    assert.equal(links.downloadMeasurementUrl({ id, url: bad }), null);
  }
  assert.equal(links.downloadMeasurementUrl({ id: 'invalid', url }), null);
  const next = links.buildMarketingLink({ name: 'New', destination: measured.toString(), channel: 'email', source: 'newsletter', campaign: 'january', content: '' });
  assert.equal(new URL(next.url).searchParams.has('aip_link'), false);
});

test('tokens are purpose-bound, expiring and unavailable without explicit configuration', () => {
  const token = clicks.createVisitToken(id);
  const visit = clicks.readVisitToken(token);
  assert.equal(visit.linkId, id);
  assert.notEqual(clicks.readVisitToken(clicks.createVisitToken(id)).visitId, visit.visitId);
  assert.equal(clicks.readVisitToken(token + 'x'), null);
  assert.equal(clicks.readVisitToken(jwt.sign({ role: 'admin' }, env.JWT_SECRET)), null);
  const expired = jwt.sign({ linkId: id, visitId: 'a'.repeat(32), iat: Math.floor(Date.now()/1000)-3600 }, env.MARKETING_CLICK_MEASUREMENT_SECRET, {
    algorithm: 'HS256', audience: 'marketing-download-visit', issuer: 'anchor-marketing', expiresIn: 1800,
  });
  assert.equal(clicks.readVisitToken(expired), null);
  assert.equal(clicks.readVisitToken(expired, true).linkId, id, 'expired visit can still withdraw within retention');
  const paused = load('src/lib/marketing/clickMeasurement.ts', {}, { ...env, MARKETING_CLICK_MEASUREMENT_ENABLED: 'false' });
  assert.equal(paused.readVisitToken(token),null);
  assert.equal(paused.readVisitToken(token,true).linkId,id,'disabling collection preserves withdrawal');
  for (const settings of [{}, { ...env, MARKETING_CLICK_MEASUREMENT_ENABLED: 'false' }, { ...env, MARKETING_CLICK_MEASUREMENT_SECRET: 'short' }]) {
    const disabled = load('src/lib/marketing/clickMeasurement.ts', {}, settings);
    assert.equal(disabled.clickMeasurementEnabled(), false);
    assert.equal(disabled.readVisitToken(token), null);
    assert.throws(() => disabled.createVisitToken(id));
  }
});

test('public collector rejects invalid consent, origin, token, event and oversized payload before DB access', async () => {
  let dbCalls = 0;
  const route = load('src/app/api/marketing/link-measurement/route.ts', { ...common,
    '@/lib/db': { connectDB: async () => { dbCalls++; } }, '@/models/MarketingLink': { MarketingLink: {} }, '@/models/MarketingVisit': { MarketingVisit: {} },
  }, env);
  const token = clicks.createVisitToken(id);
  for (const body of [null, {}, { token, event: 'visit' }, { token, event: 'visit', consent: 'true' }, { token, event: 'purchase', consent: true }]) {
    assert.equal((await route.POST(post(body))).status, 400);
  }
  assert.equal((await route.POST(post({ token: 'invalid', event: 'visit', consent: true }))).status, 401);
  assert.equal((await route.POST(post({ token, event: 'visit', consent: true }, 'https://evil.example'))).status, 403);
  assert.equal((await route.POST(post({ token: 'x'.repeat(3000), event: 'visit', consent: true }))).status, 413);
  assert.equal(dbCalls, 0);
});

test('disabled measurement creates no records and returns no session token', async () => {
  const disabled = load('src/lib/marketing/clickMeasurement.ts');
  const route = load('src/app/api/marketing/link-measurement/route.ts', { ...common,
    '@/lib/marketing/clickMeasurement': disabled,
    '@/lib/db': { connectDB: () => { throw Error('must not connect'); } }, '@/models/MarketingLink': {}, '@/models/MarketingVisit': {},
  });
  assert.equal((await route.GET(new NextRequest('https://admin.anchorintopresence.com/api/marketing/link-measurement?linkId='+id))).status, 204);
  assert.equal((await route.POST(post({}))).status, 204);
});

test('unknown/external links cannot obtain a measurement session and failures remain safe', async () => {
  let row = null;
  const route = load('src/app/api/marketing/link-measurement/route.ts', { ...common,
    '@/lib/db': { connectDB: async () => {} },
    '@/models/MarketingLink': { MarketingLink: { findById: () => ({ select: () => ({ maxTimeMS: () => ({ lean: async () => { if (row instanceof Error) throw row; return row; } }) }) }) } },
    '@/models/MarketingVisit': { MarketingVisit: {} },
  }, env);
  const request = () => new NextRequest('https://admin.anchorintopresence.com/api/marketing/link-measurement?linkId='+id);
  assert.equal((await route.GET(request())).status,204);
  row = { url: 'https://other.example/download' };
  assert.equal((await route.GET(request())).status,204);
  row = Error('private connection credential');
  const result = await route.GET(request());
  assert.equal(result.status,503);
  assert.equal((await result.text()).includes('private connection'),false);
});

test('activity reporting requires an admin and valid dates before querying records', async () => {
  let dbCalls = 0;
  const route = load('src/app/api/admin/marketing-links/activity/route.ts', { ...common,
    '@/lib/db': { connectDB: async () => { dbCalls++; } }, '@/models/MarketingLink': { MarketingLink: {} }, '@/models/MarketingVisit': { MarketingVisit: {} },
  }, env);
  const request = (role, query = 'linkId='+id+'&start=bad&end=bad') => new NextRequest('https://admin.anchorintopresence.com/api/admin/marketing-links/activity?'+query, { headers: role ? { cookie: 'admin_session='+jwt.sign({ role },env.JWT_SECRET) } : {} });
  assert.equal((await route.GET(request(null))).status, 401);
  assert.equal((await route.GET(request('user'))).status, 401);
  assert.equal((await route.GET(request('admin'))).status, 400);
  assert.equal(dbCalls, 0);
});

test('download buttons require opt-in, stop sending on withdrawal, and never block store navigation', async () => {
  const React = require('react');
  const states = []; const effects = []; const requests = []; let cursor = 0;
  const fetcher = async (url, options = {}) => {
    requests.push({ url, ...options });
    return options.method === 'POST' ? new Response(null, { status: 204 }) : Response.json({ token: 'page-token' });
  };
  const Component = load('src/app/download/DownloadButtons.tsx', {
    react: { ...React, useState: initial => { const index = cursor++; if (!(index in states)) states[index] = initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; }, useEffect: callback => { if (!effects.length) effects.push(callback); } },
    './download.module.css': {}, 'next/image': () => null, 'lucide-react': { ArrowRight: () => null },
  }, {}, { fetch: fetcher, window: { location: { search: '?aip_link='+id } } }).default;
  const elements = value => !value || typeof value !== 'object' ? [] : Array.isArray(value) ? value.flatMap(elements) : [value, ...elements(value.props?.children)];
  const render = () => { cursor = 0; return elements(Component()); };
  let tree = render();
  assert.equal(tree.filter(node => node.type === 'a').length, 2);
  tree.find(node => node.type === 'a').props.onClick();
  assert.equal(requests.length, 0);
  const cleanup = effects[0]();
  await new Promise(resolve => setImmediate(resolve));
  tree = render();
  tree.find(node => node.type === 'a').props.onClick();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  tree.find(node => node.type === 'button' && node.props.children === 'Allow measurement').props.onClick();
  tree = render();
  const anchors = tree.filter(node => node.type === 'a');
  assert.equal(anchors[0].props.href, 'https://apps.apple.com/app/id6751270555');
  anchors[0].props.onClick(); anchors[1].props.onClick();
  tree.find(node => node.type === 'button' && node.props.children === 'Stop measurement').props.onClick();
  tree = render();
  tree.find(node => node.type === 'a').props.onClick();
  assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => JSON.parse(r.body).event), ['visit','app_store','google_play','withdraw']);
  cleanup();
});

test('MongoDB integration: consented records, concurrent duplicates, withdrawal and isolated admin totals', { skip: process.env.RUN_MARKETING_CLICK_INTEGRATION !== 'true' }, async t => {
  const mongoose = require('mongoose');
  const { spawn } = require('node:child_process');
  const { once } = require('node:events');
  const os = require('node:os');
  const path = require('node:path');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-marketing-click-test-'));
  const mongo = spawn('mongod', ['--dbpath', directory, '--port', '27249', '--bind_ip', '127.0.0.1', '--nounixsocket'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = once(mongo, 'exit');
  t.after(async () => {
    await mongoose.disconnect();
    if (mongo.exitCode === null) mongo.kill('SIGTERM');
    await exited;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Isolated MongoDB startup timed out')), 15000);
    let output = '';
    mongo.stdout.on('data', chunk => { output += chunk; if (output.includes('Waiting for connections')) { clearTimeout(timer); resolve(); } });
    mongo.once('error', error => { clearTimeout(timer); reject(error); });
    mongo.once('exit', () => { clearTimeout(timer); reject(Error('Isolated MongoDB failed to start')); });
  });
  await mongoose.connect('mongodb://127.0.0.1:27249/marketing_click_test', { serverSelectionTimeoutMS: 3000 });
  const { MarketingLink } = load('src/models/MarketingLink.ts');
  const { MarketingVisit } = load('src/models/MarketingVisit.ts');
  await Promise.all([MarketingLink.init(), MarketingVisit.init()]);
  const link = await MarketingLink.create({ key: 'test-link', name: 'Test campaign', destination: 'https://admin.anchorintopresence.com/download', url, channel: 'email', source: 'newsletter', campaign: 'december' });
  const models = { ...common, '@/lib/db': { connectDB: async () => {} }, '@/models/MarketingLink': { MarketingLink }, '@/models/MarketingVisit': { MarketingVisit } };
  const collector = load('src/app/api/marketing/link-measurement/route.ts', models, env);
  const admin = load('src/app/api/admin/marketing-links/activity/route.ts', models, env);
  const session = await collector.GET(new NextRequest('https://admin.anchorintopresence.com/api/marketing/link-measurement?linkId='+link._id));
  assert.equal(session.status, 200);
  assert.match(session.headers.get('cache-control'), /no-store/);
  const { token } = await session.json();
  assert.equal(await MarketingVisit.countDocuments(), 0, 'requesting consent writes no event');
  const send = event => collector.POST(post({ token, event, consent: true }));
  const responses = await Promise.all(['visit','visit','app_store','app_store','google_play'].map(send));
  assert.ok(responses.every(r => r.status === 204));
  assert.equal(await MarketingVisit.countDocuments(), 1);
  const today = new Date().toISOString().slice(0,10);
  const query = new URLSearchParams({ linkId: String(link._id), start: today, end: today });
  const getReport = async () => {
    const result = await admin.GET(new NextRequest('https://admin.anchorintopresence.com/api/admin/marketing-links/activity?'+query, { headers: { cookie: 'admin_session='+jwt.sign({ role: 'admin' },env.JWT_SECRET) } }));
    assert.equal(result.status,200); return result.json();
  };
  assert.deepEqual((await getReport()).counts, { visits: 1, appStoreClicks: 1, googlePlayClicks: 1 });
  const record = await MarketingVisit.findOne().lean();
  assert.deepEqual(Object.keys(record).sort(), ['_id','appStoreAt','expiresAt','googlePlayAt','linkId','visitedAt'].sort());
  const pausedCollector = load('src/app/api/marketing/link-measurement/route.ts', { ...models,
    '@/lib/marketing/clickMeasurement': load('src/lib/marketing/clickMeasurement.ts', {}, { ...env, MARKETING_CLICK_MEASUREMENT_ENABLED: 'false' }),
  }, env);
  assert.equal((await pausedCollector.POST(post({ token, event: 'withdraw' }))).status,204);
  await Promise.all(['visit','app_store','google_play'].map(send));
  assert.equal((await MarketingVisit.findOne().lean()).withdrawn,true);
  assert.deepEqual((await getReport()).counts, { visits: 0, appStoreClicks: 0, googlePlayClicks: 0 });
  assert.deepEqual((await getReport()).availability, { installs: false, subscriptions: false });
  // Expired records are excluded even before Mongo's asynchronous TTL deletion.
  await MarketingVisit.create({ _id:'expired', linkId:link._id, visitedAt:new Date(), expiresAt:new Date(Date.now()-1000) });
  await MarketingVisit.create({ _id:'other-campaign', linkId:new mongoose.Types.ObjectId(), visitedAt:new Date(), expiresAt:new Date(Date.now()+86400000) });
  assert.deepEqual((await getReport()).counts, { visits: 0, appStoreClicks: 0, googlePlayClicks: 0 });
});
