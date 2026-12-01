import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { User } from '@/models/User';
import { AdPayment } from '@/models/Advertising';
import { dateRangeError, type MarketingReport, type PaymentGroup } from '@/lib/marketing/report';
import { paymentReportPipeline, registrationFilter } from '@/lib/marketing/reportQueries';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });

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
  try {
    await connectDB();
    // connectDB currently catches connection errors. Never let a failed
    // connection masquerade as a successful empty report or buffered query.
    if (mongoose.connection.readyState !== 1) throw new Error('Database unavailable');
    const [verifiedRegistrations, results] = await Promise.all([
      User.countDocuments(registrationFilter(range)).maxTimeMS(15000),
      AdPayment.aggregate(paymentReportPipeline(range, User.collection.name)).option({ maxTimeMS: 15000 }),
    ]);
    const aggregate = results[0];
    const groups: PaymentGroup[] = (aggregate?.groups ?? []).map((row: Omit<PaymentGroup, 'gross'> & { gross: string | number }) => {
      const gross = Number(row.gross);
      if (!Number.isFinite(gross) || gross < 0) throw new Error('Invalid aggregate amount');
      return { store: row.store, plan: row.plan, currency: row.currency, renewal: row.renewal, payments: row.payments, gross };
    });
    const raw = aggregate?.summary?.[0];
    const report: MarketingReport = {
      range, timezone: 'UTC', generatedAt: new Date().toISOString(), verifiedRegistrations,
      summary: { payments: raw?.payments ?? 0, payingAccounts: raw?.payingAccounts ?? 0,
        initialPayments: raw?.initialPayments ?? 0, renewalPayments: raw?.renewalPayments ?? 0,
        latestPaymentAt: raw?.latestPaymentAt ? new Date(raw.latestPaymentAt).toISOString() : null },
      groups, currencies: [...new Set(groups.map(row => row.currency))].sort(),
      measurementEnabled: process.env.AD_MEASUREMENT_ENABLED === 'true',
      availability: { attribution: false, advertisingReports: false, pricingClassification: false, retention: false, financialAdjustments: false },
    };
    return reply(report);
  } catch { return reply({ error: 'Marketing data could not be loaded. Please retry. No estimated or sample results are shown.' }, 503); }
}
