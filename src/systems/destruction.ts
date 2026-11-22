import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { BlockPermutation, BlockVolume, system } from "@minecraft/server";
import type { Block, Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isActiveMainStorm } from "../clusters/clusterUtils.js";
import { Config } from "../customComponents/config.js";
import { onStormTrigger, registerTickTask } from "../ticking/TickBus.js";
import { canStormDestroy as canEat, excludedStormBlocks as excludedTypes, getStormBlockFilters } from "./stormBlockRules.js";
import { StormAI } from "./stormAI.js";

type StormGroup = "classic" | "huge" | "devour";
type GroupConfig = { radius: number; maxBites: number; columnHeight: number; scanDepth: number };
type DestructionConfig = {
  enabled: boolean;
  overworldOnly: boolean;
  tick: number;
  scanStep: number;
  scanStartOffset: number;
  worldMinY: number;
  maxRadius: number;
  attemptsPerBite: number;
  particle: { enabled: boolean; id: string; chance: number };
  filters: {
    eatObsidian: boolean;
    eatLiquids: boolean;
    eatBedrock: boolean;
    eatCmdBlocks: boolean;
    eatBarrier: boolean;
    eatStructureBlocks: boolean;
  };
  groups: Record<StormGroup, GroupConfig>;
  ai: {
    enabled: boolean;
    aggressive: { bitesMult: number };
    defensive: { bitesMult: number };
    siege: { radiusMult: number; bitesMult: number };
    useStormAI: boolean;
    alertnessRadiusScale: number;
    alertnessBitesScale: number;
  };
};
type MaskPoint = { dx: number; dz: number; distanceSquared: number };

const defaults: DestructionConfig = {
  enabled: false,
  overworldOnly: true,
  tick: 6,
  scanStep: 2,
  scanStartOffset: -10,
  worldMinY: -64,
  maxRadius: 28,
  attemptsPerBite: 20,
  particle: { enabled: true, id: "decayed:storm_cluster_fake", chance: 0.25 },
  filters: {
    eatObsidian: false,
    eatLiquids: false,
    eatBedrock: false,
    eatCmdBlocks: false,
    eatBarrier: false,
    eatStructureBlocks: false,
  },
  groups: {
    classic: { radius: 14, maxBites: 4, columnHeight: 3, scanDepth: 40 },
    huge: { radius: 21, maxBites: 6, columnHeight: 3, scanDepth: 48 },
    devour: { radius: 28, maxBites: 8, columnHeight: 3, scanDepth: 56 },
  },
  ai: {
    enabled: true,
    aggressive: { bitesMult: 1.3 },
    defensive: { bitesMult: 0.5 },
    siege: { radiusMult: 1.5, bitesMult: 1.5 },
    useStormAI: true,
    alertnessRadiusScale: 0,
    alertnessBitesScale: 0,
  },
};
let cached: DestructionConfig | undefined,
  nextConfigTick = -1,
  maskRadius = 0,
  mask: MaskPoint[] = [];
const proceduralOverrides = new Map<string, { enabled: boolean; scale: number }>();

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const numberValue = (key: string, fallback: number, min = -Infinity, max = Infinity): number => {
  const value = Number(Config.get(key, fallback));
  return Number.isFinite(value) ? clamp(value, min, max) : fallback;
};
const boolValue = (key: string, fallback: boolean): boolean => Config.get(key, fallback) !== false;
const integerValue = (key: string, fallback: number, min = -Infinity, max = Infinity): number =>
  Math.floor(numberValue(key, fallback, min, max));
const randomInt = (min: number, max: number): number => min + Math.floor(Math.random() * (max - min + 1));
const biteSize = (): { x: number; z: number } => {
  const roll = Math.random();
  return roll < 0.8
    ? { x: 1, z: 1 }
    : roll < 0.9
      ? { x: 2, z: 2 }
      : Math.random() < 0.5
        ? { x: 3, z: 1 }
        : { x: 1, z: 3 };
};

const getConfig = (): DestructionConfig => {
  if (cached && system.currentTick < nextConfigTick) return cached;
  nextConfigTick = system.currentTick + 40;
  cached = {
    enabled: boolValue("stormBehavior.destruction.enabled", defaults.enabled),
    overworldOnly: boolValue("stormBehavior.destruction.overworld_only", defaults.overworldOnly),
    tick: integerValue("stormBehavior.destruction.tick_interval", defaults.tick, 1, 80),
    scanStep: integerValue("stormBehavior.destruction.scan_step", defaults.scanStep, 1, 16),
    scanStartOffset: integerValue(
      "stormBehavior.destruction.scan_start_offset",
      defaults.scanStartOffset,
      -64,
      64,
    ),
    worldMinY: integerValue("stormBehavior.destruction.world_min_y", defaults.worldMinY, -128, 0),
    maxRadius: integerValue("stormBehavior.destruction.max_radius", defaults.maxRadius, 4, 64),
    attemptsPerBite: integerValue(
      "stormBehavior.destruction.attempts_per_bite",
      defaults.attemptsPerBite,
      1,
      80,
    ),
    particle: {
      enabled: boolValue("stormBehavior.destruction.particle.enabled", defaults.particle.enabled),
      id: String(
        Config.get("stormBehavior.destruction.particle.id", defaults.particle.id) ?? defaults.particle.id,
      ),
      chance: numberValue("stormBehavior.destruction.particle.chance", defaults.particle.chance, 0, 1),
    },
    filters: getStormBlockFilters(),
    groups: {
      classic: {
        radius: numberValue(
          "stormBehavior.destruction.groups.classic.radius",
          defaults.groups.classic.radius,
        ),
        maxBites: numberValue(
          "stormBehavior.destruction.groups.classic.max_bites",
          defaults.groups.classic.maxBites,
        ),
        columnHeight: numberValue(
          "stormBehavior.destruction.groups.classic.column_height",
          defaults.groups.classic.columnHeight,
        ),
        scanDepth: numberValue(
          "stormBehavior.destruction.groups.classic.scan_depth",
          defaults.groups.classic.scanDepth,
        ),
      },
      huge: {
        radius: numberValue("stormBehavior.destruction.groups.huge.radius", defaults.groups.huge.radius),
        maxBites: numberValue(
          "stormBehavior.destruction.groups.huge.max_bites",
          defaults.groups.huge.maxBites,
        ),
        columnHeight: numberValue(
          "stormBehavior.destruction.groups.huge.column_height",
          defaults.groups.huge.columnHeight,
        ),
        scanDepth: numberValue(
          "stormBehavior.destruction.groups.huge.scan_depth",
          defaults.groups.huge.scanDepth,
        ),
      },
      devour: {
        radius: numberValue("stormBehavior.destruction.groups.devour.radius", defaults.groups.devour.radius),
        maxBites: numberValue(
          "stormBehavior.destruction.groups.devour.max_bites",
          defaults.groups.devour.maxBites,
        ),
        columnHeight: numberValue(
          "stormBehavior.destruction.groups.devour.column_height",
          defaults.groups.devour.columnHeight,
        ),
        scanDepth: numberValue(
          "stormBehavior.destruction.groups.devour.scan_depth",
          defaults.groups.devour.scanDepth,
        ),
      },
    },
    ai: {
      enabled: boolValue("stormBehavior.destruction.ai.enabled", defaults.ai.enabled),
      aggressive: {
        bitesMult: numberValue(
          "stormBehavior.destruction.ai.aggressive.bites_mult",
          defaults.ai.aggressive.bitesMult,
        ),
      },
      defensive: {
        bitesMult: numberValue(
          "stormBehavior.destruction.ai.defensive.bites_mult",
          defaults.ai.defensive.bitesMult,
        ),
      },
      siege: {
        radiusMult: numberValue(
          "stormBehavior.destruction.ai.siege.radius_mult",
          defaults.ai.siege.radiusMult,
        ),
        bitesMult: numberValue("stormBehavior.destruction.ai.siege.bites_mult", defaults.ai.siege.bitesMult),
      },
      useStormAI: boolValue("stormBehavior.destruction.ai.use_stormai", defaults.ai.useStormAI),
      alertnessRadiusScale: numberValue(
        "stormBehavior.destruction.ai.alertness_radius_scale",
        defaults.ai.alertnessRadiusScale,
        0,
        2,
      ),
      alertnessBitesScale: numberValue(
        "stormBehavior.destruction.ai.alertness_bites_scale",
        defaults.ai.alertnessBitesScale,
        0,
        4,
      ),
    },
  };
  return cached;
};

const buildMask = (radius: number): MaskPoint[] => {
  const out: MaskPoint[] = [],
    r2 = radius * radius;
  for (let x = -radius; x <= radius; x++)
    for (let z = -radius; z <= radius; z++) {
      const distanceSquared = x * x + z * z;
      if (!distanceSquared || distanceSquared > r2) continue;
      out.push({ dx: x, dz: z, distanceSquared });
    }
  out.sort((a, b) => a.distanceSquared - b.distanceSquared);
  return out;
};
const ensureMask = (radius: number): void => {
  if (radius === maskRadius && mask.length) return;
  maskRadius = radius;
  mask = buildMask(radius);
};
const groupFor = (entity: Entity): StormGroup | undefined => {
  let skin = 0,
    variant = 0;
  try {
    skin = Number(entity.getComponent("minecraft:skin_id")?.value ?? 0);
    variant = Number(entity.getComponent("minecraft:variant")?.value ?? 0);
  } catch (error) {
    reportCaughtError(
      "systems/destruction",
      'skin=Number(entity.getComponent("minecraft:skin_id")?.value??0);variant=Number(entity.getComponent("minecraft:variant")?.value??0) at source line 39',
      error,
    );
  }
  if (skin === 1 && variant >= 1 && variant <= 9) return "classic";
  if (skin === 1 && variant >= 10 && variant <= 12) return "huge";
  if (skin === 3 && variant >= 16 && variant <= 22) return "devour";
  return undefined;
};
const proceduralScale = (entity: Entity): number => {
  const value = proceduralOverrides.get(entity.id);
  if (value?.enabled) return value.scale;
  try {
    const scale =
      (countRuntimeOperation("dynamicReads"),
      entity.getDynamicProperty("decayed:procedural_destruction_scale"));
    return typeof scale === "number" && Number.isFinite(scale) ? clamp(scale, 0.25, 8) : 1;
  } catch (error) {
    reportCaughtError(
      "systems/destruction",
      'const scale=entity.getDynamicProperty("decayed:procedural_destruction_scale");return typeof scale==="number"&&Number.isFinite(scale)?clamp(s at source line 42',
      error,
    );
    return 1;
  }
};
const proceduralEnabled = (entity: Entity): boolean => {
  const value = proceduralOverrides.get(entity.id);
  if (value) return value.enabled;
  try {
    return (
      (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty("decayed:procedural_destruction")) ===
      true
    );
  } catch (error) {
    reportCaughtError(
      "systems/destruction",
      'return entity.getDynamicProperty("decayed:procedural_destruction")===true at source line 43',
      error,
    );
    return false;
  }
};

const processStorm = (entity: Entity, config: DestructionConfig): void => {
  if (config.overworldOnly && entity.dimension.id !== "minecraft:overworld") return;
  const group = groupFor(entity);
  if (!group) return;
  const base = config.groups[group],
    procScale = proceduralEnabled(entity) ? proceduralScale(entity) : 1;
  ensureMask(config.maxRadius);
  if (!mask.length) return;
  let radius = base.radius,
    bites = base.maxBites,
    columnHeight = base.columnHeight,
    depth = base.scanDepth;
  const aiAction = Number(
    (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty("q_last_action")) ?? 0,
  );
  if (config.ai.enabled) {
    if (aiAction === 2) {
      radius *= config.ai.siege.radiusMult;
      bites *= config.ai.siege.bitesMult;
    } else if (aiAction === 0) bites *= config.ai.aggressive.bitesMult;
    else if (aiAction === 1) bites *= config.ai.defensive.bitesMult;
    if (config.ai.useStormAI) {
      const alertness = Number(StormAI.alertness ?? 0);
      if (config.ai.alertnessRadiusScale > 0) radius *= 1 + alertness * config.ai.alertnessRadiusScale;
      if (config.ai.alertnessBitesScale > 0) bites *= 1 + alertness * config.ai.alertnessBitesScale;
    }
  }
  radius = clamp(radius * procScale, 1, config.maxRadius);
  bites = Math.max(0, Math.floor(bites * procScale));
  columnHeight = Math.max(1, Math.floor(columnHeight));
  depth = Math.max(1, Math.floor(depth));
  if (!bites) return;
  const location = entity.location,
    baseX = Math.floor(location.x),
    baseZ = Math.floor(location.z),
    radiusSquared = radius * radius,
    maxTries = bites * config.attemptsPerBite,
    exclude = excludedTypes(config.filters);
  let done = 0,
    tries = 0,
    blockOps = 0,
    air: BlockPermutation;
  try {
    air = BlockPermutation.resolve("minecraft:air");
  } catch (error) {
    reportCaughtError(
      "systems/destruction",
      'air=BlockPermutation.resolve("minecraft:air") at source line 55',
      error,
    );
    return;
  }
  while (done < bites && tries < maxTries && blockOps < 80) {
    tries++;
    const point = mask[randomInt(0, mask.length - 1)];
    if (point.distanceSquared > radiusSquared) continue;
    const x = baseX + point.dx,
      z = baseZ + point.dz,
      startY = Math.floor(location.y + config.scanStartOffset),
      minY = Math.max(config.worldMinY, startY - depth);
    for (let y = startY; y >= minY && blockOps < 80; y -= config.scanStep) {
      blockOps++;
      let hit: Block | undefined;
      try {
        hit = (countRuntimeOperation("blockQueries"), entity.dimension.getBlock({ x, y, z }));
      } catch (error) {
        reportCaughtError(
          "systems/destruction",
          "hit=entity.dimension.getBlock({x,y,z}) at source line 60",
          error,
        );
        continue;
      }
      if (!hit || hit.typeId === "minecraft:air") continue;
      if (!canEat(hit, config.filters)) break;
      const amount = randomInt(1, columnHeight);
      const size = biteSize(),
        minX = x - Math.floor(size.x / 2),
        minZ = z - Math.floor(size.z / 2);
      try {
        entity.dimension.fillBlocks(
          new BlockVolume(
            { x: minX, y: y - amount + 1, z: minZ },
            { x: minX + size.x - 1, y, z: minZ + size.z - 1 },
          ),
          air,
          { blockFilter: { excludeTypes: exclude }, ignoreChunkBoundErrors: true },
        );
      } catch (error) {
        reportCaughtError("systems/destruction", "remove terrain bite", error);
        for (let ox = 0; ox < size.x; ox++)
          for (let oz = 0; oz < size.z; oz++)
            for (let dy = 0; dy > -amount && blockOps < 80; dy--) {
              blockOps++;
              let target: Block | undefined;
              try {
                target =
                  (countRuntimeOperation("blockQueries"),
                  entity.dimension.getBlock({ x: minX + ox, y: y + dy, z: minZ + oz }));
              } catch (error) {
                reportCaughtError("systems/destruction", "read terrain bite fallback", error);
                continue;
              }
              if (target && canEat(target, config.filters))
                try {
                  target.setPermutation(air);
                } catch (error) {
                  reportCaughtError("systems/destruction", "remove terrain bite fallback", error);
                }
            }
      }
      if (config.particle.enabled && Math.random() < config.particle.chance)
        try {
          entity.dimension.spawnParticle(config.particle.id, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
        } catch (error) {
          reportCaughtError(
            "systems/destruction",
            "entity.dimension.spawnParticle(config.particle.id,{x:x+0.5,y:y+0.5,z:z+0.5}) at source line 67",
            error,
          );
        }
      done++;
      break;
    }
  }
};

onStormTrigger((event) => {
  if (event.kind !== "procedural_destruction" && event.kind !== "procedural_reset") return;
  if (event.kind === "procedural_reset") {
    proceduralOverrides.delete(event.storm.id);
    return;
  }
  proceduralOverrides.set(event.storm.id, { enabled: event.active, scale: clamp(event.intensity, 0.25, 8) });
  if (!event.active) proceduralOverrides.delete(event.storm.id);
});
registerTickTask({
  id: "storm-destruction",
  scope: "Destruction",
  lane: "gameplay",
  priority: 70,
  interval: () => getConfig().tick,
  run: () => {
    const config = getConfig(),
      active = new Set<string>();
    for (const entity of cache.dragons ?? []) {
      if (!isActiveMainStorm(entity)) continue;
      active.add(entity.id);
      if (!config.enabled && !proceduralEnabled(entity)) continue;
      try {
        processStorm(entity, config);
      } catch (error) {
        reportCaughtError("systems/destruction", "processStorm(entity,config) at source line 74", error);
      }
    }
    for (const id of [...proceduralOverrides.keys()]) if (!active.has(id)) proceduralOverrides.delete(id);
  },
});
