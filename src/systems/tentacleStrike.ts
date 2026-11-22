import { EntityDamageCause, GameMode, Player } from "@minecraft/server";
import type { Entity,Vector3 } from "@minecraft/server";
export const TENTACLE_STRIKE = { smackDamage: 4, slamDamage: 8, horizontal: 0.6, vertical: 0.15 };
export const applyTentacleStrike = (
  owner: Entity,
  target: Entity,
  damage: number,
  scale: number,
  damageCreative = false,
  origin: Vector3 = owner.location,
) => {
  if (target instanceof Player && target.getGameMode() === GameMode.Creative && !damageCreative) return false;
  const applied = target.applyDamage(damage, {
    cause: EntityDamageCause.entityAttack,
    damagingEntity: owner,
  });
  const dx = target.location.x - origin.x,
    dz = target.location.z - origin.z,
    length = Math.max(0.001, Math.hypot(dx, dz));
  target.applyKnockback(
    {
      x: (dx / length) * TENTACLE_STRIKE.horizontal * scale,
      z: (dz / length) * TENTACLE_STRIKE.horizontal * scale,
    },
    TENTACLE_STRIKE.vertical * scale,
  );
  return applied;
};
