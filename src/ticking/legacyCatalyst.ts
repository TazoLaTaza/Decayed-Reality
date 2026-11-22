import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { scheduleNextTick } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { transformCommandedWither } from "./CommandedWitherTick.js";
import { snapshotEntity } from "../core/entitySnapshot.js";

const pending = new Set<string>();
export const migrateLegacyCatalyst = (legacy: Entity): void => {
  if (!legacy.isValid || legacy.typeId !== "decayed:commanded_wither") return;
  let body: Entity | undefined;
  const redirected: Entity[] = [];
  try {
    const mark = legacy.getComponent("minecraft:mark_variant")?.value ?? 0;
    const snapshot = snapshotEntity(legacy, ["decayed:death", "decayed:dash"]);
    body = legacy.dimension.spawnEntity("minecraft:ender_dragon", legacy.location, {
      spawnEvent: "decayed:catalyst_spawn",
    });
    body.setRotation(legacy.getRotation());
    body.nameTag = legacy.nameTag;
    body.triggerEvent("decayed:the_start_of_the_storm");
    if (legacy.getComponent("minecraft:variant")?.value === 1)
      body.triggerEvent("decayed:agressive_wither_mode");
    const stage =
      mark >= 101 && mark <= 104
        ? "1.0_covered" + (mark - 100)
        : (Math.min(39, Math.max(0, mark)) / 10).toFixed(1);
    // Defer head reconciliation until the original is safely removed.
    for (const [id, value] of Object.entries(snapshot.dynamic))
      (countRuntimeOperation("dynamicWrites"), body.setDynamicProperty(id, value));
    (countRuntimeOperation("dynamicWrites"),
      body.setDynamicProperty("decayed:previous_commanded", legacy.id));
    for (const slot of ["center", "left", "right"]) {
      const id =
          (countRuntimeOperation("dynamicReads"),
          legacy.getDynamicProperty("decayed:commanded_head_" + slot)),
        head = typeof id === "string" ? world.getEntity(id) : undefined;
      if (
        head?.isValid &&
        (countRuntimeOperation("dynamicReads"), head.getDynamicProperty("decayed:commanded_owner")) ===
          legacy.id
      ) {
        (countRuntimeOperation("dynamicWrites"), head.setDynamicProperty("decayed:commanded_owner", body.id));
        redirected.push(head);
      }
    }
    body.triggerEvent(mark === 0 ? "decayed:stage0" : "decayed:stage" + stage);
    for (const tag of legacy.getTags()) body.addTag(tag);
    for (const id of ["decayed:death", "decayed:dash"]) {
      const value = legacy.getProperty(id);
      if (value !== undefined) (countRuntimeOperation("propertyWrites"), body.setProperty(id, value));
    }
    const health = legacy.getComponent("minecraft:health")?.currentValue;
    if (health !== undefined) body.getComponent("minecraft:health")?.setCurrentValue(health);
    for (const [id, value] of Object.entries(snapshot.scores))
      world.scoreboard.getObjective(id)!.setScore(body, value);
    (countRuntimeOperation("dynamicWrites"),
      world.setDynamicProperty("decayed:legacy_catalyst_" + legacy.id, body.id));
    legacy.remove();
    if (mark === 40) {
      const migrated = body;
      scheduleNextTick("ticking/legacyCatalyst/destroyer", "critical", () => {
        if (migrated.isValid) transformCommandedWither(migrated);
      });
    }
  } catch (error) {
    for (const head of redirected)
      if (head.isValid)
        (countRuntimeOperation("dynamicWrites"),
          head.setDynamicProperty("decayed:commanded_owner", legacy.id));
    if (body?.isValid) body.remove();
    (countRuntimeOperation("dynamicWrites"),
      world.setDynamicProperty("decayed:legacy_catalyst_" + legacy.id, undefined));
    reportCaughtError(
      "ticking/legacyCatalyst",
      "upgrade saved Catalyst without deleting the original on failure",
      error,
      { level: "error" },
    );
  }
};
const enroll = (entity: Entity): void => {
  if (entity.typeId !== "decayed:commanded_wither" || pending.has(entity.id)) return;
  pending.add(entity.id);
  scheduleNextTick("ticking/legacyCatalyst", "critical", () => {
    pending.delete(entity.id);
    migrateLegacyCatalyst(entity);
  });
};
world.afterEvents.entitySpawn.subscribe(
  profileCallback("ticking/legacyCatalyst/event:EntitySpawnAfterEventSignal", ({ entity }) => enroll(entity)),
);
world.afterEvents.entityLoad.subscribe(
  profileCallback("ticking/legacyCatalyst/event:EntityLoadAfterEventSignal", ({ entity }) => enroll(entity)),
);
