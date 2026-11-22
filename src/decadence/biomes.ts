import {DECADENCE_BIOME_NAMES} from "./palette.js";
import type {DecadenceBiome} from "./palette.js";
import type {Position} from "./network.js";
import {corruptionHash} from "./stamps.js";
const smooth = (value: number): number => value * value * (3 - 2 * value);
const fieldHash = (x: number, z: number, seed: number): number => {
  let h = corruptionHash(x, 0, z, seed);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
export const decadenceNoise = (x: number, z: number, seed: number): number => {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    fx = smooth(x - ix),
    fz = smooth(z - iz),
    a = fieldHash(ix, iz, seed),
    b = fieldHash(ix + 1, iz, seed),
    c = fieldHash(ix, iz + 1, seed),
    d = fieldHash(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
};
const noise = decadenceNoise;
export const decadenceTerrainBiome = (pos: Position, seed: number): number => {
  const x = pos.x + (noise(pos.x / 17, pos.z / 17, seed + 411) - 0.5) * 20,
    z = pos.z + (noise(pos.x / 21, pos.z / 21, seed + 533) - 0.5) * 20;
  let winner = -1,
    best = 0.8;
  for (let i = 0; i < 3; i++) {
    const score =
      noise(x / 42, z / 42, seed + 773 + i * 193) + 0.12 * (noise(x / 5, z / 5, seed + 991 + i * 47) - 0.5);
    if (score > best) {
      best = score;
      winner = i;
    }
  }
  return winner;
};
export const decadenceBiomeAt = (pos: Position, seed: number): DecadenceBiome => {
  const x = pos.x + (noise(pos.x / 36, pos.z / 36, seed + 17) - 0.5) * 18,
    z = pos.z + (noise(pos.x / 36, pos.z / 36, seed + 71) - 0.5) * 18;
  return DECADENCE_BIOME_NAMES[
    corruptionHash(Math.floor(x / 24), 0, Math.floor(z / 24), seed) % DECADENCE_BIOME_NAMES.length
  ];
};
export const decadenceVegetationDensity = (biome: DecadenceBiome): number =>
  ({ soil: 0.055, stone: 0.025, flesh: 0.045, fungal: 0.05, root: 0.06, charred: 0.025, transition: 0.05 })[
    biome
  ];
