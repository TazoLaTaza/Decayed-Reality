import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { BEAM_VISUAL_CFG } from "./config.js";
import { releaseBeamLocksForSource } from "./beamController.js";
import { isCatalystState,isActiveStormBody,isStormHostDragon } from "../core/stormIdentity.js";
import { setDeclaredProperty } from "../core/entityProperties.js";
import { system,world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearHeadRuntime,headBindings,headStates } from "./state.js";
import { isStormRehydrating,onStormReloadCleanup,onStormReloadResume } from "../core/stormReloadGuard.js";
import { STORM_HEAD_PROGRESS_AT,beginStormHeadProgression,stormHeadProgressionRemaining } from "./progression.js";
import { STORM_BIRTH_COMPLETE_SECONDS,STORM_HEAD_BIRTH_DURATIONS,STORM_HEAD_BIRTH_SECONDS } from "./birthTiming.js";
import {forgetStormBirthEffects,resetStormBirthEffects,tickStormBirthEffects} from "./birthEffects.js";
export {
  STORM_HEAD_PROGRESS_AT,
  beginStormHeadProgression,
  stormHeadProgressionRemaining,
} from "./progression.js";
export type CommandedSlot = "center" | "left" | "right";
export const COMMANDED_SLOTS: readonly CommandedSlot[] = ["center", "left", "right"];
export const COMMANDED_HEAD_OWNER = "decayed:commanded_owner",
  COMMANDED_HEAD_SLOT = "decayed:commanded_slot";
const owners = new Map<string, Entity>(),
  heads = new Map<string, Entity>(),
  missing = new Set<string>(),
  restoreAfter = new Map<string, number>(),
  restoreMisses = new Map<string, number>();
const RESTORE_RETRY_LIMIT = 3;
const birthStarted = new Map<string, number>();
export { STORM_HEAD_BIRTH_SECONDS } from "./birthTiming.js";
export { STORM_HEAD_BIRTH_DURATIONS } from "./birthTiming.js";
export const stormHeadBirthTime = (body: Entity): number | undefined => {
  if (body.getComponent("minecraft:skin_id")?.value !== 1) return;
  if (body.getProperty("decayed:storm_birth_complete") !== false) {
    if (!body.getComponent("minecraft:is_chested")) return;
    setDeclaredProperty(body, "decayed:storm_birth_complete", false);
  }
  let start = birthStarted.get(body.id);
  if (start === undefined) {
    const saved = body.getDynamicProperty("decayed:head_birth_elapsed");
    if (typeof saved !== "number") resetStormBirthEffects(body);
    start =
      system.currentTick -
      (typeof saved === "number" ? Math.max(0, Math.min(STORM_BIRTH_COMPLETE_SECONDS, saved)) * 20 : 0);
    birthStarted.set(body.id, start);
  }
  return Math.max(0, (system.currentTick - start) / 20);
};
export const syncStormHeadBirth = (head: Entity, body: Entity, index: number): boolean => {
  const time = stormHeadBirthTime(body);
  if (time === undefined || time >= STORM_HEAD_BIRTH_SECONDS[index] + STORM_HEAD_BIRTH_DURATIONS[index]) {
    if (head.getProperty("decayed:storm_birth_complete") === false) {
      setDeclaredProperty(head, "decayed:storm_birth_complete", true);
      setDeclaredProperty(head, "decayed:has_beam", true);
      headStates.delete(head.id);
    }
    return false;
  }
  releaseBeamLocksForSource(head);
  setDeclaredProperty(head, "decayed:has_beam", false);
  setDeclaredProperty(head, "decayed:storm_birth_complete", false);
  for (let i = 0; i < COMMANDED_SLOTS.length; i++)
    setDeclaredProperty(head, "decayed:separate_" + COMMANDED_SLOTS[i], i === index);
  setDeclaredProperty(head, "decayed:storm_birth_time", Math.min(STORM_BIRTH_COMPLETE_SECONDS, time));
  return true;
};
export const STORM_BIRTH_RECOVERY_TICKS = Math.ceil(STORM_BIRTH_COMPLETE_SECONDS * 20) + 32;
export const STORM_REVIVAL_RECOVERY_TICKS = 1440;
export const completeStormBirth = (body: Entity): boolean => {
  if (
    !body.isValid ||
    isStormRehydrating(body) ||
    !isActiveStormBody(body) ||
    body.getComponent("minecraft:skin_id")?.value !== 1 ||
    body.getProperty("decayed:storm_birth_complete") !== false
  )
    return false;
  setDeclaredProperty(body, "decayed:storm_birth_complete", true);
  body.triggerEvent("decayed:storm_birth_complete");
  birthStarted.delete(body.id);
  body.setDynamicProperty("decayed:head_birth_elapsed");
  ensureStormBodyHeads(body);
  return true;
};
export const isRetiredStormHead = (head: Entity): boolean => retired(head.id);
const retired = (id: string): boolean =>
  missing.has(id) ||
  (countRuntimeOperation("dynamicReads"), world.getDynamicProperty("decayed:removed_storm_" + id)) === true;
const hasTrackedOwner = (id: string): boolean => {
  if (owners.has(id) || bodyOwners.has(id)) return true;
  for (const ownerId of headBindings.values()) if (ownerId === id) return true;
  return false;
};
let started = false,
  ownerCursor = 0,
  bodyCursor = 0;
const key = (slot: CommandedSlot): string => "decayed:commanded_head_" + slot;
export const commandedStage = (owner: Entity): number => {
  const mark = owner.getComponent("minecraft:mark_variant")?.value ?? 0;
  return mark >= 101 && mark <= 104 ? 10 : mark;
};
export const commandedSlotsForStage = (stage: number): readonly CommandedSlot[] =>
  stage >= 39 || stage < 16
    ? []
    : stage >= 30
      ? COMMANDED_SLOTS
      : stage >= 28
        ? ["center", "right"]
        : ["center"];
export const isCommandedHead = (head: Entity): boolean =>
  typeof (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(COMMANDED_HEAD_OWNER)) ===
    "string" ||
  (head.typeId === "minecraft:ender_dragon" &&
    head.getComponent("minecraft:skin_id")?.value === 10 &&
    (head.getProperty("decayed:commanded_head") === true ||
      head.getComponent("minecraft:scale")?.value === 0.4));
export const commandedHeadSlot = (head: Entity): CommandedSlot | undefined => {
  const slot = (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(COMMANDED_HEAD_SLOT));
  return COMMANDED_SLOTS.includes(slot as CommandedSlot) ? (slot as CommandedSlot) : undefined;
};
export const commandedHeadOwner = (head: Entity): Entity | undefined => {
  const id = (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(COMMANDED_HEAD_OWNER));
  if (typeof id !== "string") return;
  const owner = owners.get(id) ?? world.getEntity(id);
  return owner?.isValid && isCatalystState(owner) ? owner : undefined;
};
export const managedCommandedHeads = (): Entity[] => [...heads.values()].filter((e) => e.isValid);
export const commandedHeadOwners = (): Entity[] => [...owners.values()].filter(isCatalystState);
const forget = (head: Entity): void => {
  heads.delete(head.id);
  releaseBeamLocksForSource(head);
  clearHeadRuntime(head.id);
  if (head.isValid) head.remove();
};
export const removeCommandedHeads = (owner: Entity): void => {
  for (const head of heads.values())
    if (
      head.isValid &&
      (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(COMMANDED_HEAD_OWNER)) === owner.id
    )
      forget(head);
  owners.delete(owner.id);
  for (const slot of COMMANDED_SLOTS) {
    const saved = (countRuntimeOperation("dynamicReads"), owner.getDynamicProperty(key(slot))),
      head = typeof saved === "string" ? world.getEntity(saved) : undefined;
    if (
      head?.isValid &&
      (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(COMMANDED_HEAD_OWNER)) === owner.id
    )
      forget(head);
    (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(key(slot)));
    setDeclaredProperty(owner, "decayed:separate_" + slot, false);
  }
};
export const reconcileCommandedHeads = (owner: Entity, stage = commandedStage(owner)): void => {
  if (!owner.isValid || isStormRehydrating(owner) || !isCatalystState(owner)) return;
  owners.set(owner.id, owner);
  const wanted =
    (owner.getComponent("minecraft:health")?.currentValue ?? 0) > 1 ? commandedSlotsForStage(stage) : [];
  for (const slot of COMMANDED_SLOTS) {
    const saved = (countRuntimeOperation("dynamicReads"), owner.getDynamicProperty(key(slot))),
      matches = [...heads.values()]
        .filter(
          (h) =>
            h.isValid &&
            (countRuntimeOperation("dynamicReads"), h.getDynamicProperty(COMMANDED_HEAD_OWNER)) ===
              owner.id &&
            commandedHeadSlot(h) === slot,
        )
        .sort((a, b) => a.id.localeCompare(b.id));
    let head = matches.find((h) => h.id === saved) ?? matches[0];
    if (
      !head &&
      typeof saved === "string" &&
      !missing.has(saved) &&
      system.currentTick >= (restoreAfter.get(saved) ?? 0)
    ) {
      const restored = world.getEntity(saved),
        matchesOwner =
          restored?.isValid &&
          (countRuntimeOperation("dynamicReads"), restored.getDynamicProperty(COMMANDED_HEAD_OWNER)) ===
            owner.id &&
          commandedHeadSlot(restored) === slot;
      restoreAfter.set(saved, system.currentTick + 20);
      if (matchesOwner) {
        heads.set(restored.id, restored);
        head = restored;
        restoreMisses.delete(saved);
      } else {
        const misses = (restoreMisses.get(saved) ?? 0) + 1;
        if (misses >= RESTORE_RETRY_LIMIT) {
          missing.add(saved);
          restoreAfter.delete(saved);
          restoreMisses.delete(saved);
        } else restoreMisses.set(saved, misses);
      }
    }
    for (const duplicate of matches) if (duplicate !== head) forget(duplicate);
    if (!wanted.includes(slot)) {
      if (head) forget(head);
      (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(key(slot)));
      setDeclaredProperty(owner, "decayed:separate_" + slot, false);
      continue;
    }
    if (!head && typeof saved === "string" && !missing.has(saved)) {
      setDeclaredProperty(owner, "decayed:separate_" + slot, false);
      continue;
    }
    if (!head) {
      let created: Entity | undefined;
      try {
        created = owner.dimension.spawnEntity("minecraft:ender_dragon", owner.location, {
          spawnEvent: "decayed:storm_head_entity_commanded",
        });
        (countRuntimeOperation("dynamicWrites"), created.setDynamicProperty(COMMANDED_HEAD_OWNER, owner.id));
        (countRuntimeOperation("dynamicWrites"), created.setDynamicProperty(COMMANDED_HEAD_SLOT, slot));
        created.addTag("decayed:commanded_head");
        created.addTag(["bm1", "bm2", "bm3"][COMMANDED_SLOTS.indexOf(slot)]);
        setDeclaredProperty(created, "decayed:beam_radius_scale", BEAM_VISUAL_CFG.radiusScale);
        setDeclaredProperty(created, "decayed:head_scale", 0.4);
        setDeclaredProperty(created, "decayed:has_beam", true);
        created.nameTag = "Wither Storm Head";
        (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(key(slot), created.id));
        heads.set(created.id, created);
        head = created;
      } catch (error) {
        if (created?.isValid) created.remove();
        reportCaughtError("storm_head/commandedHeads", "create owned slot", error);
        continue;
      }
    }
    if (typeof saved === "string") {
      missing.delete(saved);
      restoreAfter.delete(saved);
    }
    if (head.dimension.id !== owner.dimension.id)
      head.teleport(owner.location, { dimension: owner.dimension });
    if (saved !== head.id)
      (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(key(slot), head.id));
    setDeclaredProperty(owner, "decayed:separate_" + slot, true);
    headBindings.set(head.id, owner.id);
  }
};
const adoptLegacyHead = (head: Entity): void => {
  const id = (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(COMMANDED_HEAD_OWNER)),
    replacement =
      typeof id === "string"
        ? (countRuntimeOperation("dynamicReads"), world.getDynamicProperty("decayed:legacy_catalyst_" + id))
        : undefined;
  if (typeof replacement === "string")
    (countRuntimeOperation("dynamicWrites"), head.setDynamicProperty(COMMANDED_HEAD_OWNER, replacement));
};
const enroll = (entity: Entity, preserveName = false): void => {
  if (!entity.isValid || isStormRehydrating(entity)) return;
  if (isRetiredStormHead(entity)) {
    if (entity.getComponent("minecraft:skin_id")?.value === 10) cleanupDeadHead(entity);
    return;
  }
  adoptLegacyHead(entity);
  if (
    !preserveName &&
    entity.typeId === "minecraft:ender_dragon" &&
    entity.getComponent("minecraft:skin_id")?.value === 10
  )
    entity.nameTag = "Wither Storm Head";
  if (
    entity.typeId === "minecraft:ender_dragon" &&
    typeof (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(STORM_HEAD_OWNER)) === "string"
  ) {
    bodyHeads.set(entity.id, entity);
    return;
  }
  if (isCatalystState(entity)) owners.set(entity.id, entity);
  else if (entity.typeId === "minecraft:ender_dragon" && isCommandedHead(entity))
    heads.set(entity.id, entity);
  else if (isActiveStormBody(entity)) bodyOwners.set(entity.id, entity);
};
export const tickCommandedHeads = (): void => {
  for (const body of cache.dragons ?? cache.mainStormDragons ?? [])
    if (body.isValid && isActiveStormBody(body)) bodyOwners.set(body.id, body);
  for (const head of new Set([...heads.values(), ...bodyHeads.values(), ...(cache.stormHeadDragons ?? [])]))
    if (
      head.isValid &&
      !isStormRehydrating(head) &&
      ((head.getComponent("minecraft:health")?.currentValue ?? 1) <= 0 || head.getProperty("decayed:death"))
    )
      cleanupDeadHead(head);
  for (const owner of bodyOwners.values())
    if (
      owner.isValid &&
      !isStormRehydrating(owner) &&
      (owner.getProperty("decayed:death") || (owner.getComponent("minecraft:health")?.currentValue ?? 1) <= 0)
    )
      removeStormBodyHeads(owner);
  for (const [id, head] of bodyHeads) {
    if (isStormRehydrating(head)) continue;
    if (!head.isValid) {
      bodyHeads.delete(id);
      clearHeadRuntime(id);
      continue;
    }
    const owner = stormHeadOwner(head);
    if (!owner) {
      const ownerId = (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(STORM_HEAD_OWNER)),
        loaded = typeof ownerId === "string" ? world.getEntity(ownerId) : undefined;
      if (loaded?.isValid && isStormRehydrating(loaded)) continue;
      if (loaded?.isValid || typeof ownerId !== "string" || retired(ownerId)) cleanupDeadHead(head);
    } else {
      bodyOwners.set(owner.id, owner);
      if (head.dimension.id !== owner.dimension.id)
        head.teleport(owner.location, { dimension: owner.dimension });
    }
  }
  for (const [id, owner] of bodyOwners)
    if (!owner.isValid || !isActiveStormBody(owner)) {
      bodyOwners.delete(id);
      birthStarted.delete(id);
    }
  const activeBodies = [...bodyOwners.values()];
  for (let i = 0; i < Math.min(4, activeBodies.length); i++)
    ensureStormBodyHeads(activeBodies[bodyCursor++ % activeBodies.length]);
  for (const owner of cache.commandedWithers ?? []) if (isCatalystState(owner)) owners.set(owner.id, owner);
  for (const head of cache.stormHeadDragons ?? [])
    if (
      head.isValid &&
      !isRetiredStormHead(head) &&
      (head.getComponent("minecraft:health")?.currentValue ?? 1) > 0
    ) {
      adoptLegacyHead(head);
      if (isCommandedHead(head)) heads.set(head.id, head);
      else if (
        typeof (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(STORM_HEAD_OWNER)) === "string"
      )
        bodyHeads.set(head.id, head);
      const scale = head.getComponent("minecraft:scale")?.value ?? (isCommandedHead(head) ? 0.4 : 1);
      setDeclaredProperty(head, "decayed:beam_radius_scale", BEAM_VISUAL_CFG.radiusScale);
      if (head.getProperty("decayed:head_scale") !== scale)
        setDeclaredProperty(head, "decayed:head_scale", scale);
    }
  for (const head of heads.values()) if (head.isValid && !commandedHeadSlot(head)) forget(head);
  const ownerEntries = [...owners];
  for (let i = 0; i < Math.min(4, ownerEntries.length); i++) {
    const [id, owner] = ownerEntries[ownerCursor++ % ownerEntries.length];
    if (!owner.isValid || !isCatalystState(owner)) {
      owners.delete(id);
      continue;
    }
    try {
      reconcileCommandedHeads(owner);
    } catch (error) {
      reportCaughtError("storm_head/commandedHeads", "reconcile stage slots", error);
    }
  }
  for (const [id, head] of heads) {
    if (isStormRehydrating(head)) continue;
    if (!head.isValid) {
      missing.add(id);
      heads.delete(id);
      clearHeadRuntime(id);
      continue;
    }
    try {
      const ownerId = (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(COMMANDED_HEAD_OWNER));
      if (typeof ownerId !== "string") {
        forget(head);
        continue;
      }
      const owner = commandedHeadOwner(head) ?? world.getEntity(ownerId);
      if (owner?.isValid && isCatalystState(owner)) {
        owners.set(owner.id, owner);
        continue;
      }
      if (owner?.isValid || retired(ownerId)) forget(head);
    } catch (error) {
      reportCaughtError("storm_head/commandedHeads", "clean orphaned head", error);
    }
  }
};
export const cleanupDeadHead = (head: Entity): void => {
  if (isStormRehydrating(head)) return;
  const id = head.id;
  if (
    !heads.has(id) &&
    !bodyHeads.has(id) &&
    !headBindings.has(id) &&
    !(
      head.isValid &&
      head.typeId === "minecraft:ender_dragon" &&
      head.getComponent("minecraft:skin_id")?.value === 10
    )
  )
    return;
  if (head.isValid)
    try {
      head.teleport({ x: 1000000, y: 64, z: 1000000 }, { checkForBlocks: false, keepVelocity: false });
    } catch (error) {
      reportCaughtError("storm_head/commandedHeads", "hide dying head immediately", error);
    }
  missing.add(id);
  world.setDynamicProperty("decayed:removed_storm_" + id, true);
  releaseBeamLocksForSource(head);
  const linkedOwners = new Set([...owners.values(), ...bodyOwners.values()]);
  if (head.isValid)
    for (const property of [COMMANDED_HEAD_OWNER, STORM_HEAD_OWNER]) {
      const ownerId = head.getDynamicProperty(property);
      if (typeof ownerId === "string") {
        const owner = world.getEntity(ownerId);
        if (owner?.isValid) linkedOwners.add(owner);
      }
    }
  for (const owner of linkedOwners)
    if (owner.isValid)
      for (const slot of COMMANDED_SLOTS) {
        for (const prefix of ["decayed:commanded_head_", "decayed:storm_head_"])
          if ((countRuntimeOperation("dynamicReads"), owner.getDynamicProperty(prefix + slot)) === id)
            (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty(prefix + slot));
        if (
          isCatalystState(owner) &&
          (countRuntimeOperation("dynamicReads"), owner.getDynamicProperty(key(slot))) === undefined
        )
          setDeclaredProperty(owner, "decayed:separate_" + slot, false);
      }
  heads.delete(id);
  bodyHeads.delete(id);
  restoreAfter.delete(id);
  restoreMisses.delete(id);
  clearHeadRuntime(id);
  if (head.isValid) {
    for (const property of [COMMANDED_HEAD_OWNER, COMMANDED_HEAD_SLOT, STORM_HEAD_OWNER, STORM_HEAD_SLOT])
      try {
        (countRuntimeOperation("dynamicWrites"), head.setDynamicProperty(property));
      } catch (error) {
        reportCaughtError("storm_head/commandedHeads", "detach dying head property", error);
      }
    try {
      head.triggerEvent("decayed:vanish");
    } catch (error) {
      reportCaughtError("storm_head/commandedHeads", "despawn dying head", error);
    }
    if (head.isValid) head.remove();
  }
};
export const startCommandedHeadSystem = (): void => {
  if (started) return;
  started = true;
  system.afterEvents.scriptEventReceive.subscribe(
    profileCallback("storm_head/commandedHeads/event:head-death", ({ id, sourceEntity }) => {
      if (id === "decayed:storm_head_death" && sourceEntity?.isValid) cleanupDeadHead(sourceEntity);
    }),
  );
  world.afterEvents.dataDrivenEntityTrigger?.subscribe(
    profileCallback("storm_head/commandedHeads/event:head-death-trigger", ({ entity, eventId }) => {
      if (eventId === "decayed:storm_head_death") cleanupDeadHead(entity);
      else if (eventId === "decayed:death" && isActiveStormBody(entity)) removeStormBodyHeads(entity);
    }),
  );
  world.afterEvents.entitySpawn.subscribe(
    profileCallback("storm_head/commandedHeads/event:EntitySpawnAfterEventSignal", ({ entity }) =>
      enroll(entity),
    ),
  );
  world.afterEvents.entityLoad.subscribe(
    profileCallback("storm_head/commandedHeads/event:EntityLoadAfterEventSignal", ({ entity }) => {
      birthStarted.delete(entity.id);
      forgetStormBirthEffects(entity);
      enroll(entity);
    }),
  );
  system.afterEvents.scriptEventReceive.subscribe(
    profileCallback(
      "storm_head/commandedHeads/event:ScriptEventCommandMessageAfterEventSignal",
      ({ id, sourceEntity }) => {
        if (!sourceEntity?.isValid) return;
        if (id === "decayed:storm_head_birth_start" && isActiveStormBody(sourceEntity)) {
          if (!birthStarted.has(sourceEntity.id)) {
            resetStormBirthEffects(sourceEntity);
            birthStarted.set(sourceEntity.id, system.currentTick);
            sourceEntity.setDynamicProperty("decayed:head_birth_elapsed", 0);
          }
        } else if (id === "decayed:storm_birth_complete") completeStormBirth(sourceEntity);
        else if (id === "decayed:storm_heads") ensureStormBodyHeads(sourceEntity);
        else if (id === "decayed:storm_heads_clear") removeStormBodyHeads(sourceEntity);
      },
    ),
  );
  world.afterEvents.entityDie.subscribe(
    profileCallback("storm_head/commandedHeads/event:EntityDieAfterEventSignal", ({ deadEntity }) => {
      if (hasTrackedOwner(deadEntity.id)) {
        missing.add(deadEntity.id);
        (countRuntimeOperation("dynamicWrites"),
          world.setDynamicProperty("decayed:removed_storm_" + deadEntity.id, true));
        removeStormBodyHeads(deadEntity);
      }
      cleanupDeadHead(deadEntity);
    }),
  );
};

export const STORM_HEAD_OWNER = "decayed:storm_owner",
  STORM_HEAD_SLOT = "decayed:storm_slot";
const bodyHeads = new Map<string, Entity>(),
  bodyOwners = new Map<string, Entity>();
export const ownedStormHeads = (): Entity[] => [...bodyHeads.values()].filter((e) => e.isValid);
export const ownedStormBodies = (): Entity[] => [...bodyOwners.values()].filter(isActiveStormBody);
export const stormHeadOwner = (head: Entity): Entity | undefined => {
  const id = (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(STORM_HEAD_OWNER));
  if (typeof id !== "string") return;
  const owner = bodyOwners.get(id) ?? world.getEntity(id);
  return owner?.isValid && isActiveStormBody(owner) ? owner : undefined;
};
export const ensureStormBodyHeads = (body: Entity): void => {
  if (!body.isValid || isStormRehydrating(body) || !isActiveStormBody(body)) return;
  bodyOwners.set(body.id, body);
  const time = stormHeadBirthTime(body);
  if (time !== undefined || body.getProperty("decayed:storm_birth_complete") === false) {
    if (time !== undefined) {
      if (time * 20 >= STORM_BIRTH_RECOVERY_TICKS) {
        completeStormBirth(body);
        return;
      }
      tickStormBirthEffects(body, time);
      body.setDynamicProperty("decayed:head_birth_elapsed", time);
    } else {
      const start = birthStarted.get(body.id) ?? system.currentTick;
      birthStarted.set(body.id, start);
      if (
        body.getComponent("minecraft:skin_id")?.value === 3 &&
        isStormHostDragon(body) &&
        system.currentTick - start >= STORM_REVIVAL_RECOVERY_TICKS
      ) {
        body.runCommand("scriptevent decayed:revive_complete");
        birthStarted.set(body.id, system.currentTick);
      }
      return;
    }
  } else birthStarted.delete(body.id);
  const origin = body.location,
    range = body.dimension.heightRange;
  if (origin.y < range.min || origin.y >= range.max || !body.dimension.isChunkLoaded(origin)) return;
  bodyOwners.set(body.id, body);
  const candidates = [
    ...new Map(
      [...bodyHeads.values(), ...(cache.stormHeadDragons ?? [])]
        .filter((h) => {
          if (
            !h.isValid ||
            isRetiredStormHead(h) ||
            (h.getComponent("minecraft:health")?.currentValue ?? 1) <= 0 ||
            isCommandedHead(h)
          )
            return false;
          const owner = h.getDynamicProperty(STORM_HEAD_OWNER);
          return typeof owner === "string"
            ? owner === body.id
            : headBindings.get(h.id) === body.id &&
                h.hasTag("dragon_head_s_l") === body.hasTag("s_l") &&
                h.hasTag("dragon_head_s_r") === body.hasTag("s_r");
        })
        .map((h) => [h.id, h]),
    ).values(),
  ];
  if (
    body.getComponent("minecraft:skin_id")?.value === 3 &&
    body.getDynamicProperty(STORM_HEAD_PROGRESS_AT) === undefined &&
    !candidates.length &&
    !COMMANDED_SLOTS.some((slot) => typeof body.getDynamicProperty("decayed:storm_head_" + slot) === "string")
  )
    beginStormHeadProgression(body);
  const count =
      body.getComponent("minecraft:skin_id")?.value === 3 && stormHeadProgressionRemaining(body) > 0 ? 1 : 3,
    assigned = new Set<string>();
  for (let i = 0; i < 3; i++) {
    const birthTime = stormHeadBirthTime(body);
    if (birthTime !== undefined && birthTime < STORM_HEAD_BIRTH_SECONDS[i]) continue;
    const slot = COMMANDED_SLOTS[i],
      key = "decayed:storm_head_" + slot;
    let saved = (countRuntimeOperation("dynamicReads"), body.getDynamicProperty(key));
    const linked = typeof saved === "string" ? world.getEntity(saved) : undefined;
    if (linked?.isValid) {
      const owner = linked.getDynamicProperty(STORM_HEAD_OWNER),
        linkedSlot = linked.getDynamicProperty(STORM_HEAD_SLOT);
      if (
        (typeof owner === "string" && owner !== body.id) ||
        (COMMANDED_SLOTS.includes(linkedSlot as CommandedSlot) && linkedSlot !== slot)
      ) {
        body.setDynamicProperty(key);
        saved = undefined;
      }
    }
    if (i >= count) {
      for (const extra of new Set([...candidates, ...(linked?.isValid ? [linked] : [])]))
        if (
          extra.isValid &&
          extra.getDynamicProperty(STORM_HEAD_OWNER) === body.id &&
          extra.getDynamicProperty(STORM_HEAD_SLOT) === slot
        ) {
          releaseBeamLocksForSource(extra);
          clearHeadRuntime(extra.id);
          bodyHeads.delete(extra.id);
          extra.remove();
        }
      if (saved !== undefined) body.setDynamicProperty(key);
      continue;
    }
    let head =
      linked?.isValid &&
      !isRetiredStormHead(linked) &&
      linked.getDynamicProperty(STORM_HEAD_OWNER) === body.id &&
      (!COMMANDED_SLOTS.includes(linked.getDynamicProperty(STORM_HEAD_SLOT) as CommandedSlot) ||
        linked.getDynamicProperty(STORM_HEAD_SLOT) === slot) &&
      !assigned.has(linked.id)
        ? linked
        : candidates.find((h) => {
            if (!h.isValid || assigned.has(h.id)) return false;
            const ownSlot = h.getDynamicProperty(STORM_HEAD_SLOT);
            return COMMANDED_SLOTS.includes(ownSlot as CommandedSlot)
              ? ownSlot === slot
              : h.hasTag("bm" + (i + 1)) || headStates.get(h.id)?.seatIndex === i;
          });
    if (!head && typeof saved === "string" && !missing.has(saved)) {
      if (!retired(saved)) {
        if (system.currentTick < (restoreAfter.get(saved) ?? 0)) continue;
        restoreAfter.set(saved, system.currentTick + 20);
        const misses = (restoreMisses.get(saved) ?? 0) + 1;
        restoreMisses.set(saved, misses);
        if (misses < RESTORE_RETRY_LIMIT) continue;
        world.setDynamicProperty("decayed:removed_storm_" + saved, true);
      }
      missing.add(saved);
      restoreAfter.delete(saved);
      restoreMisses.delete(saved);
    }
    if (!head) {
      head = body.dimension.spawnEntity("minecraft:ender_dragon", body.location, {
        spawnEvent:
          birthTime !== undefined
            ? "decayed:storm_head_entity_birth_" + slot
            : body.getComponent("minecraft:skin_id")?.value === 3
              ? body.hasTag("s_l")
                ? "decayed:storm_head_entity_devour_s_l"
                : body.hasTag("s_r")
                  ? "decayed:storm_head_entity_devour_s_r"
                  : "decayed:storm_head_entity_devour"
              : "decayed:storm_head_entity",
      });
      head.addTag("bm" + (i + 1));
      setDeclaredProperty(head, "decayed:has_beam", birthTime === undefined);
    }
    setDeclaredProperty(head, "decayed:beam_radius_scale", BEAM_VISUAL_CFG.radiusScale);
    if ((countRuntimeOperation("dynamicReads"), head.getDynamicProperty(STORM_HEAD_OWNER)) !== body.id)
      (countRuntimeOperation("dynamicWrites"), head.setDynamicProperty(STORM_HEAD_OWNER, body.id));
    if ((countRuntimeOperation("dynamicReads"), head.getDynamicProperty(STORM_HEAD_SLOT)) !== slot)
      (countRuntimeOperation("dynamicWrites"), head.setDynamicProperty(STORM_HEAD_SLOT, slot));
    if (typeof saved === "string") {
      restoreAfter.delete(saved);
      restoreMisses.delete(saved);
    }
    if (saved !== head.id) (countRuntimeOperation("dynamicWrites"), body.setDynamicProperty(key, head.id));
    bodyHeads.set(head.id, head);
    headBindings.set(head.id, body.id);
    assigned.add(head.id);
    syncStormHeadBirth(head, body, i);
    if (head.dimension.id !== body.dimension.id) head.teleport(body.location, { dimension: body.dimension });
    for (const other of candidates)
      if (
        other.isValid &&
        other.id !== head.id &&
        (countRuntimeOperation("dynamicReads"), other.getDynamicProperty(STORM_HEAD_SLOT)) === slot
      ) {
        bodyHeads.delete(other.id);
        clearHeadRuntime(other.id);
        other.remove();
      }
  }
};

export const removeStormBodyHeads = (owner: Entity): void => {
  bodyOwners.delete(owner.id);
  const ids = new Set(
    owner.isValid
      ? COMMANDED_SLOTS.map(
          (slot) => (
            countRuntimeOperation("dynamicReads"),
            owner.getDynamicProperty("decayed:storm_head_" + slot)
          ),
        )
      : [],
  );
  for (const head of new Set([
    ...bodyHeads.values(),
    ...(cache.stormHeadDragons ?? []),
    ...[...ids].flatMap((id) => {
      const saved = typeof id === "string" ? world.getEntity(id) : undefined;
      return saved ? [saved] : [];
    }),
  ]))
    if (
      head.isValid &&
      ((countRuntimeOperation("dynamicReads"), head.getDynamicProperty(STORM_HEAD_OWNER)) === owner.id ||
        headBindings.get(head.id) === owner.id)
    )
      cleanupDeadHead(head);
  if (owner.isValid)
    for (const slot of COMMANDED_SLOTS)
      (countRuntimeOperation("dynamicWrites"), owner.setDynamicProperty("decayed:storm_head_" + slot));
};

export const removeStormOwner = (owner: Entity): void => {
  removeCommandedHeads(owner);
  removeStormBodyHeads(owner);
  (countRuntimeOperation("dynamicWrites"),
    world.setDynamicProperty("decayed:removed_storm_" + owner.id, true));
  try {
    owner.remove();
  } catch (error) {
    if (owner.isValid)
      (countRuntimeOperation("dynamicWrites"),
        world.setDynamicProperty("decayed:removed_storm_" + owner.id, undefined));
    throw error;
  }
};
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    for (const map of [owners, heads, bodyOwners, bodyHeads]) map.delete(id);
    birthStarted.delete(id);
    missing.delete(id);
    restoreAfter.delete(id);
    restoreMisses.delete(id);
    clearHeadRuntime(id);
  }
});
onStormReloadResume((entities) => {
  for (const entity of entities) enroll(entity, true);
  for (const entity of entities)
    if (isCatalystState(entity)) reconcileCommandedHeads(entity);
    else if (isActiveStormBody(entity)) ensureStormBodyHeads(entity);
});
