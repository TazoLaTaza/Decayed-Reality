import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { Player } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { ADMIN,commandGroup,entityParam,enumParam,stringParam,locParam,playerParam } from "./common.js";
import type { CommandContext,CommandGroupSpec } from "./common.js";
import { cache } from "../clusters/cache.js";
import { dist2,getEntityInfo,isMainStorm,normalizeMany,resolveCommandOrigin } from "../systems/commandHelpers.js";
import { addProceduralGrowth,resetProceduralGrowth,setProceduralGrowth,getProceduralState,forceProceduralEvent,isProceduralMilestone,proceduralMilestoneStatus,proceduralMilestoneThreshold } from "../procedural/index.js";
import { dimensions, sbGet } from "../core/world.js";
import { nextCommandedStage,setCommandedStage,transformCommandedWither } from "../ticking/CommandedWitherTick.js";
import { nextDragonStage,setDragonStage } from "../ticking/WitherStormTick_evolution.js";
import { initializeDevourEncounter } from "../systems/reviveLayout.js";
import { commandedHeadOwners,commandedStage,reconcileCommandedHeads,ensureStormBodyHeads,removeStormOwner } from "../storm_head/commandedHeads.js";
import { currentHeads } from "../storm_head/source.js";
import { headBindings } from "../storm_head/state.js";
import { setHeadMode,setHeadTarget,tickHeadController } from "../storm_head/headController.js";
import { setBeamForceMode } from "../storm_head/availability.js";
import { getBeamLockCount,releaseBeamLocksForSource } from "../storm_head/beamController.js";
import { setStormSystemDebug } from "../storm_head/debug.js";
import { boundedNumber,phaseRequest,token } from "./stormArguments.js";
import type { StormForm } from "./stormArguments.js";
import { clearBowelsExitGrace,enterBowels,exitBowels,isBowelsParent,resolveBowelsTarget } from "../systems/bowels.js";
const validBody=(entity:Entity):boolean=>entity.isValid&&(isCatalystState(entity)||isMainStorm(entity));
const choose=(ctx:CommandContext,form?:StormForm,eligible?:(entity:Entity)=>boolean):Entity[]=>{
  const scope=token(ctx.args.scope)||"nearest",origin=resolveCommandOrigin(ctx.origin),selected=normalizeMany(ctx.args.entity);
  if(!["nearest","all","selected"].includes(scope))throw new Error("Scope must be nearest, all, or selected.");
  if(scope==="selected"&&(!selected.length||selected.some(e=>!validBody(e))))throw new Error("Select only Commanded Withers or main storm bodies.");
  let entities=scope==="selected"?selected:[...new Map([...cache.commandedWithers,...commandedHeadOwners(),...cache.mainStormDragons].filter(validBody).map(e=>[e.id,e])).values()];
  if(form==="catalyst"&&scope==="selected"&&entities.some(e=>!isCatalystState(e)))throw new Error("Catalyst stages require only Commanded Withers.");
  if(form==="catalyst")entities=entities.filter(e=>isCatalystState(e));
  if(eligible){if(scope==="selected"&&entities.some(entity=>!eligible(entity)))throw new Error("Selected Storm is not eligible for this operation.");entities=entities.filter(eligible)}
  if(scope==="nearest"){if(!origin)throw new Error("Nearest scope needs a world origin. Use selected for a server command.");entities=entities.filter(e=>e.dimension.id===origin.dimension.id).sort((a,b)=>dist2(a.location,origin.location)-dist2(b.location,origin.location)).slice(0,1)}
  if(!entities.length)throw new Error("No matching loaded storm found.");
  if(entities.length>32)throw new Error("Select at most 32 storms per command.");
  return entities;
};
const LIVE_BOWELS_QUERY_TYPES=["minecraft:ender_dragon","decayed:storm_head","decayed:procedural_shell","decayed:commanded_wither"] as const;
const collectLiveBowelsCandidates=(dims:readonly Dimension[]):Entity[]=>{
  const byId=new Map<string,Entity>();
  const add=(raw:Entity|undefined)=>{
    const resolved=resolveBowelsTarget(raw);
    if(resolved&&isBowelsParent(resolved))byId.set(resolved.id,resolved);
  };
  for(const list of [cache.dragons??[],cache.mainStormDragons??[],cache.commandedWithers??[],commandedHeadOwners()])for(const entity of list)add(entity);
  for(const dim of dims)for(const type of LIVE_BOWELS_QUERY_TYPES){
    try{for(const entity of (countRuntimeOperation("entityQueries"),dim.getEntities({type})))add(entity)}catch{}
  }
  return [...byId.values()];
};
const chooseBowelsOwners=(ctx:CommandContext):Entity[]=>{
  const valueToken=token(ctx.args.value);
  const scope=token(ctx.args.scope)||(["nearest","all","selected"].includes(valueToken)?valueToken:"nearest");
  const origin=resolveCommandOrigin(ctx.origin),selected=normalizeMany(ctx.args.entity);
  if(!["nearest","all","selected"].includes(scope))throw new Error("Scope must be nearest, all, or selected.");
  if(scope==="selected"){
    if(!selected.length)throw new Error("Select a Wither Storm, Split Twin, Catalyst, head, or shell.");
    const resolvedMap=new Map<string,Entity>();
    for(const raw of selected){
      const resolved=resolveBowelsTarget(raw);
      if(!resolved||!isBowelsParent(resolved))throw new Error("Selected Storm is not eligible for Bowels entry.");
      resolvedMap.set(resolved.id,resolved);
    }
    const chosen=[...resolvedMap.values()];
    if(!chosen.length)throw new Error("No matching loaded storm found.");
    return chosen;
  }
  const scanDims=scope==="nearest"&&origin?[origin.dimension]:dimensions();
  let entities=collectLiveBowelsCandidates(scanDims);
  if(scope==="nearest"){
    if(!origin)throw new Error("Nearest scope needs a world origin. Use selected for a server command.");
    entities=entities.filter(e=>e.dimension.id===origin.dimension.id).sort((a,b)=>dist2(a.location,origin.location)-dist2(b.location,origin.location)).slice(0,1);
  }
  if(!entities.length)throw new Error("No matching loaded storm found.");
  return entities;
};
const headsFor=(owner:Entity):Entity[]=>currentHeads().filter(h=>headBindings.get(h.id)===owner.id);
const setPhase=(owner:Entity,form:StormForm,stage:string):Entity=>{
  if(form==="catalyst"){if(!isCatalystState(owner))throw new Error("Catalyst stages require a Commanded Wither.");if(stage==="4.0")return transformCommandedWither(owner);setCommandedStage(owner,stage);return owner}
  const body=isCatalystState(owner)?transformCommandedWither(owner):owner;
  setDragonStage(body,form,stage);for(const head of headsFor(body))releaseBeamLocksForSource(head);return body;
};
const phaseCommand=(ctx:CommandContext):string=>{
  const request=phaseRequest(ctx.action,ctx.args.operation,ctx.args.value),owners=choose(ctx,request.form);
  if(request.operation==="get")return owners.map(e=>isCatalystState(e)?e.id+" catalyst="+commandedStage(e)/10+" heads="+headsFor(e).length:getEntityInfo(e)).join("\n");
  if(ctx.action==="setdevourphase"&&owners.some(owner=>owner.typeId!=="minecraft:ender_dragon"||owner.getComponent("minecraft:skin_id")?.value!==3))throw new Error("setdevourphase requires an active Devour storm. Destroyer phases cannot be changed with this command; enter Devour first.");
  for(const owner of owners){
    if(request.operation==="set")setPhase(owner,request.form!,request.stage!);
    else if(isCatalystState(owner))setPhase(owner,"catalyst",nextCommandedStage(owner));
    else{const next=nextDragonStage(owner);if(!next)throw new Error("Storm is already at its final explicit phase.");setPhase(owner,next.form,next.stage)}
  }
  tickHeadController();return "Updated "+owners.length+" storm(s) using Decayed's phase and growth state.";
};
const help="Usage: /decayed:witherstorm phase <get|next|destroyer|catalyst|devour> [phase number]; procedural <on|off|status|set|add|milestone|event> [points|name]; growth <add|remove|set> <amount>; spawn <catalyst|destroyer|devour>; bowels <enter|exit>; remove; info; health set <amount>; head <repair|idle|auto|attack|tracking>; beam <on|off|auto>; target <set|clear>; vortex set <level>; tp; debug <on|off>. Optional tail: [operation] [value] [nearest|all|selected] [entities] [players] [location].";
const run=(ctx:CommandContext):string|void=>{
  const action=ctx.action,op=token(ctx.args.operation),value=ctx.args.value,origin=resolveCommandOrigin(ctx.origin);
  if(action==="help")return help;
  if(action==="bowels"){
    if(!(origin?.entity instanceof Player))throw new Error("Bowels transport requires a player origin.");
    if(op==="exit")return exitBowels(origin.entity);
    if(op!=="enter"&&op!=="")throw new Error("Use /decayed:bowels enter or /decayed:bowels exit.");
    const owners=chooseBowelsOwners(ctx);if(owners.length!==1)throw new Error("Select exactly one Storm for Bowels entry.");
    clearBowelsExitGrace(origin.entity);
    enterBowels(origin.entity,owners[0]);
    return undefined;
  }
  if(["phases","phase","devour","setdestroyerphase","setdevourphase","setcatalystphase"].includes(action))return phaseCommand(ctx);
  if(action==="spawn"){
    const form=op||"destroyer";if(!["catalyst","destroyer","devour"].includes(form))throw new Error("Spawn form must be catalyst, destroyer, or devour.");
    if(!origin)throw new Error("Spawn requires a world origin.");
    const location=(ctx.args.location as Vector3|undefined)??origin.location;
    const entity=form==="catalyst"?origin.dimension.spawnEntity("minecraft:ender_dragon",location,{spawnEvent:"decayed:catalyst_spawn"}):origin.dimension.spawnEntity("minecraft:ender_dragon",location,{spawnEvent:"decayed:owned_storm_birth"});
    if(form==="catalyst")reconcileCommandedHeads(entity);else if(form==="devour"){setDragonStage(entity,"devour","1");if(!initializeDevourEncounter(entity))return "Devour "+entity.id+" initialization pending loaded terrain.";}
    return "Spawned "+form+" "+entity.id+".";
  }
  if(action==="debug"){if(!(origin?.entity instanceof Player))throw new Error("Debug overlay needs a player.");if(!["on","off"].includes(op))throw new Error("Use debug on or off.");setStormSystemDebug(origin.entity,op==="on");return "Storm debug "+op+"; beam locks="+getBeamLockCount()+"."}
  const owners=choose(ctx);
  if(action==="info")return owners.map(e=>getEntityInfo(e)+" owned heads="+headsFor(e).length).join("\n");
  if(action==="kill"||action==="despawn"){for(const owner of owners){for(const head of headsFor(owner)){releaseBeamLocksForSource(head);head.remove()}releaseBeamLocksForSource(owner);removeStormOwner(owner)}return "Removed "+owners.length+" storm(s) and their bound heads."}
  if(action==="sethealth"){const amount=boundedNumber(op,1,100000000);for(const owner of owners){const health=owner.getComponent("minecraft:health");if(!health||amount>health.effectiveMax)throw new Error("Health exceeds this storm's maximum.");}for(const owner of owners)owner.getComponent("minecraft:health")!.setCurrentValue(amount)}
  else if(action==="tp"){if(!origin)throw new Error("Teleport needs a world origin.");const location=(ctx.args.location as Vector3|undefined)??origin.location;for(const owner of owners){owner.teleport(location,{dimension:origin.dimension});if(isCatalystState(owner))reconcileCommandedHeads(owner)}tickHeadController()}
  else if(action==="target"){if(!["set","clear"].includes(op))throw new Error("Use target set or clear.");const target=normalizeMany(ctx.args.player)[0]??origin?.entity;if(op==="set"&&!(target instanceof Player))throw new Error("Choose a player target.");for(const owner of owners){(countRuntimeOperation("dynamicWrites"),owner.setDynamicProperty("decayed:follow_target",op==="clear"?undefined:target!.id));for(const head of headsFor(owner))setHeadTarget(head,op==="clear"?undefined:target)}}
  else if(action==="head"){if(!["repair","idle","auto","attack","tracking"].includes(op))throw new Error("Use head repair, idle, auto, attack, or tracking.");for(const owner of owners){if(isCatalystState(owner))reconcileCommandedHeads(owner);else ensureStormBodyHeads(owner);if(op!=="repair")for(const head of headsFor(owner))setHeadMode(head,op as "idle"|"auto"|"attack"|"tracking")}tickHeadController()}
  else if(action==="beam"){if(!["on","off","auto"].includes(op))throw new Error("Use beam on, off, or auto.");for(const owner of owners)for(const head of headsFor(owner)){setBeamForceMode(head,op as "on"|"off"|"auto");if(op==="off")releaseBeamLocksForSource(head)}}
  else if(action==="vortex"){const level=boundedNumber(op,0,5,true);if(owners.some(e=>(e.typeId!=="minecraft:ender_dragon"||isCatalystState(e))))throw new Error("Vortex levels require main storm bodies.");for(const owner of owners)owner.triggerEvent("devour:debris_vortex_level"+level)}
  else if(action==="growth"||action==="setproceduralgrowth"){
    let mode=op,amountValue=value;if(action==="setproceduralgrowth"){const m=/^(add|remove)procedural(\d+)$/.exec(op);if(!m)throw new Error("Use addprocedural100 or removeprocedural100, or growth add <amount>.");mode=m[1];amountValue=m[2]}
    if(!["add","remove","set"].includes(mode))throw new Error("Use growth add, remove, or set.");const amount=boundedNumber(amountValue,0,1000000,true);
    if(owners.some(e=>(e.typeId!=="minecraft:ender_dragon"||isCatalystState(e))))throw new Error("Procedural growth requires main storm bodies.");
    for(const owner of owners){if(mode==="add")addProceduralGrowth(owner,amount,true);else{const next=mode==="set"?amount:Math.max(0,sbGet(owner,"ws_pp")-amount);if(next===0)resetProceduralGrowth(owner);else setProceduralGrowth(owner,next,true)}}
  }else if(["proceduralactivate","proceduralresume","proceduralpause"].includes(action)){if(owners.some(e=>(e.typeId!=="minecraft:ender_dragon"||isCatalystState(e))))throw new Error("Procedural evolution requires main storm bodies.");for(const owner of owners)owner.triggerEvent(action==="proceduralpause"?"decayed:procedural_evolve_off":"decayed:procedural_evolve_on")}
  else throw new Error(help);
  return "Applied "+action+" to "+owners.length+" storm(s).";
};
const runCompact=(ctx:CommandContext):string|void=>{
 const op=token(ctx.args.operation);
 if(ctx.action==="phase"){
  if(["destroyer","catalyst","devour"].includes(op))return phaseCommand({...ctx,args:{...ctx.args,operation:"set"+op}});
  if(op==="set")throw new Error("Use phase <destroyer|catalyst|devour> <phase number>.");
  return phaseCommand({...ctx,args:{...ctx.args,operation:op==="next"?"evolve":op||"get"}});
 }
 if(ctx.action==="procedural"){
  if(op==="on"||op==="off")return run({...ctx,action:op==="on"?"proceduralactivate":"proceduralpause"});
  if(!["status","set","add","milestone","event"].includes(op))throw new Error("Use procedural on, off, status, set <points>, add <points>, milestone <name>, or event <name>.");
  const owners=choose(ctx,undefined,e=>e.typeId==="minecraft:ender_dragon"&&!isCatalystState(e));
  if(op==="status")return owners.map(owner=>{const state=getProceduralState(owner);return `${owner.id}: ${state.level} points, tier ${state.tier}, active=${state.active}; ${proceduralMilestoneStatus(owner)}`}).join("\n");
  if(op==="milestone"||op==="event"){
   const name=token(ctx.args.value);if(!isProceduralMilestone(name))throw new Error("Milestone must be sickening_wind, gravity_scars, miasma, acid_rain, or corruption_surge.");
   for(const owner of owners)if(op==="event")forceProceduralEvent(owner,name);else{const level=getProceduralState(owner).level;addProceduralGrowth(owner,Math.max(0,proceduralMilestoneThreshold(name)-level),true)}
   return `${op==="event"?"Forced":"Raised to"} ${name} for ${owners.length} Storm(s).`;
  }
  const points=boundedNumber(ctx.args.value,0,1000000000,true);
  for(const owner of owners)if(op==="set")setProceduralGrowth(owner,points,true);else addProceduralGrowth(owner,points,true);
  return `Applied procedural ${op} ${points} to ${owners.length} Storm(s).`;
 }
 if(ctx.action==="remove")return run({...ctx,action:"despawn"});
 if(ctx.action==="health"||ctx.action==="vortex"){if(op!=="set")throw new Error("Use "+ctx.action+" set <number>.");return run({...ctx,action:ctx.action==="health"?"sethealth":"vortex",args:{...ctx.args,operation:ctx.args.value}});}
 return run(ctx);
};
const actions=["help","phase","procedural","growth","spawn","remove","info","health","tp","target","head","beam","vortex","debug","bowels"];
const operations=["get","next","set","on","off","auto","add","remove","catalyst","destroyer","devour","clear","repair","idle","attack","tracking","enter","exit","status","milestone","event"];

const witherStorm=commandGroup({group:"witherstorm",defaultAction:"info",description:"Decayed storm phases, devour, heads, beams and administration",permissionLevel:ADMIN,parameters:[enumParam("operation","decayed:storm_operation",operations,true),stringParam("value",true),enumParam("scope","decayed:storm_scope",["nearest","all","selected"],true),entityParam("entity",true),playerParam("player",true),locParam("location",true)],commands:Object.fromEntries(actions.map(action=>[action,{run:runCompact}]))});
const headGroup:CommandGroupSpec={...witherStorm,group:"witherstormhead",defaultAction:"repair",description:"Owned storm head controls",parameters:[enumParam("scope","decayed:storm_scope",["nearest","all","selected"],true),entityParam("entity",true)],commands:Object.fromEntries(["repair","spawn","idle","auto","attack","tracking"].map(action=>[action,{run:(ctx:CommandContext)=>run({...ctx,action:"head",args:{...ctx.args,operation:action==="spawn"?"repair":action}})}]))};
const bowelsGroup:CommandGroupSpec=commandGroup({group:"bowels",defaultAction:"enter",description:"Transport into or out of the Wither Storm Bowels",permissionLevel:ADMIN,parameters:[enumParam("scope","decayed:storm_scope",["nearest","all","selected"],true),entityParam("entity",true)],commands:{enter:{description:"Enter the nearest or selected Wither Storm Bowels",run:(ctx:CommandContext)=>run({...ctx,action:"bowels",args:{...ctx.args,operation:"enter"}})},exit:{description:"Exit the Wither Storm Bowels",run:(ctx:CommandContext)=>run({...ctx,action:"bowels",args:{...ctx.args,operation:"exit"}})}}});
export default [witherStorm,headGroup,bowelsGroup];
