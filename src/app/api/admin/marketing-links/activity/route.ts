import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { connectDB } from '@/lib/db';
import { MarketingLink } from '@/models/MarketingLink';
import { MarketingVisit } from '@/models/MarketingVisit';
import { clickCountsPipeline, clickMeasurementEnabled, clickRetentionDays } from '@/lib/marketing/clickMeasurement';
import { dateRangeError } from '@/lib/marketing/report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function GET(req: NextRequest) {
  try {
    const session = req.cookies.get('admin_session')?.value;
    if (!session || !process.env.JWT_SECRET) throw new Error();
    const admin = jwt.verify(session, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof admin === 'string' || admin.role !== 'admin') throw new Error();
  } catch { return reply({ error: 'Unauthorized' }, 401); }
  const id = req.nextUrl.searchParams.get('linkId') ?? '';
  const range = { start: req.nextUrl.searchParams.get('start') ?? '', end: req.nextUrl.searchParams.get('end') ?? '' };
  if (!/^[a-f\d]{24}$/i.test(id)) return reply({ error: 'Invalid link.' }, 400);
  const error = dateRangeError(range);
  if (error) return reply({ error }, 400);
  try {
    await connectDB();
    const linkId = new Types.ObjectId(id);
    if (!await MarketingLink.exists({ _id: linkId })) return reply({ error: 'Link not found.' }, 404);
    const totals = await MarketingVisit.aggregate(clickCountsPipeline(linkId, range.start, range.end)).option({ maxTimeMS: 5000 });
    return reply({ linkId: id, range, collectionEnabled: clickMeasurementEnabled(), retentionDays: clickRetentionDays,
      counts: totals[0] ?? { visits: 0, appStoreClicks: 0, googlePlayClicks: 0 },
      availability: { installs: false, subscriptions: false },
    });
  } catch { return reply({ error: 'Link activity could not be loaded.' }, 503); }
}
