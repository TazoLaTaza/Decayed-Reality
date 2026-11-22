import type {Entity} from "@minecraft/server";

export const STORM_RELOAD_TAG = "decayed:reload_rehydrating";
const guarded = new Set<string>(),
  cleanup = new Set<(ids: ReadonlySet<string>) => void>(),
  resume = new Set<(entities: readonly Entity[]) => void>(),
  remap = new Set<(ids: ReadonlyMap<string, string>) => void>();
let spawning = 0;
export const isStormRehydrating = (entity: Entity | null | undefined): boolean =>
  spawning > 0 ||
  (!!entity && (guarded.has(entity.id) || (entity.isValid && entity.hasTag(STORM_RELOAD_TAG))));
export const guardStormReload = (entity: Entity): void => {
  guarded.add(entity.id);
  entity.addTag(STORM_RELOAD_TAG);
};
export const releaseStormReload = (entity: Entity): void => {
  guarded.delete(entity.id);
  if (entity.isValid) entity.removeTag(STORM_RELOAD_TAG);
};
export const stageStormReload = <T,>(spawn: () => T): T => {
  spawning++;
  try {
    return spawn();
  } finally {
    spawning--;
  }
};
export const onStormReloadCleanup = (handler: (ids: ReadonlySet<string>) => void): void => {
  cleanup.add(handler);
};
export const onStormReloadResume = (handler: (entities: readonly Entity[]) => void): void => {
  resume.add(handler);
};
export const onStormReloadRemap = (handler: (ids: ReadonlyMap<string, string>) => void): void => {
  remap.add(handler);
};
export const forgetStormReload = (ids: ReadonlySet<string>): void => {
  for (const handler of cleanup) handler(ids);
};
export const resumeStormReload = (entities: readonly Entity[]): void => {
  for (const handler of resume) handler(entities);
};
export const remapStormReload = (ids: ReadonlyMap<string, string>): void => {
  for (const handler of remap) handler(ids);
};
