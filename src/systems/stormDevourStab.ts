import {MolangVariableMap} from "@minecraft/server";
import type {Dimension} from "@minecraft/server";
import {reportCaughtError} from "../core/diagnostics.js";
import {shakeStormStabImpact} from "./stormTerrainExplosions.js";
import type {StormAttack} from "./stormTentacleCombat.js";
export const devourStabStrength = (speed: number, radius: number) =>
  Math.max(0.35, Math.min(1, 0.25 + speed * 0.16 + radius * 0.2));
export const emitDevourStabImpact = (dimension: Dimension, attack: StormAttack, retract = false) => {
  const cue = attack.devourStab;
  if (!cue) return;
  const point = {
    x: attack.point.x + attack.normal.x * 0.2,
    y: attack.point.y + attack.normal.y * 0.2,
    z: attack.point.z + attack.normal.z * 0.2,
  };
  if (
    point.y < dimension.heightRange.min ||
    point.y >= dimension.heightRange.max ||
    !dimension.isChunkLoaded(point)
  )
    return;
  const soil = /dirt|grass|mud|root|gravel/.test(attack.blockType ?? ""),
    sand = /sand/.test(attack.blockType ?? ""),
    wood = /wood|log|plank|stem/.test(attack.blockType ?? ""),
    nether = /netherrack|nether_brick/.test(attack.blockType ?? "");
  const color = sand
      ? { red: 0.76, green: 0.68, blue: 0.46 }
      : soil || wood
        ? { red: 0.39, green: 0.27, blue: 0.16 }
        : nether
          ? { red: 0.43, green: 0.17, blue: 0.15 }
          : { red: 0.48, green: 0.47, blue: 0.45 },
    variables = new MolangVariableMap();
  variables.setColorRGB("variable.material", color);
  variables.setFloat("variable.strength", cue.strength * (retract ? 0.35 : 1));
  variables.setVector3("variable.normal", attack.normal);
  for (const id of retract
    ? ["decayed:devour_stab_dust"]
    : ["decayed:devour_stab_debris", "decayed:devour_stab_dust"])
    try {
      dimension.spawnParticle(id, point, variables);
    } catch (error) {
      reportCaughtError("stormDevourStab", "impact particles", error, { cooldownTicks: 100 });
    }
  if (retract) return;
  try {
    dimension.playSound("random.explode", point, {
      volume: 0.8 + cue.strength,
      pitch: 0.58 + cue.strength * 0.12,
    });
    dimension.playSound(sand ? "dig.sand" : wood ? "dig.wood" : soil ? "dig.gravel" : "dig.stone", point, {
      volume: 1.2,
      pitch: 0.65,
    });
  } catch (error) {
    reportCaughtError("stormDevourStab", "impact audio", error, { cooldownTicks: 100 });
  }
  shakeStormStabImpact(dimension, attack);
};
