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

const componentNumber = (entity, id) => {
  try {
    const value = entity.getComponent(id)?.value;
    return typeof value === "number" ? value : Number(value) || 0;
  } catch {
    return 0;
  }
};

const propertyString = (entity, id) => {
  try {
    const value = entity.getProperty(id);
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
};

/**
 * Recognizes the two detached Wither Storm bodies without depending on their helper tags.
 * The old movement code only trusted s_l/s_r; those tags are not guaranteed during every
 * severed transition, while variants 14/15 and decayed:storm_phases are authoritative.
 */
export const isSeveredStormBody = (entity) => {
  if (!valid(entity) || entity.typeId !== "minecraft:ender_dragon") return false;
  if (hasTag(entity, "s_l") || hasTag(entity, "s_r")) return true;
  const variant = componentNumber(entity, "minecraft:variant");
  if (variant === 14 || variant === 15) return true;
  const phase = propertyString(entity, "decayed:storm_phases");
  return phase === "severed_left" || phase === "severed_right";
};

export const isMainStormBody = (entity) => {
  if (!valid(entity) || entity.typeId !== "minecraft:ender_dragon") return false;
  if (isSeveredStormBody(entity)) return false;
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
  return true;
};

/** Only awakened severed bodies participate in active movement; play-dead pieces stay still. */
export const isSideStormBody = (entity) => {
  if (!isSeveredStormBody(entity)) return false;
  if (propertyString(entity, "decayed:storm_cycles") === "severed") return true;
  const phase = propertyString(entity, "decayed:storm_phases");
  const skin = componentNumber(entity, "minecraft:skin_id");
  const variant = componentNumber(entity, "minecraft:variant");
  return skin === 3 && (variant === 14 || variant === 15) && (phase === "severed_left" || phase === "severed_right");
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
