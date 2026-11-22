import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { world } from "@minecraft/server";
import type { Player, Vector3 } from "@minecraft/server";
import { DEBUG_CFG } from "./config.js";
import { beamRadiusAt } from "./beamController.js";
import { getStormSystemHealth, formatStormSystemHealth } from "./health.js";
import { add, cross, mul, normalize } from "./math.js";
import { collectBeamSources } from "./source.js";
import { drawStormTiltDebug, STORM_TILT_DEBUG_TAG } from "./orientation.js";
import { headStates } from "./state.js";

const particle = (player: Player, id: string, position: Vector3): void => {
  try {
    player.dimension.spawnParticle(id, position);
  } catch (error) {
    reportCaughtError(
      "storm_head/debug",
      "player.dimension.spawnParticle(id,position) at source line 9",
      error,
    );
  }
};
const basis = (direction: Vector3): [Vector3, Vector3] => {
  const up = Math.abs(direction.y) > 0.92 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 },
    right = normalize(cross(direction, up));
  return [right, normalize(cross(right, direction))];
};

const draw = (player: Player): void => {
  const sources = collectBeamSources().filter((source) => source.entity.dimension.id === player.dimension.id);
  for (const source of sources) {
    const max = Math.min(DEBUG_CFG.renderDistance, source.maxDistance),
      [right, up] = basis(source.direction);
    particle(player, "minecraft:critical_hit_emitter", source.origin);
    for (let t = 0; t <= max; t += DEBUG_CFG.step) {
      const center = add(source.origin, mul(source.direction, t));
      particle(player, "minecraft:endrod", center);
      if (t > 0 && t % 24 === 0) {
        const radius = beamRadiusAt(source, t);
        for (let i = 0; i < 12; i++) {
          const a = (Math.PI * 2 * i) / 12;
          particle(
            player,
            "minecraft:villager_happy",
            add(center, add(mul(right, Math.cos(a) * radius), mul(up, Math.sin(a) * radius))),
          );
        }
      }
    }
  }
  try {
    player.onScreenDisplay.setActionBar(formatStormSystemHealth(getStormSystemHealth()));
  } catch (error) {
    reportCaughtError(
      "storm_head/debug",
      "player.onScreenDisplay.setActionBar(formatStormSystemHealth(getStormSystemHealth())) at source line 22",
      error,
    );
  }
};

export const setStormSystemDebug = (player: Player, value: boolean): boolean => {
  try {
    if (value && !player.hasTag(DEBUG_CFG.tag)) player.addTag(DEBUG_CFG.tag);
    else if (!value && player.hasTag(DEBUG_CFG.tag)) player.removeTag(DEBUG_CFG.tag);
    return player.hasTag(DEBUG_CFG.tag);
  } catch (error) {
    reportCaughtError(
      "storm_head/debug",
      "if(value&&!player.hasTag(DEBUG_CFG.tag))player.addTag(DEBUG_CFG.tag);else if(!value&&player.hasTag(DEBUG_CFG.tag))player.removeTag(DEBUG_CFG at source line 26",
      error,
    );
    return false;
  }
};

export const tickStormSystemDebug = (): void => {
  const players = (countRuntimeOperation("entityQueries"), world.getAllPlayers());
  if (players.length === 0) return;
  for (const player of players)
    try {
      if (player.hasTag(DEBUG_CFG.tag)) draw(player);
      if (player.hasTag(STORM_TILT_DEBUG_TAG)) {
        drawStormTiltDebug([player]);
        let drawn = 0;
        for (const state of headStates.values())
          if (
            state.entity.isValid &&
            state.entity.dimension.id === player.dimension.id &&
            state.attachmentTarget &&
            Math.hypot(
              state.position.x - player.location.x,
              state.position.y - player.location.y,
              state.position.z - player.location.z,
            ) < 96
          ) {
            particle(player, "minecraft:villager_happy", state.attachmentTarget);
            particle(player, "minecraft:critical_hit_emitter", state.entity.location);
            if (++drawn >= 6) break;
          }
      }
    } catch (error) {
      reportCaughtError("storm_head/debug", "draw storm debug", error);
    }
};
