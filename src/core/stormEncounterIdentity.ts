import {world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {isStormHostDragon} from "./stormIdentity.js";

export const STORM_ENCOUNTER_ID = "decayed:encounter_id",
  SICKNESS_OWNER = "decayed:sickness_owner";
export const stormEncounterId = (source: Entity | undefined): string | undefined => {
  let entity = source;
  for (let depth = 0; entity?.isValid && depth < 4; depth++) {
    const inherited = entity.getDynamicProperty(SICKNESS_OWNER);
    if (typeof inherited === "string") return inherited;
    const parent = ["decayed:revive_owner", "decayed:storm_owner", "decayed:commanded_owner"]
      .map((key) => entity!.getDynamicProperty(key))
      .find((value) => typeof value === "string");
    if (typeof parent === "string") {
      entity = world.getEntity(parent);
      continue;
    }
    if (!isStormHostDragon(entity)) return;
    const saved = entity.getDynamicProperty(STORM_ENCOUNTER_ID);
    if (typeof saved === "string" && /^encounter-\d+$/.test(saved)) return saved;
    const raw = world.getDynamicProperty("decayed:next_encounter_id"),
      next = raw === undefined ? 1 : Number(raw);
    if (!Number.isSafeInteger(next) || next < 1 || next >= Number.MAX_SAFE_INTEGER)
      throw new Error("Invalid Storm encounter identity counter");
    const id = "encounter-" + next;
    world.setDynamicProperty("decayed:next_encounter_id", next + 1);
    entity.setDynamicProperty(STORM_ENCOUNTER_ID, id);
    return id;
  }
};
export const isPermanentStormDefeat = (entity: Entity): boolean =>
  isStormHostDragon(entity) &&
  [1, 3, 4].includes(entity.getComponent("minecraft:skin_id")?.value ?? 0) &&
  !["play_dead", "severed"].includes(String(entity.getProperty("decayed:storm_cycles"))) &&
  entity.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm") === true;
export const encounterDefeated = (id: string): boolean =>
  world.getDynamicProperty("decayed:encounter_defeated_" + id) === true;
export const recordEncounterDefeat = (id: string): void => {
  world.setDynamicProperty("decayed:encounter_defeated_" + id, true);
};
