import { Metadata } from "next";
import LegalPage from "../_components/LegalPage";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description: "Read the terms and conditions for Anchor Into Presence.",
};

/**
 * Fetches Terms & Conditions content from API.
 */
async function getTerms() {
  const res = await fetch(`${process.env.BASE_URL}/api/content/terms`, {
    cache: "no-store",
  });

  if (!res.ok) throw new Error("Failed to fetch terms & conditions");
  return res.json();
}

/**
 * Public Terms & Conditions Page
 */
export default async function TermsPage() {
  const { data } = await getTerms();

  return <LegalPage kind="terms" html={data?.description || ""} />;
}
