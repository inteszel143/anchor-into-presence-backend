export const appDownloadUrl = 'https://admin.anchorintopresence.com/download';

export type CampaignSearchParams = Record<string, string | string[] | undefined>;

// Existing campaign URLs used the home page. Keep their query intact while
// sending visitors to the dedicated download experience, without an open redirect.
export function campaignDownloadRedirect(params: CampaignSearchParams): string | null {
  const campaign = params.utm_campaign;
  if (!(Array.isArray(campaign) ? campaign.some(value => value.trim()) : campaign?.trim())) return null;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  }
  return `/download?${query.toString()}#begin`;
}
