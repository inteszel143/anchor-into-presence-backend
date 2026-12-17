import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';

export const clickRetentionDays = 90;
export type ClickEvent = 'visit' | 'app_store' | 'google_play' | 'withdraw';
export type VisitToken = { linkId: string; visitId: string; issuedAt: number };
const audience = 'marketing-download-visit';
const issuer = 'anchor-marketing';
const signingKeyAvailable = () => (process.env.MARKETING_CLICK_MEASUREMENT_SECRET?.length ?? 0) >= 32;

export function clickMeasurementEnabled() {
  return process.env.MARKETING_CLICK_MEASUREMENT_ENABLED === 'true' &&
    signingKeyAvailable();
}

export function createVisitToken(linkId: string) {
  if (!clickMeasurementEnabled() || !/^[a-f\d]{24}$/i.test(linkId)) throw new Error('Measurement unavailable');
  return jwt.sign({ linkId, visitId: randomBytes(16).toString('hex') }, process.env.MARKETING_CLICK_MEASUREMENT_SECRET!,
    { algorithm: 'HS256', audience, issuer, expiresIn: '30m' });
}

export function readVisitToken(token: unknown, withdrawalOnly = false): VisitToken | null {
  if (!(withdrawalOnly ? signingKeyAvailable() : clickMeasurementEnabled()) || typeof token !== 'string' || token.length > 1000) return null;
  try {
    const value = jwt.verify(token, process.env.MARKETING_CLICK_MEASUREMENT_SECRET!, { algorithms: ['HS256'], audience, issuer,
      ignoreExpiration: withdrawalOnly, maxAge: withdrawalOnly ? '90d' : '30m' });
    if (typeof value === 'string' || typeof value.linkId !== 'string' || typeof value.visitId !== 'string' ||
        !/^[a-f\d]{24}$/i.test(value.linkId) || !/^[a-f\d]{32}$/.test(value.visitId) ||
        !Number.isSafeInteger(value.iat) || !Number.isSafeInteger(value.exp) || value.exp! - value.iat! !== 1800 || value.iat! > Date.now() / 1000) return null;
    return { linkId: value.linkId, visitId: value.visitId, issuedAt: value.iat! * 1000 };
  } catch { return null; }
}

export function validClickEvent(value: unknown): value is ClickEvent {
  return typeof value === 'string' && ['visit', 'app_store', 'google_play', 'withdraw'].includes(value);
}

// Separate signing secret/audience from admin sessions. Origin checks accept
// public proxy hosts but never trust forwarded-host headers from callers.
export function sameMeasurementOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  if (['https://admin.anchorintopresence.com', 'https://admin.anchorintopresence.net'].includes(origin) &&
      request.headers.get('host') === new URL(origin).host) return true;
  return process.env.NODE_ENV !== 'production' && origin === new URL(request.url).origin;
}

export function visitUpdate(visit: VisitToken, event: ClickEvent, now = new Date()) {
  const base = { linkId: visit.linkId, expiresAt: new Date(visit.issuedAt + clickRetentionDays * 86400000) };
  if (event === 'withdraw') return {
    filter: { _id: visit.visitId },
    update: { $setOnInsert: base, $set: { withdrawn: true }, $unset: { visitedAt: 1, appStoreAt: 1, googlePlayAt: 1 } },
  };
  const field = { visit: 'visitedAt', app_store: 'appStoreAt', google_play: 'googlePlayAt' }[event];
  return {
    filter: { _id: visit.visitId, withdrawn: { $ne: true } },
    update: { $setOnInsert: base, $min: { [field]: now } },
  };
}

// Counts are first occurrences per consented page visit, not unique people or
// verified installations. Filter expiry explicitly: Mongo TTL cleanup is async.
export function clickCountsPipeline(linkId: unknown, start: string, end: string, now = new Date()) {
  const lower = new Date(`${start}T00:00:00.000Z`);
  const upper = new Date(Date.parse(`${end}T00:00:00.000Z`) + 86400000);
  const inRange = (field: string) => ({ $and: [{ $gte: [`$${field}`, lower] }, { $lt: [`$${field}`, upper] }] });
  return [
    { $match: { linkId, withdrawn: { $ne: true }, expiresAt: { $gt: now }, $or: ['visitedAt', 'appStoreAt', 'googlePlayAt'].map(field => ({ [field]: { $gte: lower, $lt: upper } })) } },
    { $group: { _id: null,
      visits: { $sum: { $cond: [inRange('visitedAt'), 1, 0] } },
      appStoreClicks: { $sum: { $cond: [inRange('appStoreAt'), 1, 0] } },
      googlePlayClicks: { $sum: { $cond: [inRange('googlePlayAt'), 1, 0] } },
    } },
    { $project: { _id: 0, visits: 1, appStoreClicks: 1, googlePlayClicks: 1 } },
  ];
}
