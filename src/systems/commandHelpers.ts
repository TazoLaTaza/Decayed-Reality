import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isStormBodyDragon } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, GameMode, Player } from "@minecraft/server";
import type { Block, CustomCommandOrigin, CustomCommandParameter, CustomCommandResult, Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { dimensions } from "../core/world.js";

export const NS = "decayed";
export const S = CustomCommandStatus.Success,
  F = CustomCommandStatus.Failure;
export const ok = (message = "OK"): CustomCommandResult => ({ status: S, message });
export const fail = (message = "Command failed"): CustomCommandResult => ({ status: F, message });
export const enumParam = (name: string, enumName?: string): CustomCommandParameter => ({
  name: enumName ?? name,
  type: CustomCommandParamType.Enum,
});
export const intParam = (name: string): CustomCommandParameter => ({
  name,
  type: CustomCommandParamType.Integer,
});
export const floatParam = (name: string): CustomCommandParameter => ({
  name,
  type: CustomCommandParamType.Float,
});
export const boolParam = (name: string): CustomCommandParameter => ({
  name,
  type: CustomCommandParamType.Boolean,
});
export const stringParam = (name: string): CustomCommandParameter => ({
  name,
  type: CustomCommandParamType.String,
});
export const playerParam = (name: string): CustomCommandParameter => ({
  name,
  type: CustomCommandParamType.PlayerSelector,
});
export const entityParam = (name: string): CustomCommandParameter => ({
  name,
  type: CustomCommandParamType.EntitySelector,
});
export const locParam = (name: string): CustomCommandParameter => ({
  name,
  type: CustomCommandParamType.Location,
});
export const adminPerm = CommandPermissionLevel.Admin;
export const opPerm = CommandPermissionLevel.GameDirectors;
export const anyPerm = CommandPermissionLevel.Any;

export function sourcePlayer(origin: CustomCommandOrigin | null | undefined): Player | null {
  const e = origin?.sourceEntity;
  return e instanceof Player && e.isValid ? e : null;
}

export type ResolvedCommandOrigin = {
  entity?: Entity;
  block?: Block;
  dimension: Dimension;
  location: Vector3;
};
export function resolveCommandOrigin(
  origin: CustomCommandOrigin | null | undefined,
): ResolvedCommandOrigin | null {
  const player = sourcePlayer(origin);
  if (player?.dimension && player?.location)
    return { entity: player, dimension: player.dimension, location: player.location };
  const entity = origin?.sourceEntity;
  if (entity?.isValid && entity.dimension && entity.location)
    return { entity, dimension: entity.dimension, location: entity.location };
  const block = origin?.sourceBlock;
  if (block?.dimension && block?.location)
    return { block, dimension: block.dimension, location: block.location };
  return null;
}

export function reply(origin: CustomCommandOrigin | null | undefined, msg: string): void {
  try {
    sourcePlayer(origin)?.sendMessage(msg);
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      "sourcePlayer(origin)?.sendMessage(msg); at source line 37",
      error,
    );
  }
}

export function isCreative(player: Player | null | undefined): boolean {
  try {
    return player?.getGameMode() === GameMode.Creative;
  } catch (error) {
    reportCaughtError("systems/commandHelpers", "read player game mode", error);
    return false;
  }
}

const validEntity = (value: unknown): value is Entity => {
  try {
    return !!value && typeof value === "object" && "isValid" in value && (value as Entity).isValid;
  } catch {
    return false;
  }
};
export function normalizeOne(value: unknown): Entity | null {
  return Array.isArray(value) ? (value.find(validEntity) ?? null) : validEntity(value) ? value : null;
}

export function normalizeMany(value: unknown): Entity[] {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).filter(validEntity);
}

export function hasFamily(entity: Entity | null | undefined, family: string): boolean {
  try {
    return !!entity?.getComponent("minecraft:type_family")?.hasTypeFamily(family);
  } catch (error) {
    reportCaughtError("systems/commandHelpers", `check entity family ${family}`, error);
    return false;
  }
}

export function isMainStorm(e: Entity | null | undefined): e is Entity {
  return isStormBodyDragon(e);
}

export function isStorm(e: Entity | null | undefined): e is Entity {
  if (!e?.isValid) return false;
  if (e.typeId === "decayed:wither_storm" || e.typeId === "decayed:storm_head") return true;
  return (
    e.typeId === "minecraft:ender_dragon" &&
    (hasFamily(e, "main_wither_storm") || hasFamily(e, "wither_storm"))
  );
}

export function dist2(a: Vector3, b: Vector3): number {
  const dx = a.x - b.x,
    dy = a.y - b.y,
    dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function getStorms(dim: Dimension | null = null): Entity[] {
  const out: Entity[] = [];
  const seen = new Set<string>();
  const dims = dim ? [dim] : dimensions();
  for (const d of dims) {
    if (!d?.id) continue;
    try {
      for (const e of (countRuntimeOperation("entityQueries"),
      d.getEntities({ type: "minecraft:ender_dragon" }))) {
        if (!isStorm(e) || seen.has(e.id)) continue;
        seen.add(e.id);
        out.push(e);
      }
    } catch (error) {
      reportCaughtError(
        "systems/commandHelpers",
        'for (const e of d.getEntities({ type: "minecraft:ender_dragon" })) { if (!isStorm(e) || seen.has(e.id)) continue; seen.add(e.id); out.push(e at source line 84',
        error,
      );
    }
    for (const type of ["decayed:wither_storm", "decayed:storm_head"]) {
      try {
        for (const e of (countRuntimeOperation("entityQueries"), d.getEntities({ type }))) {
          if (!isStorm(e) || seen.has(e.id)) continue;
          seen.add(e.id);
          out.push(e);
        }
      } catch (error) {
        reportCaughtError(
          "systems/commandHelpers",
          "for (const e of d.getEntities({ type })) { if (!isStorm(e) || seen.has(e.id)) continue; seen.add(e.id); out.push(e); } at source line 92",
          error,
        );
      }
    }
  }
  return out;
}

export function getHeads(dim: Dimension | null = null): Entity[] {
  const out: Entity[] = [];
  const dims = dim ? [dim] : dimensions();
  for (const d of dims) {
    if (!d?.id) continue;
    try {
      out.push(
        ...(countRuntimeOperation("entityQueries"), d.getEntities({ type: "decayed:storm_head" })).filter(
          (e) => e?.isValid,
        ),
      );
    } catch (error) {
      reportCaughtError(
        "systems/commandHelpers",
        'out.push(...d.getEntities({ type: "decayed:storm_head" }).filter(e => e?.isValid)); at source line 103',
        error,
      );
    }
  }
  return out;
}

export function getClusters(dim: Dimension | null = null): Entity[] {
  const cached = cache.shakingClusters || [];
  if (cached.length) return cached.filter((e) => e?.isValid && (!dim || e.dimension.id === dim.id));
  const out: Entity[] = [];
  for (const dimension of dim ? [dim] : dimensions()) {
    if (dim && dimension.id !== dim.id) continue;
    try {
      out.push(
        ...(countRuntimeOperation("entityQueries"), dimension.getEntities({ type: "decayed:cluster" })),
      );
    } catch (error) {
      reportCaughtError(
        "systems/commandHelpers",
        'out.push(...dimension.getEntities({ type: "decayed:cluster" })); at source line 114',
        error,
      );
    }
  }
  return out.filter((e) => e?.isValid);
}

export function selectStorms(
  origin: CustomCommandOrigin | null | undefined,
  selector = "nearest",
  entityArg: unknown = null,
): Entity[] {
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
    const out: Entity[] = [];
    const seen = new Set<string>();
    for (const storm of storms) {
      if (!storm?.isValid || seen.has(storm.id)) continue;
      seen.add(storm.id);
      out.push(storm);
    }
    return out;
  }
  const storms = getStorms(dim);
  const loc = src?.location ?? { x: 0, y: 0, z: 0 };
  let best: Entity | null = null,
    bd = Infinity;
  for (const storm of storms) {
    const d = dist2(storm.location, loc);
    if (d < bd) {
      bd = d;
      best = storm;
    }
  }
  return best ? [best] : [];
}

export function applyEvent(entity: Entity | null | undefined, eventId: string): boolean {
  if (!entity?.isValid || !eventId) return false;
  try {
    entity.triggerEvent(eventId);
    return true;
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      "entity.triggerEvent(eventId); return true; at source line 151",
      error,
    );
  }
  try {
    entity.runCommand?.(`event entity @s ${eventId}`);
    return true;
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      "entity.runCommand?.(`event entity @s ${eventId}`); return true; at source line 152",
      error,
    );
  }
  return false;
}

export function removeEntity(entity: Entity | null | undefined): boolean {
  if (!entity?.isValid) return false;
  try {
    entity.remove();
    return true;
  } catch (error) {
    reportCaughtError("systems/commandHelpers", "entity.remove(); return true; at source line 158", error);
  }
  try {
    entity.kill?.();
    return true;
  } catch (error) {
    reportCaughtError("systems/commandHelpers", "entity.kill?.(); return true; at source line 159", error);
  }
  try {
    entity.runCommand?.("kill @s");
    return true;
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      'entity.runCommand?.("kill @s"); return true; at source line 160',
      error,
    );
  }
  return false;
}

export function setEntityHealth(entity: Entity | null | undefined, amount: number): boolean {
  try {
    const h = entity?.getComponent?.("minecraft:health");
    if (!h) return false;
    h.setCurrentValue(amount);
    return true;
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      'const h = entity?.getComponent?.("minecraft:health"); if (!h) return false; if (typeof h.setCurrentValue === "function") h.setCurrentValue(a at source line 171',
      error,
    );
    return false;
  }
}

export function getEntityInfo(e: Entity | null | undefined): string {
  if (!e?.isValid) return "invalid";
  let hp: string | number = "?",
    mark: string | number = "?",
    skin: string | number = "?",
    action: unknown = "?",
    mass: unknown = "?";
  try {
    hp = Math.floor(e.getComponent("minecraft:health")?.currentValue ?? -1);
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      'hp = Math.floor(e.getComponent("minecraft:health")?.currentValue ?? -1); at source line 177',
      error,
    );
  }
  try {
    mark =
      e.getComponent("minecraft:mark_variant")?.value ?? e.getComponent("minecraft:variant")?.value ?? "?";
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      'mark = e.getComponent("minecraft:mark_variant")?.value ?? e.getComponent("minecraft:variant")?.value ?? "?"; at source line 178',
      error,
    );
  }
  try {
    skin = e.getComponent("minecraft:skin_id")?.value ?? "?";
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      'skin = e.getComponent("minecraft:skin_id")?.value ?? "?"; at source line 179',
      error,
    );
  }
  try {
    action = (countRuntimeOperation("dynamicReads"), e.getDynamicProperty("q_last_action")) ?? "?";
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      'action = e.getDynamicProperty("q_last_action") ?? "?"; at source line 180',
      error,
    );
  }
  try {
    mass = (countRuntimeOperation("dynamicReads"), e.getDynamicProperty("decayed:mass")) ?? "?";
  } catch (error) {
    reportCaughtError(
      "systems/commandHelpers",
      'mass = e.getDynamicProperty("decayed:mass") ?? "?"; at source line 181',
      error,
    );
  }
  const p = e.location;
  return `${e.id.slice(0, 8)} ${e.typeId} hp=${hp} skin=${skin} mark=${mark} ai=${action} mass=${mass} @ ${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}`;
}
