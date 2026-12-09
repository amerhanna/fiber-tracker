import { loadNetworkOverview } from "@/lib/topology-db";
import { SitesOverviewClient } from "@/components/SitesOverviewClient";

export const dynamic = "force-dynamic";

export default async function SitesHomePage({
  searchParams,
}: {
  searchParams: Promise<{ cluster?: string }>;
}) {
  const sp = await searchParams;
  const overview = await loadNetworkOverview();
  const parsedCluster = sp.cluster ? Number(sp.cluster) : null;
  const initialClusterId =
    parsedCluster && Number.isInteger(parsedCluster) && parsedCluster > 0
      ? parsedCluster
      : null;

  return (
    <SitesOverviewClient
      initialData={overview}
      initialClusterId={initialClusterId}
    />
  );
}
