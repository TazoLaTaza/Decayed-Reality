import {world} from "@minecraft/server";
import {STORM_RELOAD_PLANS,STORM_RELOAD_PROPERTIES} from "../core/stormReloadProperties.js";
import type {StormEncounter,StormNode} from "./stormEncounterSnapshot.js";

export const STORM_CHECKPOINT_PREFIX = "decayed:storm_checkpoint_v1_";
export interface StormCheckpoint {
  version: 1;
  encounter: StormEncounter;
  staging: Record<string, string>;
}
const owners = ["catalyst", "destroyer", "play_dead", "devour"],
  sides = ["severed_left", "severed_right"],
  slots = ["center", "left", "right"];
const events = new Set(
  [
    ...STORM_RELOAD_PLANS,
    "catalyst_birth",
    "catalyst_started",
    "aggressive",
    "head_devour",
    "head_left",
    "head_right",
    "head_inactive",
    "procedural",
    "reviving",
    "awaken",
    "birth",
    "pulse",
    ...Array.from({ length: 6 }, (_, i) => "debris_" + i),
  ].map((id) => "decayed:reload_" + id),
);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const text = (value: unknown, max = 256): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const vector = (value: unknown, axes: readonly string[], limit: number) =>
  record(value) &&
  axes.every((axis) => finite(value[axis]) && Math.abs(value[axis] as number) <= limit) &&
  Object.keys(value).length === axes.length;
const dynamic = (value: unknown) =>
  typeof value === "boolean" ||
  typeof value === "string" ||
  finite(value) ||
  vector(value, ["x", "y", "z"], Number.MAX_VALUE);
const fail = (): never => {
  throw new Error("Invalid Storm encounter checkpoint");
};
export const validateStormCheckpoint = (value: unknown): StormCheckpoint => {
  if (!record(value) || value.version !== 1 || !record(value.encounter) || !record(value.staging))
    return fail();
  const graph = value.encounter;
  if (
    !text(graph.owner, 128) ||
    !text(graph.dimension, 128) ||
    !finite(graph.capturedAt) ||
    !Array.isArray(graph.nodes) ||
    graph.nodes.length < 1 ||
    graph.nodes.length > 12
  )
    return fail();
  const nodes = new Map<string, StormNode>();
  for (const raw of graph.nodes) {
    if (
      !record(raw) ||
      !text(raw.id, 128) ||
      nodes.has(raw.id) ||
      raw.typeId !== "minecraft:ender_dragon" ||
      !text(raw.role) ||
      ![...owners, ...sides, "storm_head", "commanded_head"].includes(raw.role) ||
      !Number.isInteger(raw.skin) ||
      !Number.isInteger(raw.variant) ||
      !Number.isInteger(raw.mark) ||
      !finite(raw.scale) ||
      raw.scale <= 0 ||
      raw.scale > 1024 ||
      !finite(raw.health) ||
      raw.health <= 0 ||
      !vector(raw.position, ["x", "y", "z"], 30000000) ||
      !vector(raw.rotation, ["x", "y"], 360) ||
      typeof raw.nameTag !== "string" ||
      raw.nameTag.length > 4096 ||
      !Array.isArray(raw.tags) ||
      raw.tags.length > 256 ||
      !raw.tags.every((tag) => text(tag)) ||
      new Set(raw.tags).size !== raw.tags.length ||
      !Array.isArray(raw.events) ||
      raw.events.length < 1 ||
      raw.events.length > 12 ||
      !raw.events.every((event) => events.has(event)) ||
      !record(raw.dynamic) ||
      !record(raw.properties) ||
      !record(raw.scores)
    )
      return fail();
    if (
      Object.entries(raw.dynamic).some(([key, item]) => !text(key) || !dynamic(item)) ||
      Object.entries(raw.properties).some(
        ([key, item]) =>
          !(STORM_RELOAD_PROPERTIES as readonly string[]).includes(key) ||
          !(typeof item === "string" || typeof item === "boolean" || finite(item)),
      ) ||
      Object.entries(raw.scores).some(([key, item]) => !text(key) || !Number.isSafeInteger(item)) ||
      Number(raw.properties["decayed:death"] ?? 0) > 0
    )
      return fail();
    const node = raw as unknown as StormNode,
      head = node.role.endsWith("head"),
      plan = head
        ? node.role === "commanded_head"
          ? "commanded_head"
          : "head"
        : node.role === "catalyst"
          ? "catalyst_" + node.mark
          : `body_${node.skin}_${node.variant}`;
    if (
      !(STORM_RELOAD_PLANS as readonly string[]).includes(plan) ||
      node.events[0] !== "decayed:reload_" + plan
    )
      return fail();
    const correct =
      node.role === "catalyst"
        ? node.skin === 4 && [0, 1].includes(node.variant) && node.properties["decayed:catalyst"] === true
        : node.role === "destroyer"
          ? node.skin === 1 && node.variant >= 1 && node.variant <= 12
          : node.role === "play_dead"
            ? node.skin === 2 && node.variant === 13
            : node.role === "devour"
              ? node.skin === 3 && node.variant >= 16 && node.variant <= 22
              : sides.includes(node.role)
                ? [2, 3].includes(node.skin) && node.variant === (node.role === "severed_left" ? 14 : 15)
                : node.skin === 10;
    if (!correct) return fail();
    nodes.set(node.id, node);
  }
  const owner = nodes.get(graph.owner);
  if (!owner || !owners.includes(owner.role) || graph.nodes[0].id !== owner.id) return fail();
  const bodies = [...nodes.values()].filter((node) => !node.role.endsWith("head"));
  if (
    bodies.some(
      (node) =>
        node !== owner && (!sides.includes(node.role) || node.dynamic["decayed:revive_owner"] !== owner.id),
    ) ||
    sides.some((side) => bodies.filter((node) => node.role === side).length > 1)
  )
    return fail();
  for (const node of nodes.values()) {
    const head = node.role.endsWith("head"),
      prefix = node.role === "commanded_head" || node.role === "catalyst" ? "commanded" : "storm";
    if (head) {
      const body = nodes.get(String(node.dynamic[`decayed:${prefix}_owner`])),
        slot = String(node.dynamic[`decayed:${prefix}_slot`]);
      if (
        !body ||
        body.role.endsWith("head") ||
        (body.role === "catalyst") !== (prefix === "commanded") ||
        !slots.includes(slot) ||
        body.dynamic[`decayed:${prefix}_head_${slot}`] !== node.id
      )
        return fail();
    } else
      for (const slot of slots) {
        const id = node.dynamic[`decayed:${prefix}_head_${slot}`];
        if (id === undefined) continue;
        const child = nodes.get(String(id));
        if (
          !child ||
          child.dynamic[`decayed:${prefix}_owner`] !== node.id ||
          child.dynamic[`decayed:${prefix}_slot`] !== slot
        )
          return fail();
      }
  }
  if (
    Object.entries(value.staging).some(([old, id]) => !nodes.has(old) || !text(id, 128)) ||
    new Set(Object.values(value.staging)).size !== Object.keys(value.staging).length
  )
    return fail();
  return value as unknown as StormCheckpoint;
};
const bytes = (value: string) => {
  let size = 0;
  for (const char of value) {
    const code = char.codePointAt(0)!;
    size += code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
  }
  return size;
};
export const readStormCheckpoint = (key: string): StormCheckpoint => {
  const raw = world.getDynamicProperty(key);
  if (typeof raw !== "string" || raw.length > 32767 || bytes(raw) > 32767)
    throw new Error("Invalid Storm checkpoint payload");
  return validateStormCheckpoint(JSON.parse(raw));
};
export const writeStormCheckpoint = (key: string, state: StormCheckpoint): void => {
  validateStormCheckpoint(state);
  const raw = JSON.stringify(state);
  if (bytes(raw) > 32767) throw new Error("Storm checkpoint exceeds 32767 bytes");
  if (world.getDynamicProperty(key) !== raw) world.setDynamicProperty(key, raw);
};
