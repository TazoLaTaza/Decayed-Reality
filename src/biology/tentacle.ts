import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSchedulerHealth,scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { nearbyStorm } from "./context.js";
import { distanceSquared } from "./rules.js";
import { PROCEDURAL_TENTACLE_TEST } from "../systems/proceduralTentacleMath.js";
const tentacles = new Map<string, Entity>(),
  cooldown = new Map<string, number>();
let cursor = 0;
const enroll = (entity: Entity): void => {
  if (!PROCEDURAL_TENTACLE_TEST.enabled && entity.typeId === "decayed:tentacle") {
    if (!tentacles.has(entity.id) && tentacles.size >= 8) entity.triggerEvent("decayed:expire");
    else tentacles.set(entity.id, entity);
  }
};
world.afterEvents.entitySpawn.subscribe(
  profileCallback("biology/tentacle/event:EntitySpawnAfterEventSignal", ({ entity }) => enroll(entity)),
);
world.afterEvents.entityLoad.subscribe(
  profileCallback("biology/tentacle/event:EntityLoadAfterEventSignal", ({ entity }) => enroll(entity)),
);
scheduleInterval(
  "biology/tentacle",
  "gameplay",
  () => {
    if (PROCEDURAL_TENTACLE_TEST.enabled) return;
    const now = world.getAbsoluteTime();
    for (const [id, e] of tentacles) {
      if (!e.isValid) {
        tentacles.delete(id);
        continue;
      }
      try {
        const owner = String(
          (countRuntimeOperation("dynamicReads"), e.getDynamicProperty("decayed:tentacle_owner")) ?? "",
        );
        if (owner) {
          const storm = world.getEntity(owner);
          if (
            !storm?.isValid ||
            storm.dimension.id !== e.dimension.id ||
            (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
            storm.getProperty("decayed:storm_cycles") !== "devour" ||
            !cache.players.some(
              (p) =>
                p.isValid &&
                p.dimension.id === e.dimension.id &&
                distanceSquared(p.location, e.location) < 48 * 48,
            )
          )
            e.triggerEvent("decayed:expire");
        }
      } catch (error) {
        reportCaughtError("biology/tentacle", "check owner", error);
      }
    }
    for (const [id, time] of cooldown) if (time <= now) cooldown.delete(id);
    if (
      getSchedulerHealth().pressure >= 2 ||
      tentacles.size >= 8 ||
      !world.gameRules.doMobSpawning ||
      world.getDifficulty() === "Peaceful"
    )
      return;
    const players = cache.players ?? [],
      player = players.length ? players[cursor++ % players.length] : undefined;
    if (!player?.isValid || !["Survival", "Adventure"].includes(player.getGameMode())) return;
    try {
      const storm = nearbyStorm(player, 120, true);
      if (
        !storm ||
        cooldown.has(storm.id) ||
        [...tentacles.values()].filter(
          (e) =>
            e.isValid &&
            (countRuntimeOperation("dynamicReads"), e.getDynamicProperty("decayed:tentacle_owner")) ===
              storm.id,
        ).length >= 2
      )
        return;
      cooldown.set(storm.id, now + 400);
      const origin = {
        x: player.location.x + 6 * (Math.random() < 0.5 ? -1 : 1),
        y: player.location.y + 4,
        z: player.location.z + Math.random() * 6 - 3,
      };
      const ground = (countRuntimeOperation("raycasts"),
      player.dimension.getBlockFromRay(
        origin,
        { x: 0, y: -1, z: 0 },
        { maxDistance: 10, includeLiquidBlocks: true },
      ))?.block;
      if (!ground || ground.isLiquid || !ground.above()?.isAir || !ground.above(3)?.isAir) return;
      const e = player.dimension.spawnEntity("decayed:tentacle", {
        x: ground.x + 0.5,
        y: ground.y + 1,
        z: ground.z + 0.5,
      });
      (countRuntimeOperation("dynamicWrites"), e.setDynamicProperty("decayed:tentacle_owner", storm.id));
      tentacles.set(e.id, e);
      e.dimension.spawnParticle("decayed:withered_smoke", e.location);
    } catch (error) {
      reportCaughtError("biology/tentacle", "spawn grounded tentacle", error);
    }
  },
  20,
);
