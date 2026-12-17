import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { connectDB } from '@/lib/db';
import { MarketingLink } from '@/models/MarketingLink';
import { buildMarketingLink, downloadMeasurementUrl } from '@/lib/marketing/links';
import { clickMeasurementEnabled } from '@/lib/marketing/clickMeasurement';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const fields = 'name destination url channel source campaign content createdAt';
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
// Nginx terminates HTTPS and forwards Host, but Next's URL can use the internal
// listener address. Only accept deployed public origins with a matching Host;
// never derive a trusted origin from client-supplied forwarded headers.
const adminOrigins = new Set(['https://admin.anchorintopresence.com', 'https://admin.anchorintopresence.net']);
function sameAdminOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  if (adminOrigins.has(origin) && req.headers.get('host') === new URL(origin).host) return true;
  return process.env.NODE_ENV !== 'production' && origin === req.nextUrl.origin;
}
function authorized(req: NextRequest) {
  try {
    const token = req.cookies.get('admin_session')?.value;
    if (!token || !process.env.JWT_SECRET) return false;
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    return typeof payload !== 'string' && payload.role === 'admin';
  } catch { return false; }
}
function serialize(row: Record<string, unknown>) {
  const { _id, ...values } = row;
  const id = String(_id);
  return { id, ...values, measurementUrl: clickMeasurementEnabled() && typeof values.url === 'string' ? downloadMeasurementUrl({ id, url: values.url }) : null };
}
export async function GET(req: NextRequest) {
  if (!authorized(req)) return reply({ error: 'Unauthorized' }, 401);
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
  const page = Number(req.nextUrl.searchParams.get('page') ?? '1');
  if (q.length > 120 || !Number.isSafeInteger(page) || page < 1 || page > 10000) return reply({ error: 'Invalid search or page.' }, 400);
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = q ? { $or: ['name', 'source', 'campaign', 'content'].map(field => ({ [field]: { $regex: escaped, $options: 'i' } })) } : {};
  try {
    await connectDB();
    const [items, total] = await Promise.all([
      MarketingLink.find(filter).select(fields).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 10).limit(10).lean<Record<string, unknown>[]>(),
      MarketingLink.countDocuments(filter),
    ]);
    return reply({ items: items.map(serialize), total, page, pages: Math.max(1, Math.ceil(total / 10)), measurementEnabled: clickMeasurementEnabled() });
  } catch { return reply({ error: 'Saved links are unavailable. Please try again.' }, 503); }
}
export async function POST(req: NextRequest) {
  if (!authorized(req)) return reply({ error: 'Unauthorized' }, 401);
  // Cookie-authenticated writes must come from this admin site's own origin.
  if (!sameAdminOrigin(req)) return reply({ error: 'Invalid request origin.' }, 403);
  if (!req.headers.get('content-type')?.startsWith('application/json')) return reply({ error: 'Send JSON link details.' }, 415);
  let value: ReturnType<typeof buildMarketingLink>;
  try {
    const body = await req.text();
    if (body.length > 8000) return reply({ error: 'Link details are too long.' }, 413);
    value = buildMarketingLink(JSON.parse(body));
  } catch (error) {
    return reply({ error: error instanceof SyntaxError ? 'Invalid JSON.' : error instanceof Error ? error.message : 'Invalid link details.' }, 400);
  }
  const key = createHash('sha256').update(value.url).digest('hex');
  try {
    await connectDB();
    await MarketingLink.init();
    let created = false;
    try {
      const result = await MarketingLink.updateOne({ key }, { $setOnInsert: value }, { upsert: true });
      created = result.upsertedCount > 0;
    } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
    const item = await MarketingLink.findOne({ key }).select(fields).lean<Record<string, unknown>>();
    if (!item) throw new Error('Saved record unavailable');
    return reply({ item: serialize(item), existing: !created }, created ? 201 : 200);
  } catch { return reply({ error: 'Could not save the link. You can still copy the generated URL and retry saving.' }, 503); }
}
