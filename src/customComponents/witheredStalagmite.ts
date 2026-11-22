import {BlockPermutation,EntityDamageCause,ItemStack,system,world} from "@minecraft/server";
import type {Block,BlockCustomComponent,Entity,Vector3} from "@minecraft/server";
import {scheduleInterval,scheduleNextTick} from "../core/Scheduler.js";
import {profileBlockComponent,profileCallback,countRuntimeOperation} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {veinSupport} from "../decadence/fleshVeins.js";
import {DECADENCE_CORRUPTED_IDS} from "../decadence/palette.js";
import {onFallingTerrainChanged,fallingTerrainChanged} from "../falling_block/terrainChanged.js";
export const STALAGMITE = "decayed:withered_stalagmite",
  FALLING_STALAGMITE = "decayed:withered_stalagmite_falling",
  SEGMENTS = ["tip", "frustum", "middle", "base", "merge"] as const;
type Point = { dimension: string; pos: Vector3; growAt?: number };
const pending = new Map<string, Point>(),
  tracked = new Map<string, Point>(),
  fallers = new Map<string, Entity>(),
  journal = "decayed:stalagmite_columns_";
let loaded = false,
  dirty = false,
  maintenance: IterableIterator<Point> | undefined,
  fallCursor: IterableIterator<Entity> | undefined,
  reads = 0,
  writes = 0;
const stats = { placed: 0, broken: 0, falling: 0, landed: 0, hits: 0, grown: 0 };
const key = (dimension: string, pos: Vector3) => `${dimension}/${pos.x}/${pos.y}/${pos.z}`;
const enqueue = (point: Point) => {
  const id = key(point.dimension, point.pos);
  if (pending.has(id) || pending.size < 512) pending.set(id, point);
};
export const stalagmiteChanged = (dimension: string, pos: Vector3): void => {
  for (const dy of [-1, 0, 1])
    enqueue({ dimension, pos: { x: Math.floor(pos.x), y: Math.floor(pos.y) + dy, z: Math.floor(pos.z) } });
};
const facing = (block: Block) => (block.permutation.getState("minecraft:block_face") === "down" ? -1 : 1);
const spike = (block: Block | undefined): block is Block => block?.typeId === STALAGMITE;
const read = (dimension: string, pos: Vector3): Block | undefined => {
  if (reads >= 64) return;
  const d = world.getDimension(dimension);
  if (pos.y < d.heightRange.min || pos.y >= d.heightRange.max || !d.isChunkLoaded(pos)) return;
  reads++;
  countRuntimeOperation("blockQueries");
  return d.getBlock(pos);
};
const neighbor = (block: Block, dy: number) =>
  read(block.dimension.id, { ...block.location, y: block.y + dy });
const track = (block: Block) => {
  const id = key(block.dimension.id, block.location);
  if (!tracked.has(id) && tracked.size < 1024) {
    tracked.set(id, {
      dimension: block.dimension.id,
      pos: { ...block.location },
      growAt: world.getAbsoluteTime() + 1200 + (Math.abs(block.x * 31 + block.z * 17) % 1200),
    });
    dirty = true;
  }
};
const forget = (point: Point) => {
  if (tracked.delete(key(point.dimension, point.pos))) dirty = true;
};
const replace = (block: Block, next: BlockPermutation) => {
  if (writes >= 8) return false;
  block.setPermutation(next);
  writes++;
  stalagmiteChanged(block.dimension.id, block.location);
  return true;
};
export const stalagmiteTipDamage = (distance: number) =>
  Math.max(0, Math.min(40, Math.floor(distance * 2) - Math.floor(distance)));
const finishFall = (entity: Entity) => {
  if (entity.getDynamicProperty("decayed:spike_settled") === true) {
    entity.remove();
    return;
  }
  entity.setDynamicProperty("decayed:spike_settled", true);
  try {
    entity.dimension.spawnItem(new ItemStack(STALAGMITE), entity.location);
  } catch (error) {
    entity.setDynamicProperty("decayed:spike_settled", false);
    throw error;
  }
  entity.remove();
  fallers.delete(entity.id);
  stats.landed++;
};
const collapse = (block: Block): boolean => {
  if (writes >= 8) return false;
  const dimension = block.dimension,
    pos = { ...block.location };
  if (facing(block) < 0) {
    if (fallers.size >= 64) return false;
    const actor = dimension.spawnEntity(FALLING_STALAGMITE, { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 });
    try {
      actor.setProperty(
        "decayed:segment",
        Math.max(
          0,
          SEGMENTS.indexOf(
            String(block.permutation.getAllStates()["decayed:segment"]) as (typeof SEGMENTS)[number],
          ),
        ),
      );
      actor.setDynamicProperty("decayed:spike_start", pos.y);
      actor.setDynamicProperty("decayed:spike_age", world.getAbsoluteTime());
      block.setType("minecraft:air");
    } catch (error) {
      actor.remove();
      throw error;
    }
    fallers.set(actor.id, actor);
    stats.falling++;
  } else {
    const drop = dimension.spawnItem(new ItemStack(STALAGMITE), block.center());
    try {
      block.setType("minecraft:air");
    } catch (error) {
      drop.remove();
      throw error;
    }
    stats.broken++;
  }
  writes++;
  forget({ dimension: dimension.id, pos });
  fallingTerrainChanged(dimension.id, pos);
  return true;
};
const update = (point: Point) => {
  const block = read(point.dimension, point.pos);
  if (!block) {
    enqueue(point);
    return;
  }
  if (!spike(block)) {
    forget(point);
    return;
  }
  track(block);
  const direction = facing(block),
    back = neighbor(block, -direction),
    next = neighbor(block, direction);
  if (!back || !next) {
    enqueue(point);
    return;
  }
  const held = spike(back) ? facing(back) === direction : veinSupport(back);
  if (!held) {
    if (!collapse(block)) enqueue(point);
    return;
  }
  let segment: (typeof SEGMENTS)[number] = "tip";
  if (spike(next)) {
    if (facing(next) !== direction) segment = "merge";
    else {
      const ahead = neighbor(next, direction);
      if (!ahead) {
        enqueue(point);
        return;
      }
      segment = !spike(ahead) || facing(ahead) !== direction ? "frustum" : spike(back) ? "middle" : "base";
    }
  }
  if (block.permutation.getAllStates()["decayed:segment"] !== segment) {
    if (
      !replace(
        block,
        BlockPermutation.resolve(STALAGMITE, {
          ...block.permutation.getAllStates(),
          "decayed:segment": segment,
        }),
      )
    )
      enqueue(point);
  }
};
const grow = (point: Point) => {
  const block = read(point.dimension, point.pos);
  if (
    !spike(block) ||
    block.permutation.getAllStates()["decayed:segment"] !== "tip" ||
    world.getAbsoluteTime() < (point.growAt ?? Infinity)
  )
    return;
  const direction = facing(block);
  let anchor: Block | undefined = block,
    length = 0;
  while (spike(anchor) && facing(anchor) === direction && length < 8) {
    length++;
    anchor = neighbor(anchor, -direction);
  }
  if (!anchor) return;
  point.growAt = world.getAbsoluteTime() + 1200;
  dirty = true;
  if (length >= 8 || !DECADENCE_CORRUPTED_IDS.has(anchor.typeId) || !veinSupport(anchor)) return;
  const space = neighbor(block, direction);
  if (!space?.isAir || writes >= 8) return;
  if (
    replace(
      space,
      BlockPermutation.resolve(STALAGMITE, {
        "minecraft:block_face": direction < 0 ? "down" : "up",
        "decayed:segment": "tip",
      }),
    )
  ) {
    track(space);
    stats.grown++;
  }
};
export const stalagmiteComponent: BlockCustomComponent = {
  beforeOnPlayerPlace: (event) => {
    const face = event.permutationToPlace.getState("minecraft:block_face");
    if (face !== "up" && face !== "down") event.cancel = true;
  },
  onPlace: ({ block }) => {
    track(block);
    stalagmiteChanged(block.dimension.id, block.location);
  },
  onPlayerBreak: ({ block }) => stalagmiteChanged(block.dimension.id, block.location),
  onEntityFallOn: ({ block, entity, fallDistance }) => {
    if (
      !entity ||
      facing(block) < 0 ||
      !["tip", "frustum"].includes(String(block.permutation.getAllStates()["decayed:segment"]))
    )
      return;
    const damage = stalagmiteTipDamage(fallDistance);
    if (damage) entity.applyDamage(damage, { cause: EntityDamageCause.fallingBlock });
  },
};
system.beforeEvents.startup.subscribe(
  profileCallback("stalagmite/startup", (event) =>
    event.blockComponentRegistry.registerCustomComponent(
      "decayed:stalagmite",
      profileBlockComponent("stalagmite/block", stalagmiteComponent),
    ),
  ),
);
onFallingTerrainChanged(stalagmiteChanged);
world.afterEvents.playerBreakBlock.subscribe(
  profileCallback("stalagmite/player-break", ({ block }) =>
    stalagmiteChanged(block.dimension.id, block.location),
  ),
);
world.afterEvents.playerPlaceBlock.subscribe(
  profileCallback("stalagmite/player-place", ({ block }) =>
    stalagmiteChanged(block.dimension.id, block.location),
  ),
);
world.afterEvents.explosion.subscribe(
  profileCallback("stalagmite/explosion", (event) => {
    for (const block of event.getImpactedBlocks().slice(0, 64))
      stalagmiteChanged(event.dimension.id, block.location);
  }),
);
world.afterEvents.pistonActivate.subscribe(
  profileCallback("stalagmite/piston", ({ block, piston }) => {
    const points = piston.getAttachedBlocksLocations().slice(0, 64);
    scheduleNextTick("stalagmite/piston", "gameplay", () => {
      for (const pos of points) stalagmiteChanged(block.dimension.id, pos);
    });
  }),
);
const enroll = (entity: Entity) => {
  if (entity.typeId === FALLING_STALAGMITE) fallers.set(entity.id, entity);
};
world.afterEvents.entitySpawn.subscribe(
  profileCallback("stalagmite/fall-spawn", ({ entity }) => enroll(entity)),
);
world.afterEvents.entityLoad.subscribe(
  profileCallback("stalagmite/fall-load", ({ entity }) => enroll(entity)),
);
scheduleInterval(
  "stalagmite/columns",
  "gameplay",
  () => {
    reads = writes = 0;
    if (!loaded) {
      loaded = true;
      for (let shard = 0; shard < 4; shard++) {
        const value = world.getDynamicProperty(journal + shard);
        if (typeof value !== "string") continue;
        try {
          for (const point of JSON.parse(value)) {
            if (
              !point ||
              typeof point.dimension !== "string" ||
              ![point.pos?.x, point.pos?.y, point.pos?.z].every(Number.isInteger)
            )
              continue;
            if (tracked.size < 1024) {
              tracked.set(key(point.dimension, point.pos), point);
              enqueue(point);
            }
          }
        } catch (error) {
          reportCaughtError("stalagmite", "restore column journal", error);
        }
      }
    }
    for (let i = 0; i < 8 && pending.size; i++) {
      const [id, point] = pending.entries().next().value!;
      pending.delete(id);
      try {
        update(point);
      } catch (error) {
        enqueue(point);
        reportCaughtError("stalagmite", "update column", error, { cooldownTicks: 100 });
      }
    }
    if (system.currentTick % 20 === 0) {
      maintenance ??= tracked.values();
      for (let i = 0; i < 4; i++) {
        const point = maintenance.next();
        if (point.done) {
          maintenance = undefined;
          break;
        }
        enqueue(point.value);
        try {
          grow(point.value);
        } catch (error) {
          reportCaughtError("stalagmite", "grow supported column", error, { cooldownTicks: 100 });
        }
      }
    }
  },
  2,
);
scheduleInterval(
  "stalagmite/falling",
  "gameplay",
  () => {
    fallCursor ??= fallers.values();
    for (let i = 0; i < 4; i++) {
      const next = fallCursor.next();
      if (next.done) {
        fallCursor = undefined;
        break;
      }
      const entity = next.value;
      if (!entity.isValid) {
        fallers.delete(entity.id);
        continue;
      }
      try {
        const start = Number(entity.getDynamicProperty("decayed:spike_start") ?? entity.location.y),
          previous = Number(entity.getDynamicProperty("decayed:spike_previous") ?? start),
          distance = start - entity.location.y,
          low = Math.min(previous, entity.location.y),
          high = Math.max(previous, entity.location.y) + 1;
        const hit = new Set(
          JSON.parse(String(entity.getDynamicProperty("decayed:spike_hits") ?? "[]")) as string[],
        );
        if (distance >= 1) {
          countRuntimeOperation("entityQueries");
          for (const target of entity.dimension.getEntities({
            location: { x: entity.location.x - 1, y: low - 4, z: entity.location.z - 1 },
            volume: { x: 2, y: high - low + 4, z: 2 },
            closest: 8,
          })) {
            if (
              target.id === entity.id ||
              hit.has(target.id) ||
              hit.size >= 16 ||
              !target.getComponent("minecraft:health") ||
              target.typeId === FALLING_STALAGMITE
            )
              continue;
            const box = target.getAABB();
            if (
              Math.abs(box.center.x - entity.location.x) > box.extent.x + 0.2 ||
              Math.abs(box.center.z - entity.location.z) > box.extent.z + 0.2 ||
              box.center.y + box.extent.y < low ||
              box.center.y - box.extent.y > high
            )
              continue;
            if (
              target.applyDamage(Math.min(40, Math.max(1, Math.floor(distance * 3))), {
                cause: EntityDamageCause.fallingBlock,
              })
            ) {
              hit.add(target.id);
              entity.setDynamicProperty("decayed:spike_hits", JSON.stringify([...hit]));
              stats.hits++;
            }
          }
        }
        entity.setDynamicProperty("decayed:spike_previous", entity.location.y);
        const age =
          world.getAbsoluteTime() -
          Number(entity.getDynamicProperty("decayed:spike_age") ?? world.getAbsoluteTime());
        if ((age >= 3 && entity.isOnGround) || age > 600) finishFall(entity);
      } catch (error) {
        reportCaughtError("stalagmite", "update falling segment", error, { cooldownTicks: 100 });
      }
    }
  },
  1,
);
scheduleInterval(
  "stalagmite/persistence",
  "background",
  () => {
    if (!dirty || !loaded) return;
    try {
      const points = [...tracked.values()];
      for (let shard = 0; shard < 4; shard++)
        world.setDynamicProperty(
          journal + shard,
          JSON.stringify(points.slice(shard * 256, (shard + 1) * 256)),
        );
      dirty = false;
    } catch (error) {
      reportCaughtError("stalagmite", "save column journal", error);
    }
  },
  100,
);
export const stalagmiteDiagnostics = () => ({
  ...stats,
  pending: pending.size,
  tracked: tracked.size,
  fallers: fallers.size,
  reads,
  writes,
});
