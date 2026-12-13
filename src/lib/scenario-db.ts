import { and, asc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import {
  cables,
  cableStrands,
  clusters,
  connections,
  equipment,
  equipmentPorts,
  ScenarioOpType,
  scenarios,
  scenarioChanges,
  sites,
  spliceBoxes,
  splices,
  users,
  wirelessLinks,
} from "@/db/schema";
import {
  AddCablePayload,
  AddConnectionPayload,
  AddEquipmentPayload,
  AddPortPayload,
  AddSitePayload,
  AddSpliceBoxPayload,
  AddSplicePayload,
  AddStrandPayload,
  AddWirelessLinkPayload,
  buildScenarioDiffSummary,
  findDependentChangeIds,
  findPlannedDependentsOfLiveRemoval,
  isAddOp,
  LiveNetworkSnapshot,
  ProjectedNetworkSnapshot,
  projectNetworkSnapshot,
  remapVirtualPayloadIds,
  ScenarioChangeRecord,
  ScenarioConflict,
  sortChangesForCloneAndApply,
  validateScenarioConflicts,
} from "./scenario-rules";

export type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export class ScenarioConflictError extends Error {
  conflicts: ScenarioConflict[];
  constructor(conflicts: ScenarioConflict[]) {
    super(conflicts[0]?.message ?? "Scenario has conflicts with the current network.");
    this.name = "ScenarioConflictError";
    this.conflicts = conflicts;
  }
}

export class ScenarioNotFoundError extends Error {
  constructor(message = "Scenario not found") {
    super(message);
    this.name = "ScenarioNotFoundError";
  }
}

export async function deleteSiteWithDependenciesInTx(
  tx: DbOrTx,
  siteId: number
): Promise<boolean> {
  const [existing] = await tx
    .select({ id: sites.id })
    .from(sites)
    .where(eq(sites.id, siteId));
  if (!existing) return false;

  const siteCables = await tx
    .select({ id: cables.id })
    .from(cables)
    .where(or(eq(cables.siteAId, siteId), eq(cables.siteBId, siteId)));
  const cableIds = siteCables.map((c) => c.id);

  const strandIds =
    cableIds.length > 0
      ? (
          await tx
            .select({ id: cableStrands.id })
            .from(cableStrands)
            .where(inArray(cableStrands.cableId, cableIds))
        ).map((s) => s.id)
      : [];

  const boxIds = (
    await tx
      .select({ id: spliceBoxes.id })
      .from(spliceBoxes)
      .where(eq(spliceBoxes.siteId, siteId))
  ).map((b) => b.id);

  const eqIds = (
    await tx
      .select({ id: equipment.id })
      .from(equipment)
      .where(eq(equipment.siteId, siteId))
  ).map((e) => e.id);

  const portIds =
    eqIds.length > 0
      ? (
          await tx
            .select({ id: equipmentPorts.id })
            .from(equipmentPorts)
            .where(inArray(equipmentPorts.equipmentId, eqIds))
        ).map((p) => p.id)
      : [];

  const connPredicates = [eq(connections.siteId, siteId)];
  if (portIds.length > 0) {
    connPredicates.push(
      inArray(connections.portAId, portIds),
      inArray(connections.portBId, portIds)
    );
  }
  if (cableIds.length > 0) {
    connPredicates.push(inArray(connections.cableId, cableIds));
  }
  if (strandIds.length > 0) {
    connPredicates.push(inArray(connections.strandId, strandIds));
  }
  await tx.delete(connections).where(or(...connPredicates));

  const splicePredicates = [];
  if (boxIds.length > 0) {
    splicePredicates.push(inArray(splices.spliceBoxId, boxIds));
  }
  if (strandIds.length > 0) {
    splicePredicates.push(
      inArray(splices.strandAId, strandIds),
      inArray(splices.strandBId, strandIds)
    );
  }
  if (splicePredicates.length > 0) {
    await tx.delete(splices).where(or(...splicePredicates));
  }

  if (cableIds.length > 0) {
    await tx.delete(cableStrands).where(inArray(cableStrands.cableId, cableIds));
    await tx.delete(cables).where(inArray(cables.id, cableIds));
  }

  await tx.delete(spliceBoxes).where(eq(spliceBoxes.siteId, siteId));

  if (eqIds.length > 0) {
    await tx
      .delete(equipmentPorts)
      .where(inArray(equipmentPorts.equipmentId, eqIds));
  }

  await tx.delete(equipment).where(eq(equipment.siteId, siteId));
  await tx.delete(sites).where(eq(sites.id, siteId));

  return true;
}

export async function loadLiveNetworkSnapshot(
  txOrDb: DbOrTx = db
): Promise<LiveNetworkSnapshot> {
  const [
    allClusters,
    allSites,
    allCables,
    allStrands,
    allBoxes,
    allSplices,
    allEq,
    allPorts,
    allConns,
    allWirelessLinks,
  ] = await Promise.all([
    txOrDb.select().from(clusters).orderBy(asc(clusters.name)),
    txOrDb.select().from(sites).orderBy(asc(sites.name)),
    txOrDb.select().from(cables).orderBy(asc(cables.name)),
    txOrDb
      .select()
      .from(cableStrands)
      .orderBy(asc(cableStrands.sortOrder), asc(cableStrands.id)),
    txOrDb.select().from(spliceBoxes).orderBy(asc(spliceBoxes.name)),
    txOrDb.select().from(splices).orderBy(asc(splices.id)),
    txOrDb.select().from(equipment).orderBy(asc(equipment.name)),
    txOrDb
      .select()
      .from(equipmentPorts)
      .orderBy(asc(equipmentPorts.sortOrder), asc(equipmentPorts.id)),
    txOrDb.select().from(connections).orderBy(asc(connections.id)),
    txOrDb.select().from(wirelessLinks).orderBy(asc(wirelessLinks.name)),
  ]);

  return {
    clusters: allClusters.map((c) => ({ id: c.id, name: c.name, notes: c.notes })),
    sites: allSites.map((s) => ({
      id: s.id,
      clusterId: s.clusterId,
      name: s.name,
      address: s.address,
      notes: s.notes,
      mapX: s.mapX,
      mapY: s.mapY,
    })),
    cables: allCables.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      siteAId: c.siteAId,
      siteBId: c.siteBId,
      notes: c.notes,
    })),
    strands: allStrands.map((s) => ({
      id: s.id,
      cableId: s.cableId,
      label: s.label,
      colorHex: s.colorHex,
      sortOrder: s.sortOrder,
      notes: s.notes,
    })),
    spliceBoxes: allBoxes.map((b) => ({
      id: b.id,
      siteId: b.siteId,
      name: b.name,
      notes: b.notes,
    })),
    splices: allSplices.map((sp) => ({
      id: sp.id,
      spliceBoxId: sp.spliceBoxId,
      strandAId: sp.strandAId,
      strandBId: sp.strandBId,
      tray: sp.tray,
      notes: sp.notes,
    })),
    equipment: allEq.map((e) => ({
      id: e.id,
      siteId: e.siteId,
      name: e.name,
      type: e.type,
      model: e.model,
      addressable: e.addressable,
      ipAddress: e.ipAddress,
      subnetMask: e.subnetMask,
      gateway: e.gateway,
      macAddress: e.macAddress,
      antennaPower: e.antennaPower,
      wirelessMode: e.wirelessMode,
      ssid: e.ssid,
      encryption: e.encryption,
      frequency: e.frequency,
      channelWidth: e.channelWidth,
      countryCode: e.countryCode,
      notes: e.notes,
    })),
    ports: allPorts.map((p) => ({
      id: p.id,
      equipmentId: p.equipmentId,
      name: p.name,
      portType: p.portType,
      colorHex: p.colorHex,
      sortOrder: p.sortOrder,
      notes: p.notes,
    })),
    connections: allConns.map((c) => ({
      id: c.id,
      siteId: c.siteId,
      portAId: c.portAId,
      kind: c.kind,
      strandId: c.strandId,
      cableId: c.cableId,
      portBId: c.portBId,
      externalText: c.externalText,
      label: c.label,
    })),
    wirelessLinks: allWirelessLinks.map((wl) => ({
      id: wl.id,
      name: wl.name,
      apEquipmentId: wl.apEquipmentId,
      stationEquipmentId: wl.stationEquipmentId,
      notes: wl.notes,
    })),
  };
}

export async function loadScenarioRow(scenarioId: number) {
  const [row] = await db
    .select({
      id: scenarios.id,
      name: scenarios.name,
      description: scenarios.description,
      createdByUserId: scenarios.createdByUserId,
      createdAt: scenarios.createdAt,
      updatedAt: scenarios.updatedAt,
      createdByUsername: users.username,
      createdByDisplayName: users.displayName,
    })
    .from(scenarios)
    .leftJoin(users, eq(scenarios.createdByUserId, users.id))
    .where(eq(scenarios.id, scenarioId))
    .limit(1);

  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdByUserId: row.createdByUserId,
    createdByName: row.createdByDisplayName || row.createdByUsername || null,
    createdByUsername: row.createdByUsername ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function loadScenarioChanges(
  scenarioId: number,
  txOrDb: DbOrTx = db
): Promise<ScenarioChangeRecord[]> {
  const rows = await txOrDb
    .select({
      id: scenarioChanges.id,
      scenarioId: scenarioChanges.scenarioId,
      opType: scenarioChanges.opType,
      targetId: scenarioChanges.targetId,
      payload: scenarioChanges.payload,
      createdByUserId: scenarioChanges.createdByUserId,
      createdAt: scenarioChanges.createdAt,
      createdByUsername: users.username,
      createdByDisplayName: users.displayName,
    })
    .from(scenarioChanges)
    .leftJoin(users, eq(scenarioChanges.createdByUserId, users.id))
    .where(eq(scenarioChanges.scenarioId, scenarioId))
    .orderBy(asc(scenarioChanges.id));

  return rows.map((r) => ({
    id: r.id,
    scenarioId: r.scenarioId,
    opType: r.opType,
    targetId: r.targetId,
    payload: r.payload,
    createdByUserId: r.createdByUserId,
    createdByName: r.createdByDisplayName || r.createdByUsername || null,
    createdByUsername: r.createdByUsername ?? null,
    createdAt: r.createdAt,
  }));
}

export async function loadProjectedContext(scenarioId: number | null): Promise<{
  live: LiveNetworkSnapshot;
  projected: ProjectedNetworkSnapshot;
  changes: ScenarioChangeRecord[];
  scenario: Awaited<ReturnType<typeof loadScenarioRow>>;
}> {
  if (!scenarioId) {
    const live = await loadLiveNetworkSnapshot();
    const projected = projectNetworkSnapshot(live, []);
    return { live, projected, changes: [], scenario: null };
  }

  const [live, scenario, changes] = await Promise.all([
    loadLiveNetworkSnapshot(),
    loadScenarioRow(scenarioId),
    loadScenarioChanges(scenarioId),
  ]);

  if (!scenario) {
    const projected = projectNetworkSnapshot(live, []);
    return { live, projected, changes: [], scenario: null };
  }

  const projected = projectNetworkSnapshot(live, changes);
  return { live, projected, changes, scenario };
}

export async function loadAllScenariosSummary() {
  const [scenarioRows, allChangeRows, live] = await Promise.all([
    db
      .select({
        id: scenarios.id,
        name: scenarios.name,
        description: scenarios.description,
        createdByUserId: scenarios.createdByUserId,
        createdAt: scenarios.createdAt,
        updatedAt: scenarios.updatedAt,
        createdByUsername: users.username,
        createdByDisplayName: users.displayName,
      })
      .from(scenarios)
      .leftJoin(users, eq(scenarios.createdByUserId, users.id))
      .orderBy(asc(scenarios.name)),
    db
      .select({
        id: scenarioChanges.id,
        scenarioId: scenarioChanges.scenarioId,
        opType: scenarioChanges.opType,
        targetId: scenarioChanges.targetId,
        payload: scenarioChanges.payload,
        createdByUserId: scenarioChanges.createdByUserId,
        createdAt: scenarioChanges.createdAt,
        createdByUsername: users.username,
        createdByDisplayName: users.displayName,
      })
      .from(scenarioChanges)
      .leftJoin(users, eq(scenarioChanges.createdByUserId, users.id))
      .orderBy(asc(scenarioChanges.id)),
    loadLiveNetworkSnapshot(),
  ]);

  const changesByScenario = new Map<number, ScenarioChangeRecord[]>();
  for (const r of allChangeRows) {
    const list = changesByScenario.get(r.scenarioId) ?? [];
    list.push({
      id: r.id,
      scenarioId: r.scenarioId,
      opType: r.opType,
      targetId: r.targetId,
      payload: r.payload,
      createdByUserId: r.createdByUserId,
      createdByName: r.createdByDisplayName || r.createdByUsername || null,
      createdByUsername: r.createdByUsername ?? null,
      createdAt: r.createdAt,
    });
    changesByScenario.set(r.scenarioId, list);
  }

  return scenarioRows.map((s) => {
    const changes = changesByScenario.get(s.id) ?? [];
    const projected = projectNetworkSnapshot(live, changes);
    const diff = buildScenarioDiffSummary(live, projected, changes);
    const conflicts = validateScenarioConflicts(live, changes);
    return {
      id: s.id,
      name: s.name,
      description: s.description,
      createdByUserId: s.createdByUserId,
      createdByName: s.createdByDisplayName || s.createdByUsername || null,
      createdByUsername: s.createdByUsername ?? null,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      additionCount: diff.totalAdditions,
      removalCount: diff.totalRemovals,
      changeCount: changes.length,
      conflictCount: conflicts.length,
      conflicts,
      bom: diff.bom,
    };
  });
}

export async function insertScenarioChange(
  params: {
    scenarioId: number;
    opType: ScenarioOpType;
    targetId?: number | null;
    payload?: Record<string, unknown> | null;
    userId: number;
  },
  txOrDb: DbOrTx = db
) {
  const [res] = await txOrDb.insert(scenarioChanges).values({
    scenarioId: params.scenarioId,
    opType: params.opType,
    targetId: params.targetId ?? null,
    payload: params.payload ?? null,
    createdByUserId: params.userId,
  });
  return {
    changeId: res.insertId,
    virtualId: -res.insertId,
  };
}

export async function getPlannedChange(
  scenarioId: number,
  virtualOrChangeId: number,
  expectedOpType?: ScenarioOpType
) {
  const changeId = virtualOrChangeId < 0 ? -virtualOrChangeId : virtualOrChangeId;
  const [row] = await db
    .select()
    .from(scenarioChanges)
    .where(
      and(
        eq(scenarioChanges.id, changeId),
        eq(scenarioChanges.scenarioId, scenarioId)
      )
    )
    .limit(1);
  if (!row) return null;
  if (expectedOpType && row.opType !== expectedOpType) return null;
  return row;
}

export async function updatePlannedChangePayload(
  scenarioId: number,
  virtualId: number,
  expectedOpType: ScenarioOpType,
  updater: (prev: Record<string, unknown>) => Record<string, unknown>,
  userId: number
) {
  const existing = await getPlannedChange(scenarioId, virtualId, expectedOpType);
  if (!existing) return null;
  const nextPayload = updater(existing.payload ?? {});
  await db
    .update(scenarioChanges)
    .set({
      payload: nextPayload,
      createdByUserId: userId,
    })
    .where(eq(scenarioChanges.id, existing.id));
  return { ...existing, payload: nextPayload };
}

export async function deletePlannedChangeCascade(
  scenarioId: number,
  changeOrVirtualId: number
): Promise<number[]> {
  const changeId = changeOrVirtualId < 0 ? -changeOrVirtualId : changeOrVirtualId;
  const changes = await loadScenarioChanges(scenarioId);
  const exists = changes.find((c) => c.id === changeId);
  if (!exists) return [];

  const toDelete = Array.from(findDependentChangeIds(changes, changeId));
  if (toDelete.length > 0) {
    await db
      .delete(scenarioChanges)
      .where(
        and(
          eq(scenarioChanges.scenarioId, scenarioId),
          inArray(scenarioChanges.id, toDelete)
        )
      );
  }
  return toDelete;
}

export async function recordScenarioRemoval(
  scenarioId: number,
  opType: ScenarioOpType,
  targetId: number,
  userId: number
) {
  const [live, changes] = await Promise.all([
    loadLiveNetworkSnapshot(),
    loadScenarioChanges(scenarioId),
  ]);

  const existing = changes.find(
    (c) => c.opType === opType && c.targetId === targetId
  );

  const dependentIds = Array.from(
    findPlannedDependentsOfLiveRemoval(live, changes, opType, targetId)
  );

  return db.transaction(async (tx) => {
    if (dependentIds.length > 0) {
      await tx
        .delete(scenarioChanges)
        .where(
          and(
            eq(scenarioChanges.scenarioId, scenarioId),
            inArray(scenarioChanges.id, dependentIds)
          )
        );
    }

    if (existing) {
      return { changeId: existing.id, alreadyRecorded: true };
    }

    const [res] = await tx.insert(scenarioChanges).values({
      scenarioId,
      opType,
      targetId,
      payload: null,
      createdByUserId: userId,
    });
    return { changeId: res.insertId, alreadyRecorded: false };
  });
}

export async function cloneScenarioChanges(
  sourceScenarioId: number,
  targetScenarioId: number,
  userId: number,
  tx: DbOrTx
) {
  const sourceChanges = await loadScenarioChanges(sourceScenarioId, tx);
  const sorted = sortChangesForCloneAndApply(sourceChanges);
  const idMap = new Map<number, number>();

  for (const ch of sorted) {
    const nextPayload = isAddOp(ch.opType)
      ? remapVirtualPayloadIds(ch.opType, ch.payload, idMap)
      : null;

    const [res] = await tx.insert(scenarioChanges).values({
      scenarioId: targetScenarioId,
      opType: ch.opType,
      targetId: ch.targetId,
      payload: nextPayload,
      createdByUserId: userId,
    });
    if (isAddOp(ch.opType)) {
      idMap.set(-ch.id, -res.insertId);
    }
  }
}

export async function effectuateScenario(scenarioId: number) {
  return db.transaction(async (tx) => {
    const [scenario] = await tx
      .select()
      .from(scenarios)
      .where(eq(scenarios.id, scenarioId))
      .limit(1);
    if (!scenario) {
      throw new ScenarioNotFoundError();
    }

    const [live, changes] = await Promise.all([
      loadLiveNetworkSnapshot(tx),
      loadScenarioChanges(scenarioId, tx),
    ]);

    const conflicts = validateScenarioConflicts(live, changes);
    if (conflicts.length > 0) {
      throw new ScenarioConflictError(conflicts);
    }

    const sorted = sortChangesForCloneAndApply(changes);
    const idMap = new Map<number, number>();
    const resolveRef = (val: number): number => {
      if (val < 0) {
        const mapped = idMap.get(val);
        if (mapped === undefined) {
          throw new Error(`Unresolved virtual entity reference ${val}`);
        }
        return mapped;
      }
      return val;
    };

    let appliedRemovals = 0;
    let appliedAdditions = 0;

    for (const ch of sorted) {
      if (!isAddOp(ch.opType)) {
        const tid = ch.targetId!;
        switch (ch.opType) {
          case "remove_wireless_link":
            await tx.delete(wirelessLinks).where(eq(wirelessLinks.id, tid));
            break;
          case "remove_connection":
            await tx.delete(connections).where(eq(connections.id, tid));
            break;
          case "remove_splice": {
            const [sp] = await tx
              .select()
              .from(splices)
              .where(eq(splices.id, tid))
              .limit(1);
            await tx.delete(splices).where(eq(splices.id, tid));
            if (sp) {
              for (const strandId of [sp.strandAId, sp.strandBId]) {
                const [st] = await tx
                  .select()
                  .from(cableStrands)
                  .where(eq(cableStrands.id, strandId))
                  .limit(1);
                if (!st) continue;
                const [c] = await tx
                  .select()
                  .from(cables)
                  .where(eq(cables.id, st.cableId))
                  .limit(1);
                if (c?.category === "pigtail") {
                  await tx
                    .update(cableStrands)
                    .set({ label: c.name, colorHex: "#e2e8f0" })
                    .where(eq(cableStrands.id, st.id));
                }
              }
            }
            break;
          }
          case "remove_strand":
            await tx
              .delete(connections)
              .where(eq(connections.strandId, tid));
            await tx
              .delete(splices)
              .where(or(eq(splices.strandAId, tid), eq(splices.strandBId, tid)));
            await tx.delete(cableStrands).where(eq(cableStrands.id, tid));
            break;
          case "remove_cable": {
            const cStrands = (
              await tx
                .select({ id: cableStrands.id })
                .from(cableStrands)
                .where(eq(cableStrands.cableId, tid))
            ).map((s) => s.id);
            const connConds = [eq(connections.cableId, tid)];
            if (cStrands.length > 0) {
              connConds.push(inArray(connections.strandId, cStrands));
            }
            await tx.delete(connections).where(or(...connConds));
            if (cStrands.length > 0) {
              await tx
                .delete(splices)
                .where(
                  or(
                    inArray(splices.strandAId, cStrands),
                    inArray(splices.strandBId, cStrands)
                  )
                );
              await tx
                .delete(cableStrands)
                .where(inArray(cableStrands.cableId, tid ? [tid] : []));
            }
            await tx.delete(cables).where(eq(cables.id, tid));
            break;
          }
          case "remove_splice_box":
            await tx.delete(splices).where(eq(splices.spliceBoxId, tid));
            await tx.delete(spliceBoxes).where(eq(spliceBoxes.id, tid));
            break;
          case "remove_port":
            await tx
              .delete(connections)
              .where(
                or(eq(connections.portAId, tid), eq(connections.portBId, tid))
              );
            await tx.delete(equipmentPorts).where(eq(equipmentPorts.id, tid));
            break;
          case "remove_equipment": {
            const pIds = (
              await tx
                .select({ id: equipmentPorts.id })
                .from(equipmentPorts)
                .where(eq(equipmentPorts.equipmentId, tid))
            ).map((p) => p.id);
            if (pIds.length > 0) {
              await tx
                .delete(connections)
                .where(
                  or(
                    inArray(connections.portAId, pIds),
                    inArray(connections.portBId, pIds)
                  )
                );
              await tx
                .delete(equipmentPorts)
                .where(eq(equipmentPorts.equipmentId, tid));
            }
            await tx.delete(equipment).where(eq(equipment.id, tid));
            break;
          }
          case "remove_site":
            await deleteSiteWithDependenciesInTx(tx, tid);
            break;
        }
        appliedRemovals += 1;
        continue;
      }

      const raw = ch.payload ?? {};
      switch (ch.opType) {
        case "add_site": {
          const p = raw as unknown as AddSitePayload;
          const [res] = await tx.insert(sites).values({
            clusterId: p.clusterId,
            name: p.name,
            address: p.address ?? null,
            notes: p.notes ?? null,
            mapX: p.mapX ?? null,
            mapY: p.mapY ?? null,
          });
          idMap.set(-ch.id, res.insertId);
          break;
        }
        case "add_equipment": {
          const p = raw as unknown as AddEquipmentPayload;
          const addressable = Boolean(p.addressable);
          const hasNet = addressable || p.type === "wireless_radio";
          const [res] = await tx.insert(equipment).values({
            siteId: resolveRef(p.siteId),
            name: p.name,
            type: p.type as typeof equipment.$inferInsert.type,
            model: p.model ?? null,
            addressable,
            ipAddress: hasNet ? p.ipAddress ?? null : null,
            subnetMask: hasNet ? p.subnetMask ?? null : null,
            gateway: hasNet ? p.gateway ?? null : null,
            macAddress: hasNet ? p.macAddress ?? null : null,
            antennaPower: p.antennaPower ?? null,
            wirelessMode: p.wirelessMode ?? null,
            ssid: p.ssid ?? null,
            encryption: p.encryption ?? null,
            frequency: p.frequency ?? null,
            channelWidth: p.channelWidth ?? null,
            countryCode: p.countryCode ?? null,
            notes: p.notes ?? null,
          });
          idMap.set(-ch.id, res.insertId);
          break;
        }
        case "add_port": {
          const p = raw as unknown as AddPortPayload;
          const [res] = await tx.insert(equipmentPorts).values({
            equipmentId: resolveRef(p.equipmentId),
            name: p.name,
            portType: p.portType as typeof equipmentPorts.$inferInsert.portType,
            colorHex: p.colorHex ?? null,
            sortOrder: p.sortOrder ?? 0,
            notes: p.notes ?? null,
          });
          idMap.set(-ch.id, res.insertId);
          break;
        }
        case "add_cable": {
          const p = raw as unknown as AddCablePayload;
          const [res] = await tx.insert(cables).values({
            name: p.name,
            category: p.category as typeof cables.$inferInsert.category,
            siteAId: resolveRef(p.siteAId),
            siteBId: p.siteBId ? resolveRef(p.siteBId) : null,
            notes: p.notes ?? null,
          });
          idMap.set(-ch.id, res.insertId);
          break;
        }
        case "add_strand": {
          const p = raw as unknown as AddStrandPayload;
          const [res] = await tx.insert(cableStrands).values({
            cableId: resolveRef(p.cableId),
            label: p.label,
            colorHex: p.colorHex || "#64748b",
            sortOrder: p.sortOrder ?? 0,
            notes: p.notes ?? null,
          });
          idMap.set(-ch.id, res.insertId);
          break;
        }
        case "add_splice_box": {
          const p = raw as unknown as AddSpliceBoxPayload;
          const [res] = await tx.insert(spliceBoxes).values({
            siteId: resolveRef(p.siteId),
            name: p.name,
            notes: p.notes ?? null,
          });
          idMap.set(-ch.id, res.insertId);
          break;
        }
        case "add_splice": {
          const p = raw as unknown as AddSplicePayload;
          const realBoxId = resolveRef(p.spliceBoxId);
          const realStrandAId = resolveRef(p.strandAId);
          const realStrandBId = resolveRef(p.strandBId);
          const [res] = await tx.insert(splices).values({
            spliceBoxId: realBoxId,
            strandAId: realStrandAId,
            strandBId: realStrandBId,
            tray: p.tray ?? null,
            notes: p.notes ?? null,
          });
          idMap.set(-ch.id, res.insertId);

          // Mirror POST /api/splices pigtail label/color sync
          const [stA] = await tx
            .select()
            .from(cableStrands)
            .where(eq(cableStrands.id, realStrandAId))
            .limit(1);
          const [stB] = await tx
            .select()
            .from(cableStrands)
            .where(eq(cableStrands.id, realStrandBId))
            .limit(1);
          if (stA && stB) {
            const [cA] = await tx
              .select()
              .from(cables)
              .where(eq(cables.id, stA.cableId))
              .limit(1);
            const [cB] = await tx
              .select()
              .from(cables)
              .where(eq(cables.id, stB.cableId))
              .limit(1);
            if (cA?.category === "pigtail" && cB && cB.category !== "pigtail") {
              await tx
                .update(cableStrands)
                .set({
                  label: `${cB.name}-${stB.label}`,
                  colorHex: stB.colorHex,
                })
                .where(eq(cableStrands.id, stA.id));
            } else if (
              cB?.category === "pigtail" &&
              cA &&
              cA.category !== "pigtail"
            ) {
              await tx
                .update(cableStrands)
                .set({
                  label: `${cA.name}-${stA.label}`,
                  colorHex: stA.colorHex,
                })
                .where(eq(cableStrands.id, stB.id));
            }
          }
          break;
        }
        case "add_connection": {
          const p = raw as unknown as AddConnectionPayload;
          const [res] = await tx.insert(connections).values({
            siteId: resolveRef(p.siteId),
            portAId: resolveRef(p.portAId),
            kind: p.kind,
            strandId: p.kind === "strand" && p.strandId ? resolveRef(p.strandId) : null,
            cableId: p.kind === "cable" && p.cableId ? resolveRef(p.cableId) : null,
            portBId: p.kind === "port" && p.portBId ? resolveRef(p.portBId) : null,
            externalText: p.kind === "external" ? p.externalText ?? null : null,
            label: p.label ?? null,
          });
          idMap.set(-ch.id, res.insertId);
          break;
        }
        case "add_wireless_link": {
          const p = raw as unknown as AddWirelessLinkPayload;
          const [res] = await tx.insert(wirelessLinks).values({
            name: p.name,
            apEquipmentId: resolveRef(p.apEquipmentId),
            stationEquipmentId: resolveRef(p.stationEquipmentId),
            notes: p.notes ?? null,
          });
          idMap.set(-ch.id, res.insertId);
          break;
        }
      }
      appliedAdditions += 1;
    }

    await tx.delete(scenarios).where(eq(scenarios.id, scenarioId));

    return {
      ok: true,
      scenarioName: scenario.name,
      appliedAdditions,
      appliedRemovals,
    };
  });
}
