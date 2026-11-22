import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import type { BlockCustomComponent } from "@minecraft/server";

const NO_FALL_TAG = "nakerdev:bounciness.noFallDamage";
const BOUNCY_TAG = "nakerdev:bouncy";
const PROP = "nakerdev:bounciness_multiplier";

const bouncinessComponent: BlockCustomComponent = {
  onEntityFallOn: ({ entity, block, fallDistance }) => {
    if (!entity) return;
    const tags = block.permutation.getTags();
    let b = -1,
      reduction = 2,
      limit: number | undefined;
    for (const tag of tags) {
      if (tag.startsWith("nakerdev:bounciness_")) b = Number(tag.split("_")[1]);
      else if (tag.startsWith("nakerdev:bounciness.reduction_")) reduction = Number(tag.split("_")[1]);
      else if (tag.startsWith("nakerdev:bounciness.impulseLimit_")) limit = Number(tag.split("_")[1]);
    }
    if (b < 0 || entity.isSneaking) return;
    const storedMultiplier = (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(PROP));
    const multiplier =
      typeof storedMultiplier === "number" && Number.isFinite(storedMultiplier) && storedMultiplier > 0
        ? storedMultiplier
        : 1;
    const dist = limit !== undefined ? Math.min(limit, fallDistance) : fallDistance;
    const vertical = (dist * b) / multiplier / 12;
    try {
      entity.applyKnockback({ x: 0, z: 0 }, vertical);
    } catch (error) {
      reportCaughtError("customComponents/bounciness", "apply bounce knockback", error);
    }
    try {
      (countRuntimeOperation("dynamicWrites"),
        entity.setDynamicProperty(PROP, fallDistance < 2 ? 1 : multiplier * reduction));
    } catch (error) {
      reportCaughtError(
        "customComponents/bounciness",
        "entity.setDynamicProperty(PROP, fallDistance < 2 ? 1 : multiplier * reduction); at source line 24",
        error,
      );
    }
  },
};

system.beforeEvents.startup.subscribe(
  profileCallback("customComponents/bounciness/event:StartupBeforeEventSignal", (ev) => {
    ev.blockComponentRegistry.registerCustomComponent(
      "nakerdev:bounciness",
      profileBlockComponent("customComponents/bounciness/block:nakerdev:bounciness", bouncinessComponent),
    );
  }),
);

let playerCursor = 0;
const protectedTag = "decayed:bounce_no_fall_damage";
world.beforeEvents.entityHurt.subscribe(
  profileCallback("customComponents/bounciness/fall-protection", (event) => {
    if (event.damageSource.cause !== "fall") return;
    const player = event.hurtEntity;
    if (
      player.typeId === "minecraft:player" &&
      (player.hasTag(protectedTag) || player.hasTag("decayed:beam_no_fall_damage"))
    )
      event.cancel = true;
  }),
);
world.afterEvents.playerSpawn.subscribe(
  profileCallback("customComponents/bounciness/event:PlayerSpawnAfterEventSignal", ({ player }) => {
    player.removeTag(protectedTag);
  }),
);
scheduleInterval(
  "customComponents/bounciness",
  "gameplay",
  () => {
    const players = (countRuntimeOperation("entityQueries"), world.getPlayers());
    for (let i = 0; i < Math.min(2, players.length); i++) {
      const player = players[playerCursor++ % players.length];
      if (!player.isValid) continue;
      const loc = player.location,
        dim = player.dimension;
      try {
        const below =
          (countRuntimeOperation("blockQueries"),
          dim.getBlock({ x: Math.floor(loc.x), y: Math.floor(loc.y) - 1, z: Math.floor(loc.z) }));
        if (
          below &&
          !below.isAir &&
          !below.isLiquid &&
          !below.permutation.hasTag(BOUNCY_TAG) &&
          (countRuntimeOperation("dynamicReads"), player.getDynamicProperty(PROP)) !== 1
        )
          (countRuntimeOperation("dynamicWrites"), player.setDynamicProperty(PROP, 1));
        const hit =
          player.getVelocity().y < -0.1
            ? (countRuntimeOperation("raycasts"),
              dim.getBlockFromRay(loc, { x: 0, y: -1, z: 0 }, { maxDistance: 32 }))?.block
            : below;
        const protect = !!hit?.permutation.hasTag(NO_FALL_TAG) && !player.isSneaking;
        if (protect && !player.hasTag(protectedTag)) player.addTag(protectedTag);
        else if (!protect && player.hasTag(protectedTag)) player.removeTag(protectedTag);
      } catch (error) {
        player.removeTag(protectedTag);
        reportCaughtError("customComponents/bounciness", "check bounce surface", error, {
          cooldownTicks: 200,
        });
      }
    }
  },
  1,
);
