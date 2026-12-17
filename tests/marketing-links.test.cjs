const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { NextRequest } = require('next/server');
const jwt = require('jsonwebtoken');
function load(file, mocks = {}, env = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', 'process', code)(name => mocks[name] ?? require(name), module, module.exports, { env });
  return module.exports;
}
const links = load('src/lib/marketing/links.ts');
const download = load('src/lib/marketing/download.ts');
const adminPage = load('src/app/admin/page.tsx', {
  'next/navigation': { redirect: destination => { throw new Error(`redirect:${destination}`); } },
  '@/lib/marketing/download': download,
}).default;
const input = { name: 'January newsletter', destination: 'https://example.com/app?lang=en&utm_source=old&utm_term=old#download', channel: 'email', source: 'Newsletter', campaign: 'January 2027 Newsletter', content: 'App Button' };

test('new campaign links use the public download destination', () => {
  const result = links.buildMarketingLink({ ...input, destination: download.appDownloadUrl });
  const url = new URL(result.url);
  assert.equal(url.pathname, '/download');
  assert.equal(url.searchParams.get('utm_campaign'), 'january_2027_newsletter');
});

test('legacy campaign redirects preserve tags and repeated parameters without permitting an external destination', () => {
  const result = download.campaignDownloadRedirect({ utm_campaign: 'promotion_ambassador', utm_source: 'ambassador', utm_medium: 'ambassador', tag: ['first', 'second'], next: 'https://example.com' });
  const url = new URL(result, 'https://admin.anchorintopresence.com');
  assert.equal(url.pathname, '/download');
  assert.equal(url.hostname, 'admin.anchorintopresence.com');
  assert.equal(url.searchParams.get('utm_campaign'), 'promotion_ambassador');
  assert.deepEqual(url.searchParams.getAll('tag'), ['first', 'second']);
  assert.equal(url.hash, '#begin');
  assert.equal(download.campaignDownloadRedirect({}), null);
  assert.equal(download.campaignDownloadRedirect({ utm_campaign: '  ' }), null);
  assert.equal(download.campaignDownloadRedirect({ utm_source: 'newsletter' }), null);
});

test('admin index routes visitors to the app download page and retains campaign tags', async () => {
  await assert.rejects(
    adminPage({ searchParams: Promise.resolve({ utm_campaign: 'promotion_ambassador', utm_source: 'ambassador' }) }),
    { message: 'redirect:/download?utm_campaign=promotion_ambassador&utm_source=ambassador#begin' },
  );
  await assert.rejects(
    adminPage({ searchParams: Promise.resolve({}) }),
    { message: 'redirect:/download' },
  );
});

test('newsletter links normalize tags and preserve the destination query and fragment', () => {
  const result = links.buildMarketingLink(input);
  const url = new URL(result.url);
  assert.equal(url.searchParams.get('lang'), 'en');
  assert.equal(url.searchParams.get('utm_source'), 'newsletter');
  assert.equal(url.searchParams.get('utm_medium'), 'email');
  assert.equal(url.searchParams.get('utm_campaign'), 'january_2027_newsletter');
  assert.equal(url.searchParams.get('utm_content'), 'app_button');
  assert.equal(url.searchParams.has('utm_term'), false);
  assert.equal(url.hash, '#download');
  assert.ok(!result.destination.includes('utm_'));
  const next = links.buildMarketingLink({ ...result, campaign: 'February 2027 Newsletter' });
  assert.notEqual(next.url, result.url);
  assert.equal(new URL(next.url).searchParams.get('utm_source'), 'newsletter');
});

test('each marketing source has a distinct medium and optional placements stay optional', () => {
  const media = new Set();
  for (const channel of Object.keys(links.marketingChannels)) {
    const result = links.buildMarketingLink({ ...input, channel, content: '' });
    const url = new URL(result.url);
    media.add(url.searchParams.get('utm_medium'));
    assert.equal(url.searchParams.has('utm_content'), false);
  }
  assert.equal(media.size, 6);
});

test('unsafe destinations, malformed labels and prototype channel keys are rejected', () => {
  for (const destination of ['javascript:alert(1)', 'http://example.com', 'https://user:pass@example.com', 'https://localhost', 'not a url']) {
    assert.throws(() => links.buildMarketingLink({ ...input, destination }));
  }
  for (const change of [{ channel: '__proto__' }, { channel: 'constructor' }, { name: '' }, { source: 'customer@example.com' }, { campaign: 'bad\nvalue' }, { content: 'a'.repeat(81) }]) {
    assert.throws(() => links.buildMarketingLink({ ...input, ...change }));
  }
});

function setup(env = {}) {
  const records = new Map();
  const calls = { db: 0, filter: null, skip: 0, limit: 0 };
  const model = {
    init: async () => {},
    updateOne: async ({ key }, update) => {
      if (records.has(key)) return { upsertedCount: 0 };
      records.set(key, { _id: String(records.size + 1), ...update.$setOnInsert, createdAt: new Date().toISOString() });
      return { upsertedCount: 1 };
    },
    findOne: ({ key }) => ({ select: () => ({ lean: async () => records.get(key) }) }),
    find: filter => {
      calls.filter = filter;
      const query = { select: () => query, sort: () => query, skip: value => { calls.skip = value; return query; }, limit: value => { calls.limit = value; return query; }, lean: async () => [...records.values()] };
      return query;
    },
    countDocuments: async () => records.size,
  };
  const api = load('src/app/api/admin/marketing-links/route.ts', {
    '@/lib/db': { connectDB: async () => { calls.db++; } },
    '@/models/MarketingLink': { MarketingLink: model }, '@/lib/marketing/links': links,
    '@/lib/marketing/clickMeasurement': load('src/lib/marketing/clickMeasurement.ts', {}, env),
  }, { JWT_SECRET: 'test-only', ...env });
  const request = (method = 'GET', role = 'admin', body = input, extra = {}) => new NextRequest(`${extra.base || 'https://admin.example.com'}/api/admin/marketing-links${extra.query || ''}`, {
    method,
    headers: { cookie: role ? `admin_session=${jwt.sign({ role }, 'test-only')}` : '', origin: extra.origin ?? 'https://admin.example.com', 'Content-Type': 'application/json', ...extra.headers },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
  return { api, request, calls, model, records };
}

test('admin auth and same-origin checks reject writes before touching the database', async () => {
  const { api, request, calls } = setup();
  assert.equal((await api.GET(request('GET', 'user'))).status, 401);
  assert.equal((await api.POST(request('POST', ''))).status, 401);
  assert.equal((await api.POST(request('POST', 'admin', input, { origin: 'https://unrelated.example' }))).status, 403);
  assert.equal((await api.POST(request('POST', 'admin', { ...input, destination: 'javascript:alert(1)' }))).status, 400);
  assert.equal(calls.db, 0);
});

test('saved links are canonical, duplicate-safe and shared through the listing endpoint', async () => {
  const { api, request, records } = setup();
  const first = await api.POST(request('POST'));
  assert.equal(first.status, 201);
  const saved = (await first.json()).item;
  assert.equal(saved.url, links.buildMarketingLink(input).url);
  const duplicate = await api.POST(request('POST', 'admin', { ...input, name: 'Another label' }));
  assert.equal(duplicate.status, 200);
  assert.equal((await duplicate.json()).existing, true);
  assert.equal(records.size, 1);
  const response = await api.GET(request());
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  const list = await response.json();
  assert.equal(list.items[0].id, saved.id);
  assert.equal(list.items[0].name, input.name);
  assert.equal(list.total, 1);
});

test('production proxy requests save, deduplicate and list links for both configured admin hosts', async () => {
  for (const host of ['admin.anchorintopresence.com', 'admin.anchorintopresence.net']) {
    const { api, request, records } = setup({ NODE_ENV: 'production' });
    const proxy = { base: 'http://localhost:3022', origin: `https://${host}`, headers: { host, 'x-forwarded-proto': 'https' } };
    const saved = await api.POST(request('POST', 'admin', input, proxy));
    assert.equal(saved.status, 201);
    assert.equal((await saved.json()).item.url, links.buildMarketingLink(input).url);
    const duplicate = await api.POST(request('POST', 'admin', input, proxy));
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json()).existing, true);
    assert.equal(records.size, 1);
    const list = await (await api.GET(request('GET', 'admin', input, proxy))).json();
    assert.equal(list.total, 1);
    assert.equal(list.items[0].name, input.name);
  }
});

test('production rejects missing, malformed, unrelated and spoofed origins before database access', async () => {
  const { api, request, calls } = setup({ NODE_ENV: 'production' });
  const host = 'admin.anchorintopresence.com';
  for (const origin of ['', 'null', 'https://unrelated.example', `http://${host}`, `https://${host}:444`, `https://${host}.evil.example`, `https://${host}/`, 'http://localhost:3022']) {
    const req = request('POST', 'admin', input, { base: 'http://localhost:3022', origin, headers: { host, 'x-forwarded-host': host, 'x-forwarded-proto': 'https' } });
    if (!origin) req.headers.delete('origin');
    assert.equal((await api.POST(req)).status, 403, origin);
  }
  for (const requestHost of ['', 'unrelated.example', 'admin.anchorintopresence.net']) {
    assert.equal((await api.POST(request('POST', 'admin', input, { origin: `https://${host}`, headers: { host: requestHost, 'x-forwarded-host': host } }))).status, 403);
  }
  // An attacker-controlled request URL is not a production trust source either.
  assert.equal((await api.POST(request('POST'))).status, 403);
  assert.equal(calls.db, 0);
});

test('a valid public origin does not bypass admin authentication or payload validation', async () => {
  const { api, request, calls } = setup({ NODE_ENV: 'production' });
  const proxy = { base: 'http://localhost:3022', origin: 'https://admin.anchorintopresence.com', headers: { host: 'admin.anchorintopresence.com' } };
  assert.equal((await api.POST(request('POST', '', input, proxy))).status, 401);
  assert.equal((await api.POST(request('POST', 'user', input, proxy))).status, 401);
  assert.equal((await api.POST(request('POST', 'admin', {}, proxy))).status, 400);
  assert.equal(calls.db, 0);
});

test('library search escapes regex operators and validates pagination', async () => {
  const { api, request, calls } = setup();
  assert.equal((await api.GET(request('GET', 'admin', input, { query: '?page=0' }))).status, 400);
  assert.equal(calls.db, 0);
  await api.GET(request('GET', 'admin', input, { query: '?q=a.*&page=2' }));
  assert.equal(calls.filter.$or[0].name.$regex, 'a\\.\\*');
  assert.equal(calls.skip, 10);
  assert.equal(calls.limit, 10);
});

test('database failure is reported without exposing credentials or claiming a save', async () => {
  const { api, request, model } = setup();
  model.updateOne = async () => { throw new Error('private connection information'); };
  const response = await api.POST(request('POST'));
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.ok(!result.error.includes('private connection'));
  assert.match(result.error, /Could not save/);
});

test('measurement links are opt-in server capability and do not replace original saved URLs', async () => {
  const enabled = { MARKETING_CLICK_MEASUREMENT_ENABLED: 'true', MARKETING_CLICK_MEASUREMENT_SECRET: 'test-only-measurement-secret-more-than-32-characters' };
  for (const settings of [{}, enabled]) {
    const { api, request, records } = setup(settings);
    const original = links.buildMarketingLink({ ...input, destination: 'https://admin.anchorintopresence.com/download' });
    records.set('fixture', { _id: '0123456789abcdef01234567', ...original, createdAt: new Date().toISOString() });
    const response = await (await api.GET(request())).json();
    assert.equal(response.items[0].url, original.url);
    assert.equal(response.measurementEnabled, !!settings.MARKETING_CLICK_MEASUREMENT_ENABLED);
    if (response.measurementEnabled) assert.equal(new URL(response.items[0].measurementUrl).searchParams.get('aip_link'), '0123456789abcdef01234567');
    else assert.equal(response.items[0].measurementUrl,null);
  }
});
