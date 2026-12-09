import { loadNetworkOverview } from "@/lib/topology-db";
import { SitesOverviewClient } from "@/components/SitesOverviewClient";

export const dynamic = "force-dynamic";

export default async function SitesHomePage() {
  const overview = await loadNetworkOverview();
  return <SitesOverviewClient initialData={overview} />;
}
