const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/admin/advertising/mockData.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
}).outputText, { exports: api });
const keys = ['acquisitions', 'subscribers', 'spend', 'revenue'];

test('inclusive daily ranges compose exactly into the monthly report', () => {
  const full = api.getSampleReport('month');
  const sum = Object.fromEntries(keys.map(key => [key, 0]));
  for (let day = 1; day <= 30; day++) {
    const date = `2026-11-${String(day).padStart(2, '0')}`;
    const one = api.getSampleReport({ start: date, end: date });
    assert.equal(one.hasData, true);
    for (const key of keys) sum[key] += one.totals[key];
    for (const row of one.ads) {
      assert.ok(Number.isInteger(row.acquisitions));
      assert.ok(Number.isInteger(row.subscribers));
      assert.ok(row.subscribers <= row.acquisitions);
    }
  }
  for (const key of keys) assert.equal(sum[key], full.totals[key]);
  assert.equal(full.totals.acquisitions, 2500);
  assert.equal(full.totals.subscribers, 380);
});

test('campaign and ad drill-down reconciles to each paid platform for every preset and custom dates', () => {
  for (const range of [...Object.keys(api.samplePeriods), { start: '2026-11-03', end: '2026-11-12' }]) {
    const report = api.getSampleReport(range);
    for (const platform of report.rows.filter(row => row.spend !== null)) {
      const campaigns = report.campaigns.filter(row => row.platform === platform.name);
      for (const key of keys) assert.equal(campaigns.reduce((sum, row) => sum + row[key], 0), platform[key]);
      for (const campaign of campaigns) {
        const ads = report.ads.filter(row => row.campaignId === campaign.id);
        assert.equal(ads.length, 2);
        for (const key of keys) assert.equal(ads.reduce((sum, row) => sum + row[key], 0), campaign[key]);
      }
    }
    assert.equal(new Set(report.ads.map(row => row.id)).size, report.ads.length);
  }
});

test('missing and partial coverage are explicit and never fabricate dates', () => {
  const empty = api.getSampleReport({ start: '2026-12-01', end: '2026-12-31' });
  assert.equal(empty.hasData, false);
  assert.equal(empty.ads.length, 0);
  assert.equal(empty.campaigns.length, 0);
  const partial = api.getSampleReport({ start: '2026-10-01', end: '2026-11-03' });
  assert.equal(partial.partialCoverage, true);
  const available = api.getSampleReport({ start: '2026-11-01', end: '2026-11-03' });
  for (const key of keys) assert.equal(partial.totals[key], available.totals[key]);
});

test('invalid or reversed ranges are rejected; leap dates are validated', () => {
  for (const range of [
    { start: '', end: '2026-11-30' },
    { start: '2026-11-31', end: '2026-12-01' },
    { start: '2026-11-30', end: '2026-11-01' },
    { start: '2026-02-29', end: '2026-03-01' },
  ]) assert.throws(() => api.getSampleReport(range));
  assert.equal(api.dateRangeError({ start: '2028-02-29', end: '2028-02-29' }), null);
});

test('plan and pricing form a non-overlapping cross-tab that reconciles to revenue and subscribers', () => {
  const ranges = [...Object.keys(api.samplePeriods),
    { start: '2026-11-12', end: '2026-11-12' },
    { start: '2026-12-01', end: '2026-12-31' }];
  for (const range of ranges) {
    const report = api.getSampleReport(range);
    const breakdowns = [{ subscriptions: report.subscriptions, ...report.totals }, ...report.sources];
    for (const group of breakdowns) {
      assert.equal(group.subscriptions.length, 4);
      assert.equal(new Set(group.subscriptions.map(row => `${row.plan}/${row.pricing}`)).size, 4);
      for (const key of ['subscribers', 'revenue']) {
        assert.equal(group.subscriptions.reduce((sum, row) => sum + row[key], 0), group[key]);
      }
      for (const row of group.subscriptions) {
        assert.ok(Number.isInteger(row.subscribers));
        assert.ok(row.subscribers >= 0);
        assert.equal(row.revenue === 0, row.subscribers === 0);
      }
      for (const plan of ['Monthly', 'Annual']) {
        const full = group.subscriptions.find(row => row.plan === plan && row.pricing === 'Full price');
        const promo = group.subscriptions.find(row => row.plan === plan && row.pricing === 'Promotional');
        if (full.subscribers && promo.subscribers) assert.ok(promo.revenue / promo.subscribers < full.revenue / full.subscribers);
      }
    }
  }
});

test('acquisition sources partition all registrations and retain paid platform drill-down', () => {
  const report = api.getSampleReport('month');
  assert.equal(report.sources.length, 6);
  for (const key of keys) assert.equal(report.sources.reduce((sum, row) => sum + (row[key] ?? 0), 0), report.totals[key]);
  const paid = report.sources.find(row => row.name === 'Paid advertising');
  assert.equal(paid.acquisitions, 2000);
  assert.equal(paid.subscribers, 300);
  for (const row of report.sources.filter(row => row.name !== 'Paid advertising')) assert.equal(row.spend, null);
  for (const ad of report.ads) assert.ok(api.paidPlatforms.includes(ad.platform));
  assert.ok(report.sources.find(row => row.name === 'Unknown').acquisitions > 0);
  for (const pricing of ['Promotional', 'Full price']) {
    assert.ok(report.sources.find(row => row.name === 'Ambassador referrals').subscriptions
      .filter(row => row.pricing === pricing).reduce((sum, row) => sum + row.subscribers, 0) > 0);
  }
});

const lifecycle = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/admin/advertising/sampleLifecycle.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
}).outputText, { exports: lifecycle, require: name => {
  if (name === './mockData') return api;
  throw new Error(`Unexpected import ${name}`);
} });

test('retention counts only the opening cohort and preserves period boundaries', () => {
  const full = lifecycle.getLifecycleReport(api.samplePeriods.month);
  assert.equal(full.retention.reduce((sum, row) => sum + row.opening, 0), 120);
  for (const row of full.retention) {
    assert.equal(row.retained + row.lost, row.opening);
    assert.equal(row.rate, row.retained / row.opening);
  }
  const first = lifecycle.getLifecycleReport({ start: '2026-11-01', end: '2026-11-01' });
  const rest = lifecycle.getLifecycleReport({ start: '2026-11-02', end: '2026-11-30' });
  for (const row of first.retention) {
    assert.equal(row.retained, rest.retention.find(item => item.plan === row.plan).opening);
  }
  assert.equal(lifecycle.getLifecycleReport({ start: '2026-10-31', end: '2026-11-30' }).retention, null);
});

test('renewal success excludes unresolved outcomes and annual members not due', () => {
  const full = lifecycle.getLifecycleReport(api.samplePeriods.month);
  assert.equal(full.renewals.find(row => row.plan === 'Annual').due, 6);
  assert.ok(full.renewals.some(row => row.pending > 0));
  for (const row of full.renewals) {
    assert.equal(row.due, row.renewed + row.expired + row.pending);
    assert.equal(row.rate, row.renewed / (row.renewed + row.expired));
  }
  const first = lifecycle.getLifecycleReport({ start: '2026-11-01', end: '2026-11-01' });
  assert.equal(first.renewals.find(row => row.plan === 'Annual').rate, null);
});

test('net proceeds reconcile in cents only when both stores have complete statements', () => {
  const range = { start: '2026-11-08', end: '2026-11-20' };
  const report = lifecycle.getLifecycleReport(range);
  assert.equal(report.stores.reduce((sum, row) => sum + row.initialCents, 0), api.getSampleReport(range).totals.revenue * 100);
  for (const row of report.stores) {
    assert.equal(row.complete, true);
    assert.equal(row.grossCents, row.initialCents + row.renewalCents);
    assert.equal(row.netCents, row.grossCents - row.feeCents - row.refundCents);
    assert.ok(Number.isInteger(row.netCents));
    assert.ok(row.refundCents > 0);
  }
  assert.equal(report.totalNetCents, report.stores.reduce((sum, row) => sum + row.netCents, 0));
  const day20 = lifecycle.getLifecycleReport({ start: '2026-11-20', end: '2026-11-20' });
  const day21 = lifecycle.getLifecycleReport({ start: '2026-11-21', end: '2026-11-21' });
  assert.notEqual(day20.totalNetCents, null);
  assert.equal(day21.totalNetCents, null);
});

test('missing statements and dates never become zero deductions or an actual net total', () => {
  const report = lifecycle.getLifecycleReport(api.samplePeriods.month);
  const apple = report.stores.find(row => row.store === 'Apple');
  const google = report.stores.find(row => row.store === 'Google Play');
  assert.notEqual(apple.netCents, null);
  assert.equal(google.feeCents, null);
  assert.equal(google.refundCents, null);
  assert.equal(google.netCents, null);
  assert.equal(google.reportedDays, 20);
  assert.equal(report.totalNetCents, null);
  const empty = lifecycle.getLifecycleReport({ start: '2026-12-01', end: '2026-12-31' });
  assert.equal(empty.hasData, false);
  assert.equal(empty.totalNetCents, null);
  assert.equal(empty.retention, null);
  assert.equal(empty.renewals, null);
  assert.equal(lifecycle.getLifecycleReport({ start: '2026-10-31', end: '2026-11-10' }).totalNetCents, null);
});
