import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { User } from '@/models/User';
import { getAppleSubscribers } from '@/lib/appleSubscribers';
import { retentionSnapshot } from '@/lib/marketing/retention';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get('admin_session')?.value;
    if (!token || !process.env.JWT_SECRET) throw new Error();
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || payload.role !== 'admin') throw new Error();
  } catch { return NextResponse.json({ error: 'Please sign in as an admin.' }, { status: 401, headers }); }
  try {
    await connectDB();
    if (mongoose.connection.readyState !== 1) throw new Error();
    const snapshot = await getAppleSubscribers('production');
    const eligible = await User.find({ _id: { $in: snapshot.subscribers.map(row => row.id) },
      isTestAccount: { $ne: true }, deletionPending: { $ne: true } }).select('_id').maxTimeMS(15000).lean();
    return NextResponse.json(retentionSnapshot(snapshot, new Set(eligible.map(row => String(row._id)))), { headers });
  } catch {
    return NextResponse.json({ error: 'Apple subscription status could not be checked. Please retry or check the Apple connection in Subscription Management.' }, { status: 503, headers });
  }
}
