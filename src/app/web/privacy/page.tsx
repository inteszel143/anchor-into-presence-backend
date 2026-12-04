import { Metadata } from "next";
import LegalPage from "../_components/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "Read the privacy policy for Anchor Into Presence.",
};

/**
 * Fetches privacy policy content from API.
 */
async function getPrivacy() {
  const res = await fetch(`${process.env.BASE_URL}/api/content/privacy`, {
    cache: "no-store",
  });

  if (!res.ok) throw new Error("Failed to fetch privacy policy");
  return res.json();
}

/**
 * Public Privacy Policy Page
 */
export default async function PrivacyPage() {
  const { data } = await getPrivacy();
  return <LegalPage kind="privacy" html={data?.description || ""} />;
}
