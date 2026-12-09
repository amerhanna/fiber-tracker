import { notFound } from "next/navigation";
import { loadSiteDetail } from "@/lib/topology-db";
import { SiteDetailClient } from "@/components/SiteDetailClient";

export const dynamic = "force-dynamic";

export default async function SiteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const siteId = Number(id);
  if (!Number.isInteger(siteId) || siteId <= 0) {
    notFound();
  }

  const detail = await loadSiteDetail(siteId);
  if (!detail) {
    notFound();
  }

  return <SiteDetailClient initialDetail={detail} />;
}
