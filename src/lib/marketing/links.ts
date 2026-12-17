export const marketingChannels = {
  email: { label: 'Newsletter / email marketing', medium: 'email', source: 'newsletter' },
  ambassador: { label: 'Ambassador promotion', medium: 'ambassador', source: 'ambassador' },
  organic_social: { label: 'Organic social media', medium: 'organic_social', source: 'instagram' },
  paid: { label: 'Paid advertising', medium: 'cpc', source: 'facebook' },
  website: { label: 'Website referral', medium: 'referral', source: 'partner_website' },
  other: { label: 'Other marketing', medium: 'other', source: 'marketing' },
} as const;
export type MarketingChannel = keyof typeof marketingChannels;
export type LinkInput = { name: string; destination: string; channel: MarketingChannel; source: string; campaign: string; content: string };
export type SavedMarketingLink = LinkInput & { id: string; url: string; createdAt: string; measurementUrl?: string | null };

// Only our download page implements measurement. Other destinations retain
// their original links and must never be presented as measured.
export function downloadMeasurementUrl(link: { id: string; url: string }): string | null {
  if (!/^[a-f\d]{24}$/i.test(link.id)) return null;
  try {
    const url = new URL(link.url);
    if (!['https://admin.anchorintopresence.com', 'https://admin.anchorintopresence.net'].includes(url.origin) ||
        url.username || url.password || !['/', '/download'].includes(url.pathname)) return null;
    url.pathname = '/download';
    url.searchParams.set('aip_link', link.id);
    return url.toString();
  } catch { return null; }
}

function text(value: unknown, label: string, max: number, required = true) {
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  const result = value.trim();
  if (required && !result) throw new Error(`Enter ${label.toLowerCase()}.`);
  if (result.length > max || /[\x00-\x1f\x7f]/.test(result)) throw new Error(`${label} must be ${max} characters or fewer, without control characters.`);
  return result;
}
function tag(value: unknown, label: string, required = true) {
  const result = text(value, label, 80, required).toLowerCase().replace(/\s+/g, '_');
  if (result && !/^[a-z0-9][a-z0-9_-]*$/.test(result)) throw new Error(`${label} can use letters, numbers, spaces, hyphens and underscores.`);
  return result;
}
export function buildMarketingLink(input: unknown): LinkInput & { url: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Enter the link details.');
  const data = input as Record<string, unknown>;
  const name = text(data.name, 'Link name', 120);
  if (typeof data.channel !== 'string' || !Object.hasOwn(marketingChannels, data.channel)) throw new Error('Choose a marketing channel.');
  const channel = data.channel as MarketingChannel;
  const destination = text(data.destination, 'Destination URL', 1800);
  let target: URL;
  try { target = new URL(destination); } catch { throw new Error('Enter a complete HTTPS destination URL.'); }
  if (target.protocol !== 'https:' || target.username || target.password || !target.hostname.includes('.') ||
      target.hostname === 'localhost' || target.hostname.endsWith('.local')) throw new Error('Use a public HTTPS destination without a username or password.');
  const source = tag(data.source, 'Source');
  const campaign = tag(data.campaign, 'Campaign');
  const content = tag(data.content ?? '', 'Placement', false);
  // Replace existing campaign tags to avoid carrying a previous promotion's identity.
  // Preserve unrelated query parameters and the destination fragment.
  for (const key of [...target.searchParams.keys()]) if (key.toLowerCase().startsWith('utm_')) target.searchParams.delete(key);
  // Reusing a measured download URL must not carry the old campaign's record ID.
  if (downloadMeasurementUrl({ id: '000000000000000000000000', url: target.toString() })) target.searchParams.delete('aip_link');
  const cleanDestination = target.toString();
  target.searchParams.set('utm_source', source);
  target.searchParams.set('utm_medium', marketingChannels[channel].medium);
  target.searchParams.set('utm_campaign', campaign);
  if (content) target.searchParams.set('utm_content', content);
  const url = target.toString();
  if (url.length > 2400) throw new Error('The generated link is too long. Shorten the destination or campaign tags.');
  return { name, destination: cleanDestination, channel, source, campaign, content, url };
}
