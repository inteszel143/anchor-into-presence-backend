// UI fixtures only. No platform reports, payment records, or live integrations.
export const samplePeriods = {
  month: { label: "Full month · Nov 2026", start: "2026-11-01", end: "2026-11-30" },
  fortnight: { label: "14 days · Nov 17–30, 2026", start: "2026-11-17", end: "2026-11-30" },
  week: { label: "7 days · Nov 24–30, 2026", start: "2026-11-24", end: "2026-11-30" },
} as const;
export type DateRange = { start: string; end: string };
export type Metrics = { acquisitions: number; subscribers: number; spend: number; revenue: number };
export type DetailRow = Metrics & { id: string; name: string; platform: string; campaignId: string; campaignName: string };
export const emptyMetrics = (): Metrics => ({ acquisitions: 0, subscribers: 0, spend: 0, revenue: 0 });
export const sourceTypes = [
  { name: "Paid advertising", color: "#7385ae" },
  { name: "Organic social media", color: "#829278" },
  { name: "Website referrals", color: "#a18d60" },
  { name: "Ambassador referrals", color: "#8c7f9e" },
  { name: "Email marketing", color: "#ba8174" },
  { name: "Unknown", color: "#99958d" },
] as const;
export type SourceType = typeof sourceTypes[number]["name"];
export type SubscriptionBreakdown = { plan: "Monthly" | "Annual"; pricing: "Full price" | "Promotional"; subscribers: number; revenue: number }[];
const emptySubscriptions = (): SubscriptionBreakdown => [
  { plan: "Monthly", pricing: "Full price", subscribers: 0, revenue: 0 },
  { plan: "Monthly", pricing: "Promotional", subscribers: 0, revenue: 0 },
  { plan: "Annual", pricing: "Full price", subscribers: 0, revenue: 0 },
  { plan: "Annual", pricing: "Promotional", subscribers: 0, revenue: 0 },
];
function subscriptionTotals(rows: { subscriptions: SubscriptionBreakdown }[]): SubscriptionBreakdown {
  return emptySubscriptions().map(cell => rows.reduce((total, row) => {
    const match = row.subscriptions.find(item => item.plan === cell.plan && item.pricing === cell.pricing)!;
    return { ...total, subscribers: total.subscribers + match.subscribers, revenue: total.revenue + match.revenue };
  }, cell));
}
const channels: { name: string; source: SourceType; acquisitions: number; subscribers: number; spend: number | null; color: string }[] = [
  { name: "Facebook / Instagram", source: "Paid advertising", acquisitions: 800, subscribers: 120, spend: 1800, color: "#7385ae" },
  { name: "TikTok", source: "Paid advertising", acquisitions: 500, subscribers: 60, spend: 900, color: "#8c7f9e" },
  { name: "Google (excluding YouTube)", source: "Paid advertising", acquisitions: 400, subscribers: 80, spend: 1200, color: "#a18d60" },
  { name: "YouTube", source: "Paid advertising", acquisitions: 300, subscribers: 40, spend: 600, color: "#ba8174" },
  { name: "Organic social media", source: "Organic social media", acquisitions: 120, subscribers: 24, spend: null, color: "#829278" },
  { name: "Website referrals", source: "Website referrals", acquisitions: 70, subscribers: 14, spend: null, color: "#a18d60" },
  { name: "Ambassador referrals", source: "Ambassador referrals", acquisitions: 60, subscribers: 12, spend: null, color: "#8c7f9e" },
  { name: "Email marketing", source: "Email marketing", acquisitions: 50, subscribers: 10, spend: null, color: "#ba8174" },
  { name: "Unknown", source: "Unknown", acquisitions: 200, subscribers: 20, spend: null, color: "#99958d" },
];
export const paidPlatforms = channels.filter(row => row.spend !== null).map(row => row.name);
export function dateRangeError({ start, end }: DateRange) {
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  if (!valid(start) || !valid(end)) return "Enter a valid start and end date.";
  if (start > end) return "End date must be on or after start date.";
  return null;
}
function sum(a: Metrics, b: Metrics): Metrics {
  return { acquisitions: a.acquisitions + b.acquisitions, subscribers: a.subscribers + b.subscribers,
    spend: a.spend + b.spend, revenue: a.revenue + b.revenue };
}
// Allocate whole registrations/payments across ads and UTC days, keeping totals consistent.
const part = (total: number, index: number, count: number) =>
  Math.floor(total * (index + 1) / count) - Math.floor(total * index / count);
const daily = channels.flatMap((channel, platformIndex) => {
  const adCount = channel.spend === null ? 1 : 4;
  return Array.from({ length: adCount }, (_, adIndex) => {
    const campaignIndex = Math.floor(adIndex / 2);
    const campaignId = `sample-campaign-${platformIndex + 1}-${campaignIndex + 1}`;
    const campaignName = campaignIndex === 0 ? "Find your daily pause" : "Make room for calm";
    const subscribers = part(channel.subscribers, adIndex, adCount);
    return Array.from({ length: 30 }, (_, day) => {
      const paid = part(subscribers, day, 30);
      const subscriptions = emptySubscriptions();
      // Fictional first-payment prices, not the app's product catalog. Assign each
      // paid subscriber one plan and one pricing category, stable across date filters.
      for (let n = 0; n < paid; n++) {
        const slot = (Math.floor(subscribers * day / 30) + n + platformIndex + adIndex) % 10;
        const index = slot < 4 ? 0 : slot < 6 ? 1 : slot < 9 ? 2 : 3;
        subscriptions[index].subscribers++;
        subscriptions[index].revenue += [10, 7, 90, 63][index];
      }
      return {
        date: `2026-11-${String(day + 1).padStart(2, "0")}`, platform: channel.name, source: channel.source, subscriptions,
        id: `sample-ad-${platformIndex + 1}-${adIndex + 1}`, campaignId, campaignName,
        name: ["A moment to breathe", "Your daily reset", "Space for yourself", "Start with one minute"][adIndex],
        acquisitions: part(part(channel.acquisitions, adIndex, adCount), day, 30),
        subscribers: paid, revenue: subscriptions.reduce((total, cell) => total + cell.revenue, 0),
        spend: part(part(channel.spend ?? 0, adIndex, adCount), day, 30),
      };
    });
  }).flat();
});
export function getSampleReport(range: DateRange | keyof typeof samplePeriods) {
  const dates = typeof range === "string" ? samplePeriods[range] : range;
  const error = dateRangeError(dates);
  if (error) throw new Error(error);
  const selected = daily.filter(row => row.date >= dates.start && row.date <= dates.end);
  const rows = channels.map(channel => {
    const values = selected.filter(row => row.platform === channel.name).reduce(sum, emptyMetrics());
    return { ...channel, ...values, spend: channel.spend === null ? null : values.spend };
  });
  const sources = sourceTypes.map(source => {
    const members = selected.filter(row => row.source === source.name);
    const values = members.reduce(sum, emptyMetrics());
    return { ...source, ...values, spend: source.name === "Paid advertising" ? values.spend : null,
      subscriptions: subscriptionTotals(members) };
  });
  const subscriptions = subscriptionTotals(selected);
  const totals = rows.reduce((total, row) => sum(total, { ...row, spend: row.spend ?? 0 }), emptyMetrics());
  const adsById = new Map<string, DetailRow>();
  for (const row of selected.filter(row => paidPlatforms.includes(row.platform))) {
    const previous = adsById.get(row.id);
    adsById.set(row.id, { ...row, ...sum(previous ?? emptyMetrics(), row) });
  }
  const ads = [...adsById.values()];
  const campaignsById = new Map<string, DetailRow>();
  for (const ad of ads) {
    const previous = campaignsById.get(ad.campaignId);
    campaignsById.set(ad.campaignId, { ...ad, id: ad.campaignId, name: ad.campaignName,
      ...sum(previous ?? emptyMetrics(), ad) });
  }
  const hasData = selected.length > 0;
  const partialCoverage = hasData && (dates.start < samplePeriods.month.start || dates.end > samplePeriods.month.end);
  return { rows, sources, subscriptions, totals, campaigns: [...campaignsById.values()], ads, hasData, partialCoverage };
}
