import type { Entity, Player } from "@minecraft/server";
import { ADMIN, commandGroup, entityParam, stringParam } from "./common.js";
import { fail, normalizeMany, ok, sourcePlayer } from "../systems/commandHelpers.js";
import { getBeamForceMode, setBeamForceMode } from "../storm_head/availability";
import { releaseBeamLocksForSource } from "../storm_head/beamController";
import { summonGroundClusters } from "../storm_head/beamClusters";
import { setStormSystemDebug } from "../storm_head/debug";
import { clearHeadOverrides, setHeadMode, setHeadTarget } from "../storm_head/headController";
import { formatStormSystemHealth, getStormSystemHealth, getStormSystemRoute } from "../storm_head/health";
import { resetStormHeadRuntimeError } from "../storm_head/runtime";
import { collectBeamSources, currentHeads } from "../storm_head/source";
import type { BeamForceMode, HeadMode } from "../storm_head/config";

const distanceSq=(a:{x:number;y:number;z:number},b:{x:number;y:number;z:number}):number=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
const nearest=<T extends Entity>(player:Player,entities:T[]):T|undefined=>{let best:T|undefined,bestD=Infinity;for(const entity of entities){if(entity.dimension.id!==player.dimension.id)continue;const d=distanceSq(player.location,entity.location);if(d<bestD){best=entity;bestD=d}}return best};
const pickedEntity=(ctx:any):Entity|undefined=>normalizeMany(ctx.args.target)[0]??undefined;

export default commandGroup({
  group:"stormsystem",
  description:"Storm head and tractor beam developer controls",
  permissionLevel:ADMIN,
  parameters:[stringParam("value",true),entityParam("target",true)],
  commands:{
    status:{
      description:"Health-check the unified storm head and beam runtime",
      run(){return ok(formatStormSystemHealth(getStormSystemHealth()))}
    },
    root:{
      description:"Read the root health route",
      run(){const health=getStormSystemRoute("/");return health?ok(formatStormSystemHealth(health)):fail("§cRoot health route unavailable.")}
    },
    debug:{
      description:"Toggle beam/head debug particles and status overlay",
      run(ctx:any){const player=sourcePlayer(ctx.origin);if(!player)return fail("§cDebug requires a player origin.");const value=String(ctx.args.value??"toggle").toLowerCase(),current=player.hasTag("decayed:storm_system_debug"),next=value==="on"?true:value==="off"?false:!current;return ok(`§aStorm system debug ${setStormSystemDebug(player,next)?"ON":"OFF"}.`)}
    },
    headmode:{
      description:"Force nearest head mode: auto, idle, tracking, or attack",
      run(ctx:any){const player=sourcePlayer(ctx.origin);if(!player)return fail("§cHead mode requires a player origin.");const head=nearest(player,currentHeads());if(!head)return fail("§cNo storm head found.");const mode=String(ctx.args.value??"auto").toLowerCase() as HeadMode;if(!["auto","idle","tracking","attack"].includes(mode))return fail("§cMode must be auto, idle, tracking, or attack.");setHeadMode(head,mode);return ok(`§aHead ${head.id.slice(0,8)} mode = ${mode}.`)}
    },
    target:{
      description:"Set or clear the nearest head developer target",
      run(ctx:any){const player=sourcePlayer(ctx.origin);if(!player)return fail("§cTarget requires a player origin.");const head=nearest(player,currentHeads());if(!head)return fail("§cNo storm head found.");const target=pickedEntity(ctx);setHeadTarget(head,target);return ok(target?`§aHead ${head.id.slice(0,8)} target = ${target.typeId} ${target.id.slice(0,8)}.`:`§aCleared target for head ${head.id.slice(0,8)}.`)}
    },
    beam:{
      description:"Force nearest beam source on/off/auto or release its locks",
      run(ctx:any){const player=sourcePlayer(ctx.origin);if(!player)return fail("§cBeam control requires a player origin.");const source=nearest(player,collectBeamSources().map(data=>data.entity));if(!source)return fail("§cNo beam source found.");const value=String(ctx.args.value??"auto").toLowerCase();if(value==="release"){releaseBeamLocksForSource(source);return ok(`§aReleased locks for ${source.id.slice(0,8)}.`)}if(!["auto","on","off"].includes(value))return fail("§cBeam mode must be auto, on, off, or release.");setBeamForceMode(source,value as BeamForceMode);return ok(`§aBeam ${source.id.slice(0,8)} = ${getBeamForceMode(source)}.`)}
    },
    clusters:{
      description:"Force a ground-cluster beam sample from the nearest source",
      run(ctx:any){const player=sourcePlayer(ctx.origin);if(!player)return fail("§cCluster test requires a player origin.");const source=nearest(player,collectBeamSources().map(data=>data.entity));if(!source)return fail("§cNo beam source found.");const count=summonGroundClusters(source);return ok(`§aSpawned ${count} beam cluster(s) from ${source.id.slice(0,8)}.`)}
    },
    reset:{
      description:"Clear developer overrides and beam locks",
      run(){clearHeadOverrides();for(const source of collectBeamSources())releaseBeamLocksForSource(source.entity);resetStormHeadRuntimeError();return ok("§aStorm head/beam developer state reset.")}
    }
  }
});
