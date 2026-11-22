import { countRuntimeOperation } from "./RuntimePerformance.js";
import type { Entity } from "@minecraft/server";
export const setDeclaredProperty = (
  entity: Entity,
  id: string,
  value: boolean | number | string,
): boolean => {
  if (!entity.isValid) return false;
  const previous = entity.getProperty(id);
  if (previous === undefined) return false;
  if (previous !== value) (countRuntimeOperation("propertyWrites"), entity.setProperty(id, value));
  return true;
};
