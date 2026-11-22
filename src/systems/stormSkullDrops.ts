import {world} from "@minecraft/server";
import type {Dimension,Entity,Vector3} from "@minecraft/server";
import {countRuntimeOperation,profileCallback} from "../core/RuntimePerformance.js";
import {scheduleNextTick} from "../core/Scheduler.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {isStormAbsorptionProtectedEntity} from "../clusters/sourceEligibility.js";
type Blast = {
  dimension: Dimension;
  location: Vector3;
  volume: Vector3;
  existing: Set<string>;
  confirmed: boolean;
};
const pending = new Map<string, Blast>(),
  skull = (entity: Entity | undefined) =>
    !!entity && /^decayed:flaming_wither_skull(?:_\w+)?$/.test(entity.typeId);
const drops: Entity[] = [];
let draining = false;
const items = (blast: Blast) => {
  countRuntimeOperation("entityQueries");
  return blast.dimension.getEntities({
    type: "minecraft:item",
    location: blast.location,
    volume: blast.volume,
  });
};
const drain = (): void => {
  for (let remaining = 64; remaining > 0 && drops.length; remaining--) {
    const item = drops.pop()!;
    try {
      if (item.isValid && !isStormAbsorptionProtectedEntity(item)) item.remove();
    } catch (error) {
      reportCaughtError("stormSkullDrops", "remove new blast drop", error, { cooldownTicks: 100 });
    }
  }
  if (drops.length) scheduleNextTick("stormSkullDrops/drain", "gameplay", drain);
  else draining = false;
};
const removeDrops = (items: Entity[]): void => {
  for (const item of items) drops.push(item);
  if (!draining && drops.length) {
    draining = true;
    scheduleNextTick("stormSkullDrops/drain", "gameplay", drain);
  }
};
world.beforeEvents.explosion.subscribe(
  profileCallback("stormSkullDrops/before", (event) => {
    if (event.cancel || !skull(event.source)) return;
    try {
      const blocks = event.getImpactedBlocks();
      if (!blocks.length) return;
      const location = { x: Infinity, y: Infinity, z: Infinity },
        end = { x: -Infinity, y: -Infinity, z: -Infinity };
      for (const block of blocks)
        for (const axis of ["x", "y", "z"] as const) {
          location[axis] = Math.min(location[axis], block.location[axis] - 1);
          end[axis] = Math.max(end[axis], block.location[axis] + 2);
        }
      const blast: Blast = {
        dimension: event.dimension,
        location,
        volume: { x: end.x - location.x, y: end.y - location.y, z: end.z - location.z },
        existing: new Set(),
        confirmed: false,
      };
      for (const item of items(blast)) blast.existing.add(item.id);
      const id = event.source!.id;
      pending.set(id, blast);
      scheduleNextTick("stormSkullDrops/collect", "gameplay", () => {
        pending.delete(id);
        if (!blast.confirmed) return;
        try {
          removeDrops(items(blast).filter((item) => !blast.existing.has(item.id)));
        } catch (error) {
          reportCaughtError("stormSkullDrops", "collect new blast drops", error, { cooldownTicks: 100 });
        }
      });
    } catch (error) {
      reportCaughtError("stormSkullDrops", "capture skull blast bounds", error, { cooldownTicks: 100 });
    }
  }),
);
world.afterEvents.explosion.subscribe(
  profileCallback("stormSkullDrops/after", (event) => {
    const blast = event.source ? pending.get(event.source.id) : undefined;
    if (blast) blast.confirmed = true;
  }),
);
