import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { FinanceError, getAppleFinance } from '@/lib/marketing/appleFinance';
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
  try { return reply(await getAppleFinance(req.nextUrl.searchParams.get('month') ?? '')); }
  catch (error) {
    if (error instanceof FinanceError) return reply({ error: error.message, code: error.code }, error.status);
    return reply({ error: 'Apple financial reports could not be loaded. Please retry.', code: 'finance_error' }, 503);
  }
}
