const claims = new WeakMap();

export const STORM_MOTION_OWNER = Object.freeze({
  HUNT: "hunt",
  SIDE: "side",
  COMMANDED: "commanded",
  DYNAMIC: "dynamic",
});

const valid = (entity) => {
  try {
    const v = entity?.isValid;
    return typeof v === "function" ? !!v.call(entity) : v !== false && !!entity;
  } catch {
    return false;
  }
};

export const isMainStormBody = (entity) => {
  if (!valid(entity) || entity.typeId !== "minecraft:ender_dragon") return false;
  try {
    const fam = entity.getComponent("minecraft:type_family");
    if (!fam?.hasTypeFamily?.("main_wither_storm")) return false;
  } catch {
    return false;
  }
  try {
    const skin = entity.getComponent("minecraft:skin_id")?.value ?? 0;
    if (Number(skin) === 2) return false;
  } catch {}
  return !hasTag(entity, "s_l") && !hasTag(entity, "s_r");
};

export const isSideStormBody = (entity) => {
  if (!valid(entity) || entity.typeId !== "minecraft:ender_dragon") return false;
  return hasTag(entity, "s_l") || hasTag(entity, "s_r");
};

export const isCommandedWitherBody = (entity) => valid(entity) && entity.typeId === "decayed:commanded_wither";

export const claimStormMotionOwner = (entity, owner, tick = 0) => {
  if (!valid(entity) || !owner) return false;
  const prev = claims.get(entity);
  if (prev && prev.tick === tick && prev.owner !== owner) return false;
  claims.set(entity, { owner, tick });
  return true;
};

export const getStormMotionOwner = (entity, tick = 0) => {
  if (!valid(entity)) return "";
  const prev = claims.get(entity);
  if (!prev || prev.tick !== tick) return "";
  return prev.owner ?? "";
};

export const hasStormMotionOwner = (entity, owner, tick = 0) => getStormMotionOwner(entity, tick) === owner;

function hasTag(entity, tag) {
  try {
    return !!entity.hasTag?.(tag) || (entity.getTags?.() ?? []).includes(tag);
  } catch {
    return false;
  }
}
