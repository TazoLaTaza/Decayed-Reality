import {system,world} from "@minecraft/server";
import type {Dimension,Entity} from "@minecraft/server";
import {STORM_CORRUPTION_ID} from "../core/stormDefeat.js";
import {restoreEntity} from "../core/entitySnapshot.js";
import {forgetStormReload,guardStormReload,isStormRehydrating,releaseStormReload,remapStormReload,resumeStormReload,stageStormReload} from "../core/stormReloadGuard.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {scheduleInterval,scheduleNextTick} from "../core/Scheduler.js";
import {dimensions as loadedDimensions} from "../core/world.js";
import {cache} from "../clusters/cache.js";
import {snapshotStormEncounter,snapshotStormNode,stormReloadRole,remapStormValue} from "./stormEncounterSnapshot.js";
import type {StormEncounter,StormNode} from "./stormEncounterSnapshot.js";
import {readStormCheckpoint,writeStormCheckpoint,STORM_CHECKPOINT_PREFIX} from "./stormEncounterCheckpoint.js";
import type {StormCheckpoint} from "./stormEncounterCheckpoint.js";

const pending = new Map<string, Entity>(),
  completed = new Set<string>(),
  dimensions = new Set<string>(),
  active = new Map<string, Promise<void>>(),
  recovering = new Map<string, () => void>();
export const STORM_RELOAD_RUNTIME_VERSION = "encounter-in-place-v3-2026-10-27";
type ReloadRecord = {
  mode?: "in_place";
  owner: string;
  roles: string[];
  oldIds: string[];
  oldBodyIds: string[];
  ids: Record<string, string>;
  phase: string;
  status: string;
  removed: string[];
  remaining: string[];
  error?: string;
  phases: { phase: string; tick: number }[];
};
const records = new Map<string, ReloadRecord>();
const checkpoints = new Map<string, StormCheckpoint>(),
  checkpointActive = new Set<string>(),
  checkpointRecovery = new Set<string>();
let checkpointLoaded = false,
  checkpointCursor = 0,
  checkpointReadyAt = 0,
  checkpointAttempt = 0;
const phase = (record: ReloadRecord, name: string, status = name, error?: unknown): void => {
  record.phase = name;
  record.status = status;
  record.error = error === undefined ? undefined : String(error);
  const { phases } = record;
  if (phases[phases.length - 1]?.phase !== name) phases.push({ phase: name, tick: system.currentTick });
  if (phases.length > 12) phases.shift();
  console.info("[StormReloadTransaction] " + JSON.stringify(record));
};
const REDIRECT = "decayed:reload_redirect_";
const RELOAD_AREA = "decayed_storm_reload_";
let started = false,
  transactions = 0;
const isOwner = (entity: Entity) =>
  ["catalyst", "destroyer", "play_dead", "devour"].includes(stormReloadRole(entity) ?? "");
const remapProperty = (
  key: string,
  value: ReturnType<Entity["getDynamicProperty"]>,
  ids: ReadonlyMap<string, string>,
) => (key === STORM_CORRUPTION_ID ? value : remapStormValue(value, ids));
const copied = (node: StormNode, ids: ReadonlyMap<string, string>): StormNode => ({
  ...node,
  dynamic: Object.fromEntries(
    Object.entries(node.dynamic).map(([key, value]) => [key, remapProperty(key, value, ids)]),
  ),
});
const loadCheckpoints = (): void => {
  if (checkpointLoaded) return;
  checkpointReadyAt = system.currentTick + 200;
  for (const area of world.tickingAreaManager.getAllTickingAreas())
    if (area.identifier.startsWith(RELOAD_AREA)) world.tickingAreaManager.removeTickingArea(area);
  const keys = world.getDynamicPropertyIds().filter((key) => key.startsWith(STORM_CHECKPOINT_PREFIX));
  if (keys.length > 32) throw new Error("Storm checkpoint encounter limit exceeded");
  for (const key of keys)
    try {
      checkpoints.set(key, readStormCheckpoint(key));
      checkpointRecovery.add(key);
    } catch (error) {
      reportCaughtError("systems/stormReload", "preserve unreadable checkpoint", error, { level: "error" });
    }
  checkpointLoaded = true;
};
export const checkpointStormEncounter = (owner: Entity, loaded: readonly Entity[]): string => {
  loadCheckpoints();
  const previous = [...checkpoints].find(([, state]) => state.encounter.owner === owner.id),
    key = previous?.[0] ?? STORM_CHECKPOINT_PREFIX + owner.id;
  if (checkpointActive.has(key) || (previous && Object.keys(previous[1].staging).length)) return key;
  if (!previous && world.getDynamicProperty(key) !== undefined)
    throw new Error("Preserve unreadable Storm checkpoint");
  if (!previous && checkpoints.size >= 32) throw new Error("Storm checkpoint encounter limit exceeded");
  const state: StormCheckpoint = {
    version: 1,
    encounter: snapshotStormEncounter(owner, loaded),
    staging: {},
  };
  writeStormCheckpoint(key, state);
  checkpoints.set(key, state);
  return key;
};
export const stormRenderCheckpointTargets = () => {
  loadCheckpoints();
  return [...checkpoints.values()].flatMap((state) =>
    state.encounter.nodes
      .filter((node) => !["storm_head", "commanded_head"].includes(node.role))
      .map((node) => ({
        id: state.staging[node.id] ?? node.id,
        dimension: state.encounter.dimension,
        location: { ...node.position },
      })),
  );
};
const mappedEncounter = (encounter: StormEncounter, ids: ReadonlyMap<string, string>): StormEncounter => ({
  ...encounter,
  owner: ids.get(encounter.owner) ?? encounter.owner,
  nodes: encounter.nodes.map((node) => ({ ...copied(node, ids), id: ids.get(node.id) ?? node.id })),
});
export const recoverStormCheckpoint = async (
  key: string,
  dimension: Dimension,
): Promise<readonly Entity[]> => {
  loadCheckpoints();
  if (checkpointActive.size) throw new Error("Storm checkpoint recovery already active");
  let state = readStormCheckpoint(key);
  if (state.encounter.dimension !== dimension.id) throw new Error("Storm checkpoint dimension mismatch");
  const saved = state.encounter;
  if (!dimension.isChunkLoaded(saved.nodes.find((node) => node.id === saved.owner)!.position))
    throw new Error("Storm checkpoint waits for loaded member chunks");
  const survivingOwner = world.getEntity(saved.owner);
  if (!Object.keys(state.staging).length && survivingOwner?.isValid && isOwner(survivingOwner)) {
    let current: StormEncounter | undefined;
    try {
      current = snapshotStormEncounter(
        survivingOwner,
        dimension.getEntities({ type: "minecraft:ender_dragon" }),
      );
    } catch {}
    if (current) {
      const fresh: StormCheckpoint = { version: 1, encounter: current, staging: {} };
      writeStormCheckpoint(key, fresh);
      checkpoints.set(key, fresh);
      checkpointRecovery.delete(key);
      return current.nodes.map((node) => world.getEntity(node.id)!);
    }
  }
  const present = saved.nodes.map((node) => world.getEntity(state.staging[node.id] ?? node.id));
  if (!Object.keys(state.staging).length && present.every((entity) => entity?.isValid)) {
    checkpointRecovery.delete(key);
    return present as Entity[];
  }
  checkpointActive.add(key);
  const actors: Entity[] = [],
    ids = new Map<string, string>(),
    staged = new Set(Object.values(state.staging)),
    areaPrefix = RELOAD_AREA + ++checkpointAttempt + "_";
  try {
    // Keep current state on surviving originals; only staged actors replay the saved state.
    const nodes = saved.nodes.map((node, index) => {
      const entity = present[index];
      if (!entity?.isValid || staged.has(entity.id)) return node;
      if (entity.dimension.id !== dimension.id || stormReloadRole(entity) !== node.role)
        throw new Error("Storm checkpoint survivor role or dimension changed");
      return snapshotStormNode(entity, node.role);
    });
    state = { ...state, encounter: { ...saved, nodes }, staging: { ...state.staging } };
    for (const node of nodes) {
      if (!dimension.isChunkLoaded(node.position)) {
        const identifier = areaPrefix + actors.length,
          point = {
            x: Math.floor(node.position.x),
            y: Math.floor(node.position.y),
            z: Math.floor(node.position.z),
          },
          manager = world.tickingAreaManager,
          options = { dimension, from: point, to: point };
        if (!manager.hasCapacity(options))
          throw new Error("Storm checkpoint waits for temporary chunk capacity");
        let expired = false;
        const creation = manager.createTickingArea(identifier, options).then(() => {
          if (expired && manager.hasTickingArea(identifier)) manager.removeTickingArea(identifier);
        });
        try {
          await Promise.race([
            creation,
            system.waitTicks(100).then(() => {
              expired = true;
              throw new Error("Storm checkpoint chunk loading timed out");
            }),
          ]);
        } catch (error) {
          expired = true;
          throw error;
        }
        if (!dimension.isChunkLoaded(node.position))
          throw new Error("Storm checkpoint member chunk did not load");
      }
      let entity = world.getEntity(state.staging[node.id] ?? node.id);
      if (entity?.isValid) {
        if (entity.dimension.id !== dimension.id)
          throw new Error("Storm checkpoint staging dimension changed");
      } else {
        entity = stageStormReload(() =>
          dimension.spawnEntity(node.typeId, node.position, { spawnEvent: "decayed:reload_staging" }),
        );
        state.staging[node.id] = entity.id;
        try {
          writeStormCheckpoint(key, state);
          checkpoints.set(key, state);
        } catch (error) {
          entity.remove();
          delete state.staging[node.id];
          throw error;
        }
      }
      ids.set(node.id, entity.id);
      actors.push(entity);
      guardStormReload(entity);
      entity.triggerEvent("decayed:reload_hold");
      for (const event of node.events) entity.triggerEvent(event);
    }
    checkpoints.set(key, state);
    await system.waitTicks(2);
    if (world.getDynamicProperty(key) === undefined)
      throw new Error("Storm checkpoint retired during recovery");
    for (let i = 0; i < actors.length; i++) restoreEntity(actors[i], copied(nodes[i], ids));
    await system.waitTicks(1);
    for (let i = 0; i < actors.length; i++) {
      const node = copied(nodes[i], ids);
      actors[i].teleport(node.position, { rotation: node.rotation, checkForBlocks: false });
      verifyNode(actors[i], node);
    }
    for (const [before, after] of ids)
      if (before !== after) world.setDynamicProperty(REDIRECT + before, after);
    for (const other of loadedDimensions())
      for (const entity of other.getEntities()) remapLoadedStormLinks(entity);
    for (const property of world.getDynamicPropertyIds())
      if (
        property.startsWith(REDIRECT) ||
        property.startsWith("decayed:bowels_") ||
        property.startsWith("decayed:legacy_catalyst_")
      ) {
        const before = world.getDynamicProperty(property),
          after = remapStormValue(before, ids);
        if (before !== after) world.setDynamicProperty(property, after);
      }
    remapStormReload(ids);
    for (const entity of actors) entity.triggerEvent("decayed:reload_release");
    await system.waitTicks(1);
    if (world.getDynamicProperty(key) === undefined)
      throw new Error("Storm checkpoint retired during recovery");
    for (let i = 0; i < actors.length; i++) {
      const node = copied(nodes[i], ids);
      actors[i].teleport(node.position, { rotation: node.rotation, checkForBlocks: false });
      verifyNode(actors[i], node);
    }
    for (const [before, after] of ids)
      if (before !== after) {
        const original = world.getEntity(before);
        if (original?.isValid) original.remove();
      }
    const committed: StormCheckpoint = {
      version: 1,
      encounter: mappedEncounter(state.encounter, ids),
      staging: {},
    };
    writeStormCheckpoint(key, committed);
    checkpoints.set(key, committed);
    checkpointRecovery.delete(key);
    for (const entity of actors) {
      completed.add(entity.id);
      pending.delete(entity.id);
      releaseStormReload(entity);
    }
    resumeStormReload(actors);
    transactions++;
    console.info(
      "[StormCheckpointRecovery] " +
        JSON.stringify({ key, owner: saved.owner, ids: Object.fromEntries(ids), count: actors.length }),
    );
    return actors;
  } catch (error) {
    if (world.getDynamicProperty(key) === undefined) {
      for (const entity of actors) releaseStormReload(entity);
      resumeStormReload(actors.filter((entity) => entity.isValid));
    }
    throw error;
  } finally {
    try {
      for (const area of world.tickingAreaManager.getAllTickingAreas())
        if (area.identifier.startsWith(RELOAD_AREA)) world.tickingAreaManager.removeTickingArea(area);
    } finally {
      checkpointActive.delete(key);
    }
  }
};
const tickCheckpoint = (): void => {
  loadCheckpoints();
  if (checkpointActive.size) return;
  const keys = [...checkpointRecovery];
  if (keys.length && system.currentTick >= checkpointReadyAt) {
    const key = keys[checkpointCursor++ % keys.length],
      state = checkpoints.get(key),
      dimension = loadedDimensions().find((dimension) => dimension.id === state?.encounter.dimension);
    if (
      dimension &&
      state &&
      dimension.isChunkLoaded(
        state.encounter.nodes.find((node) => node.id === state.encounter.owner)!.position,
      )
    ) {
      void recoverStormCheckpoint(key, dimension).catch((error) =>
        reportCaughtError("systems/stormReload", "defer saved encounter recovery", error, {
          level: "warn",
          cooldownTicks: 200,
        }),
      );
      return;
    }
  }
  const owners = [...cache.mainStormDragons, ...cache.commandedWithers].filter(
    (entity) => entity.isValid && isOwner(entity) && !isStormRehydrating(entity),
  );
  if (!owners.length) return;
  checkpointStormEncounter(owners[checkpointCursor++ % owners.length], cache.dragons);
};
const releaseEncounterGuards = (owner: Entity, loaded: readonly Entity[]) => {
  const dragons = loaded.filter((entity) => entity.isValid && entity.typeId === "minecraft:ender_dragon"),
    bodyIds = new Set([
      owner.id,
      ...dragons
        .filter((entity) => entity.getDynamicProperty("decayed:revive_owner") === owner.id)
        .map((entity) => entity.id),
    ]);
  releaseStormReload(owner);
  for (const entity of dragons)
    if (
      bodyIds.has(entity.id) ||
      bodyIds.has(String(entity.getDynamicProperty("decayed:storm_owner"))) ||
      bodyIds.has(String(entity.getDynamicProperty("decayed:commanded_owner")))
    )
      releaseStormReload(entity);
};
export const rehydrateStormEncounter = async (
  owner: Entity,
  loaded: readonly Entity[],
): Promise<readonly Entity[]> => {
  let snapshot;
  try {
    snapshot = snapshotStormEncounter(owner, loaded);
  } catch (error) {
    releaseEncounterGuards(owner, loaded);
    throw error;
  }
  const actors = snapshot.nodes.map((node) => world.getEntity(node.id)!);
  const record: ReloadRecord = {
    mode: "in_place",
    owner: owner.id,
    roles: snapshot.nodes.map((node) => node.role),
    oldIds: actors.map((entity) => entity.id),
    oldBodyIds: snapshot.nodes.filter((node) => !node.role.endsWith("head")).map((node) => node.id),
    ids: Object.fromEntries(actors.map((entity) => [entity.id, entity.id])),
    phase: "snapshot",
    status: "captured",
    removed: [],
    remaining: [],
    phases: [],
  };
  records.set(owner.id, record);
  if (records.size > 32)
    for (const [id, entry] of records)
      if (!pending.has(id) && entry !== record) {
        records.delete(id);
        break;
      }
  try {
    phase(record, "restore", "restoring");
    for (let i = 0; i < actors.length; i++) {
      const entity = actors[i];
      guardStormReload(entity);
      entity.triggerEvent("decayed:reload_hold");
      for (const event of snapshot.nodes[i].events) entity.triggerEvent(event);
    }
    await system.waitTicks(2);
    for (let i = 0; i < actors.length; i++) restoreEntity(actors[i], snapshot.nodes[i]);
    await system.waitTicks(1);
    for (let i = 0; i < actors.length; i++) {
      const node = snapshot.nodes[i];
      actors[i].teleport(node.position, { rotation: node.rotation, checkForBlocks: false });
      verifyNode(actors[i], node);
    }
    for (const entity of actors) entity.triggerEvent("decayed:reload_release");
    await system.waitTicks(1);
    for (const entity of actors) {
      completed.add(entity.id);
      releaseStormReload(entity);
    }
    resumeStormReload(actors);
    transactions++;
    phase(record, "complete", "completed");
    return actors;
  } catch (error) {
    phase(record, "rollback", "restoring_original_state", error);
    for (let i = 0; i < actors.length; i++)
      if (actors[i].isValid)
        try {
          restoreEntity(actors[i], snapshot.nodes[i]);
        } catch (restoreError) {
          reportCaughtError("systems/stormReload", "restore original actor before retry", restoreError, {
            level: "error",
          });
        }
    await system.waitTicks(1);
    for (const entity of actors) {
      if (entity.isValid) entity.triggerEvent("decayed:reload_release");
      releaseStormReload(entity);
    }
    resumeStormReload(actors.filter((entity) => entity.isValid));
    throw error;
  }
};
export const recreateStormEncounter = async (
  owner: Entity,
  loaded: readonly Entity[],
): Promise<ReadonlyMap<string, string>> => {
  const record: ReloadRecord = records.get(owner.id) ?? {
    owner: owner.id,
    roles: [],
    oldIds: [],
    oldBodyIds: [],
    ids: {},
    phase: "snapshot",
    status: "pending",
    removed: [],
    remaining: [],
    phases: [],
  };
  records.set(owner.id, record);
  if (records.size > 32)
    for (const [id, entry] of records)
      if (!pending.has(id) && entry !== record) {
        records.delete(id);
        break;
      }
  const snapshot = (() => {
      try {
        const value = snapshotStormEncounter(owner, loaded);
        record.roles = value.nodes.map((node) => node.role);
        record.oldIds = value.nodes.map((node) => node.id);
        record.oldBodyIds = value.nodes.filter((node) => !node.role.endsWith("head")).map((node) => node.id);
        phase(record, "snapshot", "captured");
        return value;
      } catch (error) {
        releaseEncounterGuards(owner, loaded);
        if (record.error !== String(error)) phase(record, "snapshot", "deferred", error);
        throw error;
      }
    })(),
    originals = snapshot.nodes.map((node) => world.getEntity(node.id)!);
  const replacements: Entity[] = [],
    ids = new Map<string, string>(),
    external: { entity: Entity; key: string; before: ReturnType<Entity["getDynamicProperty"]> }[] = [],
    worldChanges: { key: string; before: ReturnType<typeof world.getDynamicProperty> }[] = [];
  let committed = false;
  const finish = (): void => {
    phase(record, "original_removal", "removing");
    for (const original of originals)
      if (original.isValid) {
        try {
          original.remove();
        } catch (error) {
          record.remaining = originals.filter((entity) => entity.isValid).map((entity) => entity.id);
          phase(record, "original_removal", "recovery", error);
          throw error;
        }
      }
    record.remaining = originals.filter((entity) => entity.isValid).map((entity) => entity.id);
    record.removed = originals.filter((entity) => !entity.isValid).map((entity) => entity.id);
    if (record.remaining.length)
      throw new Error("Original Storm actors still valid: " + record.remaining.join(","));
    remapStormReload(ids);
    for (const entity of replacements) {
      completed.add(entity.id);
      releaseStormReload(entity);
    }
    resumeStormReload(replacements);
    transactions++;
    recovering.delete(snapshot.owner);
    phase(record, "complete", "completed");
    console.info(
      "[StormReload] " +
        JSON.stringify({
          owner: snapshot.owner,
          replacement: ids.get(snapshot.owner),
          roles: snapshot.nodes.map((node) => node.role),
          ids: Object.fromEntries(ids),
        }),
    );
  };
  try {
    for (const original of originals) {
      guardStormReload(original);
      original.triggerEvent("decayed:reload_hold");
    }
    phase(record, "spawn", "staging");
    for (const node of snapshot.nodes) {
      const entity = stageStormReload(() =>
        owner.dimension.spawnEntity(node.typeId, node.position, { spawnEvent: "decayed:reload_staging" }),
      );
      replacements.push(entity);
      ids.set(node.id, entity.id);
      guardStormReload(entity);
      record.ids[node.id] = entity.id;
      for (const event of node.events) entity.triggerEvent(event);
    }
    // BP groups and setProperty are deferred until the server entity tick.
    await system.waitTicks(2);
    for (let i = 0; i < replacements.length; i++)
      restoreEntity(replacements[i], copied(snapshot.nodes[i], ids));
    await system.waitTicks(1);
    phase(record, "verification", "checking");
    for (let i = 0; i < replacements.length; i++) {
      const node = copied(snapshot.nodes[i], ids);
      replacements[i].teleport(node.position, { rotation: node.rotation, checkForBlocks: false });
      verifyNode(replacements[i], node);
    }
    const outsiders = [
      ...new Map(
        [
          ...loaded,
          ...loadedDimensions()
            .filter((dimension) => dimension.id !== owner.dimension.id)
            .flatMap((dimension) => dimension.getEntities()),
        ].map((entity) => [entity.id, entity]),
      ).values(),
    ];
    for (const entity of outsiders)
      if (
        entity.isValid &&
        !ids.has(entity.id) &&
        !replacements.some((replacement) => replacement.id === entity.id)
      )
        for (const key of entity.getDynamicPropertyIds()) {
          const before = entity.getDynamicProperty(key),
            after = remapProperty(key, before, ids);
          if (before !== after) {
            external.push({ entity, key, before });
            entity.setDynamicProperty(key, after);
          }
        }
    for (const key of world.getDynamicPropertyIds())
      if (
        key.startsWith("decayed:bowels_") ||
        key.startsWith("decayed:legacy_catalyst_") ||
        key.startsWith(REDIRECT)
      ) {
        const before = world.getDynamicProperty(key),
          after = remapStormValue(before, ids);
        if (before !== after) {
          worldChanges.push({ key, before });
          world.setDynamicProperty(key, after);
        }
      }
    for (const entity of replacements) entity.triggerEvent("decayed:reload_release");
    await system.waitTicks(1);
    for (let i = 0; i < replacements.length; i++) {
      const node = copied(snapshot.nodes[i], ids);
      replacements[i].teleport(node.position, { rotation: node.rotation, checkForBlocks: false });
      verifyNode(replacements[i], node);
    }
    forgetStormReload(new Set(ids.keys()));
    for (const [before, after] of ids) {
      const key = REDIRECT + before;
      worldChanges.push({ key, before: world.getDynamicProperty(key) });
      world.setDynamicProperty(key, after);
    }
    // Deletion is the commit point. Never kill: death events award loot and retire ownership.
    committed = true;
    recovering.set(snapshot.owner, finish);
    finish();
    return ids;
  } catch (error) {
    if (!committed) {
      phase(record, "rollback", "rolling_back", error);
      for (const change of external)
        if (change.entity.isValid) change.entity.setDynamicProperty(change.key, change.before);
      for (const change of worldChanges) world.setDynamicProperty(change.key, change.before);
      for (const entity of replacements) {
        if (entity.isValid) entity.remove();
        releaseStormReload(entity);
      }
      for (let i = 0; i < originals.length; i++)
        if (originals[i].isValid) restoreEntity(originals[i], snapshot.nodes[i]);
      await system.waitTicks(1);
      for (const original of originals) {
        if (original.isValid) original.triggerEvent("decayed:reload_release");
        releaseStormReload(original);
      }
      resumeStormReload(originals.filter((entity) => entity.isValid));
      phase(record, "rollback", "rolled_back", error);
    } else
      reportCaughtError(
        "systems/stormReload",
        "commit interrupted; replacement graph remains guarded for recovery",
        error,
        { level: "error" },
      );
    throw error;
  } finally {
    for (const original of originals) if (!original.isValid) releaseStormReload(original);
  }
};
const verifyNode = (entity: Entity, node: StormNode): void => {
  const component = (id: "minecraft:skin_id" | "minecraft:variant" | "minecraft:mark_variant") =>
    entity.getComponent(id)?.value ?? 0;
  if (
    !entity.isValid ||
    stormReloadRole(entity) !== node.role ||
    component("minecraft:skin_id") !== node.skin ||
    component("minecraft:variant") !== node.variant ||
    component("minecraft:mark_variant") !== node.mark
  )
    throw new Error("Replacement form did not apply");
  if (entity.getComponent("minecraft:health")?.currentValue !== node.health)
    throw new Error("Replacement health mismatch");
  if (Math.abs((entity.getComponent("minecraft:scale")?.value ?? 1) - node.scale) > 0.0001)
    throw new Error("Replacement native scale mismatch");
  for (const [key, value] of Object.entries(node.properties))
    if (entity.getProperty(key) !== value) throw new Error(`Replacement property mismatch: ${key}`);
  if (
    entity.nameTag !== node.nameTag ||
    JSON.stringify(
      entity
        .getTags()
        .filter((tag) => tag !== "decayed:reload_rehydrating")
        .sort(),
    ) !== JSON.stringify([...node.tags].sort())
  )
    throw new Error("Replacement name or tags mismatch");
  const position = entity.location,
    rotation = entity.getRotation();
  for (const axis of ["x", "y", "z"] as const)
    if (Math.abs(position[axis] - node.position[axis]) > 0.0001)
      throw new Error("Replacement position mismatch");
  for (const axis of ["x", "y"] as const)
    if (Math.abs(rotation[axis] - node.rotation[axis]) > 0.0001)
      throw new Error("Replacement rotation mismatch");
  for (const [key, value] of Object.entries(node.dynamic))
    if (JSON.stringify(entity.getDynamicProperty(key)) !== JSON.stringify(value))
      throw new Error(`Replacement dynamic property mismatch: ${key}`);
  for (const [key, value] of Object.entries(node.scores))
    if (world.scoreboard.getObjective(key)?.getScore(entity) !== value)
      throw new Error(`Replacement score mismatch: ${key}`);
};
const enqueue = (entity: Entity): void => {
  if (
    !entity.isValid ||
    completed.has(entity.id) ||
    (isStormRehydrating(entity) && !entity.hasTag("decayed:reload_rehydrating"))
  )
    return;
  const role = stormReloadRole(entity);
  if (!role) return;
  if (isOwner(entity) && pending.has(entity.id)) return;
  if (
    (entity.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
    Number(entity.getProperty("decayed:death") ?? 0) > 0
  )
    return;
  guardStormReload(entity);
  if (isOwner(entity)) pending.set(entity.id, entity);
};
const drain = async (dimension: Dimension): Promise<void> => {
  for (const [id, owner] of [...pending]) {
    if (!owner.isValid) {
      pending.delete(id);
      continue;
    }
    if (owner.dimension.id !== dimension.id) continue;
    try {
      const loaded = dimension.getEntities({ type: "minecraft:ender_dragon" });
      await rehydrateStormEncounter(owner, loaded);
      pending.delete(id);
    } catch (error) {
      if (recovering.has(id)) pending.delete(id);
      reportCaughtError("systems/stormReload", "defer encounter or retry guarded commit", error, {
        level: "warn",
        cooldownTicks: 200,
      });
    }
  }
};
const run = (dimension: Dimension): Promise<void> => {
  const running = active.get(dimension.id);
  if (running) return running;
  const result = drain(dimension).finally(() => active.delete(dimension.id));
  active.set(dimension.id, result);
  return result;
};
export const repairLoadedStormEncounters = (dimension: Dimension): Promise<void> => {
  if (!started) console.info("[StormReloadRuntime] " + STORM_RELOAD_RUNTIME_VERSION);
  started = true;
  if (!dimensions.has(dimension.id)) {
    dimensions.add(dimension.id);
    for (const entity of dimension.getEntities({ type: "minecraft:ender_dragon" })) enqueue(entity);
  }
  return run(dimension);
};
export const remapLoadedStormLinks = (entity: Entity): void => {
  if (!entity.isValid) return;
  const ids = new Map<string, string>();
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      let current = value;
      const seen = new Set<string>();
      for (let depth = 0; depth < 64; depth++) {
        if (seen.has(current)) throw new Error("Cyclic Storm reload redirect");
        seen.add(current);
        const next = world.getDynamicProperty(REDIRECT + current);
        if (typeof next !== "string") break;
        current = next;
        if (depth === 63) throw new Error("Storm reload redirect depth exceeded");
      }
      if (current !== value) ids.set(value, current);
      if (/^[\[{]/.test(value))
        try {
          visit(JSON.parse(value));
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
    } else if (Array.isArray(value)) for (const item of value) visit(item);
    else if (value && typeof value === "object") for (const item of Object.values(value)) visit(item);
  };
  for (const key of entity.getDynamicPropertyIds())
    if (key !== STORM_CORRUPTION_ID) visit(entity.getDynamicProperty(key));
  if (ids.size)
    for (const key of entity.getDynamicPropertyIds()) {
      const before = entity.getDynamicProperty(key),
        after = remapProperty(key, before, ids);
      if (before !== after) entity.setDynamicProperty(key, after);
    }
};
world.afterEvents.entityLoad.subscribe(({ entity }) => {
  const redirect = world.getDynamicProperty(REDIRECT + entity.id),
    replacement = typeof redirect === "string" ? world.getEntity(redirect) : undefined;
  if (
    entity.typeId === "minecraft:ender_dragon" &&
    replacement?.isValid &&
    replacement.typeId === entity.typeId &&
    redirect !== entity.id
  ) {
    entity.remove();
    return;
  }
  remapLoadedStormLinks(entity);
  enqueue(entity);
});
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity.typeId === "minecraft:ender_dragon" && !isStormRehydrating(entity)) completed.add(entity.id);
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
  for (const [key, state] of checkpoints)
    if (
      state.encounter.nodes.some(
        (node) => node.id === deadEntity.id || state.staging[node.id] === deadEntity.id,
      )
    ) {
      world.setDynamicProperty(key);
      checkpoints.delete(key);
      checkpointRecovery.delete(key);
    }
});
scheduleNextTick("systems/stormReload/interrupted", "critical", () => {
  started = true;
  loadCheckpoints();
  for (const dimension of loadedDimensions()) {
    const loaded = dimension.getEntities({ type: "minecraft:ender_dragon" });
    for (const entity of loaded) enqueue(entity);
    if (pending.size) void run(dimension);
  }
});
scheduleInterval(
  "systems/stormReload/deferred",
  "critical",
  () => {
    try {
      tickCheckpoint();
    } catch (error) {
      reportCaughtError("systems/stormReload", "checkpoint encounter", error, {
        level: "error",
        cooldownTicks: 200,
      });
    }
    for (const finish of recovering.values()) {
      try {
        finish();
      } catch (error) {
        reportCaughtError("systems/stormReload", "retry guarded removal commit", error, {
          level: "error",
          cooldownTicks: 200,
        });
      }
      break;
    }
    if (!started || !pending.size) return;
    const owner = [...pending.values()].find((entity) => entity.isValid && !active.has(entity.dimension.id));
    if (owner) void run(owner.dimension);
  },
  20,
  250,
);
export const stormReloadDiagnostics = (dimension?: Dimension) => {
  const slots = new Map<string, string>(),
    duplicates: string[] = [];
  if (dimension)
    for (const entity of dimension.getEntities({ type: "minecraft:ender_dragon" })) {
      const role = stormReloadRole(entity);
      if (!role?.endsWith("head")) continue;
      const prefix = role === "commanded_head" ? "commanded" : "storm",
        key =
          String(entity.getDynamicProperty(`decayed:${prefix}_owner`)) +
          ":" +
          String(entity.getDynamicProperty(`decayed:${prefix}_slot`));
      if (slots.has(key)) duplicates.push(slots.get(key)! + "/" + entity.id);
      else slots.set(key, entity.id);
    }
  for (const record of records.values())
    for (const id of record.removed)
      if (world.getEntity(id)?.isValid) duplicates.push("old actor still loaded: " + id);
  return {
    version: STORM_RELOAD_RUNTIME_VERSION,
    pending: [...pending.keys()],
    active: [...active.keys()],
    recovering: recovering.size,
    checkpoints: checkpoints.size,
    checkpointRecovery: [...checkpointRecovery],
    checkpointActive: [...checkpointActive],
    transactions,
    deferred: [...records.values()]
      .filter((record) => record.status === "deferred")
      .map((record) => ({ owner: record.owner, error: record.error })),
    duplicates,
    records: [...records.values()],
  };
};
system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity, message }) => {
  if (
    id !== "test:storm_reload_state" ||
    !sourceEntity?.isValid ||
    sourceEntity.typeId !== "minecraft:player"
  )
    return;
  const loaded = sourceEntity.dimension.getEntities();
  console.info(
    "[StormReloadState] " +
      JSON.stringify({ label: message, time: world.getAbsoluteTime(), runtime: stormReloadDiagnostics() }),
  );
  for (const entity of loaded)
    if (isOwner(entity))
      try {
        console.info(
          "[StormReloadState] " +
            JSON.stringify({ label: message, encounter: snapshotStormEncounter(entity, loaded) }),
        );
      } catch (error) {
        console.warn(
          "[StormReloadState] " + JSON.stringify({ label: message, owner: entity.id, error: String(error) }),
        );
      }
});
