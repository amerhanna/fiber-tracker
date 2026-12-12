import { getActiveClusterId } from "@/lib/active-cluster";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  loadAllScenariosSummary,
  loadLiveNetworkSnapshot,
  loadScenarioChanges,
  loadScenarioRow,
} from "@/lib/scenario-db";
import {
  buildScenarioDiffSummary,
  projectNetworkSnapshot,
  validateScenarioConflicts,
} from "@/lib/scenario-rules";
import { ScenariosClient } from "@/components/ScenariosClient";

export const dynamic = "force-dynamic";

export default async function ScenariosPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const sp = await searchParams;
  const parsedId = sp.id ? Number(sp.id) : null;

  const [scenariosList, activeScenarioId, activeClusterId] = await Promise.all([
    loadAllScenariosSummary(),
    getActiveScenarioId(),
    getActiveClusterId(),
  ]);

  const initialSelectedId =
    parsedId && scenariosList.some((s) => s.id === parsedId)
      ? parsedId
      : activeScenarioId && scenariosList.some((s) => s.id === activeScenarioId)
      ? activeScenarioId
      : scenariosList[0]?.id ?? null;

  let initialDetail = null;
  if (initialSelectedId) {
    const [scenario, live, changes] = await Promise.all([
      loadScenarioRow(initialSelectedId),
      loadLiveNetworkSnapshot(),
      loadScenarioChanges(initialSelectedId),
    ]);
    if (scenario) {
      const projected = projectNetworkSnapshot(live, changes);
      initialDetail = {
        scenario,
        diff: buildScenarioDiffSummary(live, projected, changes),
        conflicts: validateScenarioConflicts(live, changes),
      };
    }
  }

  return (
    <ScenariosClient
      key={`${activeScenarioId ?? "live"}:${activeClusterId ?? "all"}`}
      initialScenarios={scenariosList.map((s) => ({
        ...s,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      }))}
      initialActiveScenarioId={activeScenarioId}
      initialSelectedDetail={
        initialDetail
          ? {
              scenario: {
                ...initialDetail.scenario,
                createdAt: initialDetail.scenario.createdAt.toISOString(),
                updatedAt: initialDetail.scenario.updatedAt.toISOString(),
              },
              diff: initialDetail.diff,
              conflicts: initialDetail.conflicts,
            }
          : null
      }
    />
  );
}
