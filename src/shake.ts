import { countRuntimeOperation,setRuntimeGauge } from "./core/RuntimePerformance.js";
import { profileCallback } from "./core/RuntimePerformance.js";
import { system,world } from "@minecraft/server";
import type { Dimension,Vector3,Player,Entity } from "@minecraft/server";
import { cache } from "./clusters/cache.js";
import { getSchedulerHealth,scheduleInterval } from "./core/Scheduler.js";
import { reportCaughtError } from "./core/diagnostics.js";
import { nearbyStorm } from "./biology/context.js";
import { crumblingBlocks,distanceSquared } from "./biology/rules.js";
import { spawnCrumblingBlock } from "./biology/crumbling.js";
import {isRumbleBlock,spawnRumbleCluster} from "./clusters/rumbleClusters.js";
type Candidate = {
  stormId?: string;
  manual?: true;
  release?: Vector3;
  dimension: Dimension;
  location: Vector3;
  type: string;
  states: string;
  ready: number;
  playerId: string;
};
const queue: Candidate[] = [],
  cooldowns = new Map<string, number>();
export const CAVE_RUMBLE_RULES = { stormRadius: 330 } as const;
const caveStorm = (player: Entity) => {
  if (!player.isValid || player.dimension.id !== "minecraft:overworld") return;
  const storm = nearbyStorm(player, CAVE_RUMBLE_RULES.stormRadius);
  if (!storm) return;
  countRuntimeOperation("blockQueries");
  let top = player.dimension.getTopmostBlock(player.location);
  const liquid = top?.isLiquid === true;
  if (top && (top.isAir || top.isLiquid)) {
    countRuntimeOperation("raycasts");
    top = player.dimension.getBlockFromRay(
      { x: player.location.x, y: top.y + 0.5, z: player.location.z },
      { x: 0, y: -1, z: 0 },
      {
        maxDistance: top.y - player.dimension.heightRange.min + 0.5,
        includeLiquidBlocks: false,
        includePassableBlocks: true,
      },
    )?.block;
  }
  if (!top || (liquid && player.location.y >= top.y)) return;
  return storm;
};
export const triggerRumble = (player: Player, intensity = 2, radius = 16): number => {
  if (
    !Number.isInteger(intensity) ||
    intensity < 1 ||
    intensity > 4 ||
    !Number.isFinite(radius) ||
    radius < 4 ||
    radius > 32
  )
    throw Error("Rumble intensity must be 1..4 and radius 4..32.");
  if (!player.isValid || !world.gameRules.mobGriefing) return 0;
  const origin = player.getHeadLocation();
  let added = 0;
  for (let i = 0; i < (getSchedulerHealth().pressure >= 2 ? 2 : intensity * 2) && queue.length < 32; i++) {
    const angle = ((i + Math.random() * 0.35) * Math.PI * 2) / (intensity * 2),
      ray =
        i % 2
          ? { x: Math.cos(angle) * 0.943858, y: 0.33035, z: Math.sin(angle) * 0.943858 }
          : { x: 0, y: 1, z: 0 },
      from =
        i === 0 || i % 2
          ? origin
          : {
              x: origin.x + Math.round(Math.cos(angle) * radius * 0.35),
              y: origin.y,
              z: origin.z + Math.round(Math.sin(angle) * radius * 0.35),
            };
    countRuntimeOperation("raycasts");
    const block = player.dimension.getBlockFromRay(from, ray, {
      maxDistance: radius,
      includeLiquidBlocks: true,
    })?.block;
    if (
      !block ||
      block.isLiquid ||
      block.isWaterlogged ||
      !crumblingBlocks.has(block.typeId) ||
      queue.some(
        (c) => c.dimension.id === block.dimension.id && distanceSquared(c.location, block.location) === 0,
      )
    )
      continue;
    let release: Vector3 | undefined;
    if (!block.below()?.isAir) {
      for (const offset of [
        { x: 1, z: 0 },
        { x: -1, z: 0 },
        { x: 0, z: 1 },
        { x: 0, z: -1 },
      ]) {
        const p = { x: block.x + offset.x, y: block.y, z: block.z + offset.z },
          opening = block.dimension.getBlock(p);
        if (opening?.isAir && opening.below()?.isAir) {
          release = p;
          break;
        }
      }
      if (!release) continue;
    }
    queue.push({
      manual: true,
      ...(release ? { release } : {}),
      dimension: block.dimension,
      location: { ...block.location },
      type: block.typeId,
      states: JSON.stringify(block.permutation.getAllStates()),
      ready: system.currentTick + 10 + i * 8,
      playerId: player.id,
    });
    added++;
  }
  if (added) {
    player.playSound("decayed.bio.ambient.world.rumble", { volume: 1, pitch: 0.9 });
    player.runCommand("camerashake add @s 0.17 3 positional");
  }
  return added;
};
type Burst = {
  playerId: string;
  stormId: string;
  remaining: number;
  attempts: number;
  expires: number;
  origin: Vector3;
  dimension: Dimension;
};
const bursts = new Map<string, Burst>();
scheduleInterval(
  "shake",
  "background",
  () => {
    if (getSchedulerHealth().pressure >= 2) return;
    for (const player of cache.players ?? []) {
      try {
        const elapsed = system.currentTick - (cooldowns.get(player.id) ?? 0);
        if (elapsed < 100) continue;
        const storm = caveStorm(player);
        if (!storm || elapsed < 20 * (5 + Math.random() * 23)) continue;
        cooldowns.set(player.id, system.currentTick);
        if (world.gameRules.mobGriefing && !bursts.has(player.id) && bursts.size < 32)
          bursts.set(player.id, {
            playerId: player.id,
            stormId: storm.id,
            remaining: Math.floor(48 + Math.random() * 48),
            attempts: 0,
            expires: system.currentTick + 600,
            origin: { ...player.location },
            dimension: player.dimension,
          });
        player.playSound("ambient.world.rumble");
        player.runCommand("camerashake stop @s");
        for (let duration = 1; duration <= 5; duration++)
          player.runCommand("camerashake add @s 0.1 " + duration.toFixed(1) + " positional");
      } catch (error) {
        reportCaughtError("shake", "reference cave warning", error);
      }
    }
  },
  1,
);
scheduleInterval(
  "biology/crumbling",
  "gameplay",
  () => {
    if (!world.gameRules.mobGriefing) {
      queue.length = 0;
      bursts.clear();
      return;
    }
    const pressured = getSchedulerHealth().pressure >= 2;
    if (!pressured)
      for (let probe = 0; probe < 8 && bursts.size && queue.length < 32; probe++) {
        const [id, burst] = bursts.entries().next().value!;
        bursts.delete(id);
        const player = world.getEntity(id),
          storm = world.getEntity(burst.stormId);
        if (
          !player?.isValid ||
          !storm?.isValid ||
          player.dimension.id !== burst.dimension.id ||
          storm.dimension.id !== burst.dimension.id ||
          system.currentTick > burst.expires ||
          caveStorm(player)?.id !== burst.stormId
        )
          continue;
        try {
          const radius = 32 + Math.random() * 16,
            p = {
              x: burst.origin.x + (Math.random() * 2 - 1) * radius,
              y: Math.max(
                burst.dimension.heightRange.min + 1,
                Math.min(
                  burst.dimension.heightRange.max - 1,
                  burst.origin.y + (Math.random() - 0.5) * radius,
                ),
              ),
              z: burst.origin.z + (Math.random() * 2 - 1) * radius,
            };
          countRuntimeOperation("blockQueries");
          const air = burst.dimension.isChunkLoaded(p) ? burst.dimension.getBlock(p) : undefined;
          if (air?.isAir) {
            burst.remaining--;
            burst.attempts = 0;
            const from = { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y + 2), z: Math.floor(p.z) + 0.5 },
              distance = Math.min(319, burst.dimension.heightRange.max - 1) - from.y;
            countRuntimeOperation("raycasts");
            let block =
                distance > 0
                  ? burst.dimension.getBlockFromRay(
                      from,
                      { x: 0, y: 1, z: 0 },
                      { maxDistance: distance, includeLiquidBlocks: true, includePassableBlocks: true },
                    )?.block
                  : undefined,
              release: Vector3 | undefined;
            if (!block) {
              countRuntimeOperation("blockQueries");
              const top = burst.dimension.getTopmostBlock(p);
              if (
                top &&
                top.y <= player.location.y &&
                top.y + 3 < burst.dimension.heightRange.max &&
                burst.dimension.isChunkLoaded(top.location)
              ) {
                const above = burst.dimension.getBlock({ ...top.location, y: top.y + 1 }),
                  opening = burst.dimension.getBlock({ ...top.location, y: top.y + 2 });
                if (above?.isAir && opening?.isAir) {
                  block = top;
                  release = { ...top.location, y: top.y + 2 };
                }
              }
            }
            if (
              block &&
              !block.isLiquid &&
              !block.isWaterlogged &&
              isRumbleBlock(block.typeId) &&
              (release || block.below()?.isAir) &&
              Math.random() <= 0.7 &&
              !queue.some(
                (c) =>
                  c.dimension.id === burst.dimension.id && distanceSquared(c.location, block.location) === 0,
              )
            )
              queue.push({
                ...(release ? { release } : {}),
                stormId: burst.stormId,
                dimension: burst.dimension,
                location: { ...block.location },
                type: block.typeId,
                states: JSON.stringify(block.permutation.getAllStates()),
                ready: system.currentTick + 5,
                playerId: id,
              });
          } else if (++burst.attempts >= 800) {
            burst.remaining--;
            burst.attempts = 0;
          }
        } catch (error) {
          reportCaughtError("shake", "resume reference ceiling sample", error);
          burst.remaining--;
        }
        if (burst.remaining > 0) bursts.set(id, burst);
      }
    for (let i = 0; i < (pressured ? 1 : 2) && queue.length; i++) {
      const index = queue.findIndex((c) => c.ready <= system.currentTick && (!pressured || c.manual));
      if (index < 0) break;
      const candidate = queue.splice(index, 1)[0];
      if (system.currentTick - candidate.ready > 200) continue;
      try {
        const player = world.getEntity(candidate.playerId);
        if (
          !player?.isValid ||
          player.dimension.id !== candidate.dimension.id ||
          distanceSquared(player.location, candidate.location) > 96 * 96 ||
          (!candidate.manual && caveStorm(player)?.id !== candidate.stormId)
        )
          continue;
        const block =
          (countRuntimeOperation("blockQueries"), candidate.dimension.getBlock(candidate.location));
        if (
          block?.typeId === candidate.type &&
          JSON.stringify(block.permutation.getAllStates()) === candidate.states
        )
          if (!spawnRumbleCluster(block, candidate.release))
            spawnCrumblingBlock(block, !!candidate.release, undefined, undefined, candidate.release);
      } catch (error) {
        reportCaughtError("biology/crumbling", "recheck queued ceiling", error);
      }
    }
    setRuntimeGauge("shake", "queueDepth", queue.length + bursts.size);
  },
  5,
);
world.afterEvents.playerLeave.subscribe(
  profileCallback("shake/event:PlayerLeaveAfterEventSignal", ({ playerId }) => {
    cooldowns.delete(playerId);
    bursts.delete(playerId);
  }),
);
