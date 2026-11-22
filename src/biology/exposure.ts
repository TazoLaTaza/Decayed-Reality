import type { Entity } from "@minecraft/server";
export const sicknessExposure: {
  add: (entity: Entity, amount: number, source?: string, owner?: Entity) => boolean;
} = { add: () => false };
