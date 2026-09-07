import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import type { BlockCustomComponent } from "@minecraft/server";

const NO_FALL_TAG = "nakerdev:bounciness.noFallDamage";
const BOUNCY_TAG = "nakerdev:bouncy";
const PROP = "nakerdev:bounciness_multiplier";
const PLAYER_INTERVAL = 20;
const RAY_CHECK_EVERY = 3;

const bouncinessComponent:BlockCustomComponent={
  onEntityFallOn:({entity,block,fallDistance})=>{
    if(!entity)return;
    const tags=block.permutation.getTags();
    let b=-1,reduction=2,limit:number|undefined;
    for (const tag of tags) {
      if (tag.startsWith("nakerdev:bounciness_")) b = Number(tag.split("_")[1]);
      else if (tag.startsWith("nakerdev:bounciness.reduction_")) reduction = Number(tag.split("_")[1]);
      else if (tag.startsWith("nakerdev:bounciness.impulseLimit_")) limit = Number(tag.split("_")[1]);
    }
    if (b < 0 || entity.isSneaking) return;
    const storedMultiplier=entity.getDynamicProperty(PROP);
    const multiplier=typeof storedMultiplier==="number"&&Number.isFinite(storedMultiplier)&&storedMultiplier>0?storedMultiplier:1;
    const dist = limit !== undefined ? Math.min(limit, fallDistance) : fallDistance;
    const vertical = (dist * b) / multiplier / 12;
    try{entity.applyKnockback({x:0,z:0},vertical)}catch(error){reportCaughtError("customComponents/bounciness","apply bounce knockback",error)}
    try { entity.setDynamicProperty(PROP, fallDistance < 2 ? 1 : multiplier * reduction); } catch(error){reportCaughtError("customComponents/bounciness","entity.setDynamicProperty(PROP, fallDistance < 2 ? 1 : multiplier * reduction); at source line 24",error);}
  }
};

system.beforeEvents.startup.subscribe(ev => {
  ev.blockComponentRegistry.registerCustomComponent("nakerdev:bounciness", bouncinessComponent);
});

scheduleInterval("customComponents/bounciness","gameplay",() => {
  const players = world.getPlayers();
  const tick = system.currentTick;
  for (const player of players) {
    if (!player?.isValid) continue;
    const loc = player.location;
    const dim = player.dimension;

    let below;
    try { below = dim.getBlock({ x: loc.x, y: loc.y - 1, z: loc.z }); } catch(error){reportCaughtError("customComponents/bounciness","below = dim.getBlock({ x: loc.x, y: loc.y - 1, z: loc.z }); at source line 41",error); below = null; }
    if(below&&!below.isAir&&!below.isLiquid&&!below.permutation.hasTag(BOUNCY_TAG)){
      try { player.setDynamicProperty(PROP, 1); } catch(error){reportCaughtError("customComponents/bounciness","player.setDynamicProperty(PROP, 1); at source line 43",error);}
    }

    const hash = player.id?.charCodeAt?.(0) ?? 0;
    if ((tick + hash) % RAY_CHECK_EVERY !== 0) continue;

    let hit;
    try {
      hit = dim.getBlockFromRay(loc, { x: 0, y: -1, z: 0 }, { maxDistance: 100 })?.block;
    } catch(error){reportCaughtError("customComponents/bounciness","hit = dim.getBlockFromRay(loc, { x: 0, y: -1, z: 0 }, { maxDistance: 100 })?.block; at source line 52",error); hit = null; }

    try { player.triggerEvent(hit?.permutation?.hasTag(NO_FALL_TAG) ? "nakerdev:remove_fall_damage" : "nakerdev:add_fall_damage"); } catch(error){reportCaughtError("customComponents/bounciness","player.triggerEvent(hit?.permutation?.hasTag(NO_FALL_TAG) ? \"nakerdev:remove_fall_damage\" : \"nakerdev:add_fall_damage\"); at source line 54",error);}
  }
}, PLAYER_INTERVAL);
