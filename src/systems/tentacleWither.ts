import {system} from "@minecraft/server";
import type {Entity,Player,Vector3} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {reportCaughtError} from "../core/diagnostics.js";
const refreshed = new WeakMap<Player, number>(),
  checked = new WeakMap<readonly Vector3[], number>();
export const tentacleWitherDue = (points: readonly Vector3[]): boolean =>
  (checked.get(points) ?? -Infinity) + 10 <= system.currentTick;
export const refreshTentacleWither = (
  owner: Entity,
  points: readonly Vector3[],
  radii: number | readonly number[],
): void => {
  if (!owner.isValid || points.length < 2) return;
  if (!tentacleWitherDue(points)) return;
  checked.set(points, system.currentTick);
  for (const player of cache.players ?? [])
    try {
      if (
        !player.isValid ||
        player.dimension.id !== owner.dimension.id ||
        !["Survival", "Adventure"].includes(player.getGameMode()) ||
        (refreshed.get(player) ?? -Infinity) + 10 > system.currentTick
      )
        continue;
      const bounds = player.getAABB(),
        p = bounds.center;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i],
          d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z },
          length = d.x * d.x + d.y * d.y + d.z * d.z,
          t = length
            ? Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y + (p.z - a.z) * d.z) / length))
            : 0;
        const dx = Math.max(0, Math.abs(p.x - a.x - d.x * t) - bounds.extent.x),
          dy = Math.max(0, Math.abs(p.y - a.y - d.y * t) - bounds.extent.y),
          dz = Math.max(0, Math.abs(p.z - a.z - d.z * t) - bounds.extent.z),
          radius = typeof radii === "number" ? radii : (radii[i - 1] ?? 0);
        if (dx * dx + dy * dy + dz * dz > (Math.max(0, radius) + 2) ** 2) continue;
        player.addEffect("wither", 40, { amplifier: 0, showParticles: false });
        refreshed.set(player, system.currentTick);
        break;
      }
    } catch (error) {
      reportCaughtError("tentacleWither", "refresh nearby player", error, { cooldownTicks: 100 });
    }
};
