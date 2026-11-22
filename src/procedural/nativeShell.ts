import {Player,system,world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {isStormHostDragon} from "../core/stormIdentity.js";
import {isStormRehydrating,onStormReloadCleanup,onStormReloadResume} from "../core/stormReloadGuard.js";
import {setDeclaredProperty} from "../core/entityProperties.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {scheduleVisualContinuity} from "../core/Scheduler.js";
import {getProceduralState,setProceduralGrowth} from "./ProceduralManager.js";
import {NATIVE_SHELL_LAYOUTS} from "./nativeShellData.js";
import {advanceShell,initialShellState,shellPhase,shellSeed} from "./nativeShellState.js";
import type {ShellForm,ShellState} from "./nativeShellState.js";

export const NATIVE_SHELL_TYPE = "decayed:procedural_shell",
  NATIVE_SHELL_FLAG = "decayed:native_shell_enabled",
  NATIVE_SHELL_OWNER = "decayed:native_shell_owner";
type Record = {
  owner: Entity;
  visual: Entity;
  form: ShellForm;
  state: ShellState;
  lastTick: number;
  lastGateTick: number;
  inspect?: boolean;
};
const records = new Map<string, Record>(),
  loaded = new Map<string, Entity>(),
  pending = new Map<string, { visual: Entity; since: number }>();
let cursor = 0,
  discoveryCursor = 0;
export const NATIVE_SHELL_METRICS = {
  created: 0,
  removed: 0,
  followUpdates: 0,
  stateWrites: 0,
  records: 0,
  capacityDeferrals: 0,
};
const formOf = (owner: Entity): ShellForm | undefined => {
  if (!isStormHostDragon(owner) || isStormRehydrating(owner)) return;
  return shellPhase(
    owner.getComponent("minecraft:skin_id")?.value ?? 0,
    owner.getComponent("minecraft:variant")?.value ?? 0,
    owner.getProperty("decayed:storm_cycles"),
    owner.getProperty("decayed:storm_phases"),
    owner.getProperty("decayed:proc_active"),
    owner.getProperty("decayed:catalyst"),
    owner.hasComponent("minecraft:is_chested"),
    (owner.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
      Number(owner.getProperty("decayed:death") ?? 0) === 0,
  );
};
const gate = (owner: Entity, on: boolean) => {
  if (owner.isValid)
    owner.playAnimation(`animation.decayed.native_shell.gate_${on ? "on" : "off"}`, {
      controller: "controller.animation.decayed.native_shell_gate",
      blendOutTime: 0,
    });
};
const put = (visual: Entity, key: string, value: number | boolean | string) => {
  const id = `decayed:ns_${key}`;
  if (visual.getProperty(id) !== value) {
    if (!setDeclaredProperty(visual, id, value))
      throw new Error(`Shell property ${id} is missing. Reload the updated BP and RP.`);
    NATIVE_SHELL_METRICS.stateWrites++;
  }
};
const restore = (visual: Entity): ShellState => {
  const state = initialShellState();
  for (const key of Object.keys(state) as (keyof ShellState)[]) {
    const name = key === "stretchFrom" ? "stretch_from" : key === "stretchGoal" ? "stretch_goal" : key,
      value = visual.getProperty(`decayed:ns_${name}`);
    if (typeof value === "number" && Number.isFinite(value)) state[key] = value;
  }
  return state;
};
const remove = (id: string) => {
  const record = records.get(id);
  if (record) {
    records.delete(id);
    if (record.visual.isValid) record.visual.remove();
    if (record.owner.isValid) {
      record.owner.setDynamicProperty("decayed:native_shell_visual", undefined);
      gate(record.owner, false);
    }
    NATIVE_SHELL_METRICS.removed++;
  }
  NATIVE_SHELL_METRICS.records = records.size;
};
const attach = (owner: Entity, visual?: Entity) => {
  const form = formOf(owner);
  if (!form || owner.getDynamicProperty(NATIVE_SHELL_FLAG) !== true || records.has(owner.id)) return;
  if (records.size >= 32) {
    NATIVE_SHELL_METRICS.capacityDeferrals++;
    return;
  }
  const saved = owner.getDynamicProperty("decayed:native_shell_visual"),
    candidate = typeof saved === "string" ? world.getEntity(saved) : undefined,
    recovered =
      candidate?.isValid &&
      candidate.typeId === NATIVE_SHELL_TYPE &&
      candidate.getDynamicProperty(NATIVE_SHELL_OWNER) === owner.id
        ? candidate
        : undefined,
    entity = visual ?? recovered ?? owner.dimension.spawnEntity(NATIVE_SHELL_TYPE, owner.location);
  try {
    entity.setDynamicProperty(NATIVE_SHELL_OWNER, owner.id);
    entity.setDynamicProperty("decayed:storm_owner", owner.id);
    owner.setDynamicProperty("decayed:native_shell_visual", entity.id);
    const stored = owner.getDynamicProperty("decayed:native_shell_seed"),
      seed =
        typeof stored === "number" && Number.isInteger(stored) && stored >= 1 && stored <= 65535
          ? stored
          : shellSeed(owner.id);
    if (seed !== stored) owner.setDynamicProperty("decayed:native_shell_seed", seed);
    put(entity, "seed", seed);
    put(entity, "form", form);
    records.set(owner.id, {
      owner,
      visual: entity,
      form,
      state: visual || recovered ? restore(entity) : initialShellState(),
      lastTick: system.currentTick,
      lastGateTick: system.currentTick,
    });
    update(records.get(owner.id)!, system.currentTick);
    put(entity, "enabled", true);
    gate(owner, true);
    NATIVE_SHELL_METRICS.created += visual || recovered ? 0 : 1;
    NATIVE_SHELL_METRICS.records = records.size;
  } catch (error) {
    if (records.has(owner.id)) remove(owner.id);
    else {
      if (entity.isValid) entity.remove();
      owner.setDynamicProperty("decayed:native_shell_visual", undefined);
    }
    throw error;
  }
};
const update = (record: Record, tick: number) => {
  const { owner, visual, state } = record;
  if (
    !owner.isValid ||
    !visual.isValid ||
    owner.getDynamicProperty(NATIVE_SHELL_FLAG) !== true ||
    formOf(owner) !== record.form
  ) {
    remove(owner.id);
    return;
  }
  const position = { ...owner.location };
  if (record.inspect) position.y -= 80;
  const rotation = owner.getRotation(),
    at = visual.location,
    r = visual.getRotation();
  if (
    visual.dimension.id !== owner.dimension.id ||
    position.x !== at.x ||
    position.y !== at.y ||
    position.z !== at.z ||
    r.x !== rotation.x ||
    r.y !== rotation.y
  ) {
    visual.teleport(position, { dimension: owner.dimension, rotation, checkForBlocks: false });
    NATIVE_SHELL_METRICS.followUpdates++;
  }
  const paused = owner.getDynamicProperty("decayed:native_shell_paused") === true,
    points = getProceduralState(owner).level,
    target = advanceShell(
      state,
      points,
      NATIVE_SHELL_LAYOUTS[record.form],
      Math.min(0.5, Math.max(0, tick - record.lastTick) / 20),
      paused,
    );
  record.lastTick = tick;
  for (const [key, value] of Object.entries({
    ...state,
    points: target.points,
    paused,
    pitch: Number(owner.getProperty("decayed:head_aim_pitch")) || 0,
    roll: Number(owner.getProperty("decayed:head_aim_yaw")) || 0,
    scale: Math.max(0.01, Math.min(16, owner.getComponent("minecraft:scale")?.value ?? 1)),
  }))
    put(visual, key === "stretchFrom" ? "stretch_from" : key === "stretchGoal" ? "stretch_goal" : key, value);
  const saved = owner.getDynamicProperty("decayed:native_shell_root");
  let root = [1, 1, 1];
  if (saved !== undefined)
    try {
      const value = typeof saved === "string" ? JSON.parse(saved) : undefined;
      if (
        !Array.isArray(value) ||
        value.length !== 3 ||
        !value.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0.05 && n <= 20)
      )
        throw new Error("Invalid saved native shell root");
      root = value;
    } catch (error) {
      owner.setDynamicProperty("decayed:native_shell_root", undefined);
      reportCaughtError("procedural/nativeShell", "discard corrupt development root override", error);
    }
  for (let a = 0; a < 3; a++) put(visual, `root_${"xyz"[a]}`, root[a]);
  if (tick - record.lastGateTick >= 40) {
    gate(owner, true);
    record.lastGateTick = tick;
  }
};
scheduleVisualContinuity(
  "NativeShell",
  () => {
    const tick = system.currentTick;
    if (tick % 20 === 0) {
      const hosts = cache.mainStormDragons;
      for (let i = 0; i < Math.min(8, hosts.length); i++) {
        const owner = hosts[(discoveryCursor + i) % hosts.length];
        if (owner.isValid && owner.getDynamicProperty(NATIVE_SHELL_FLAG) === true && loaded.size < 32)
          loaded.set(owner.id, owner);
      }
      discoveryCursor = hosts.length ? (discoveryCursor + 8) % hosts.length : 0;
      for (const [id, owner] of loaded) {
        if (!owner.isValid || owner.getDynamicProperty(NATIVE_SHELL_FLAG) !== true) {
          loaded.delete(id);
          continue;
        }
        if (!records.has(id)) {
          loaded.delete(id);
          loaded.set(id, owner);
          try {
            attach(owner);
          } catch (error) {
            reportCaughtError("procedural/nativeShell", "create owned visual shell", error);
          }
          break;
        }
      }
    }
    for (let i = 0, n = Math.min(1, pending.size); i < n; i++) {
      const [id, item] = pending.entries().next().value!;
      pending.delete(id);
      if (!item.visual.isValid) continue;
      const owner = world.getEntity(id);
      if (owner?.isValid && !isStormRehydrating(owner)) {
        if (owner.getDynamicProperty(NATIVE_SHELL_FLAG) === true && formOf(owner)) {
          if (records.has(id)) {
            if (records.get(id)!.visual.id !== item.visual.id) item.visual.remove();
          } else if (records.size < 32) attach(owner, item.visual);
          else item.visual.remove();
        } else item.visual.remove();
      } else if (tick - item.since > 200) item.visual.remove();
      else pending.set(id, item);
    }
    const active = [...records.values()];
    for (let i = 0; i < Math.min(8, active.length); i++) {
      const record = active[(cursor + i) % active.length];
      try {
        update(record, tick);
      } catch (error) {
        reportCaughtError("procedural/nativeShell", "update owned visual shell", error);
      }
    }
    cursor = active.length ? (cursor + 8) % active.length : 0;
  },
  1,
  35,
);
world.afterEvents.entityLoad.subscribe(({ entity }) => {
  if (entity.typeId === NATIVE_SHELL_TYPE) {
    const id = entity.getDynamicProperty(NATIVE_SHELL_OWNER);
    if (typeof id === "string") {
      const existing = pending.get(id);
      if ((existing?.visual.isValid && existing.visual.id !== entity.id) || pending.size >= 64)
        entity.remove();
      else pending.set(id, { visual: entity, since: system.currentTick });
    } else entity.remove();
  } else if (
    isStormHostDragon(entity) &&
    entity.getDynamicProperty(NATIVE_SHELL_FLAG) === true &&
    loaded.size < 32
  )
    loaded.set(entity.id, entity);
});
world.afterEvents.entityRemove.subscribe(({ removedEntityId }) => {
  remove(removedEntityId);
  loaded.delete(removedEntityId);
  for (const [id, record] of records) if (record.visual.id === removedEntityId) remove(id);
});
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    remove(id);
    loaded.delete(id);
  }
});
onStormReloadResume((entities) => {
  for (const entity of entities)
    if (
      isStormHostDragon(entity) &&
      entity.getDynamicProperty(NATIVE_SHELL_FLAG) === true &&
      loaded.size < 32
    )
      loaded.set(entity.id, entity);
});
system.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id !== "decayed:proc_shell" || !(event.sourceEntity instanceof Player)) return;
  const player = event.sourceEntity;
  try {
    const origin = player.location,
      owner = cache.mainStormDragons
        .filter((e) => isStormHostDragon(e) && e.dimension.id === player.dimension.id)
        .sort(
          (a, b) =>
            (a.location.x - origin.x) ** 2 +
            (a.location.y - origin.y) ** 2 +
            (a.location.z - origin.z) ** 2 -
            ((b.location.x - origin.x) ** 2 +
              (b.location.y - origin.y) ** 2 +
              (b.location.z - origin.z) ** 2),
        )[0];
    if (!owner) throw new Error("No loaded Storm body nearby");
    const [mode, ...args] = event.message.trim().split(/\s+/);
    if (mode === "on") {
      if (!formOf(owner))
        throw new Error(
          `Shell requires an alive final Destroyer (phase 5.5) or final Devour, completed birth and procedural on. Current skin=${owner.getComponent("minecraft:skin_id")?.value}, variant=${owner.getComponent("minecraft:variant")?.value}, phase=${owner.getProperty("decayed:storm_phases")}, active=${owner.getProperty("decayed:proc_active")}, birth=${owner.hasComponent("minecraft:is_chested")}.`,
        );
      if (!records.has(owner.id) && records.size >= 32) throw new Error("Shell capacity reached (32 owners)");
      owner.setDynamicProperty(NATIVE_SHELL_FLAG, true);
      if (loaded.size < 32) loaded.set(owner.id, owner);
      attach(owner);
    } else if (mode === "off") {
      owner.setDynamicProperty(NATIVE_SHELL_FLAG, false);
      remove(owner.id);
      loaded.delete(owner.id);
    } else if (mode === "root") {
      const values = args.map(Number),
        root = values.length === 1 ? [values[0], values[0], values[0]] : values;
      if (root.length !== 3 || !root.every((n) => Number.isFinite(n) && n >= 0.05 && n <= 20))
        throw new Error("root expects one or three scales from 0.05 to 20");
      owner.setDynamicProperty("decayed:native_shell_root", JSON.stringify(root));
    } else if (mode === "inspect") {
      const record = records.get(owner.id);
      if (!record) throw new Error("Enable the shell before inspecting it");
      record.inspect = !record.inspect;
      update(record, system.currentTick);
    } else if (mode === "pause" || mode === "resume")
      owner.setDynamicProperty("decayed:native_shell_paused", mode === "pause");
    else if (mode === "points") {
      const points = Number(args[0]);
      if (args.length !== 1 || !Number.isInteger(points) || points < 0 || points > 2147483647)
        throw new Error("points expects an integer from 0 to 2147483647");
      setProceduralGrowth(owner, points, true);
    } else if (mode !== "status")
      throw new Error("Use on, off, inspect, root <uniform|x y z>, pause, resume, points <raw>, or status");
    const record = records.get(owner.id),
      points = getProceduralState(owner).level,
      enabled = owner.getDynamicProperty(NATIVE_SHELL_FLAG) === true,
      status = {
        revision: 2,
        owner: owner.id,
        enabled,
        form: formOf(owner),
        points,
        visual: record?.visual.id,
        seed: owner.getDynamicProperty("decayed:native_shell_seed"),
        inspect: record?.inspect ?? false,
        state: record?.state,
        note: !enabled
          ? "Shell is OFF. Normal procedural commands affect the legacy body; use /scriptevent decayed:proc_shell on."
          : !formOf(owner)
            ? "Blocked by phase, birth or procedural activation."
            : !record
              ? "No shell actor. Check Content Log and refresh both packs."
              : points === 0
                ? "Zero points: no cubes visible. Use /scriptevent decayed:proc_shell points 10000."
                : "Runtime shell active",
        metrics: NATIVE_SHELL_METRICS,
      };
    player.sendMessage(`[NativeShell] ${JSON.stringify(status)}`);
    console.info(`[NativeShell] ${JSON.stringify(status)}`);
  } catch (error) {
    player.sendMessage(`[NativeShell] ${String(error)}`);
    reportCaughtError("procedural/nativeShell", "development command", error);
  }
});
