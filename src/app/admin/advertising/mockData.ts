// UI fixtures only. No platform reports, payment records, or live integrations.
export const samplePeriods = {
  month: { label: "Nov 1–30, 2026", multiplier: 1 },
  week: { label: "Nov 24–30, 2026", multiplier: 0.25 },
} as const;

const channels = [
  { name: "Facebook / Instagram", acquisitions: 800, subscribers: 120, spend: 1800, revenue: 3600, color: "#7385ae" },
  { name: "TikTok", acquisitions: 500, subscribers: 60, spend: 900, revenue: 1800, color: "#8c7f9e" },
  { name: "Google (excluding YouTube)", acquisitions: 400, subscribers: 80, spend: 1200, revenue: 2400, color: "#a18d60" },
  { name: "YouTube", acquisitions: 300, subscribers: 40, spend: 600, revenue: 1200, color: "#ba8174" },
  { name: "Organic", acquisitions: 300, subscribers: 60, spend: null, revenue: 1800, color: "#829278" },
  { name: "Unknown", acquisitions: 200, subscribers: 20, spend: null, revenue: 600, color: "#99958d" },
];

export function getSampleReport(period: keyof typeof samplePeriods) {
  const factor = samplePeriods[period].multiplier;
  const rows = channels.map(row => ({
    ...row,
    acquisitions: row.acquisitions * factor,
    subscribers: row.subscribers * factor,
    spend: row.spend === null ? null : row.spend * factor,
    revenue: row.revenue * factor,
  }));
  const totals = rows.reduce((total, row) => ({
    acquisitions: total.acquisitions + row.acquisitions,
    subscribers: total.subscribers + row.subscribers,
    spend: total.spend + (row.spend ?? 0),
    revenue: total.revenue + row.revenue,
  }), { acquisitions: 0, subscribers: 0, spend: 0, revenue: 0 });
  return { rows, totals };
}
