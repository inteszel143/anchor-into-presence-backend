import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import jwt from 'jsonwebtoken';

export class GoogleFinanceError extends Error {
  constructor(message: string, public status = 503, public code = 'finance_error') { super(message); }
}
export type GoogleFinanceRow = { currency: string; charges: number; refunds: number; fees: number; taxes: number; adjustments: number; netRevenue: number; lines: number };
export type GoogleFinanceReport = { month: string; generatedAt: string; packageName: string; files: string[]; rows: GoogleFinanceRow[]; matchedRows: number; unallocatedRows: number; otherAppRows: number };
const LIMIT = 20 * 1024 * 1024;
const SCALE = 1_000_000;
function safe(n: number) { if (!Number.isSafeInteger(n)) throw new GoogleFinanceError('Google report amount exceeds the supported range.'); return n; }
function amount(value: string) {
  if (!/^-?\d+(\.\d{1,6})?$/.test(value)) throw new GoogleFinanceError('Google returned an unsupported monetary amount.');
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  return safe((Number(whole) * SCALE + Number(fraction.padEnd(6, '0'))) * (value.startsWith('-') ? -1 : 1));
}
export function googleFinanceMonth(month: string, now = new Date()) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) || month > now.toISOString().slice(0, 7)) throw new GoogleFinanceError('Choose a valid reporting month that is not in the future.', 400, 'invalid_month');
  return month.replace('-', '');
}
function csv(text: string) {
  const rows: string[][] = []; let row: string[] = [], value = '', quoted = false, closed = false;
  text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { value += '"'; i++; } else { quoted = false; closed = true; } }
      else value += c;
    } else if (c === ',' || c === '\n') {
      row.push(value); value = ''; closed = false;
      if (c === '\n') { if (row.some(cell => cell.trim())) rows.push(row); row = []; }
    } else if (c === '"' && !value && !closed) quoted = true;
    else { if (closed || c === '"') throw new GoogleFinanceError('Google returned invalid CSV quoting.'); value += c; }
  }
  if (quoted) throw new GoogleFinanceError('Google returned incomplete CSV data.');
  row.push(value); if (row.some(cell => cell.trim())) rows.push(row);
  return rows;
}
export function parseGoogleFinance(texts: string[], month: string, packageName: string, files: string[] = []): GoogleFinanceReport {
  googleFinanceMonth(month);
  if (!packageName || !texts.length) throw new GoogleFinanceError('Google financial report scope is missing.');
  if (texts.reduce((sum, text) => sum + Buffer.byteLength(text), 0) > LIMIT) throw new GoogleFinanceError('Google earnings report is too large.');
  const totals = new Map<string, GoogleFinanceRow>();
  let matchedRows = 0, unallocatedRows = 0, otherAppRows = 0;
  const categories: Record<string, keyof Pick<GoogleFinanceRow, 'charges' | 'refunds' | 'fees' | 'taxes' | 'adjustments'>> = {
    charge: 'charges', 'charge rebill': 'charges', 'charge refund': 'refunds',
    'google fee': 'fees', 'google fee refund': 'fees', 'google fee rebill': 'fees',
    tax: 'taxes', 'tax refund': 'taxes', 'tax rebill': 'taxes', adjustment: 'adjustments',
    chargeback: 'adjustments', 'chargeback fee': 'adjustments',
  };
  for (const text of texts) {
    const [header, ...rows] = csv(text);
    const columns = header?.map(value => value.trim().toLowerCase());
    const required = ['package id', 'transaction type', 'merchant currency', 'amount (merchant currency)'];
    if (!columns || new Set(columns).size !== columns.length || required.some(name => !columns.includes(name))) throw new GoogleFinanceError('Google returned an unsupported earnings report format. Use the earnings report, not estimated sales or invoice billing.');
    for (const cells of rows) {
      if (cells.length !== columns.length) throw new GoogleFinanceError('Google returned an incomplete earnings row.');
      const get = (name: string) => cells[columns.indexOf(name)].trim();
      const owner = get('package id');
      if (!owner) { unallocatedRows++; continue; }
      if (owner !== packageName) { otherAppRows++; continue; }
      const type = get('transaction type').toLowerCase();
      const category = Object.prototype.hasOwnProperty.call(categories, type) ? categories[type] : undefined;
      if (!category) throw new GoogleFinanceError('The app report contains an unsupported transaction type. No partial totals were displayed.');
      const currency = get('merchant currency');
      if (!/^[A-Z]{3}$/.test(currency)) throw new GoogleFinanceError('Google returned an invalid merchant currency.');
      const value = amount(get('amount (merchant currency)'));
      if ((category === 'charges' && value < 0) || (category === 'refunds' && value > 0)) throw new GoogleFinanceError('Google returned an unexpected charge or refund sign.');
      const total = totals.get(currency) ?? { currency, charges: 0, refunds: 0, fees: 0, taxes: 0, adjustments: 0, netRevenue: 0, lines: 0 };
      // Deductions are displayed positive; fee/tax refunds reduce the deduction.
      const displayValue = ['refunds', 'fees', 'taxes'].includes(category) ? -value : value;
      total[category] = safe(total[category] + displayValue);
      total.netRevenue = safe(total.netRevenue + value); total.lines++; matchedRows++;
      totals.set(currency, total);
    }
  }
  return { month, generatedAt: new Date().toISOString(), packageName, files, matchedRows, unallocatedRows, otherAppRows,
    rows: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)).map(row => ({ ...row,
      charges: row.charges / SCALE, refunds: row.refunds / SCALE, fees: row.fees / SCALE, taxes: row.taxes / SCALE, adjustments: row.adjustments / SCALE, netRevenue: row.netRevenue / SCALE })) };
}

// Python's standard ZIP reader verifies CRCs. Nothing is extracted to disk.
// The deployment already requires python3; reject oversized/encrypted/multi-disk input.
export async function decodeGoogleArchive(buffer: Buffer): Promise<string> {
  if (buffer.length > LIMIT) throw new GoogleFinanceError('Google earnings archive is too large.');
  const script = `import io,sys,zipfile\nb=sys.stdin.buffer.read(${LIMIT + 1})\nassert len(b)<=${LIMIT}\nz=zipfile.ZipFile(io.BytesIO(b))\nfiles=[f for f in z.infolist() if not f.is_dir()]\nassert len(files)==1 and files[0].filename.lower().endswith('.csv')\nf=files[0]\nassert not (f.flag_bits & 1) and f.file_size<=${LIMIT}\nwith z.open(f) as stream:\n data=stream.read(${LIMIT + 1})\nassert len(data)==f.file_size and len(data)<=${LIMIT}\nencoding='utf-16' if data[:2] in (b'\\xff\\xfe',b'\\xfe\\xff') else (('utf-16-be' if data[:100:2].count(0)>data[1:100:2].count(0) else 'utf-16-le') if b'\\x00' in data[:100] else 'utf-8-sig')\nsys.stdout.buffer.write(data.decode(encoding,errors='strict').encode('utf-8'))\n`;
  return new Promise((resolve, reject) => {
    const child = execFile('python3', ['-I', '-c', script], { timeout: 15000, maxBuffer: LIMIT, encoding: 'utf8' }, (error, stdout) => {
      if (error) reject(new GoogleFinanceError('Google earnings archive could not be decoded. Check the ZIP format, size and server Python installation.'));
      else resolve(stdout);
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end(buffer);
  });
}
async function bounded(response: Response, limit: number) {
  if (Number(response.headers.get('content-length')) > limit || !response.body) throw new GoogleFinanceError('Google report response exceeds the supported size.');
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const next = await reader.read(); if (next.done) break; size += next.value.length;
    if (size > limit) throw new GoogleFinanceError('Google report response exceeds the supported size.'); chunks.push(next.value); }
  } finally { await reader.cancel(); }
  return Buffer.concat(chunks);
}
export async function getGoogleFinance(month: string, request: typeof fetch = fetch, env: NodeJS.ProcessEnv = process.env): Promise<GoogleFinanceReport> {
  const period = googleFinanceMonth(month);
  const bucket = (env.GOOGLE_PLAY_FINANCE_BUCKET ?? '').trim().replace(/^gs:\/\//, '').replace(/\/(?:earnings\/?)?$/, '');
  const keyPath = env.GOOGLE_PLAY_FINANCE_SERVICE_ACCOUNT_PATH || env.GOOGLE_PLAY_SERVICE_ACCOUNT_PATH;
  const packageName = env.GOOGLE_PLAY_PACKAGE_NAME ?? '';
  if (!/^pubsite_prod_(?:rev_)?[a-zA-Z0-9_-]+$/.test(bucket) || !keyPath || !/^[a-zA-Z][\w]*(\.[\w]+)+$/.test(packageName)) throw new GoogleFinanceError('Configure the Google Play earnings bucket, package name and service account on the server.', 503, 'not_configured');
  const signal = AbortSignal.timeout(45000);
  let assertion: string;
  try {
    const key = JSON.parse(await readFile(keyPath, 'utf8'));
    if (key.type !== 'service_account' || !key.client_email || !key.private_key) throw new Error();
    assertion = jwt.sign({ scope: 'https://www.googleapis.com/auth/devstorage.read_only' }, key.private_key,
      { algorithm: 'RS256', issuer: key.client_email, audience: 'https://oauth2.googleapis.com/token', expiresIn: '5m' });
  } catch { throw new GoogleFinanceError('The Google reporting service-account key is missing or invalid.', 503, 'not_configured'); }
  const tokenResponse = await request('https://oauth2.googleapis.com/token', { method: 'POST', cache: 'no-store', redirect: 'error', signal,
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  if (!tokenResponse.ok) throw new GoogleFinanceError('Google could not authenticate the reporting service account.', 502, 'access_denied');
  const token = JSON.parse((await bounded(tokenResponse, 100000)).toString('utf8'));
  if (typeof token.access_token !== 'string' || !token.access_token) throw new GoogleFinanceError('Google returned an invalid reporting credential.');
  const get = async (url: string) => {
    const response = await request(url, { headers: { Authorization: `Bearer ${token.access_token}` }, signal, cache: 'no-store', redirect: 'error' });
    if (response.status === 401 || response.status === 403) throw new GoogleFinanceError('Google denied access to financial reports. Check service-account financial permissions and the report bucket.', 502, 'access_denied');
    if (response.status === 429) throw new GoogleFinanceError('Google is limiting requests. Retry shortly.', 429, 'rate_limited');
    if (!response.ok) throw new GoogleFinanceError('Google could not retrieve the financial report. Check the bucket and retry.');
    return response;
  };
  const prefix = `earnings/earnings_${period}`;
  const files: string[] = []; let pageToken = ''; const seen = new Set<string>();
  for (let page = 0; page < 10; page++) {
    const url = new URL(`https://storage.googleapis.com/storage/v1/b/${bucket}/o`);
    url.searchParams.set('prefix', prefix); url.searchParams.set('maxResults', '100');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const listing = JSON.parse((await bounded(await get(url.toString()), 1_000_000)).toString('utf8'));
    if (listing.items !== undefined && !Array.isArray(listing.items)) throw new GoogleFinanceError('Google returned an invalid report listing.');
    for (const item of listing.items ?? []) {
      if (typeof item.name !== 'string' || !new RegExp(`^earnings/earnings_${period}(?:_[A-Za-z0-9_-]+)?\\.zip$`).test(item.name)) throw new GoogleFinanceError('Google returned an unexpected earnings file. No partial totals were displayed.');
      if (files.includes(item.name)) throw new GoogleFinanceError('Google returned duplicate earnings files.');
      files.push(item.name);
    }
    if (files.length > 10) throw new GoogleFinanceError('Too many earnings files for an interactive report.');
    if (!listing.nextPageToken) { pageToken = ''; break; }
    if (typeof listing.nextPageToken !== 'string' || seen.has(listing.nextPageToken)) throw new GoogleFinanceError('Google returned incomplete report pagination.');
    pageToken = listing.nextPageToken; seen.add(pageToken);
  }
  if (pageToken) throw new GoogleFinanceError('Google report listing exceeded the supported size.');
  if (!files.length) throw new GoogleFinanceError('Google has not returned an earnings report for this month yet.', 404, 'not_ready');
  const texts: string[] = []; let bytes = 0;
  for (const name of files.sort()) {
    const archive = await bounded(await get(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}?alt=media`), LIMIT);
    const text = await decodeGoogleArchive(archive); bytes += Buffer.byteLength(text);
    if (bytes > LIMIT) throw new GoogleFinanceError('Google earnings reports exceed the supported size.');
    texts.push(text);
  }
  return parseGoogleFinance(texts, month, packageName, files);
}
