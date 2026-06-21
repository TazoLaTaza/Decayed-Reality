import { CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, GameMode, world } from "@minecraft/server";
import { cache } from "./cache.js";
import { dimensions } from "../core/world.js";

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

export function resolveCommandOrigin(origin) {
  const player = sourcePlayer(origin);
  if (player?.dimension && player?.location) return { entity: player, dimension: player.dimension, location: player.location };
  const entity = origin?.sourceEntity;
  if (entity?.isValid && entity.dimension && entity.location) return { entity, dimension: entity.dimension, location: entity.location };
  const block = origin?.sourceBlock;
  if (block?.dimension && block?.location) return { block, dimension: block.dimension, location: block.location };
  return null;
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

export function isDragonType(typeId) {
  return typeId === "minecraft:ender_dragon" || typeId === "decayed:wither_storm_entity";
}

export function isMainStorm(e) {
  return !!e?.isValid && isDragonType(e.typeId) && hasFamily(e, "main_wither_storm");
}

export function isStorm(e) {
  if (!e?.isValid) return false;
  if (e.typeId === "decayed:commanded_wither" || e.typeId === "decayed:wither_storm" || e.typeId === "decayed:storm_head") return true;
  return isDragonType(e.typeId) && (hasFamily(e, "main_wither_storm") || hasFamily(e, "wither_storm"));
}

export function dist2(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function getStorms(dim = null) {
  const out = [];
  const seen = new Set();
  const dims = dim ? [dim] : dimensions();
  for (const d of dims) {
    if (!d?.id) continue;
    for (const type of ["minecraft:ender_dragon", "decayed:wither_storm_entity"]) {
      try {
        for (const e of d.getEntities({ type })) {
          if (!isStorm(e) || seen.has(e.id)) continue;
          seen.add(e.id);
          out.push(e);
        }
      } catch {}
    }
    for (const type of ["decayed:commanded_wither", "decayed:wither_storm", "decayed:storm_head"]) {
      try {
        for (const e of d.getEntities({ type })) {
          if (!isStorm(e) || seen.has(e.id)) continue;
          seen.add(e.id);
          out.push(e);
        }
      } catch {}
    }
  }
  return out;
}

export function getHeads(dim = null) {
  const out = [];
  const dims = dim ? [dim] : dimensions();
  for (const d of dims) {
    if (!d?.id) continue;
    try { out.push(...d.getEntities({ type: "decayed:storm_head" }).filter(e => e?.isValid)); } catch {}
  }
  return out;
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
  const src = resolveCommandOrigin(origin);
  const dim = src?.dimension ?? null;
  if (selector === "selected" || selector === "targeted") {
    const picked = normalizeMany(entityArg).filter(isStorm);
    if (picked.length) return picked;
    return [];
  }
  if (selector === "all") {
    const storms = getStorms(null);
    if (dim) storms.push(...getStorms(dim));
    const out = [];
    const seen = new Set();
    for (const storm of storms) {
      if (!storm?.isValid || seen.has(storm.id)) continue;
      seen.add(storm.id);
      out.push(storm);
    }
    return out;
  }
  const storms = getStorms(dim);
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

export function analyzeEnderDragon(entity) {
  if (!entity || !entity.isValid) return null;
  if (entity.typeId !== "minecraft:ender_dragon" && entity.typeId !== "decayed:wither_storm_entity") return null;

  const families = [];
  const familyComp = entity.getComponent("minecraft:type_family");
  if (familyComp) {
    const knownFamilies = [
      "dragon", "mob", "wither_storm", "wither_storm_body", "main_wither_storm", 
      "wither_storm_head", "wither", "undead", "cluster_absorb", "wither_storm_entity", 
      "formidable", "dark_sky"
    ];
    for (const fam of knownFamilies) {
      try {
        if (familyComp.hasTypeFamily(fam)) {
          families.push(fam);
        }
      } catch {}
    }
  }

  const properties = {};
  const knownProperties = [
    // Decayed Reality properties
    "decayed:storm_phases", "decayed:storm_cycles", "decayed:tentacle_attack",
    "decayed:proc_scale_x", "decayed:proc_scale_y", "decayed:proc_scale_z", "decayed:proc_active",
    // Crackers Wither Storm Mod Bedrock Port properties
    "witherstormmod:dragon_or_storm", "witherstormmod:symbiont_ready", "witherstormmod:has_target",
    "witherstormmod:has_beam", "witherstormmod:consumed_objects", "witherstormmod:has_risen",
    "witherstormmod:death", "witherstormmod:is_bowels_ready"
  ];
  for (const prop of knownProperties) {
    try {
      const val = entity.getProperty(prop);
      if (val !== undefined && val !== null) {
        properties[prop] = val;
      }
    } catch {}
  }

  let skinId = undefined;
  try { skinId = entity.getComponent("minecraft:skin_id")?.value; } catch {}
  let variant = undefined;
  try { variant = entity.getComponent("minecraft:variant")?.value ?? entity.getComponent("minecraft:mark_variant")?.value; } catch {}

  let addon = "vanilla";
  let role = "dragon";

  if (families.includes("main_wither_storm") || properties["decayed:storm_phases"] !== undefined || entity.typeId === "decayed:wither_storm_entity") {
    addon = "decayed";
    if (families.includes("wither_storm_head") || skinId === 10) {
      role = "head";
    } else if (families.includes("wither_storm_body") || properties["decayed:storm_phases"] !== undefined) {
      role = "body";
    }
  } else if (
    families.includes("wither_storm_entity") || 
    properties["witherstormmod:dragon_or_storm"] !== undefined ||
    (families.includes("wither_storm") && !families.includes("main_wither_storm"))
  ) {
    addon = "crackers";
    const status = properties["witherstormmod:dragon_or_storm"];
    if (status === "head" || families.includes("wither_storm_head")) {
      role = "head";
    } else if (status === "storm" || families.includes("wither_storm_body")) {
      role = "body";
    } else if (status === "dead_body") {
      role = "dead_body";
    } else if (status === "dragon") {
      role = "dragon";
    }
  } else if (families.includes("dragon")) {
    addon = "vanilla";
    role = "dragon";
  }

  return {
    id: entity.id,
    typeId: entity.typeId,
    addon,
    role,
    families,
    properties,
    skinId,
    variant
  };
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

  let extra = "";
  if (isDragonType(e.typeId)) {
    const analysis = analyzeEnderDragon(e);
    if (analysis) {
      extra = ` [addon=${analysis.addon} role=${analysis.role} fams=${analysis.families.join(",")} props=${JSON.stringify(analysis.properties)}]`;
    }
  }

  return `${e.id.slice(0, 8)} ${e.typeId} hp=${hp} skin=${skin} mark=${mark} ai=${action} mass=${mass}${extra} @ ${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}`;
}
