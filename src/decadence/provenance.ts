import type {Position} from "./network.js";
export type Territory = { radius: number; growth: number; player?: string };
export type Provenance = { storm?: string; territory?: Territory; reclaiming?: true; dormant?: true };
export const validStormId = (id: unknown): id is string =>
  typeof id === "string" && /^[-a-zA-Z0-9_:./]{1,128}$/.test(id);
export const validProvenance = (value: Provenance): boolean =>
  (value.storm === undefined || validStormId(value.storm)) &&
  (value.reclaiming === undefined || (value.reclaiming === true && value.storm !== undefined)) &&
  (value.dormant === undefined || (value.dormant === true && value.territory !== undefined)) &&
  (value.territory === undefined ||
    (value.storm !== undefined &&
      !!value.territory &&
      Number.isInteger(value.territory.radius) &&
      value.territory.radius >= 16 &&
      value.territory.radius <= 100 &&
      Number.isFinite(value.territory.growth) &&
      value.territory.growth >= 1 &&
      value.territory.growth <= 4 &&
      (value.territory.player === undefined || validStormId(value.territory.player))));
export const provenance = (value: Provenance): Provenance => ({
  ...(value.storm ? { storm: value.storm } : {}),
  ...(value.territory ? { territory: { ...value.territory } } : {}),
  ...(value.reclaiming ? { reclaiming: true as const } : {}),
  ...(value.dormant ? { dormant: true as const } : {}),
});
export const insideTerritory = (colony: Provenance & { origin: Position }, pos: Position): boolean =>
  !colony.territory ||
  Math.hypot(pos.x - colony.origin.x, pos.z - colony.origin.z) <= colony.territory.radius;

export const sameTerritoryOrigin = (a: Territory | undefined, b: Territory | undefined): boolean =>
  a?.radius === b?.radius && a?.player === b?.player;
