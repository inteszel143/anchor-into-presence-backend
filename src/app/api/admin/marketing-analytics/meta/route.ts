import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { dateRangeError } from '@/lib/marketing/report';
import { getMetaReport, MetaReportingError } from '@/lib/marketing/metaReporting';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get('admin_session')?.value;
    if (!token || !process.env.JWT_SECRET) throw new Error();
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || payload.role !== 'admin') throw new Error();
  } catch { return reply({ error: 'Please sign in as an admin.' }, 401); }
  const range = { start: req.nextUrl.searchParams.get('start') ?? '', end: req.nextUrl.searchParams.get('end') ?? '' };
  const error = dateRangeError(range);
  if (error) return reply({ error }, 400);
  const refresh = req.nextUrl.searchParams.get('refresh');
  if (refresh !== null && refresh !== 'true' && refresh !== 'false') return reply({ error: 'Refresh must be true or false.' }, 400);
  try { return reply(await getMetaReport(range, refresh === 'true')); }
  catch (error) {
    if (error instanceof MetaReportingError) return reply({ error: error.message, code: error.code }, error.status);
    return reply({ error: 'Meta reports could not be loaded. Please retry.', code: 'report_error' }, 503);
  }
}
