import type { DateRange } from './report';

export type MetaMetrics = {
  spend: number | null; impressions: number | null; clicks: number | null;
  installs: number | null; purchases: number | null; purchaseValue: number | null;
};
export type MetaAdRow = MetaMetrics & {
  campaignId: string; campaignName: string; adSetId: string; adSetName: string;
  adId: string; adName: string; platform: string;
};
export type MetaReport = {
  range: DateRange; fetchedAt: string;
  account: { id: string; name: string; currency: string; timezone: string };
  appId: string; matchingAdSets: number; excludedAdSets: number;
  rows: MetaAdRow[];
  attribution: string;
  retrieval?: { source: 'meta' | 'cache'; servedAt: string };
};
export function metaTotals(rows: MetaMetrics[]): MetaMetrics {
  const keys: (keyof MetaMetrics)[] = ['spend', 'impressions', 'clicks', 'installs', 'purchases', 'purchaseValue'];
  return Object.fromEntries(keys.map(key => [key, rows.length && rows.every(row => row[key] !== null)
    ? rows.reduce((sum, row) => sum + row[key]!, 0) : null])) as MetaMetrics;
}
export function metaRoas(row: MetaMetrics) {
  return row.spend !== null && row.spend > 0 && row.purchaseValue !== null ? row.purchaseValue / row.spend : null;
}
export function metaEfficiency(row: MetaMetrics) {
  const ratio = (value: number | null, total: number | null, scale = 1) =>
    value !== null && total !== null && total > 0 ? value / total * scale : null;
  return {
    ctr: ratio(row.clicks, row.impressions, 100),
    cpc: ratio(row.spend, row.clicks),
    cpm: ratio(row.spend, row.impressions, 1000),
    cpi: ratio(row.spend, row.installs),
    costPerPurchase: ratio(row.spend, row.purchases),
  };
}
export function platformName(platform: string) {
  const names: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', audience_network: 'Audience Network', messenger: 'Messenger', threads: 'Threads', unknown: 'Unallocated Meta placement' };
  return Object.prototype.hasOwnProperty.call(names, platform) ? names[platform] : `Other Meta placement (${platform})`;
}
