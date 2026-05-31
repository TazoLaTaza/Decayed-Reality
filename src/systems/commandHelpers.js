import { CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, GameMode, world } from "@minecraft/server";
import { cache } from "./cache.js";

export const NS = "decayed";
export const S = CustomCommandStatus.Success, F = CustomCommandStatus.Failure;
export const ok = (message = "OK") => ({ status: S, message });
export const fail = (message = "Command failed") => ({ status: F, message });
export const enumParam = (name, enumName) => ({ name: enumName ?? name, type: CustomCommandParamType.Enum });
export const intParam = name => ({ name, type: CustomCommandParamType.Integer });
export const floatParam = name => ({ name, type: CustomCommandParamType.Float });
export const boolParam = name => ({ name, type: CustomCommandParamType.Boolean });
export const stringParam = name => ({ name, type: CustomCommandParamType.String });
export const playerParam = name => ({ name, type: CustomCommandParamType.PlayerSelector });
export const entityParam = name => ({ name, type: CustomCommandParamType.EntitySelector });
export const locParam = name => ({ name, type: CustomCommandParamType.Location });
export const adminPerm = CommandPermissionLevel.Admin;
export const opPerm = CommandPermissionLevel.GameDirectors;
export const anyPerm = CommandPermissionLevel.Any;

export function sourcePlayer(origin) {
  const e = origin?.sourceEntity;
  return e?.isValid && e.typeId === "minecraft:player" ? e : null;
}

export function reply(origin, msg) {
  try { sourcePlayer(origin)?.sendMessage(msg); } catch {}
}

export function isCreative(player) {
  try { return player?.getGameMode?.() === GameMode.creative || player?.getGameMode?.() === "creative"; } catch { return false; }
}

export function normalizeOne(v) {
  return Array.isArray(v) ? v.find(e => e?.isValid) ?? null : v;
}

export function normalizeMany(v) {
  if (!v) return [];
  return (Array.isArray(v) ? v : [v]).filter(e => e?.isValid);
}

export function hasFamily(e, family) {
  try { return !!e?.getComponent?.("minecraft:type_family")?.hasTypeFamily?.(family); } catch { return false; }
}

export function isMainStorm(e) {
  return !!e?.isValid && e.typeId === "minecraft:ender_dragon" && hasFamily(e, "main_wither_storm");
}

export function isStorm(e) {
  if (!e?.isValid) return false;
  if (e.typeId === "decayed:commanded_wither" || e.typeId === "decayed:wither_storm" || e.typeId === "decayed:storm_head") return true;
  return e.typeId === "minecraft:ender_dragon" && (hasFamily(e, "main_wither_storm") || hasFamily(e, "wither_storm"));
}

export function dist2(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function getStorms(dim = null) {
  const out = [];
  for (const e of [...(cache.commandedWithers || []), ...(cache.dragons || [])]) {
    if (!isStorm(e)) continue;
    if (dim && e.dimension.id !== dim.id) continue;
    if (!out.some(x => x.id === e.id)) out.push(e);
  }
  return out;
}

export function getHeads(dim = null) {
  return (cache.stormHeads || []).filter(e => e?.isValid && (!dim || e.dimension.id === dim.id));
}

export function getClusters(dim = null) {
  const cached = cache.shakingClusters || [];
  if (cached.length) return cached.filter(e => e?.isValid && (!dim || e.dimension.id === dim.id));
  const out = [];
  for (const d of ["overworld", "nether", "the_end"]) {
    let dimension;
    try { dimension = world.getDimension(d); } catch { continue; }
    if (dim && dimension.id !== dim.id) continue;
    try { out.push(...dimension.getEntities({ type: "decayed:cluster" })); } catch {}
  }
  return out.filter(e => e?.isValid);
}

export function selectStorms(origin, selector = "nearest", entityArg = null) {
  const src = sourcePlayer(origin) ?? origin?.sourceEntity ?? null;
  const dim = src?.dimension ?? null;
  if (selector === "selected" || selector === "targeted") {
    const picked = normalizeMany(entityArg).filter(isStorm);
    if (picked.length) return picked;
    return [];
  }
  const storms = selector === "all" ? getStorms(null) : getStorms(dim);
  if (selector === "all") return storms;
  const loc = src?.location ?? { x: 0, y: 0, z: 0 };
  let best = null, bd = Infinity;
  for (const storm of storms) {
    const d = dist2(storm.location, loc);
    if (d < bd) { bd = d; best = storm; }
  }
  return best ? [best] : [];
}

export function applyEvent(entity, eventId) {
  if (!entity?.isValid || !eventId) return false;
  try { entity.triggerEvent(eventId); return true; } catch {}
  try { entity.runCommand?.(`event entity @s ${eventId}`); return true; } catch {}
  return false;
}

export function removeEntity(entity) {
  if (!entity?.isValid) return false;
  try { entity.remove(); return true; } catch {}
  try { entity.kill?.(); return true; } catch {}
  try { entity.runCommand?.("kill @s"); return true; } catch {}
  return false;
}

export function setEntityHealth(entity, amount) {
  try {
    const h = entity?.getComponent?.("minecraft:health");
    if (!h) return false;
    if (typeof h.setCurrentValue === "function") h.setCurrentValue(amount);
    else h.currentValue = amount;
    return true;
  } catch { return false; }
}

export function getEntityInfo(e) {
  if (!e?.isValid) return "invalid";
  let hp = "?", mark = "?", skin = "?", action = "?", mass = "?";
  try { hp = Math.floor(e.getComponent("minecraft:health")?.currentValue ?? -1); } catch {}
  try { mark = e.getComponent("minecraft:mark_variant")?.value ?? e.getComponent("minecraft:variant")?.value ?? "?"; } catch {}
  try { skin = e.getComponent("minecraft:skin_id")?.value ?? "?"; } catch {}
  try { action = e.getDynamicProperty("q_last_action") ?? "?"; } catch {}
  try { mass = e.getDynamicProperty("decayed:mass") ?? "?"; } catch {}
  const p = e.location;
  return `${e.id.slice(0, 8)} ${e.typeId} hp=${hp} skin=${skin} mark=${mark} ai=${action} mass=${mass} @ ${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}`;
}
