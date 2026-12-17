import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { MarketingLink } from '@/models/MarketingLink';
import { MarketingVisit } from '@/models/MarketingVisit';
import { downloadMeasurementUrl } from '@/lib/marketing/links';
import { clickMeasurementEnabled, createVisitToken, readVisitToken, sameMeasurementOrigin, validClickEvent, visitUpdate } from '@/lib/marketing/clickMeasurement';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });
const empty = () => new NextResponse(null, { status: 204, headers });

// GET creates no record. Consent is required on the subsequent event request.
export async function GET(req: NextRequest) {
  if (!clickMeasurementEnabled()) return empty();
  const ids = req.nextUrl.searchParams.getAll('linkId');
  if (ids.length !== 1 || !/^[a-f\d]{24}$/i.test(ids[0])) return reply({ error: 'Invalid link.' }, 400);
  try {
    await connectDB();
    const link = await MarketingLink.findById(ids[0]).select('url').maxTimeMS(3000).lean<{ url: string } | null>();
    if (!link || !downloadMeasurementUrl({ id: ids[0], url: link.url })) return empty();
    return reply({ token: createVisitToken(ids[0]) });
  } catch { return reply({ error: 'Measurement unavailable.' }, 503); }
}

export async function POST(req: NextRequest) {
  if (!sameMeasurementOrigin(req)) return reply({ error: 'Invalid request origin.' }, 403);
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return reply({ error: 'Send JSON.' }, 415);
  let body;
  try {
    const reader = req.body?.getReader();
    if (!reader) return reply({ error: 'Invalid request.' }, 400);
    const chunks: Uint8Array[] = []; let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 2000) return reply({ error: 'Request too large.' }, 413);
        chunks.push(value);
      }
    } finally { await reader.cancel(); reader.releaseLock(); }
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch { return reply({ error: 'Invalid request.' }, 400); }
  // Turning off collection must not prevent visitors removing earlier records.
  if (!clickMeasurementEnabled() && body?.event !== 'withdraw') return empty();
  if (!body || !validClickEvent(body.event) || (body.event !== 'withdraw' && body.consent !== true)) return reply({ error: 'Consent and a supported event are required.' }, 400);
  const visit = readVisitToken(body.token, body.event === 'withdraw');
  if (!visit) return reply({ error: 'Measurement session expired or invalid.' }, 401);
  try {
    await connectDB();
    await MarketingVisit.init();
    const { filter, update } = visitUpdate(visit, body.event);
    try { await MarketingVisit.updateOne(filter, update, { upsert: true }); }
    catch (error) {
      // A concurrent first event can race an upsert. Retry without upsert;
      // a withdrawal tombstone must prevent any delayed event recreating data.
      if ((error as { code?: number }).code !== 11000) throw error;
      await MarketingVisit.updateOne(filter, update, { upsert: false });
    }
    return empty();
  } catch { return reply({ error: 'Measurement unavailable.' }, 503); }
}
