import {system} from "@minecraft/server";
import type {Block,BlockCustomComponent,Dimension,Vector3} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {scheduleInterval} from "../core/Scheduler.js";
import {countRuntimeOperation,profileBlockComponent} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {state as blockState,withState} from "../content/blockState.js";
import {queueTerrainCorruption} from "../content/tainted.js";
import {sicknessEnabled} from "./sickness.js";
import {recordSporeScreen} from "./sicknessScreen.js";
import {inSporeMist,SPORE_SPREADER,sporeMistAreas} from "./sporeMist.js";
const pending = new Map<string, { dimension: Dimension; position: Vector3 }>(),
  cooldowns = new Map<string, number>();
let particleCursor = 0,
  nextDetection = 0,
  nextFeedback = 0;
const key = (block: Block) => block.dimension.id + ":" + block.x + "," + block.y + "," + block.z;
const state = (block: Block, name: string) => Number(blockState(block.permutation, name) ?? 0);
const set = (block: Block, name: string, value: number | boolean) => {
  if (blockState(block.permutation, name) !== value) {
    countRuntimeOperation("blockWrites");
    block.setPermutation(withState(block.permutation, name, value));
  }
};
const read = (dimension: Dimension, position: Vector3): Block | undefined => {
  if (!dimension.isChunkLoaded(position)) return;
  countRuntimeOperation("blockQueries");
  const block = dimension.getBlock(position);
  return block?.typeId === SPORE_SPREADER.id ? block : undefined;
};
const enqueue = (block: Block): void => {
  const id = key(block);
  if (sporeMistAreas.has(id)) return;
  set(block, "decayed:pulse", 0);
  set(block, "decayed:active", false);
  const cooldown = state(block, "decayed:cooldown");
  if (cooldown) {
    const until = cooldowns.get(id) ?? system.currentTick + cooldown * 40;
    cooldowns.set(id, until);
    const remaining = Math.max(0, Math.ceil((until - system.currentTick) / 40));
    set(block, "decayed:cooldown", remaining);
    if (remaining) return;
    cooldowns.delete(id);
  }
  if (pending.has(id) || pending.size < SPORE_SPREADER.maxPending)
    pending.set(id, { dimension: block.dimension, position: { ...block.location } });
};
export const sporeSpreaderComponent: BlockCustomComponent = {
  onPlace: ({ block }) => enqueue(block),
  onTick: ({ block }) => enqueue(block),
  onStepOn: ({ block }) => enqueue(block),
  onPlayerBreak: ({ block }) => {
    const id = key(block);
    pending.delete(id);
    sporeMistAreas.delete(id);
    cooldowns.delete(id);
  },
};
system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) =>
  blockComponentRegistry.registerCustomComponent(
    "decayed:spore_spreader",
    profileBlockComponent("biology/sporeSpreader", sporeSpreaderComponent),
  ),
);
export const tickSporeSpreaders = (): void => {
  const tick = system.currentTick,
    enabled = sicknessEnabled();
  for (const [id, area] of sporeMistAreas)
    try {
      const block = read(area.dimension, area.origin);
      if (!block || tick >= area.until || !enabled) {
        if (block) {
          set(block, "decayed:pulse", 0);
          set(block, "decayed:active", false);
          set(block, "decayed:cooldown", 15);
          cooldowns.set(id, tick + SPORE_SPREADER.cooldown);
        }
        sporeMistAreas.delete(id);
        continue;
      }
      set(block, "decayed:pulse", Math.floor((tick - area.start) / 5) % 4);
    } catch (error) {
      sporeMistAreas.delete(id);
      reportCaughtError("biology/sporeSpreader", "update pulse", error, { cooldownTicks: 100 });
    }
  if (enabled && tick >= nextDetection) {
    nextDetection = tick + 10;
    let queries = 0;
    for (const [id, entry] of [...pending]) {
      if (queries++ >= SPORE_SPREADER.queriesPerPass || sporeMistAreas.size >= SPORE_SPREADER.maxActive)
        break;
      pending.delete(id);
      try {
        const block = read(entry.dimension, entry.position);
        if (!block || state(block, "decayed:cooldown")) continue;
        const origin = { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 },
          near = (point: Vector3) =>
            Math.hypot(point.x - origin.x, point.y - origin.y, point.z - origin.z) <= SPORE_SPREADER.radius;
        let occupied = (cache.players ?? []).some(
          (player) => player.isValid && player.dimension.id === entry.dimension.id && near(player.location),
        );
        if (!occupied) {
          countRuntimeOperation("entityQueries");
          occupied = entry.dimension
            .getEntities({
              location: origin,
              maxDistance: SPORE_SPREADER.radius,
              closest: 16,
              excludeFamilies: ["withered", "wither_storm", "decayed_screen", "inanimate"],
            })
            .some(
              (entity) =>
                (entity.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
                !entity.typeId.startsWith("decayed:withered_"),
            );
        }
        if (occupied) {
          set(block, "decayed:active", true);
          set(block, "decayed:cooldown", 15);
          const area = {
            dimension: entry.dimension,
            origin,
            start: tick,
            until: tick + SPORE_SPREADER.duration,
            mistAt: tick,
            sporesAt: tick,
          };
          sporeMistAreas.set(id, area);
          queueTerrainCorruption(
            entry.dimension,
            origin,
            8,
            true,
            "spore",
            true,
            () => sporeMistAreas.get(id) === area && system.currentTick < area.until && sicknessEnabled(),
          );
          entry.dimension.playSound("mob.slime.squish", origin, { volume: 0.8, pitch: 0.6 });
        } else pending.set(id, entry);
      } catch (error) {
        reportCaughtError("biology/sporeSpreader", "detect activation", error, { cooldownTicks: 100 });
      }
    }
  }
  const areas = [...sporeMistAreas.values()];
  let emitted = 0;
  for (let visited = 0; visited < areas.length && emitted < SPORE_SPREADER.particlesPerPass; visited++) {
    const area = areas[particleCursor++ % areas.length];
    if (
      !(cache.players ?? []).some(
        (player) =>
          player.isValid &&
          player.dimension.id === area.dimension.id &&
          Math.hypot(
            player.location.x - area.origin.x,
            player.location.y - area.origin.y,
            player.location.z - area.origin.z,
          ) < 40,
      )
    )
      continue;
    try {
      if (tick >= area.mistAt) {
        countRuntimeOperation("particleSpawns");
        area.dimension.spawnParticle("decayed:spore_mist", area.origin);
        area.mistAt = tick + 40;
        emitted++;
      }
      if (emitted < SPORE_SPREADER.particlesPerPass && tick >= area.sporesAt) {
        countRuntimeOperation("particleSpawns");
        area.dimension.spawnParticle("decayed:spreader_spores", area.origin);
        area.sporesAt = tick + 10;
        emitted++;
      }
    } catch (error) {
      reportCaughtError("biology/sporeSpreader", "emit loaded mist", error, { cooldownTicks: 100 });
    }
  }
  if (tick >= nextFeedback) {
    nextFeedback = tick + 10;
    for (const player of cache.players ?? [])
      if (player.isValid)
        recordSporeScreen(player, enabled && inSporeMist(player.dimension.id, player.location, tick));
  }
  for (const [id, until] of cooldowns) if (tick > until + 1200) cooldowns.delete(id);
};
scheduleInterval("biology/sporeSpreader", "gameplay", tickSporeSpreaders, 5);
