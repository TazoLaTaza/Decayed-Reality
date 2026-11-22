import type {Dimension,Vector3} from "@minecraft/server";
export const SPORE_SPREADER = {
  id: "decayed:fleshy_spore_spreader",
  radius: 6,
  duration: 160,
  cooldown: 600,
  maxActive: 16,
  maxPending: 128,
  queriesPerPass: 4,
  particlesPerPass: 4,
} as const;
export type SporeMist = {
  dimension: Dimension;
  origin: Vector3;
  start: number;
  until: number;
  mistAt: number;
  sporesAt: number;
};
export const sporeMistAreas = new Map<string, SporeMist>();
export const inSporeMist = (dimension: string, point: Vector3, tick: number): boolean => {
  for (const area of sporeMistAreas.values())
    if (area.dimension.id === dimension && tick < area.until) {
      const dx = point.x - area.origin.x,
        dy = point.y - area.origin.y,
        dz = point.z - area.origin.z;
      if (dx * dx + dy * dy + dz * dz <= SPORE_SPREADER.radius ** 2) return true;
    }
  return false;
};
