import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { stormSkullDiagnostic } from "../systems/stormSkullLaunch.js";
import { system, world } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { canStormDestroy } from "../systems/stormBlockRules.js";
import { fireStormHeadSkull } from "../systems/WitherCombat.js";
import { beamOrigin, currentHeads, isBeamSource, isHeadActive } from "./source.js";
import { randomInt } from "./math.js";

type Burst = {
  nextBurst: number;
  remaining: number;
  nextShot: number;
  lastTarget?: Vector3;
  history: { tick: number; event: string }[];
};
const bursts = new Map<string, Burst>();
let cursor = 0;
export const HEAD_TERRAIN = {
  burstMin: 120,
  burstMax: 480,
  shotMin: 20,
  shotMax: 60,
  shots: 3,
  range: 96,
  probes: 4,
};
const shotsPerBurst = () =>
  Math.max(
    1,
    Math.min(
      4,
      Math.floor(
        Number(Config.get("stormBehavior.combat.head_terrain.shots_per_burst", HEAD_TERRAIN.shots)) ||
          HEAD_TERRAIN.shots,
      ),
    ),
  );
const record = (state: Burst, event: string) => {
  state.history.push({ tick: system.currentTick, event });
  if (state.history.length > 8) state.history.shift();
};
const terrainTarget = (head: Entity): Vector3 | undefined => {
  const origin = beamOrigin(head),
    dimension = head.dimension;
  if (!dimension.isChunkLoaded(origin)) return;
  const yaw = (head.getRotation().y * Math.PI) / 180;
  for (let i = 0; i < HEAD_TERRAIN.probes; i++) {
    const angle = yaw + ((Math.random() * 2 - 1) * Math.PI) / 3,
      distance = 24 + Math.random() * 60,
      drop = 10 + Math.random() * 60;
    const end = {
      x: origin.x - Math.sin(angle) * distance,
      y: Math.max(dimension.heightRange.min + 1, origin.y - drop),
      z: origin.z + Math.cos(angle) * distance,
    };
    if (!dimension.isChunkLoaded(end)) continue;
    const delta = { x: end.x - origin.x, y: end.y - origin.y, z: end.z - origin.z },
      length = Math.hypot(delta.x, delta.y, delta.z);
    if (length > HEAD_TERRAIN.range) continue;
    const hit =
      (countRuntimeOperation("raycasts"),
      dimension.getBlockFromRay(
        origin,
        { x: delta.x / length, y: delta.y / length, z: delta.z / length },
        { maxDistance: length, includeLiquidBlocks: false, includePassableBlocks: false },
      ));
    if (
      !hit ||
      !dimension.isChunkLoaded(hit.block.location) ||
      hit.block.isLiquid ||
      !canStormDestroy(hit.block)
    )
      continue;
    return {
      x: hit.block.location.x + hit.faceLocation.x,
      y: hit.block.location.y + hit.faceLocation.y,
      z: hit.block.location.z + hit.faceLocation.z,
    };
  }
};
export const headTerrainDiagnostic = (head: Entity) => {
  const state = bursts.get(head.id);
  return {
    skulls: stormSkullDiagnostic(head.id),
    headId: head.id,
    headActive: isHeadActive(head),
    beamActive: isBeamSource(head),
    terrainBurstActive: !!state?.remaining,
    nextTerrainShot: state?.nextShot ?? null,
    nextTerrainBurst: state?.nextBurst ?? null,
    lastTerrainTarget: state?.lastTarget ?? null,
    history: state?.history ?? [],
  };
};
export const tickHeadTerrain = () => {
  const heads = currentHeads(),
    alive = new Set(heads.map((head) => head.id)),
    tick = system.currentTick;
  for (const id of bursts.keys()) if (!alive.has(id)) bursts.delete(id);
  for (const head of heads) {
    if (!isHeadActive(head)) {
      bursts.delete(head.id);
      continue;
    }
    if (!bursts.has(head.id))
      bursts.set(head.id, {
        nextBurst: tick + randomInt(HEAD_TERRAIN.burstMin, HEAD_TERRAIN.burstMax),
        remaining: 0,
        nextShot: 0,
        history: [],
      });
  }
  for (let i = 0; i < Math.min(4, heads.length); i++) {
    const head = heads[cursor++ % heads.length],
      state = bursts.get(head.id);
    if (!state || !isHeadActive(head)) continue;
    if (!state.remaining && tick >= state.nextBurst) {
      state.remaining = shotsPerBurst();
      state.nextShot = tick + randomInt(HEAD_TERRAIN.shotMin, HEAD_TERRAIN.shotMax);
      record(state, "burst");
    }
    if (!state.remaining || tick < state.nextShot) continue;
    state.remaining--;
    state.nextShot = tick + randomInt(HEAD_TERRAIN.shotMin, HEAD_TERRAIN.shotMax);
    if (!state.remaining) state.nextBurst = tick + randomInt(HEAD_TERRAIN.burstMin, HEAD_TERRAIN.burstMax);
    try {
      const target = terrainTarget(head);
      if (target && fireStormHeadSkull(head, target, true)) {
        state.lastTarget = target;
        record(state, "terrain shot");
      } else record(state, "terrain rejected");
    } catch (error) {
      record(state, "terrain unavailable");
      reportCaughtError("storm_head/terrain", "bounded terrain shot", error, { cooldownTicks: 200 });
    }
  }
};
world.beforeEvents.explosion.subscribe(
  profileCallback("storm_head/terrain/event:ExplosionBeforeEventSignal", (event) => {
    if (event.source?.getDynamicProperty("decayed:terrain_shot") === true)
      event.setImpactedBlocks(event.getImpactedBlocks().filter((block) => canStormDestroy(block)));
  }),
);

system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "storm_head/terrain/event:ScriptEventCommandMessageAfterEventSignal",
    ({ id, sourceEntity }) => {
      if (id !== "decayed:head_terrain_diagnose") return;
      for (const head of currentHeads().filter(
        (head) =>
          !sourceEntity ||
          (head.dimension.id === sourceEntity.dimension.id &&
            Math.hypot(
              head.location.x - sourceEntity.location.x,
              head.location.y - sourceEntity.location.y,
              head.location.z - sourceEntity.location.z,
            ) < 160),
      )) {
        const d = headTerrainDiagnostic(head);
        sourceEntity?.runCommand(
          `tellraw @s {"rawtext":[{"text":"Head ${d.headId}: active=${d.headActive}; beam=${d.beamActive}; burst=${d.terrainBurstActive}; nextShot=${d.nextTerrainShot}; nextBurst=${d.nextTerrainBurst}"}]}`,
        );
        console.warn("[Head terrain] " + JSON.stringify(d));
      }
    },
  ),
);
