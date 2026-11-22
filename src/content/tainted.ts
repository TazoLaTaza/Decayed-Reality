import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import {routeOwnedMobDecay} from "../decadence/mobDecay.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { state, withState } from "./blockState.js";
import { BlockPermutation,Direction, GameMode, system, world } from "@minecraft/server";
import {FLESH_VEINS,veinStates} from "../decadence/fleshVeins.js";
import type { Block, BlockCustomComponent, Dimension, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { scheduleInterval, scheduleNextTick } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
const setState = (block: Block, key: string, value: boolean | number): void => {
  if (state(block.permutation, key) !== value) block.setPermutation(withState(block.permutation, key, value));
};
const parts = (block: Block): Block[] => {
  if (!block.typeId.endsWith(":withered_door")) return [block];
  const other = state(block.permutation, "minecraft:multi_block_part") === 1 ? block.below() : block.above();
  return other?.typeId === block.typeId ? [block, other] : [block];
};
const openable = (key: string, gate = false): BlockCustomComponent => ({
  onPlayerInteract: ({ block }) => {
    const open = !!state(block.permutation, key),
      value = gate ? (open ? 0 : 1) : !open;
    for (const part of parts(block)) setState(part, key, value);
    block.dimension.playSound((open ? "close" : "open") + ".wooden_door", block.location);
  },
  onRedstoneUpdate: ({ block, powerLevel }) => {
    const powered = powerLevel > 0;
    if (state(block.permutation, "decayed:powered_bit") === powered) return;
    for (const part of parts(block)) {
      setState(part, "decayed:powered_bit", powered);
      setState(part, key, gate ? (powered ? 1 : 0) : powered);
    }
    block.dimension.playSound((powered ? "open" : "close") + ".wooden_door", block.location);
  },
});
system.beforeEvents.startup.subscribe(
  profileCallback("content/tainted/event:StartupBeforeEventSignal", ({ blockComponentRegistry: r }) => {
    r.registerCustomComponent(
      "decayed:pulse",
      profileBlockComponent("content/tainted/pulse", {
        onTick: ({ block }) => {
          if (block.typeId === "decayed:pulse") {
            block.setType("minecraft:air");
            countRuntimeOperation("blockWrites");
          }
        },
      }),
    );
    r.registerCustomComponent(
      "decayed:door",
      profileBlockComponent("content/tainted/block:decayed:door", openable("decayed:open_bit")),
    );
    r.registerCustomComponent(
      "decayed:trapdoor",
      profileBlockComponent("content/tainted/block:decayed:trapdoor", openable("decayed:open_bit")),
    );
    r.registerCustomComponent(
      "decayed:fence_gate",
      profileBlockComponent(
        "content/tainted/block:decayed:fence_gate",
        openable("decayed:gate_open_bit", true),
      ),
    );
    r.registerCustomComponent(
      "decayed:button",
      profileBlockComponent("content/tainted/block:decayed:button", {
        beforeOnPlayerPlace: (e) => {
          if (state(e.permutationToPlace, "minecraft:block_face") === "down")
            e.permutationToPlace = withState(e.permutationToPlace, "decayed:placed_down", true);
        },
        onPlayerInteract: ({ block }) => {
          if (state(block.permutation, "decayed:button_pressed_bit")) return;
          setState(block, "decayed:button_pressed_bit", true);
          block.dimension.playSound("random.click", block.location);
        },
        onTick: ({ block }) => {
          if (!state(block.permutation, "decayed:button_pressed_bit")) return;
          setState(block, "decayed:button_pressed_bit", false);
          block.dimension.playSound("random.click", block.location, { pitch: 0.5 });
        },
      }),
    );
    r.registerCustomComponent(
      "decayed:pressure_plate",
      profileBlockComponent("content/tainted/block:decayed:pressure_plate", {
        onTick: ({ block }) => {
          const location = {
            x: block.location.x + 0.5,
            y: block.location.y + 0.1,
            z: block.location.z + 0.5,
          };
          const occupied = (countRuntimeOperation("entityQueries"),
          block.dimension.getEntities({ location, maxDistance: 0.7 })).some(
            (e) =>
              !e.getComponent("minecraft:type_family")?.hasTypeFamily("inanimate") &&
              (!block.typeId.includes("stone") || e.typeId !== "minecraft:item"),
          );
          setState(block, "decayed:powered_bit", occupied);
        },
      }),
    );
    r.registerCustomComponent(
      "decayed:block_connection",
      profileBlockComponent("content/tainted/block:decayed:block_connection", {
        onTick: ({ block }) => {
          let p = block.permutation,
            changed = false;
          const wall = block.typeId.endsWith("_wall"),
            prefix = wall ? "decayed:wall_connection_type_" : "decayed:connection_";
          for (const direction of ["north", "south", "east", "west"] as const) {
            const neighbor = block[direction]();
            const connected =
              !!neighbor &&
              ((!neighbor.isAir &&
                !neighbor.isLiquid &&
                !neighbor.typeId.includes("torch") &&
                !neighbor.typeId.includes("flower") &&
                !neighbor.typeId.includes("grass")) ||
                neighbor.typeId === block.typeId ||
                neighbor.typeId.endsWith("_wall") ||
                neighbor.typeId.endsWith("_fence"));
            if (state(p, prefix + direction) !== connected) {
              p = withState(p, prefix + direction, connected);
              changed = true;
            }
          }
          if (wall && state(p, "decayed:wall_post_bit") !== true) {
            p = withState(p, "decayed:wall_post_bit", true);
            changed = true;
          }
          if (changed) block.setPermutation(p);
        },
      }),
    );
    r.registerCustomComponent(
      "decayed:slab_beforeplace",
      profileBlockComponent("content/tainted/block:decayed:slab_beforeplace", {
        beforeOnPlayerPlace: (e) => {
          const { player, block, face } = e;
          if (!player) return;
          const offset = {
            x: face === Direction.East ? -1 : face === Direction.West ? 1 : 0,
            y: face === Direction.Up ? -1 : face === Direction.Down ? 1 : 0,
            z: face === Direction.South ? -1 : face === Direction.North ? 1 : 0,
          };
          const target = block.offset(offset),
            type = e.permutationToPlace.type.id;
          if (!target || target.typeId !== type || state(target.permutation, "decayed:is_double")) return;
          const half = state(target.permutation, "minecraft:vertical_half");
          if (!((face === Direction.Up && half === "bottom") || (face === Direction.Down && half === "top")))
            return;
          e.cancel = true;
          const slot = player.selectedSlotIndex;
          scheduleNextTick("content/tainted/slab", "gameplay", () => {
            if (!player.isValid || target.typeId !== type || state(target.permutation, "decayed:is_double"))
              return;
            const inventory = player.getComponent("minecraft:inventory")?.container,
              item = inventory?.getItem(slot);
            if (!inventory || item?.typeId !== type || slot !== player.selectedSlotIndex) return;
            target.setPermutation(withState(target.permutation, "decayed:is_double", true));
            target.setWaterlogged(false);
            if (player.getGameMode() !== GameMode.Creative) {
              if (item.amount === 1) inventory.setItem(slot);
              else {
                item.amount--;
                inventory.setItem(slot, item);
              }
            }
          });
        },
      }),
    );
    r.registerCustomComponent(
      "decayed:torch_particle",
      profileBlockComponent("content/tainted/block:decayed:torch_particle", {
        onTick: ({ block }) =>
          block.dimension.spawnParticle("decayed:withered_torch", {
            x: block.location.x + 0.5,
            y: block.location.y + 0.75,
            z: block.location.z + 0.5,
          }),
      }),
    );
  }),
);
export const corruptionMap: Readonly<Record<string, string>> = {
  "minecraft:stone": "decayed:withered_stone",
  "minecraft:cobblestone": "decayed:withered_cobblestone",
  "minecraft:dirt": "decayed:withered_dirt",
  "minecraft:sand": "decayed:decayed_sand",
  "minecraft:oak_planks": "decayed:withered_planks",
  "minecraft:glass": "decayed:withered_glass",
  "minecraft:sandstone": "decayed:withered_sandstone",
};

const decayedGround: Readonly<Record<string, string>> = {
  "minecraft:grass": "decayed:decayed_grass",
  "minecraft:grass_block": "decayed:decayed_grass",
  "minecraft:dirt": "decayed:decayed_dirt",
  "minecraft:coarse_dirt": "decayed:decayed_dirt",
  "minecraft:rooted_dirt": "decayed:decayed_dirt",
  "minecraft:podzol": "decayed:decayed_dirt",
  "minecraft:mycelium": "decayed:decayed_grass",
  "minecraft:stone": "decayed:decayed_stone",
  "minecraft:cobblestone": "decayed:decayed_cobblestone",
  "minecraft:sand": "decayed:decayed_sand",
  "minecraft:red_sand": "decayed:decayed_sand",
  "minecraft:moss_block": "decayed:decayed_grass",
  "minecraft:sandstone": "decayed:decayed_sandstone",
};
const mobGround = new Set([
  ...Object.keys(decayedGround),
  ...Object.values(decayedGround),
  "minecraft:gravel",
  "minecraft:clay",
  "minecraft:mud",
]);
const sporeGround: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Object.entries(corruptionMap).filter(([, target]) => target.startsWith("decayed:withered_")),
  ),
  "minecraft:grass": "decayed:withered_grass",
  "minecraft:grass_block": "decayed:withered_grass",
  "minecraft:coarse_dirt": "decayed:withered_dirt",
  "minecraft:rooted_dirt": "decayed:withered_dirt",
  "minecraft:podzol": "decayed:withered_dirt",
  "minecraft:mycelium": "decayed:withered_grass",
  "minecraft:gravel": "decayed:withered_gravel",
  "minecraft:clay": "decayed:withered_clay",
  "minecraft:mud": "decayed:withered_mud",
  "minecraft:moss_block": "decayed:withered_moss_block",
};
const sporeSupports = new Set(Object.values(sporeGround));
export type MobTerrainCue = "trail" | "footstep" | "hurt" | "death" | "sickened" | "spore";
type CorruptionJob = {
  dimension: Dimension;
  center: Vector3;
  radius: number;
  cursor: number;
  withered: boolean;
  cue: MobTerrainCue;
  active?: () => boolean;
};
const corruptionJobs: CorruptionJob[] = [];
export const corruptTerrainBlock = (block: Block): boolean => {
  if (!world.gameRules.mobGriefing) return false;
  const target = corruptionMap[block.typeId];
  if (!target) return false;
  block.setType(target);
  return true;
};
export const queueTerrainCorruption = (
  dimension: Dimension,
  location: Vector3,
  radius = 3,
  withered = false,
  cue: MobTerrainCue = "trail",
  localOnly = false,
  active?: () => boolean,
): boolean => {
  if (cue === "spore" && !active?.()) return false;
  if (corruptionJobs.length >= 8)
    for (let i = corruptionJobs.length - 1; i >= 0; i--)
      if (corruptionJobs[i].active?.() === false) corruptionJobs.splice(i, 1);
  if (
    !world.gameRules.mobGriefing ||
    corruptionJobs.length >= 8 ||
    !Number.isInteger(radius) ||
    radius < 0 ||
    radius > 8
  )
    return false;
  if (![location.x, location.y, location.z].every(Number.isFinite)) return false;
  const center = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) };
  if (withered && !localOnly) {
    const owned = routeOwnedMobDecay(dimension, center, radius, cue);
    if (owned !== undefined) return owned;
  }
  if (
    withered &&
    corruptionJobs.some(
      (job) =>
        job.withered &&
        job.cue === cue &&
        job.dimension.id === dimension.id &&
        job.center.x === center.x &&
        job.center.y === center.y &&
        job.center.z === center.z,
    )
  )
    return false;
  corruptionJobs.push({ dimension, center, radius, cursor: 0, withered, cue, active });
  return true;
};
const processCorruptionJobs = (budget: number): number => {
  let scans = 0;
  while (budget > 0 && corruptionJobs.length && scans++ < 128) {
    const job = corruptionJobs.shift()!;
    if (job.active && !job.active()) continue;
    // 131 is coprime to every supported odd width, so short bursts sample the whole sphere.
    const width = job.radius * 2 + 1,
      volume = !job.withered || job.cue === "spore",
      cursor = job.cursor++,
      index = job.cue === "spore" ? (cursor * 131) % width ** 3 : cursor,
      x = (index % width) - job.radius,
      y = volume ? (Math.floor(index / width) % width) - job.radius : 0,
      z = Math.floor(index / (volume ? width * width : width)) - job.radius;
    const selected =
      x * x + y * y + z * z <= job.radius * job.radius && (job.cue !== "spore" || Math.random() < 0.25);
    if (job.cue !== "spore" || selected) budget--;
    const pos = { x: job.center.x + x, y: job.center.y + y, z: job.center.z + z };
    if (
      selected &&
      pos.y >= job.dimension.heightRange.min &&
      pos.y < job.dimension.heightRange.max &&
      job.dimension.isChunkLoaded(pos)
    )
      try {
        const block = (countRuntimeOperation("blockQueries"), job.dimension.getBlock(pos));
        if (block && job.withered) {
          const target =
              job.cue === "spore"
                ? (sporeGround[block.typeId] ??
                  sporeGround["minecraft:" + block.typeId.replace("decayed:decayed_", "")])
                : decayedGround[block.typeId],
            above = { ...pos, y: pos.y + 1 };
          if (
            (mobGround.has(block.typeId) ||
              (job.cue === "spore" && (!!target || sporeSupports.has(block.typeId)))) &&
            !block.isWaterlogged &&
            !block.getComponent("minecraft:inventory") &&
            above.y < job.dimension.heightRange.max &&
            job.dimension.isChunkLoaded(above)
          ) {
            const layer = (countRuntimeOperation("blockQueries"), job.dimension.getBlock(above));
            const exposed =
              !!layer &&
              (layer.isAir ||
                layer.typeId === FLESH_VEINS ||
                (job.cue === "footstep" && layer.typeId === "decayed:withering_root_patch") ||
                ["minecraft:short_grass", "minecraft:tallgrass", "minecraft:fern"].includes(layer.typeId));
            if (layer && (exposed || job.cue === "spore")) {
              const decoration = FLESH_VEINS;
              const convert =
                  !!target &&
                  (job.cue === "spore" ||
                    (job.cue === "footstep" || job.cue === "death"
                      ? x * x + z * z <= 1
                      : job.cue === "trail" &&
                        Math.abs(Math.imul(pos.x, 73856093) ^ Math.imul(pos.z, 19349663)) % 5 === 0)),
                decorate =
                  exposed &&
                  (job.cue !== "footstep" || (x === 0 && z === 0)) &&
                  (job.cue !== "spore" || x * x + (y + 1) ** 2 + z * z <= job.radius * job.radius) &&
                  layer.typeId !== decoration;
              if (convert && decorate && budget === 0) {
                job.cursor--;
                corruptionJobs.push(job);
                return budget;
              }
              if (convert) block.setType(target);
              if (decorate) {
                if (convert) budget--;
                layer.setPermutation(BlockPermutation.resolve(decoration, veinStates(1)));
              }
            }
          }
        } else if (block) corruptTerrainBlock(block);
      } catch (error) {
        reportCaughtError("content/tainted", "process requested terrain corruption", error);
      }
    if (job.cursor < width ** (volume ? 3 : 2)) corruptionJobs.push(job);
  }
  return budget;
};
scheduleInterval(
  "content/tainted/corruption",
  "gameplay",
  () => {
    if (!world.gameRules.mobGriefing) return;
    let budget = 8;
    if (corruptionJobs.length) budget -= 4 - processCorruptionJobs(4);
    for (const storm of cache.mainStormDragons) {
      if (!budget || !storm.isValid || !storm.hasTag("decayed:withered_corruption")) continue;
      const state = storm.getProperty("decayed:storm_cycles");
      if (state !== "destroyer" && state !== "devour") continue;
      if (
        !(countRuntimeOperation("entityQueries"),
        storm.dimension.getPlayers({ location: storm.location, maxDistance: 64 })).length
      )
        continue;
      for (let i = 0; i < 2 && budget > 0; i++, budget--)
        try {
          const pos = {
            x: Math.floor(storm.location.x) + Math.floor(Math.random() * 17) - 8,
            y: Math.floor(storm.location.y) - Math.floor(Math.random() * 9),
            z: Math.floor(storm.location.z) + Math.floor(Math.random() * 17) - 8,
          };
          const block = (countRuntimeOperation("blockQueries"), storm.dimension.getBlock(pos));
          if (!block) continue;
          corruptTerrainBlock(block);
        } catch (error) {
          reportCaughtError("content/tainted", "convert loaded terrain", error);
        }
    }
    processCorruptionJobs(budget);
  },
  20,
);
