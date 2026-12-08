import { redirect } from "next/navigation";
import { campaignDownloadRedirect, type CampaignSearchParams } from "@/lib/marketing/download";

export default async function AdminIndexPage({ searchParams }: { searchParams: Promise<CampaignSearchParams> }) {
  const campaignDestination = campaignDownloadRedirect(await searchParams);
  redirect(campaignDestination ?? "/download");
}
