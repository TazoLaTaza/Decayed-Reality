import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { test } from "node:test";
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const mocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
mocks["@minecraft/server"]+="\nexport const entities=new Map(),listeners={spawn:[],load:[],die:[],script:[]};\nconst signal=key=>({subscribe:fn=>listeners[key].push(fn)});\nworld.afterEvents.entitySpawn=signal('spawn');world.afterEvents.entityLoad=signal('load');world.afterEvents.entityDie=signal('die');\nworld.getEntity=id=>{const e=entities.get(id);return e?.isValid?e:undefined};\nsystem.afterEvents={scriptEventReceive:signal('script')};\nGameMode.Spectator='spectator';GameMode.Adventure='adventure';cache.players=[];\nEntity.prototype.getAABB=function(){return{center:{x:this.location.x,y:this.location.y+(this.typeId==='minecraft:player'?.9:0),z:this.location.z},extent:this.extent??{x:.3,y:this.typeId==='minecraft:player'?.9:.3,z:.3}}};\nPlayer.prototype.playSound=function(id){(this.sounds??=[]).push(id)};\nPlayer.prototype.getGameMode=function(){return this.mode??GameMode.Survival};\nEntity.prototype.triggerEvent=function(id){\n (this.events??=[]).push(id);const stage=/^decayed:stage(\\d+)(?:\\.(\\d))?$/.exec(id);\n if(stage)this.components['minecraft:mark_variant']={value:Number(stage[1])*10+Number(stage[2]??0)};\n if(id==='decayed:storm_head_entity_commanded'||id==='decayed:storm_head_entity'){this.components['minecraft:skin_id']={value:10};this.components['minecraft:health']={currentValue:1000};this.props.set('decayed:commanded_head',id.endsWith('commanded'));this.props.set('decayed:beam_distance',128);this.families.add('wither_storm_head')}\n if(id==='decayed:owned_storm_birth'){this.families.add('main_wither_storm');this.props.set('decayed:storm_phases','phase4');this.props.set('decayed:storm_cycles','destroyer');this.components['minecraft:skin_id']={value:1};this.components['minecraft:variant']={value:1}}\n};\n";

mocks["ticking/TickBus.js"]="export const tasks=new Map();export const registerTickTask=t=>{tasks.set(t.id,t);return()=>tasks.delete(t.id)};export const runtimeLog=()=>{};";
mocks["ticking/TickingConfig.js"]="export const getTickingConfig=()=>({commandedInterval:2,stormAIEnabled:false,passiveEvolutionInterval:60});";
mocks["systems/stormAI.js"]="export const StormAI={update:()=>{}};";
mocks["systems/stormMotionOwnership.js"]="export const STORM_MOTION_OWNER={COMMANDED:'commanded'};export const claimStormMotionOwner=()=>true;";
mocks["clusters/clusterData.js"]=mocks["clusters/clusterData.js"].replace("for(const m of getClusterMembers(e))m.entity.remove()","const members=getClusterMembers(e);for(const m of members)m.entity.remove();return members.length");
mocks["core/Scheduler.js"]="export const scheduled=[];export const scheduleInterval=(scope,lane,run,interval)=>{scheduled.push({scope,run,interval});return scheduled.length};export const scheduleTimeout=(scope,lane,run)=>{scheduled.push({scope,run});return scheduled.length};export const scheduleNextTick=scheduleTimeout;export const clearScheduledRun=()=>{};export const registerScheduledTask=()=>{};";
mocks["@minecraft/server"]+="\nworld.beforeEvents={explosion:{subscribe(){}}};\n";
const modules=["storm_head/commandedHeads","storm_head/source","storm_head/beamController","storm_head/state","storm_head/availability","ticking/commandedMovement","ticking/commandedDash","ticking/CommandedWitherTick","ticking/WitherStormTick_evolution","core/world","systems/WitherCombat","clusters/phaseProgress","core/entityProperties","core/Scheduler"];
const bundled=await build({stdin:{contents:modules.map(p=>"export * from './src/"+p+".ts';").join("\n")+"\nexport * from '@minecraft/server';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
 b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(mocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
 b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
 b.onLoad({filter:/CommandedWitherTick\.ts$/},a=>({contents:readFileSync(a.path,"utf8")+"\nexport {absorbClusters};",loader:"ts"}));
 b.onLoad({filter:/WitherCombat\.ts$/},a=>({contents:readFileSync(a.path,"utf8")+"\nexport {startDash,CC,nextDash};export {scheduled} from \"../core/Scheduler.js\";",loader:"ts"}));
}}]});
const api=await import("data:text/javascript;base64,"+Buffer.from(bundled.outputFiles[0].text).toString("base64"));
const definition=(p:string)=>JSON.parse(readFileSync(p,"utf8"))["minecraft:entity"];
const commanded=definition("Decayed_Reality_BP/entities/wither_storm/wither_admin.json"),dragon=definition("Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json");
const schemas:Record<string,any>={"decayed:commanded_wither":commanded.description.properties,"minecraft:ender_dragon":dragon.description.properties};
let serial=0;
const dimension:any={id:"overworld",heightRange:{min:-64,max:320},queries:0,getEntities(){this.queries++;return[]},getBlock(){},spawnParticle(){},spawnEntity(type:string,location:any,options?:any){
 const e=new api.Entity("repair-"+(++serial),type,location);e.dimension=this;e.props=new Map(Object.entries(schemas[type]??{}).map(([k,v]:any)=>[k,v.type==="int"||v.type==="float"?Number(v.default):v.default]));
 e.setProperty=(k:string,v:any)=>{assert.ok(k in (schemas[type]??{}),"undeclared write "+type+" "+k);e.props.set(k,v)};
 e.components["minecraft:health"]={currentValue:1000};api.entities.set(e.id,e);
 if(options?.spawnEvent){e.triggerEvent(options.spawnEvent);if(options.spawnEvent==="decayed:storm_head_entity_commanded"){e.components["minecraft:scale"]={value:.4};for(const [k,v]of Object.entries(dragon.events[options.spawnEvent].set_property))e.setProperty(k,v)}}
 return e;
}};
const owner=(stage=16)=>{const e=dimension.spawnEntity("decayed:commanded_wither",{x:0,y:70,z:0});e.components["minecraft:mark_variant"]={value:stage};e.components["minecraft:is_sheared"]={};api.cache.commandedWithers.push(e);return e};
const heads=(e:any)=>api.managedCommandedHeads().filter((h:any)=>h.getDynamicProperty(api.COMMANDED_HEAD_OWNER)===e.id);
const reset=()=>{for(const e of api.entities.values())e.isValid=false;api.cache.commandedWithers=[];api.cache.stormHeadDragons=[];api.cache.stormHeads=[];api.cache.dragons=[];api.cache.players=[];api.headBindings.clear();api.commandedDashes.clear();api.beamLocks.clear();api.system.currentTick+=500;api.tickCommandedHeads()};
await test("phase 1.6 creates a functioning head without any Commanded beam property",()=>{
 reset();const e=owner();assert.equal(e.getProperty("decayed:has_beam"),undefined);api.reconcileCommandedHeads(e);assert.equal(heads(e).length,1);assert.equal(e.getProperty("decayed:separate_center"),true);
 const head=heads(e)[0];assert.equal(api.makeBeamSource(e),undefined);assert.equal(api.makeBeamSource(head).maxDistance,128);assert.equal(head.getProperty("decayed:head_scale"),.4);assert.equal(head.getProperty("decayed:has_beam"),true);
 api.setBeamForceMode(e,"on");assert.equal(e.getProperty("decayed:has_beam"),undefined);
});
await test("forward/backward phase changes preserve slots and hide only replaced modeled heads",()=>{
 reset();const e=owner();for(const stage of [16,28,30,28,16,15]){e.components["minecraft:mark_variant"].value=stage;api.reconcileCommandedHeads(e);const slots=api.commandedSlotsForStage(stage);assert.equal(heads(e).length,slots.length);const ids=heads(e).map((h:any)=>h.id);api.reconcileCommandedHeads(e);assert.deepEqual(heads(e).map((h:any)=>h.id),ids);for(const slot of api.COMMANDED_SLOTS)assert.equal(e.getProperty("decayed:separate_"+slot),slots.includes(slot))}
});
await test("vanilla dragons never qualify for beam availability or acquire head properties",()=>{
 reset();const e=new api.Entity("vanilla","minecraft:ender_dragon");e.props.clear();e.components={};e.setProperty=()=>assert.fail("vanilla property write");api.cache.dragons=[e];api.cache.stormHeadDragons=[e];assert.equal(api.isBeamSource(e),false);api.tickBeamAvailability();assert.equal(api.phaseOf(e),"");
});
await test("dash duration and cooldown survive repeated debug requests and pursuit yields",()=>{
 reset();const e=owner(10),target=dimension.spawnEntity("minecraft:player",{x:100,y:70,z:0}),c=api.CC();api.startDash(e,"forward",c,true);
 const state=api.commandedDashes.get(e.id),next=api.nextDash.get(e.id);assert.ok(state.dur>=50);assert.ok(next-state.st-state.dur>=120);
 const position={...e.location};api.moveCommandedWither(e,target,2);assert.deepEqual(e.location,position);api.startDash(e,"left",c,true);assert.equal(api.commandedDashes.get(e.id),state);
 api.system.currentTick=state.st+state.dur;api.scheduled.find((t:any)=>t.scope==="systems/WitherCombat").run();assert.equal(api.commandedDashes.has(e.id),false);api.startDash(e,"left",c,true);assert.equal(api.commandedDashes.has(e.id),false);
});
await test("pursuit eases within the new speed and rotation limits",()=>{
 reset();const e=owner(),target=dimension.spawnEntity("minecraft:player",{x:200,y:90,z:0});let previous={...e.location},yaw=e.rotation.y;
 for(let i=0;i<80;i++){api.system.currentTick+=2;api.moveCommandedWither(e,target,2);assert.ok(Math.hypot(e.location.x-previous.x,e.location.z-previous.z)<=.32001);assert.ok(Math.abs(e.rotation.y-yaw)<=2.40001);previous={...e.location};yaw=e.rotation.y}
 assert.ok(e.location.x>0);assert.ok(e.location.y>70);
});
await test("cluster progress rises across catalyst, destroyer and devour without a reset",()=>{
 reset();const e=owner(),d=dimension.spawnEntity("minecraft:ender_dragon",e.location),values=[];
 for(const stage of [11,16,28,39]){e.components["minecraft:mark_variant"].value=stage;values.push(api.clusterPhaseProgress(e))}
 d.components["minecraft:skin_id"]={value:1};for(const phase of [1,6,12]){d.components["minecraft:variant"]={value:phase};values.push(api.clusterPhaseProgress(d))}
 d.components["minecraft:skin_id"].value=3;for(const phase of [16,19,22]){d.components["minecraft:variant"].value=phase;values.push(api.clusterPhaseProgress(d))}
 for(let i=1;i<values.length;i++)assert.ok(values[i]>=values[i-1]);assert.equal(values.at(-1),1);
});
await test("event targets match declared entities and Commanded visuals contain no beam property",()=>{
 const tent=definition("Decayed_Reality_BP/entities/wither_storm/attack_tentacle.json");assert.ok(tent.events.small);assert.equal(tent.events["decayed:tentacle_attack_a1"],undefined);
 const attack=readFileSync("src/systems/tentacleattacks.ts","utf8");assert.ok(!attack.includes('t.triggerEvent("decayed:tentacle_attack_a1")'));assert.ok(!attack.includes("st.runCommand?."));
 const bounce=readFileSync("src/customComponents/bounciness.ts","utf8");assert.ok(!bounce.includes("nakerdev:add_fall_damage"));assert.ok(!bounce.includes("nakerdev:remove_fall_damage"));
 const player=definition("Decayed_Reality_BP/entities/important/player.json");assert.equal(player.components["minecraft:damage_sensor"].triggers[0].cause,"fall");
 for(const p of ["Decayed_Reality_BP/entities/wither_storm/wither_admin.json","Decayed_Reality_RP/entity/wither_storm/wither_admin.json"])assert.ok(!readFileSync(p,"utf8").includes("decayed:has_beam"));
});
await test("portal shell visits each position once and each lookup reads at most 96 blocks",async()=>{
 const ts=await import("typescript"),source=readFileSync("src/systems/portal_break.ts","utf8"),start=source.indexOf("type PortalSearch="),end=source.indexOf('\nscheduleInterval("systems/portal_break"',start);
 const code=ts.transpile(source.slice(start,end)),host=runInNewContext(code+"\n({portalPoints,findPortal});",{system:{currentTick:1}});
 const points=[...host.portalPoints({x:0,y:64,z:0})];assert.equal(points.length,33**3);assert.equal(new Set(points.map((p:any)=>[p.x,p.y,p.z].join(","))).size,points.length);
 let reads=0;const dim={id:"nether",heightRange:{min:0,max:256},getBlock(){reads++;return{typeId:"minecraft:air"}}};host.findPortal("p",dim,{x:0,y:64,z:0});assert.equal(reads,96);host.findPortal("p",dim,{x:0,y:64,z:0});assert.equal(reads,192);
});

await test("each Commanded owner advances through its own bounded cluster slice",()=>{
 reset();const a=owner(16),b=owner(16),clusters=[];
 for(let i=0;i<128;i++){const c=new api.Entity("slice-"+i,"decayed:cluster",{x:0,y:70,z:0});c.dimension=dimension;api.owners.set(c.id,{mode:"vortex",id:i<64?b.id:a.id});clusters.push(c)}
 api.cache.shakingClusters=clusters;
 for(let i=0;i<2;i++){api.absorbClusters(a);api.absorbClusters(b)}
 assert.ok(clusters.slice(0,64).some((c:any)=>!c.isValid));assert.ok(clusters.slice(64).some((c:any)=>!c.isValid));
});

await test("procedural state remains functional on a body with its declared properties",()=>{
 reset();const body=dimension.spawnEntity("minecraft:ender_dragon",{x:0,y:70,z:0},{spawnEvent:"decayed:owned_storm_birth"});
 body.components["minecraft:variant"]={value:12};body.setProperty("decayed:storm_phases","phase5_5");body.setProperty("decayed:storm_cycles","destroyer");
 api.sbSet(body,"ws_dg",14000);api.syncProceduralEvolutionState(body);assert.equal(body.getProperty("decayed:proc_active"),true);
 body.components["minecraft:variant"].value=11;api.syncProceduralEvolutionState(body);assert.equal(body.getProperty("decayed:proc_active"),false);
 const vanilla=new api.Entity("no-schema","minecraft:ender_dragon");vanilla.props.clear();vanilla.setProperty=()=>assert.fail("undeclared procedural write");api.syncProceduralEvolutionState(vanilla);
});

await test("main bodies independently scan all cluster slices without stealing ownership",()=>{
 reset();const a=dimension.spawnEntity("minecraft:ender_dragon",{x:0,y:70,z:0},{spawnEvent:"decayed:owned_storm_birth"}),b=dimension.spawnEntity("minecraft:ender_dragon",a.location,{spawnEvent:"decayed:owned_storm_birth"}),clusters=[];
 for(let i=0;i<192;i++){const c=new api.Entity("main-slice-"+i,"decayed:cluster",{x:0,y:71,z:0});c.dimension=dimension;api.owners.set(c.id,{mode:"vortex",id:i<96?b.id:a.id});clusters.push(c)}
 api.cache.shakingClusters=clusters;api.consumeClustersForMainStorm([a,b]);api.consumeClustersForMainStorm([a,b]);assert.ok(clusters.every((c:any)=>!c.isValid));
});

await test("beam availability repairs drift and honors forced off on both supported head types",()=>{
 reset();const e=owner(16);api.reconcileCommandedHeads(e);const dragonHead=heads(e)[0];
 const legacy=new api.Entity("legacy-beam","decayed:storm_head");legacy.dimension=dimension;legacy.props.set("decayed:has_beam",false);api.cache.stormHeads.push(legacy);
 for(const head of [dragonHead,legacy]){
  api.tickBeamAvailability();assert.equal(head.getProperty("decayed:has_beam"),true);
  head.props.set("decayed:has_beam",false);api.tickBeamAvailability();assert.equal(head.getProperty("decayed:has_beam"),true);
  assert.ok(api.makeBeamSource(head));
  api.setBeamForceMode(head,"off");api.tickBeamAvailability();assert.equal(api.makeBeamSource(head),undefined);
  api.setBeamForceMode(head,"auto");api.tickBeamAvailability();assert.ok(api.makeBeamSource(head));
 }
});
