import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { profileCallback } from "./core/RuntimePerformance.js";
import { scheduleTimeout as deferTimeout } from "./core/Scheduler.js";
import { reportCaughtError } from "./core/diagnostics.js";
import { scheduleInterval } from "./core/Scheduler.js";
import { world } from "@minecraft/server";
import type { Block, Player } from "@minecraft/server";
import { overworld as getOW } from "./core/world.js";

const BLOCK_CHECK_INTERVAL = 4;
const PORTAL_DELAY = 80;
const PORTAL_TARGET = { x: 100124.5, y: 270, z: 2.5 };
const INTERACT_COOLDOWN = 4;
const BLUE_FIRE_COOLDOWN = 20;
const portalCooldown = new Set<string>();
const blueFireCooldown = new Set<string>();
const lampCooldown = new Set<string>();

const IGNITE_MAP = new Map<string, string>([
  ["decayed:formidibomb", "misc:primed_formidibomb"],
  ["decayed:super_tnt", "misc:primed_supertnt"],
]);

const LAMP_IDS = new Set([
  "minecraftstorymode:redstone_lamp_blue",
  "minecraftstorymode:redstone_lamp_green",
  "minecraftstorymode:redstone_lamp_orange",
  "minecraftstorymode:redstone_lamp_purple",
  "minecraftstorymode:redstone_lamp_red",
  "minecraftstorymode:redstone_lamp_yellow",
]);

function applyBlueFire(player: Player): void {
  try {
    player.setOnFire(BLUE_FIRE_COOLDOWN, true);
  } catch (error) {
    reportCaughtError("lightBlock", "ignite player in blue fire", error);
  }
}

function toggleLampState(block: Block): void {
  if (!LAMP_IDS.has(block.typeId)) return;
  const perm = block.permutation;
  const powered = perm.getState("block:powered" as never);
  if (typeof powered !== "boolean") return;
  try {
    block.setPermutation(perm.withState("block:powered" as never, !powered as never));
    block.dimension.playSound("random.lever_click", block.location, {
      pitch: 1,
      volume: powered ? 0.5 : 0.6,
    });
  } catch (error) {
    reportCaughtError(
      "lightBlock",
      'block.setPermutation(perm.withState("block:powered", !powered)); block.dimension.playSound("random.lever_click", block.location, { pitch: 1, at source line 38',
      error,
    );
  }
}

scheduleInterval(
  "lightBlock",
  "visual",
  () => {
    for (const player of (countRuntimeOperation("entityQueries"), world.getPlayers())) {
      if (!player?.isValid) continue;
      let block;
      try {
        block = (countRuntimeOperation("blockQueries"), player.dimension.getBlock(player.location));
      } catch (error) {
        reportCaughtError(
          "lightBlock",
          "block = player.dimension.getBlock(player.location); at source line 45",
          error,
        );
        continue;
      }
      if (!block) continue;

      if (block.typeId === "decayed:sky_city_portal_x" && !portalCooldown.has(player.id)) {
        portalCooldown.add(player.id);
        try {
          player.addEffect("nausea", 100, { amplifier: 0, showParticles: true });
        } catch (error) {
          reportCaughtError(
            "lightBlock",
            'player.addEffect("nausea", 100, { amplifier: 0, showParticles: true }); at source line 50',
            error,
          );
        }
        deferTimeout(
          "lightBlock",
          "gameplay",
          () => {
            try {
              const destination = getOW();
              if (!destination) throw new Error("Overworld is unavailable");
              player.teleport(PORTAL_TARGET, { dimension: destination, keepVelocity: false });
            } catch (error) {
              reportCaughtError("lightBlock", "teleport through Sky City portal", error, { level: "error" });
            }
            try {
              player.runCommand("camera @s fade time 0 5 1 color 1 1 1");
              player.runCommand("title @a times 1 100 10");
              player.runCommand("title @s title §6Entering §3§lSky City§r");
              player.runCommand("title @s actionbar Tip: §2Don't §4Fall!§r");
            } catch (error) {
              reportCaughtError(
                "lightBlock",
                'player.runCommand("camera @s fade time 0 5 1 color 1 1 1"); player.runCommand("title @a times 1 100 10"); player.runCommand("title @s title  at source line 58',
                error,
              );
            }
            portalCooldown.delete(player.id);
          },
          PORTAL_DELAY,
        );
      }

      if (block.typeId === "decayed:blue_fire_block" && !blueFireCooldown.has(player.id)) {
        blueFireCooldown.add(player.id);
        applyBlueFire(player);
        deferTimeout(
          "lightBlock",
          "gameplay",
          () => {
            blueFireCooldown.delete(player.id);
          },
          BLUE_FIRE_COOLDOWN,
        );
      }
    }
  },
  BLOCK_CHECK_INTERVAL,
);

world.afterEvents.itemStartUseOn.subscribe(
  profileCallback(
    "lightBlock/event:ItemStartUseOnAfterEventSignal",
    ({ source: player, block, itemStack }) => {
      if (!player?.isValid || !block || !itemStack) return;

      if (itemStack.typeId === "minecraft:flint_and_steel") {
        const primed = IGNITE_MAP.get(block.typeId);
        if (primed) {
          const p = block.location;
          try {
            block.setType("minecraft:air");
            block.dimension.spawnEntity(primed, { x: p.x + 0.5, y: p.y, z: p.z + 0.5 });
          } catch (error) {
            reportCaughtError(
              "lightBlock",
              'block.setType("minecraft:air"); block.dimension.spawnEntity(primed, { x: p.x + 0.5, y: p.y, z: p.z + 0.5 }); at source line 81',
              error,
            );
          }
          return;
        }
      }

      if (!LAMP_IDS.has(block.typeId) || lampCooldown.has(player.id)) return;
      lampCooldown.add(player.id);
      toggleLampState(block);
      deferTimeout(
        "lightBlock",
        "gameplay",
        () => {
          lampCooldown.delete(player.id);
        },
        INTERACT_COOLDOWN,
      );
    },
  ),
);
