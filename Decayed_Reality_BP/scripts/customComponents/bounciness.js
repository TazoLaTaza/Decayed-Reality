import { system, world } from "@minecraft/server";

const NO_FALL_TAG = "nakerdev:bounciness.noFallDamage";
const BOUNCY_TAG = "nakerdev:bouncy";
const PROP = "nakerdev:bounciness_multiplier";
const PLAYER_INTERVAL = 20;
const RAY_CHECK_EVERY = 3;

const bouncinessComponent = {
  onEntityFallOn: ({ entity, block, fallDistance }) => {
    const tags = block.permutation.getTags();
    let b = -1, reduction = 2, limit;
    for (const tag of tags) {
      if (tag.startsWith("nakerdev:bounciness_")) b = Number(tag.split("_")[1]);
      else if (tag.startsWith("nakerdev:bounciness.reduction_")) reduction = Number(tag.split("_")[1]);
      else if (tag.startsWith("nakerdev:bounciness.impulseLimit_")) limit = Number(tag.split("_")[1]);
    }
    if (b < 0 || entity.isSneaking) return;
    const multiplier = entity.getDynamicProperty(PROP) ?? 1;
    const dist = limit !== undefined ? Math.min(limit, fallDistance) : fallDistance;
    const vertical = (dist * b) / multiplier / 12;
    try { entity.applyKnockback(0, 0, 0, vertical); } catch {}
    try { entity.setDynamicProperty(PROP, fallDistance < 2 ? 1 : multiplier * reduction); } catch {}
  }
};

world.beforeEvents.worldInitialize.subscribe(ev => {
  ev.blockComponentRegistry.registerCustomComponent("nakerdev:bounciness", bouncinessComponent);
});

system.runInterval(() => {
  const players = world.getPlayers();
  const tick = system.currentTick;
  for (const player of players) {
    if (!player?.isValid?.()) continue;
    const loc = player.location;
    const dim = player.dimension;

    let below;
    try { below = dim.getBlock({ x: loc.x, y: loc.y - 1, z: loc.z }); } catch { below = null; }
    if (below?.isSolid && !below.permutation.hasTag(BOUNCY_TAG)) {
      try { player.setDynamicProperty(PROP, 1); } catch {}
    }

    const hash = player.id?.charCodeAt?.(0) ?? 0;
    if ((tick + hash) % RAY_CHECK_EVERY !== 0) continue;

    let hit;
    try {
      hit = dim.getBlockFromRay(loc, { x: 0, y: -1, z: 0 }, { maxDistance: 100 })?.block;
    } catch { hit = null; }

    try { player.triggerEvent(hit?.permutation?.hasTag(NO_FALL_TAG) ? "nakerdev:remove_fall_damage" : "nakerdev:add_fall_damage"); } catch {}
  }
}, PLAYER_INTERVAL);
