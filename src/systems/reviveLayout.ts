import { onStormReloadCleanup,onStormReloadResume } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { isStormHostDragon,isStormBodyDragon,isCatalystState } from "../core/stormIdentity.js";
import { system,world } from "@minecraft/server";
import type { Entity,Vector2,Vector3 } from "@minecraft/server";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { ensureStormBodyHeads,STORM_HEAD_PROGRESS_AT,STORM_HEAD_OWNER,STORM_HEAD_SLOT,COMMANDED_SLOTS,stormHeadProgressionRemaining } from "../storm_head/commandedHeads.js";
import { setDeclaredProperty } from "../core/entityProperties.js";
import { gameplayTick } from "../core/GameplayClock.js";
import { setStormHeadProgressionDeadline } from "../storm_head/progression.js";
export const REVIVE_LAYOUT = "decayed:revive_layout",
  REVIVE_OWNER = "decayed:revive_owner";
type Slot = "left" | "right";
type Segment = { id: string; position: Vector3; rotation: Vector2 };
const REVIVE_PENDING = "decayed:revive_pending";
type Layout = {
  dimension: string;
  center: Segment;
  left?: Segment;
  right?: Segment;
  complete?: boolean;
  progressAt?: number;
  progressClock?: string;
};
const snapshot = (entity: Entity): Segment => ({
  id: entity.id,
  position: { ...entity.location },
  rotation: { ...entity.getRotation() },
});
const finishEncounterBirth = (body: Entity, phase: string): void => {
  body.triggerEvent("decayed:storm_birth_finalize");
  setDeclaredProperty(body, "decayed:storm_phases", phase);
  setDeclaredProperty(body, "decayed:storm_birth_complete", true);
};
const read = (owner: Entity): Layout | undefined => {
  const value = (countRuntimeOperation("dynamicReads"), owner.getDynamicProperty(REVIVE_LAYOUT));
  if (typeof value !== "string") return;
  try {
    return JSON.parse(value) as Layout;
  } catch {
    return;
  }
};
export const captureReviveLayout = (owner: Entity): Layout => {
  if (!isStormHostDragon(owner) || isCatalystState(owner))
    throw new Error("Expected a later main storm body.");
  const previous = read(owner);
  if (previous && (!previous.complete || owner.getComponent("minecraft:skin_id")?.value === 2)) {
    if (previous.complete) {
      previous.complete = false;
      delete previous.progressAt;
    }
    previous.center = snapshot(owner);
    for (const slot of ["left", "right"] as Slot[]) {
      const saved = previous[slot],
        entity = saved && world.getEntity(saved.id);
      if (entity?.isValid) {
        if (entity.getDynamicProperty(REVIVE_OWNER) !== owner.id)
          throw new Error("Saved Severed body belongs to another encounter.");
        previous[slot] = snapshot(entity);
      }
    }
    (countRuntimeOperation("dynamicWrites"),
      owner.setDynamicProperty(REVIVE_LAYOUT, JSON.stringify(previous)));
    return previous;
  }
  const layout: Layout = { dimension: owner.dimension.id, center: snapshot(owner) };
  const candidates = (countRuntimeOperation("entityQueries"),
  owner.dimension.getEntities({
    type: "minecraft:ender_dragon",
    location: owner.location,
    maxDistance: 256,
  })).filter(
    (e) =>
      isStormBodyDragon(e) &&
      (e.getComponent("minecraft:skin_id")?.value === 2 || e.getDynamicProperty(REVIVE_OWNER) === owner.id),
  );
  const centers = candidates.filter((e) => e.getComponent("minecraft:variant")?.value === 13);
  const belongs = (e: Entity) =>
    (countRuntimeOperation("dynamicReads"), e.getDynamicProperty(REVIVE_OWNER)) === owner.id ||
    (!(countRuntimeOperation("dynamicReads"), e.getDynamicProperty(REVIVE_OWNER)) &&
      centers.sort(
        (a, b) =>
          Math.hypot(a.location.x - e.location.x, a.location.y - e.location.y, a.location.z - e.location.z) -
            Math.hypot(
              b.location.x - e.location.x,
              b.location.y - e.location.y,
              b.location.z - e.location.z,
            ) || a.id.localeCompare(b.id),
      )[0]?.id === owner.id);
  const distance = (e: Entity) =>
    Math.hypot(
      e.location.x - owner.location.x,
      e.location.y - owner.location.y,
      e.location.z - owner.location.z,
    );
  for (const [slot, variant] of [
    ["left", 14],
    ["right", 15],
  ] as const) {
    const head = candidates
      .filter((e) => e.getComponent("minecraft:variant")?.value === variant && belongs(e))
      .sort((a, b) => distance(a) - distance(b))[0];
    if (head) {
      (countRuntimeOperation("dynamicWrites"), head.setDynamicProperty(REVIVE_OWNER, owner.id));
      layout[slot] = snapshot(head);
    }
  }
  (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(REVIVE_LAYOUT, JSON.stringify(layout)));
  return layout;
};
export const transferReviveLayout = (owner: Entity, replacement: Entity): void => {
  const layout = read(owner);
  if (!layout) return;
  layout.center = snapshot(replacement);
  for (const slot of ["left", "right"] as Slot[]) {
    const saved: Segment | undefined = layout[slot],
      entity: Entity | undefined = saved && world.getEntity(saved.id);
    if (entity?.isValid)
      (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty(REVIVE_OWNER, replacement.id));
  }
  (countRuntimeOperation("dynamicWrites"),
    replacement.setDynamicProperty(REVIVE_LAYOUT, JSON.stringify(layout)));
  if (pending.delete(owner.id)) pending.set(replacement.id, replacement);
};
export const beginReviveLayout = (owner: Entity): void => {
  if (
    !isStormHostDragon(owner) ||
    owner.getComponent("minecraft:skin_id")?.value !== 2 ||
    isCatalystState(owner)
  )
    return;
  const layout = captureReviveLayout(owner);
  owner.triggerEvent("decayed:play_dead_revive");
  for (const slot of ["left", "right"] as Slot[]) {
    const saved = layout[slot],
      entity = saved && world.getEntity(saved.id);
    if (entity?.isValid) entity.triggerEvent("decayed:play_dead_revive");
  }
};
export const completeReviveLayout = (owner: Entity): boolean => {
  if (
    !isStormHostDragon(owner) ||
    isCatalystState(owner) ||
    ![2, 3].includes(owner.getComponent("minecraft:skin_id")?.value ?? 0)
  )
    return false;
  (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(REVIVE_PENDING, true));
  const layout = read(owner) ?? captureReviveLayout(owner);
  if (layout.complete && owner.getProperty("decayed:storm_birth_complete") !== false) {
    (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(REVIVE_PENDING, false));
    return true;
  }
  layout.complete = false;
  if (layout.dimension !== owner.dimension.id)
    throw new Error("Revive dimension changed; refusing to stack segments at the body.");
  const yaw = (owner.getRotation().y * Math.PI) / 180;
  for (const [slot, x, z] of [
    ["left", 40, 0],
    ["right", -30, 40],
  ] as const)
    if (!layout[slot])
      layout[slot] = {
        id: "",
        position: {
          x: owner.location.x + x * Math.cos(yaw) - z * Math.sin(yaw),
          y: owner.location.y + 40,
          z: owner.location.z + x * Math.sin(yaw) + z * Math.cos(yaw),
        },
        rotation: owner.getRotation(),
      };
  (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(REVIVE_LAYOUT, JSON.stringify(layout)));
  for (const slot of ["left", "right"] as Slot[]) {
    const saved = layout[slot];
    if (!saved) continue;
    const entity = saved.id ? world.getEntity(saved.id) : undefined;
    if (entity?.isValid) {
      if (entity.getDynamicProperty(REVIVE_OWNER) !== owner.id)
        throw new Error("Severed segment belongs to another encounter.");
      layout[slot] = snapshot(entity);
      continue;
    }
    if (saved.id && world.getDynamicProperty("decayed:removed_storm_" + saved.id) !== true) return false;
    if (!owner.dimension.isChunkLoaded(saved.position)) return false;
  }
  (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(REVIVE_LAYOUT, JSON.stringify(layout)));
  layout.progressAt = gameplayTick() + 800;
  layout.progressClock = "gameplay_v1";
  for (const slot of ["left", "right"] as Slot[]) {
    const saved = layout[slot];
    if (!saved) continue;
    let entity = saved.id ? world.getEntity(saved.id) : undefined;
    if (!entity?.isValid) {
      entity = owner.dimension.spawnEntity("minecraft:ender_dragon", saved.position, {
        spawnEvent: "decayed:phase.severed_" + slot + "_no_commands",
      });
      entity.setRotation(saved.rotation);
      (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty(REVIVE_OWNER, owner.id));
      layout[slot] = snapshot(entity);
      (countRuntimeOperation("dynamicWrites"),
        owner.setDynamicProperty(REVIVE_LAYOUT, JSON.stringify(layout)));
    } else entity.triggerEvent("decayed:phase.severed_" + slot + "_no_commands");
    entity.addTag(slot === "left" ? "s_l" : "s_r");
    entity.nameTag = slot === "left" ? "s_l" : "s_r";
    setStormHeadProgressionDeadline(entity, layout.progressAt);
    finishEncounterBirth(entity, "severed_" + slot);
    ensureStormBodyHeads(entity);
  }
  if (owner.getComponent("minecraft:skin_id")?.value !== 3)
    owner.triggerEvent("decayed:devour_phase1_no_commands");
  owner.addTag("splitted");
  owner.addTag("big");
  setStormHeadProgressionDeadline(owner, layout.progressAt);
  finishEncounterBirth(owner, "phase_devour");
  ensureStormBodyHeads(owner);
  layout.complete = true;
  (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(REVIVE_LAYOUT, JSON.stringify(layout)));
  (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(REVIVE_PENDING, false));
  return true;
};
const pending = new Map<string, Entity>();
export const initializeDevourEncounter = (owner: Entity): boolean => {
  if (!isStormHostDragon(owner) || owner.getComponent("minecraft:skin_id")?.value !== 3) return false;
  pending.set(owner.id, owner);
  const complete = completeReviveLayout(owner);
  if (complete) pending.delete(owner.id);
  return complete;
};
export const reviveLayoutDiagnostics = (owner: Entity) => {
  const layout = read(owner),
    bodies = [
      owner,
      ...(["left", "right"] as const).flatMap((slot) => {
        const saved = layout?.[slot],
          body = saved?.id ? world.getEntity(saved.id) : undefined;
        return body?.isValid ? [body] : [];
      }),
    ];
  return {
    main: owner.id,
    layout,
    pending: pending.has(owner.id),
    bodies: bodies.map((body) => ({
      owner: body.id,
      progressionTicks: stormHeadProgressionRemaining(body),
      heads: COMMANDED_SLOTS.flatMap((slot) => {
        const id = body.getDynamicProperty("decayed:storm_head_" + slot),
          head = typeof id === "string" ? world.getEntity(id) : undefined;
        return head?.isValid
          ? [
              {
                id,
                slot: head.getDynamicProperty(STORM_HEAD_SLOT),
                owner: head.getDynamicProperty(STORM_HEAD_OWNER),
                validOwner: head.getDynamicProperty(STORM_HEAD_OWNER) === body.id,
              },
            ]
          : [];
      }),
    })),
  };
};
scheduleInterval(
  "systems/reviveLayout/retry",
  "gameplay",
  () => {
    let budget = Math.min(2, pending.size);
    for (const [id, owner] of pending) {
      if (!budget--) break;
      pending.delete(id);
      if (!owner.isValid) continue;
      try {
        if (!completeReviveLayout(owner)) pending.set(id, owner);
      } catch (error) {
        pending.set(id, owner);
        reportCaughtError("systems/reviveLayout", "retry saved segment layout", error);
      }
    }
  },
  20,
);
system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "systems/reviveLayout/event:ScriptEventCommandMessageAfterEventSignal",
    ({ id, sourceEntity }) => {
      if (!sourceEntity?.isValid || !isStormHostDragon(sourceEntity) || isCatalystState(sourceEntity)) return;
      try {
        if (id === "decayed:play_dead_segments") ensurePlayDeadSegments(sourceEntity);
        if (id === "decayed:devour_encounter") initializeDevourEncounter(sourceEntity);
        if (id === "decayed:revive_capture") beginReviveLayout(sourceEntity);
        if (id === "decayed:revive_complete" && !completeReviveLayout(sourceEntity))
          pending.set(sourceEntity.id, sourceEntity);
      } catch (error) {
        if (id === "decayed:revive_complete") pending.set(sourceEntity.id, sourceEntity);
        reportCaughtError("systems/reviveLayout", "preserve Play Dead segment layout", error);
      }
    },
  ),
);

world.afterEvents.entityLoad.subscribe(
  profileCallback("systems/reviveLayout/event:EntityLoadAfterEventSignal", ({ entity }) => {
    if (
      isStormHostDragon(entity) &&
      (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(REVIVE_PENDING)) === true
    )
      pending.set(entity.id, entity);
  }),
);
const ensurePlayDeadSegments = (owner: Entity): void => {
  if (!isStormHostDragon(owner) || owner.getComponent("minecraft:skin_id")?.value !== 2) return;
  const layout = captureReviveLayout(owner),
    yaw = (owner.getRotation().y * Math.PI) / 180;
  const local = (x: number, y: number, z: number): Vector3 => ({
    x: owner.location.x + x * Math.cos(yaw) - z * Math.sin(yaw),
    y: owner.location.y + y,
    z: owner.location.z + x * Math.sin(yaw) + z * Math.cos(yaw),
  });
  for (const [slot, x, z, facing] of [
    ["left", 40, 0, 20],
    ["right", -30, 40, 60],
  ] as const) {
    if (layout[slot]) {
      const existing = world.getEntity(layout[slot]!.id);
      if (existing?.isValid) existing.triggerEvent("decayed:play_dead_severed_" + slot);
      continue;
    }
    const position = local(x, 40, z),
      target = local(0, 0, facing);
    const entity = owner.dimension.spawnEntity("minecraft:ender_dragon", position, {
      spawnEvent: "decayed:play_dead_severed_" + slot,
    });
    (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty(REVIVE_OWNER, owner.id));
    entity.setRotation({
      x:
        (-Math.atan2(target.y - position.y, Math.hypot(target.x - position.x, target.z - position.z)) * 180) /
        Math.PI,
      y: (-Math.atan2(target.x - position.x, target.z - position.z) * 180) / Math.PI,
    });
    layout[slot] = snapshot(entity);
    (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(REVIVE_LAYOUT, JSON.stringify(layout)));
  }
};
onStormReloadCleanup((ids) => {
  for (const id of ids) pending.delete(id);
});
onStormReloadResume((entities) => {
  for (const entity of entities)
    if (isStormHostDragon(entity) && entity.getDynamicProperty(REVIVE_PENDING) === true)
      pending.set(entity.id, entity);
});
