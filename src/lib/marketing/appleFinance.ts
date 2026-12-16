import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import jwt from 'jsonwebtoken';

export type FinanceRow = {
  customerCurrency: string; proceedsCurrency: string; gross: number; refunds: number;
  feesAndTaxes: number | null; netRevenue: number; sales: number; returns: number;
};
export type AppleFinanceReport = {
  month: string; period: { start: string; end: string } | null; generatedAt: string;
  productIds: string[]; matchedRows: number; rows: FinanceRow[];
};
export class FinanceError extends Error {
  constructor(message: string, public status = 503, public code = 'finance_error') { super(message); }
}
const LIMIT = 20 * 1024 * 1024;
const SCALE = 1000000;
function safe(value: number) {
  if (!Number.isSafeInteger(value)) throw new FinanceError('The financial report contains an amount outside the supported range.');
  return value;
}
function decimal(value: string) {
  if (!/^-?\d+(\.\d{1,6})?$/.test(value)) throw new FinanceError('The financial report contains an invalid amount.');
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  return safe((Number(whole) * SCALE + Number(fraction.padEnd(6, '0'))) * (value.startsWith('-') ? -1 : 1));
}
function date(value: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  const iso = m ? `${m[3]}-${m[1]}-${m[2]}` : '';
  if (!iso || !Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 10) !== iso) throw new FinanceError('The financial report contains an invalid fiscal date.');
  return iso;
}
// Quoted tabs/newlines and escaped quotes are accepted; malformed rows fail closed.
function tsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], field = '', quoted = false, closed = false;
  text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else { quoted = false; closed = true; } }
      else field += c;
    } else if (c === '\t' || c === '\n') {
      row.push(field); field = ''; closed = false;
      if (c === '\n') { if (row.some(Boolean)) rows.push(row); row = []; }
    } else if (c === '"' && !field && !closed) quoted = true;
    else { if (closed || c === '"') throw new FinanceError('Invalid financial report quoting.'); field += c; }
  }
  if (quoted) throw new FinanceError('Incomplete financial report.');
  row.push(field); if (row.some(Boolean)) rows.push(row);
  return rows;
}
export function parseAppleFinance(text: string, month: string, productIds: string[]): AppleFinanceReport {
  if (Buffer.byteLength(text) > LIMIT) throw new FinanceError('Financial report exceeds the supported size.');
  if (!productIds.length) throw new FinanceError('Configure the app’s financial report product IDs.', 503, 'not_configured');
  const [rawHeader, ...body] = tsv(text);
  // Apple documentation uses the singular; downloaded ZZ reports use the plural.
  const header = rawHeader?.map(name => name.trim() === 'Sales or Return' ? 'Sale or Return' : name.trim());
  const required = ['Start Date', 'End Date', 'Vendor Identifier', 'Quantity', 'Extended Partner Share', 'Partner Share Currency', 'Sale or Return', 'Customer Price', 'Customer Currency'];
  if (!header || new Set(header).size !== header.length || required.some(name => !header.includes(name))) throw new FinanceError('Apple returned an unsupported financial report format.');
  // A consolidated report can end with Total_Rows and a country summary.
  // Only this explicit trailer is accepted; malformed transaction rows still fail.
  const trailer = body.findIndex(cells => cells[0]?.trim() === 'Total_Rows');
  const records = trailer < 0 ? body : body.slice(0, trailer);
  if (trailer >= 0) {
    const count = body[trailer];
    if (count.length !== 2 || !/^\d+$/.test(count[1].trim()) || Number(count[1]) !== records.length) {
      throw new FinanceError('Apple returned an inconsistent financial report row count.');
    }
    const summary = body.slice(trailer + 1);
    if (summary.length) {
      const expected = ['Country Of Sale', 'Partner Share Currency', 'Quantity', 'Extended Partner Share'];
      if (summary[0].length !== expected.length || summary[0].some((value, index) => value.trim() !== expected[index])) {
        throw new FinanceError('Apple returned an unsupported financial report summary.');
      }
      for (const cells of summary.slice(1)) {
        if (cells.length !== 4 || !/^[A-Z]{2}$/.test(cells[0].trim()) || !/^[A-Z]{3}$/.test(cells[1].trim()) || !/^-?\d+$/.test(cells[2].trim())) {
          throw new FinanceError('Apple returned an invalid financial report summary.');
        }
        safe(Number(cells[2].trim()));
        decimal(cells[3].trim());
      }
    }
  }
  const column = (cells: string[], name: string) => cells[header.indexOf(name)].trim();
  const totals = new Map<string, FinanceRow>();
  let period: AppleFinanceReport['period'] = null, matchedRows = 0;
  for (const cells of records) {
    if (cells.length !== header.length) throw new FinanceError('Apple returned an incomplete financial report row.');
    if (!productIds.includes(column(cells, 'Vendor Identifier'))) continue;
    const start = date(column(cells, 'Start Date')), end = date(column(cells, 'End Date'));
    if (end < start || (period && (period.start !== start || period.end !== end))) throw new FinanceError('The report contains inconsistent fiscal periods.');
    period = { start, end };
    const kind = column(cells, 'Sale or Return');
    const quantity = column(cells, 'Quantity');
    if (!['S', 'R'].includes(kind) || !/^-?\d+$/.test(quantity)) throw new FinanceError('The report contains an invalid sale or return.');
    const units = safe(Number(quantity));
    const share = decimal(column(cells, 'Extended Partner Share'));
    if ((kind === 'S' && (units < 0 || share < 0)) || (kind === 'R' && (units > 0 || share > 0))) throw new FinanceError('The report contains inconsistent sale or return signs.');
    const gross = safe(Math.abs(decimal(column(cells, 'Customer Price'))) * Math.abs(units));
    const customerCurrency = column(cells, 'Customer Currency'), proceedsCurrency = column(cells, 'Partner Share Currency');
    if (![customerCurrency, proceedsCurrency].every(c => /^[A-Z]{3}$/.test(c))) throw new FinanceError('The report contains an invalid currency.');
    const key = `${customerCurrency}:${proceedsCurrency}`;
    const total = totals.get(key) ?? { customerCurrency, proceedsCurrency, gross: 0, refunds: 0, feesAndTaxes: null, netRevenue: 0, sales: 0, returns: 0 };
    total.gross = safe(total.gross + (kind === 'S' ? gross : 0));
    total.refunds = safe(total.refunds + (kind === 'R' ? gross : 0));
    total.netRevenue = safe(total.netRevenue + share);
    total.sales = safe(total.sales + (kind === 'S' ? units : 0));
    total.returns = safe(total.returns + (kind === 'R' ? Math.abs(units) : 0));
    totals.set(key, total); matchedRows++;
  }
  return { month, period, productIds, matchedRows, generatedAt: new Date().toISOString(),
    rows: [...totals.values()].sort((a, b) => `${a.customerCurrency}:${a.proceedsCurrency}`.localeCompare(`${b.customerCurrency}:${b.proceedsCurrency}`)).map(r => ({ ...r,
      gross: r.gross / SCALE, refunds: r.refunds / SCALE, netRevenue: r.netRevenue / SCALE,
      feesAndTaxes: r.customerCurrency === r.proceedsCurrency ? safe(r.gross - r.refunds - r.netRevenue) / SCALE : null,
    })) };
}
export function validFiscalMonth(month: string) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= '2008-01' && month <= new Date().toISOString().slice(0, 7); }
// The month picker uses calendar month names. Apple's API instead numbers fiscal
// periods October=01 through September=12, with Oct–Dec in the next fiscal year.
// Keep the selected month in the response; coverage dates come from Apple's file.
export function appleFiscalReportDate(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new FinanceError('Choose a valid report month.', 400, 'invalid_month');
  const [year, calendarMonth] = month.split('-').map(Number);
  return `${year + (calendarMonth >= 10 ? 1 : 0)}-${String((calendarMonth + 2) % 12 + 1).padStart(2, '0')}`;
}
export async function getAppleFinance(month: string): Promise<AppleFinanceReport> {
  if (!validFiscalMonth(month)) throw new FinanceError('Choose a valid fiscal month, no later than the current month.', 400, 'invalid_month');
  const { APPLE_FINANCE_VENDOR_NUMBER: vendor, APPLE_FINANCE_ISSUER_ID: issuer, APPLE_FINANCE_KEY_ID: keyId,
    APPLE_FINANCE_PRIVATE_KEY_PATH: keyPath, APPLE_FINANCE_PRODUCT_IDS: products } = process.env;
  if (!vendor || !issuer || !keyId || !keyPath || !products?.trim()) throw new FinanceError('Connect Apple financial reports in the server settings to load refunds and net proceeds.', 503, 'not_configured');
  if (!/^\d+$/.test(vendor)) throw new FinanceError('The configured Apple vendor number is invalid.', 503, 'not_configured');
  const productIds = [...new Set(products.split(',').map(p => p.trim()).filter(Boolean))];
  if (!productIds.length) throw new FinanceError('Configure at least one financial report product ID.', 503, 'not_configured');
  let token: string;
  try { token = jwt.sign({}, await readFile(keyPath, 'utf8'), { algorithm: 'ES256', keyid: keyId, issuer, audience: 'appstoreconnect-v1', expiresIn: '5m' }); }
  catch { throw new FinanceError('The Apple financial reporting key is missing or invalid.', 503, 'not_configured'); }
  const url = new URL('https://api.appstoreconnect.apple.com/v1/financeReports');
  for (const [k, v] of Object.entries({ regionCode: 'ZZ', reportType: 'FINANCIAL', reportDate: appleFiscalReportDate(month), vendorNumber: vendor })) url.searchParams.set(`filter[${k}]`, v);
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/a-gzip' }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(45000) });
  if ([401, 403].includes(response.status)) throw new FinanceError('Apple denied financial report access. Check the Team API key and its report permissions.', 503, 'access_denied');
  if (response.status === 404) throw new FinanceError('Apple did not return a financial report for this fiscal month.', 404, 'not_ready');
  if (!response.ok) throw new FinanceError('Apple could not provide the financial report. Please retry.', 503, 'upstream_error');
  const reader = response.body?.getReader();
  if (!reader) throw new FinanceError('Apple returned an empty report.');
  const chunks: Uint8Array[] = []; let length = 0;
  try {
    while (true) { const { done, value } = await reader.read(); if (done) break; length += value.length; if (length > LIMIT) throw new FinanceError('Financial report exceeds the supported size.'); chunks.push(value); }
  } finally { await reader.cancel(); reader.releaseLock(); }
  const bytes = Buffer.concat(chunks);
  let text: string;
  try { text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: LIMIT }) : bytes).toString('utf8'); }
  catch { throw new FinanceError('Apple returned an invalid compressed financial report.'); }
  return parseAppleFinance(text, month, productIds);
}
