import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { encodeStormFrame } from "./stormTentacleFrame.js";
import { usesGiantTentacleFrame } from "./stormTentacleForms.js";
import { stormA1Condition, stormA1CombatDisabled } from "./stormTentacleCondition.js";
import { STORM_POSE_REST } from "./stormTentaclePose.js";
import { system, world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { clearScheduledRun, scheduleTimeout } from "../core/Scheduler.js";

export const TENTACLE_CHANNELS = [
  "destroyer_a1",
  "destroyer_a2",
  "destroyer_a3",
  "destroyer_a4",
  "destroyer_a5",
  "large_right",
  "large_left",
  "lower_1",
  "lower_2",
  "lower_3",
  "lower_4",
  "lower_5",
  "lower_6",
  "procedural_left_1",
  "procedural_left_2",
  "procedural_left_3",
  "procedural_left_4",
  "procedural_left_5",
  "procedural_left_6",
  "procedural_left_7",
  "procedural_left_8",
  "procedural_right_2",
  "procedural_right_3",
  "procedural_right_4",
  "procedural_right_5",
  "procedural_right_6",
  "procedural_right_7",
  "procedural_right_8",
] as const;
export type TentacleChannel = (typeof TENTACLE_CHANNELS)[number];
export type TentacleAction =
  | "combat"
  | "auto"
  | "releasing"
  | "attack"
  | "agitated"
  | "grab"
  | "hurt_low"
  | "hurt"
  | "panic"
  | "holding"
  | "windup"
  | "closing"
  | "reaching_curved"
  | "reaching_mid"
  | "piercing";
export const TENTACLE_PROPERTIES = Array.from({ length: 5 }, (_, i) => `decayed:tentacles_${i}`);
const pending = new Map<string, number[]>();
let pendingTick = -1;
const resets = new Map<string, Map<TentacleChannel, number>>();
const actionValue = {
  combat: 2,
  auto: 0,
  releasing: 2,
  attack: 1,
  agitated: 2,
  grab: 3,
  hurt_low: 4,
  hurt: 5,
  panic: 6,
  holding: 7,
  windup: 6,
  closing: 4,
  reaching_curved: 5,
  reaching_mid: 1,
  piercing: 7,
} as const;
const managed = new Map<string, Set<TentacleChannel>>();
export const isTentacleManaged = (entity: Entity, owner: TentacleChannel) =>
  managed.get(entity.id)?.has(owner) ?? false;
export const manageTentacle = (entity: Entity, owner: TentacleChannel, active: boolean) => {
  if (active) {
    let owners = managed.get(entity.id);
    if (!owners) {
      owners = new Set();
      managed.set(entity.id, owners);
    }
    owners.add(owner);
  } else {
    const owners = managed.get(entity.id);
    owners?.delete(owner);
    if (!owners?.size) managed.delete(entity.id);
  }
};
const supportsAgitated = new Set<TentacleChannel>([
  "large_right",
  "large_left",
  "lower_1",
  "lower_2",
  "lower_3",
  "lower_4",
  "lower_5",
  "lower_6",
  "procedural_left_5",
  "procedural_left_6",
  "procedural_left_7",
  "procedural_left_8",
  "procedural_right_3",
  "procedural_right_4",
]);
const writable = (entity: Entity) =>
  entity.isValid &&
  entity.typeId === "minecraft:ender_dragon" &&
  TENTACLE_PROPERTIES.every((p) => typeof entity.getProperty(p) === "number");
export const valuesFor = (entity: Entity) => {
  if (pendingTick !== system.currentTick) {
    pending.clear();
    pendingTick = system.currentTick;
  }
  return pending.get(entity.id)?.slice() ?? TENTACLE_PROPERTIES.map((p) => Number(entity.getProperty(p)));
};

export const setTentacleFrameBanks = (entity: Entity, banks: readonly number[]) => {
  const before = valuesFor(entity),
    values = before.slice();
  let writes = 0;
  for (let i = 0; i < 5; i++) {
    const factor = i === 4 ? 4096 : 262144;
    values[i] = (values[i] % factor) + banks[i] * factor;
    if (values[i] !== before[i]) {
      (countRuntimeOperation("propertyWrites"), entity.setProperty(TENTACLE_PROPERTIES[i], values[i]));
      writes++;
    }
  }
  pending.set(entity.id, values);
  return writes;
};
export const setGiantFramePayload = (entity: Entity, payload: number) => {
  if (!Number.isInteger(payload) || payload < 0 || payload >= 32768 || !usesGiantTentacleFrame(entity))
    throw new RangeError("Invalid phase 5 frame payload");
  const values = valuesFor(entity),
    before = values[0];
  values[0] = values[0] - (values[0] % 32768) + payload;
  if (values[0] !== before)
    (countRuntimeOperation("propertyWrites"), entity.setProperty(TENTACLE_PROPERTIES[0], values[0]));
  pending.set(entity.id, values);
  return values[0] !== before ? 1 : 0;
};

export const getTentacleActionValues = (entity: Entity): number[] => {
  const values = valuesFor(entity);
  const giant = usesGiantTentacleFrame(entity);
  return TENTACLE_CHANNELS.map((_, index) =>
    giant && index < 5 ? 0 : Math.floor(values[Math.floor(index / 6)] / 8 ** (index % 6)) % 8,
  );
};

export const setTentacleActions = (
  entity: Entity,
  actions: Partial<Record<TentacleChannel, TentacleAction>>,
  ticks = 80,
) => {
  if (!writable(entity)) throw new Error("Expected a Wither Storm with tentacle properties.");
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > 4000)
    throw new RangeError("Tentacle duration must be 1 through 4000 ticks.");
  const entries = Object.entries(actions).map(([owner, action]) => [
    owner,
    /^destroyer_a[1-5]$/.test(owner) &&
    stormA1CombatDisabled(entity, Number(owner.slice(-1))) &&
    !["hurt_low", "hurt", "panic"].includes(action!)
      ? "panic"
      : action,
  ]) as [TentacleChannel, TentacleAction][];
  for (const [channel, action] of entries) {
    const index = TENTACLE_CHANNELS.indexOf(channel);
    const giantAdapter =
      index >= 5 && index <= 12 && isTentacleManaged(entity, channel) && usesGiantTentacleFrame(entity);
    if (index < 0 || typeof actionValue[action] !== "number")
      throw new Error(`Unknown tentacle action: ${channel}=${action}`);
    if (action === "piercing" && (!giantAdapter || index > 6))
      throw new Error("Invalid giant side stab action.");
    if (
      (action === "windup" ||
        action === "closing" ||
        action === "reaching_curved" ||
        action === "reaching_mid") &&
      !giantAdapter
    )
      throw new Error("Invalid giant articulation action.");
    if ((action === "attack" && index > 6) || (action === "agitated" && !supportsAgitated.has(channel)))
      throw new Error(`No existing ${action} animation for ${channel}.`);
    if (
      (action === "grab" || action === "holding" || action === "releasing") &&
      index > 4 &&
      !(giantAdapter && index >= 7)
    )
      throw new Error(`No procedural grab adapter for ${channel}.`);
    if (
      ["combat", "grab", "holding", "hurt_low", "hurt", "panic"].includes(action) &&
      index > 4 &&
      !(giantAdapter && ["combat", "grab", "holding"].includes(action))
    )
      throw new Error("No procedural adapter for this action.");
  }
  const values = valuesFor(entity),
    changed = new Set<number>();
  for (const [channel, action] of entries) {
    const index = TENTACLE_CHANNELS.indexOf(channel),
      bank = Math.floor(index / 6),
      factor = 8 ** (index % 6);
    values[bank] += (actionValue[action] - (Math.floor(values[bank] / factor) % 8)) * factor;
    changed.add(bank);
  }
  for (const bank of changed)
    if (values[bank] !== valuesFor(entity)[bank])
      (countRuntimeOperation("propertyWrites"), entity.setProperty(TENTACLE_PROPERTIES[bank], values[bank]));
  pending.set(entity.id, values);
  let timers = resets.get(entity.id);
  if (!timers) {
    timers = new Map();
    resets.set(entity.id, timers);
  }
  for (const [channel, action] of entries) {
    const previous = timers.get(channel);
    if (previous !== undefined) clearScheduledRun(previous);
    timers.delete(channel);
    if (action === "attack" || action === "agitated") {
      const handle = scheduleTimeout(
        "systems/tentacleControl",
        "gameplay",
        () => {
          if (timers!.get(channel) !== handle) return;
          timers!.delete(channel);
          if (!timers!.size) resets.delete(entity.id);
          if (writable(entity)) setTentacleActions(entity, { [channel]: "auto" });
        },
        ticks,
      );
      timers.set(channel, handle);
    }
  }
  if (!timers.size) resets.delete(entity.id);
};

export const resetTentacleActions = (entity: Entity) => {
  managed.delete(entity.id);
  for (const handle of resets.get(entity.id)?.values() ?? []) clearScheduledRun(handle);
  resets.get(entity.id)?.clear();
  resets.delete(entity.id);
  pending.delete(entity.id);
  if (!writable(entity)) return;
  const values = Array(5).fill(0);
  for (let owner = 1; owner <= 5; owner++)
    if (stormA1CombatDisabled(entity, owner)) values[0] += 6 * 8 ** (owner - 1);
  for (const [i, property] of TENTACLE_PROPERTIES.entries())
    if (entity.getProperty(property) !== values[i])
      (countRuntimeOperation("propertyWrites"), entity.setProperty(property, values[i]));
  (countRuntimeOperation("propertyWrites"), entity.setProperty("decayed:tentacle_attack", 0));
  (countRuntimeOperation("dynamicWrites"),
    entity.setDynamicProperty("decayed:tentacle_debug_until", undefined));
  for (let i = 0; i < 3; i++) {
    const property = `decayed:tentacle_pose_${i}`;
    if (typeof entity.getProperty(property) === "number")
      (countRuntimeOperation("propertyWrites"), entity.setProperty(property, 0));
  }
  const conditions = Array.from({ length: 5 }, (_, i) => stormA1Condition(entity, Date.now(), i + 1));
  if (conditions.some((c) => c.disabled)) {
    const frame = encodeStormFrame(
      conditions.map((c) => ({
        pose: STORM_POSE_REST,
        stretch: 1,
        disabled: c.disabled,
        distalScale: c.distalScale,
      })),
      system.currentTick - 1,
    );
    for (let i = 0; i < 3; i++)
      (countRuntimeOperation("propertyWrites"), entity.setProperty(`decayed:tentacle_pose_${i}`, frame[i]));
    for (let i = 0; i < 5; i++) values[i] += frame[i + 3] * (i === 4 ? 4096 : 262144);
    for (let i = 0; i < 5; i++)
      (countRuntimeOperation("propertyWrites"), entity.setProperty(TENTACLE_PROPERTIES[i], values[i]));
  }
  valuesFor(entity);
  pending.set(entity.id, values);
};

export const isTentacleDebugActive = (entity: Entity) =>
  Number(
    (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty("decayed:tentacle_debug_until")) ?? 0,
  ) > system.currentTick;

export const previewTentacleIndependence = (entity: Entity, pair = false) => {
  const skin = entity.getComponent("minecraft:skin_id")?.value,
    variant = entity.getComponent("minecraft:variant")?.value ?? 0;
  if (skin !== 1 && !(skin === 3 && variant >= 16))
    throw new Error("Select an active Destroyer or Devour Storm.");
  if (entity.getComponent("minecraft:is_chested")) throw new Error("Wait for Storm birth to finish.");
  resetTentacleActions(entity);
  (countRuntimeOperation("dynamicWrites"),
    entity.setDynamicProperty("decayed:tentacle_debug_until", system.currentTick + 200));
  const early = skin === 1 && variant < 7,
    first = early ? "destroyer_a1" : "large_right",
    second = early ? "destroyer_a2" : "large_left";
  setTentacleActions(entity, { [first]: "attack", ...(pair ? { [second]: "attack" } : {}) }, 200);
  return pair ? `${first} + ${second}` : first;
};

world.afterEvents.entityLoad.subscribe(
  profileCallback("systems/tentacleControl/event:EntityLoadAfterEventSignal", ({ entity }) => {
    if (writable(entity)) resetTentacleActions(entity);
  }),
);
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    pending.delete(id);
    managed.delete(id);
    for (const handle of resets.get(id)?.values() ?? []) clearScheduledRun(handle);
    resets.delete(id);
  }
});
