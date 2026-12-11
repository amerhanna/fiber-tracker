import { notFound } from "next/navigation";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadSiteDetail } from "@/lib/topology-db";
import { SiteDetailClient } from "@/components/SiteDetailClient";

export const dynamic = "force-dynamic";

export default async function SiteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ scenario?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const scenarioId = await getActiveScenarioId(sp.scenario ?? null);
  const siteId = Number(id);
  if (
    !Number.isInteger(siteId) ||
    siteId === 0 ||
    (siteId < 0 && scenarioId === null)
  ) {
    notFound();
  }

  const detail = await loadSiteDetail(siteId, scenarioId);
  if (!detail) {
    notFound();
  }

  return (
    <SiteDetailClient
      key={`${siteId}:${scenarioId ?? "live"}`}
      initialDetail={detail}
      scenarioOverrideId={sp.scenario ? scenarioId : null}
    />
  );
}
