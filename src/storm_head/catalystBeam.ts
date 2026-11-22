import {MolangVariableMap} from "@minecraft/server";
import {collectBeamSources} from "./source.js";
import {isCommandedHead} from "./commandedHeads.js";
import {countRuntimeOperation} from "../core/RuntimePerformance.js";
import {cache} from "../clusters/cache.js";
let cursor = 0;
export const tickCatalystBeamParticles = (): void => {
  const sources = collectBeamSources().filter(
    (source) =>
      isCommandedHead(source.entity) &&
      cache.players.some(
        (player) =>
          player.isValid &&
          player.dimension.id === source.entity.dimension.id &&
          Math.hypot(
            player.location.x - source.origin.x,
            player.location.y - source.origin.y,
            player.location.z - source.origin.z,
          ) <= 192,
      ),
  );
  for (let i = 0; i < Math.min(2, sources.length); i++) {
    const source = sources[cursor++ % sources.length],
      map = new MolangVariableMap();
    if (!source.entity.dimension.isChunkLoaded(source.origin)) continue;
    map.setVector3("variable.beam", {
      x: source.direction.x * source.length,
      y: source.direction.y * source.length,
      z: source.direction.z * source.length,
    });
    countRuntimeOperation("particleSpawns");
    source.entity.dimension.spawnParticle("decayed:catalyst_beam", source.origin, map);
  }
};
