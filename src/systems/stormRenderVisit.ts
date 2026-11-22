import {GameMode,system,world} from "@minecraft/server";
import type {Player,Vector2,Vector3} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {scheduleInterval,scheduleNextTick} from "../core/Scheduler.js";
import {profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
type ReturnPoint = { version: 1; dimension: string; location: Vector3; rotation: Vector2; mode: GameMode };
export type StormRenderTarget = { id: string; dimension: string; location: Vector3 };
const KEY = "decayed:storm_render_return_v1",
  visiting = new Set<string>(),
  suppressUntil = new WeakMap<Player, number>();
let recoveryCursor = 0;
export const isStormRenderVisit = (player: Player): boolean =>
  visiting.has(player.id) || (suppressUntil.get(player) ?? 0) > system.currentTick;
const decode = (raw: unknown): ReturnPoint | undefined => {
  if (raw === undefined) return;
  if (typeof raw !== "string" || raw.length > 2000) throw Error("Malformed Storm render return point");
  const p = JSON.parse(raw) as ReturnPoint;
  if (
    !p ||
    p.version !== 1 ||
    typeof p.dimension !== "string" ||
    !/^[a-zA-Z0-9_:.-]{1,128}$/.test(p.dimension) ||
    !p.location ||
    !p.rotation ||
    ![p.location.x, p.location.y, p.location.z, p.rotation.x, p.rotation.y].every(Number.isFinite) ||
    Math.abs(p.location.x) > 30000000 ||
    Math.abs(p.location.z) > 30000000 ||
    !Object.values(GameMode).includes(p.mode)
  )
    throw Error("Invalid Storm render return point");
  return p;
};
export const restoreStormRenderVisit = (player: Player): boolean => {
  if (!player.isValid) return false;
  const saved = decode(player.getDynamicProperty(KEY));
  if (!saved) return true;
  visiting.add(player.id);
  suppressUntil.set(player, system.currentTick + 10);
  try {
    player.setGameMode(GameMode.Spectator);
    player.teleport(saved.location, {
      dimension: world.getDimension(saved.dimension),
      rotation: saved.rotation,
      checkForBlocks: false,
      keepVelocity: false,
    });
    if (
      !player.tryTeleport(saved.location, {
        dimension: player.dimension,
        rotation: saved.rotation,
        checkForBlocks: true,
        keepVelocity: false,
      })
    )
      throw Error("Storm render return location is obstructed; retaining Spectator protection");
    player.clearVelocity();
    player.setGameMode(saved.mode);
    player.setDynamicProperty(KEY);
    return true;
  } catch (error) {
    reportCaughtError("storm/render", "restore persisted player return point", error, {
      level: "error",
      cooldownTicks: 40,
    });
    return false;
  } finally {
    visiting.delete(player.id);
  }
};
export const visitStormBody = async (player: Player, target: StormRenderTarget): Promise<boolean> => {
  if (!player.isValid || visiting.has(player.id)) return false;
  if (!restoreStormRenderVisit(player)) return false;
  const saved: ReturnPoint = {
      version: 1,
      dimension: player.dimension.id,
      location: { ...player.location },
      rotation: player.getRotation(),
      mode: player.getGameMode(),
    },
    raw = JSON.stringify(saved);
  decode(raw);
  player.setDynamicProperty(KEY, raw);
  if (player.getDynamicProperty(KEY) !== raw) throw Error("Storm render return point was not persisted");
  visiting.add(player.id);
  suppressUntil.set(player, system.currentTick + 40);
  let complete = false;
  try {
    player.setGameMode(GameMode.Spectator);
    const dimension = world.getDimension(target.dimension),
      range = dimension.heightRange,
      location = {
        x: target.location.x + 24,
        y: Math.max(range.min + 2, Math.min(range.max - 2, target.location.y + 8)),
        z: target.location.z,
      };
    player.teleport(location, {
      dimension,
      facingLocation: target.location,
      checkForBlocks: false,
      keepVelocity: false,
    });
    await system.waitTicks(20);
    complete = player.isValid;
  } finally {
    visiting.delete(player.id);
    if (player.isValid && !restoreStormRenderVisit(player)) complete = false;
  }
  return complete;
};
scheduleInterval(
  "storm/render-return",
  "critical",
  () => {
    const players = cache.players ?? [];
    for (let i = 0; i < Math.min(4, players.length); i++) {
      const player = players[recoveryCursor++ % players.length];
      if (player.isValid && !visiting.has(player.id))
        try {
          restoreStormRenderVisit(player);
        } catch (error) {
          reportCaughtError("storm/render", "read recovery journal", error, {
            level: "error",
            cooldownTicks: 100,
          });
        }
    }
  },
  20,
);
world.afterEvents.playerSpawn.subscribe(
  profileCallback("storm/render-return/spawn", ({ player }) =>
    scheduleNextTick("storm/render-return/spawn", "critical", () => {
      if (player.isValid)
        try {
          restoreStormRenderVisit(player);
        } catch (error) {
          reportCaughtError("storm/render", "restore player after rejoin", error, { level: "error" });
        }
    }),
  ),
);
