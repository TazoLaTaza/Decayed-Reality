import {world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {snapshotEntity} from "../core/entitySnapshot.js";
import type {EntitySnapshot,DynamicValue} from "../core/entitySnapshot.js";
import {STORM_RELOAD_PROPERTIES,STORM_RELOAD_PLANS} from "../core/stormReloadProperties.js";
import {STORM_RELOAD_TAG} from "../core/stormReloadGuard.js";
import {migrateStormHeadProgression} from "../storm_head/progression.js";

export type StormRole =
  | "catalyst"
  | "destroyer"
  | "play_dead"
  | "devour"
  | "severed_left"
  | "severed_right"
  | "storm_head"
  | "commanded_head";
export interface StormNode extends EntitySnapshot {
  role: StormRole;
  skin: number;
  variant: number;
  mark: number;
  scale: number;
  events: string[];
}
export interface StormEncounter {
  owner: string;
  dimension: string;
  capturedAt: number;
  nodes: StormNode[];
}
const value = (entity: Entity, id: "minecraft:skin_id" | "minecraft:variant" | "minecraft:mark_variant") =>
  entity.getComponent(id)?.value ?? 0;
const family = (entity: Entity, name: string) =>
  entity.getComponent("minecraft:type_family")?.hasTypeFamily(name) === true;
export const stormReloadRole = (entity: Entity): StormRole | undefined => {
  if (!entity.isValid || entity.typeId !== "minecraft:ender_dragon") return;
  const skin = value(entity, "minecraft:skin_id"),
    variant = value(entity, "minecraft:variant");
  if (skin === 10 && family(entity, "wither_storm_head")) {
    const normal = entity.getDynamicProperty("decayed:storm_owner"),
      commanded = entity.getDynamicProperty("decayed:commanded_owner");
    if (
      typeof commanded === "string" &&
      normal === undefined &&
      entity.getProperty("decayed:commanded_head") === true
    )
      return "commanded_head";
    if (
      typeof normal === "string" &&
      commanded === undefined &&
      entity.getProperty("decayed:commanded_head") !== true
    )
      return "storm_head";
    return;
  }
  if (!family(entity, "main_wither_storm") && !family(entity, "wither_storm_body")) return;
  if (skin === 4 && entity.getProperty("decayed:catalyst") === true && [0, 1].includes(variant))
    return "catalyst";
  if (entity.getProperty("decayed:catalyst") === true) return;
  if ([2, 3].includes(skin) && [14, 15].includes(variant))
    return variant === 14 ? "severed_left" : "severed_right";
  if (skin === 1 && variant >= 1 && variant <= 12 && !entity.hasTag("s_l") && !entity.hasTag("s_r"))
    return "destroyer";
  if (skin === 2 && variant === 13) return "play_dead";
  if (skin === 3 && variant >= 16 && variant <= 22 && !entity.hasTag("s_l") && !entity.hasTag("s_r"))
    return "devour";
};
export const remapStormValue = (value: DynamicValue, ids: ReadonlyMap<string, string>): DynamicValue => {
  if (typeof value !== "string") return value;
  if (ids.has(value)) return ids.get(value);
  if (!/^[\[{]/.test(value)) return value;
  const visit = (input: unknown): unknown =>
    typeof input === "string"
      ? (ids.get(input) ?? input)
      : Array.isArray(input)
        ? input.map(visit)
        : input && typeof input === "object"
          ? Object.fromEntries(Object.entries(input).map(([key, item]) => [ids.get(key) ?? key, visit(item)]))
          : input;
  try {
    const result = JSON.stringify(visit(JSON.parse(value)));
    return result === JSON.stringify(JSON.parse(value)) ? value : result;
  } catch {
    return value;
  }
};
export const snapshotStormNode = (entity: Entity, role: StormRole): StormNode => {
  const skin = value(entity, "minecraft:skin_id"),
    variant = value(entity, "minecraft:variant"),
    mark = value(entity, "minecraft:mark_variant"),
    head = role.endsWith("head"),
    plan = head
      ? role === "commanded_head"
        ? "commanded_head"
        : "head"
      : role === "catalyst"
        ? `catalyst_${mark}`
        : `body_${skin}_${variant}`;
  if (!(STORM_RELOAD_PLANS as readonly string[]).includes(plan))
    throw new Error(`Unsupported reload form ${plan}`);
  if (
    (entity.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
    Number(entity.getProperty("decayed:death") ?? 0) > 0
  )
    throw new Error("Dying Storm defers reload repair");
  const scale = entity.getComponent("minecraft:scale")?.value ?? 1,
    events = [plan],
    has = (id: string) => entity.hasComponent(id);
  if (role === "catalyst") {
    events.push(has("minecraft:is_chested") ? "catalyst_birth" : "catalyst_started");
    if (variant === 1) events.push("aggressive");
  } else if (head) {
    if (Math.abs(scale - 0.8) < 0.0001) events.push("head_small");
    else if (Math.abs(scale - (role === "commanded_head" ? 0.4 : 1)) > 0.0001)
      throw new Error(`Unsupported reload head scale ${scale}`);
    if (mark === 1) events.push("head_devour");
    if (has("minecraft:is_baby")) events.push("head_left");
    if (has("minecraft:is_saddled")) events.push("head_right");
    if (has("minecraft:is_chested")) events.push("head_inactive");
  } else {
    if (mark < 0 || mark > 5) throw new Error("Unsupported Storm debris state");
    events.push(`debris_${mark}`);
    if (has("minecraft:is_stunned") || entity.getProperty("decayed:proc_active") === true)
      events.push("procedural");
    if (skin === 2) {
      if (has("minecraft:is_chested")) events.push("reviving");
      if (has("minecraft:angry")) events.push("awaken");
    } else if (has("minecraft:is_chested")) events.push("birth");
    if (skin !== 2 && has("minecraft:angry")) events.push("pulse");
  }
  migrateStormHeadProgression(entity);
  const state = snapshotEntity(entity, STORM_RELOAD_PROPERTIES);
  state.tags = state.tags.filter((tag) => tag !== STORM_RELOAD_TAG);
  if (!head)
    for (const slot of ["center", "left", "right"]) {
      const key = `decayed:${role === "catalyst" ? "storm" : "commanded"}_head_${slot}`,
        id = state.dynamic[key];
      if (typeof id !== "string") continue;
      if (world.getEntity(id)?.isValid) throw new Error(`Conflicting inactive head ownership: ${id}`);
      delete state.dynamic[key];
    }
  return { ...state, role, skin, variant, mark, scale, events: events.map((id) => "decayed:reload_" + id) };
};
export const snapshotStormEncounter = (owner: Entity, loaded: readonly Entity[]): StormEncounter => {
  const role = stormReloadRole(owner);
  if (!role || !["catalyst", "destroyer", "play_dead", "devour"].includes(role))
    throw new Error("Expected classified encounter owner");
  const entities = new Map(loaded.filter((entity) => entity.isValid).map((entity) => [entity.id, entity]));
  entities.set(owner.id, owner);
  const bodies = [owner],
    selected = new Set([owner.id]);
  const requireEntity = (id: string): Entity => {
    const entity = entities.get(id) ?? world.getEntity(id);
    if (
      !entity?.isValid ||
      entity.dimension.id !== owner.dimension.id ||
      !entity.dimension.isChunkLoaded(entity.location)
    )
      throw new Error(`Encounter member unavailable: ${id}`);
    return entity;
  };
  const layout = owner.getDynamicProperty("decayed:revive_layout");
  if (typeof layout === "string") {
    const saved = JSON.parse(layout);
    for (const slot of ["left", "right"]) {
      const id = saved[slot]?.id;
      if (typeof id !== "string" || !id) continue;
      const segment = requireEntity(id);
      if (
        stormReloadRole(segment) !== "severed_" + slot ||
        segment.getDynamicProperty("decayed:revive_owner") !== owner.id
      )
        throw new Error("Conflicting saved Severed ownership");
      bodies.push(segment);
      selected.add(id);
    }
  }
  for (const entity of entities.values())
    if (entity.getDynamicProperty("decayed:revive_owner") === owner.id && !selected.has(entity.id)) {
      if (!["severed_left", "severed_right"].includes(stormReloadRole(entity) ?? ""))
        throw new Error("Unknown owned Severed role");
      bodies.push(entity);
      selected.add(entity.id);
    }
  for (const side of ["severed_left", "severed_right"])
    if (bodies.filter((body) => stormReloadRole(body) === side).length > 1)
      throw new Error("Duplicate Severed side");
  const members = [...bodies];
  for (const body of bodies) {
    const commanded = stormReloadRole(body) === "catalyst",
      prefix = commanded ? "commanded" : "storm",
      slots = new Set<string>();
    const candidates = new Map(
      [...entities.values()]
        .filter(
          (head) =>
            head.typeId === "minecraft:ender_dragon" &&
            head.getDynamicProperty(`decayed:${prefix}_owner`) === body.id,
        )
        .map((head) => [head.id, head]),
    );
    for (const slot of ["center", "left", "right"]) {
      const id = body.getDynamicProperty(`decayed:${prefix}_head_${slot}`);
      if (typeof id === "string") candidates.set(id, requireEntity(id));
    }
    for (const head of candidates.values()) {
      const slot = head.getDynamicProperty(`decayed:${prefix}_slot`);
      if (
        stormReloadRole(head) !== (commanded ? "commanded_head" : "storm_head") ||
        head.getDynamicProperty(`decayed:${prefix}_owner`) !== body.id ||
        !["center", "left", "right"].includes(String(slot)) ||
        slots.has(String(slot))
      )
        throw new Error(
          `Conflicting head ownership or duplicate slot: ${JSON.stringify({ body: body.id, head: head.id, role: stormReloadRole(head), skin: value(head, "minecraft:skin_id"), owner: head.getDynamicProperty(`decayed:${prefix}_owner`), slot, duplicate: slots.has(String(slot)) })}`,
        );
      if (body.getDynamicProperty(`decayed:${prefix}_head_${slot}`) !== head.id)
        throw new Error("Head links are not reciprocal");
      slots.add(String(slot));
      members.push(head);
      selected.add(head.id);
    }
  }
  return {
    owner: owner.id,
    dimension: owner.dimension.id,
    capturedAt: world.getAbsoluteTime(),
    nodes: members.map((entity) => snapshotStormNode(entity, stormReloadRole(entity)!)),
  };
};
