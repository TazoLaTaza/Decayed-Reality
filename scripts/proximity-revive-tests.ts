import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import {build} from "esbuild";
import {test} from "node:test";
const server=`
export const entities=new Map(),listeners=[],scheduled=[],cache={mainStormDragons:[],players:[]};
export const world={afterEvents:{playerLeave:{subscribe(){}},playerSpawn:{subscribe(){}},itemCompleteUse:{subscribe(){}}},gameRules:{mobGriefing:true},getEntity:id=>{const e=entities.get(id);return e?.isValid?e:undefined},getAbsoluteTime:()=>1000};
export const system={currentTick:1,afterEvents:{scriptEventReceive:{subscribe:f=>listeners.push(f)}},beforeEvents:{startup:{subscribe(){}}}};
export class Entity{
 constructor(id,typeId="minecraft:ender_dragon",position={x:0,y:64,z:0}){this.id=id;this.typeId=typeId;this.location={...position};this.rotation={x:0,y:0};this.isValid=true;this.dynamic=new Map();this.components={};this.events=[];this.tags=new Set();entities.set(id,this)}
 getDynamicProperty(k){return this.dynamic.get(k)}setDynamicProperty(k,v){if(v===undefined)this.dynamic.delete(k);else this.dynamic.set(k,v)}
 getComponent(k){return this.components[k]}getProperty(){return undefined}getRotation(){return this.rotation}setRotation(v){this.rotation={...v}}
 triggerEvent(id){this.events.push(id)}addTag(t){this.tags.add(t)}hasTag(t){return this.tags.has(t)}
}
export class Player extends Entity{getGameMode(){return this.mode??"Survival"}sendMessage(){}playSound(){}}
export const Direction={},GameMode={Creative:"Creative"},EntityDamageCause={};
export const CommandPermissionLevel={Admin:2},CustomCommandParamType={Integer:"int",Location:"location",PlayerSelector:"players"};
`;
const mocks:Record<string,string>={
 "@minecraft/server":server,
 "core/Scheduler.js":'import {scheduled} from "@minecraft/server";export const scheduleInterval=(scope,lane,run)=>{scheduled.push({scope,lane,run})};export const scheduleNextTick=()=>{};export const getSchedulerHealth=()=>({pressure:0});',
 "core/diagnostics.js":'export const reportCaughtError=(a,b,e)=>{throw e};',
 "storm_head/commandedHeads.js":'export const ensureStormBodyHeads=e=>{e.headReconciles=(e.headReconciles??0)+1};',
 "clusters/cache.js":'export {cache} from "@minecraft/server";',
 "biology/context.js":'export const nearbyStorm=()=>undefined;',
 "systems/commandHelpers.js":'export const normalizeMany=v=>v===undefined?[]:Array.isArray(v)?v:[v];export const resolveCommandOrigin=o=>o;'
};
const bundle=async(contents:string,overrides:Record<string,string>,expose?:Record<string,string>)=>{
 const result=await build({stdin:{contents,resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
  b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(overrides).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:overrides[a.path],loader:"js"}));
  b.onLoad({filter:/\.ts$/},a=>{const k=Object.keys(expose??{}).find(k=>a.path.replaceAll("\\","/").endsWith(k));return k?{contents:readFileSync(a.path,"utf8")+"\n"+expose![k],loader:"ts"}:undefined});
 }}]});
 return import("data:text/javascript;base64,"+Buffer.from(result.outputFiles[0].text).toString("base64"));
};
const api=await bundle("export * from './src/systems/reviveLayout.ts';export * from './src/clusters/constructionBudget.ts';export * from './src/content/tainted.ts';export * from './src/biology/sickness.ts';export {default as command} from './src/commands/corruptionCommands.ts';export * from '@minecraft/server';",mocks);
let serial=0;
const dimension=(id="overworld")=>{
 const d:any={id,heightRange:{min:-64,max:320},isChunkLoaded:()=>true,created:[],reads:0,changed:0,getPlayers:()=>[{}],
 getEntities(){return [...api.entities.values()].filter((e:any)=>e.isValid&&e.dimension===d)},
 spawnEntity(type:string,position:any,options:any){const e=new api.Entity("new-"+(++serial),type,position);e.dimension=d;e.setRotation({x:0,y:0});e.triggerEvent(options?.spawnEvent);d.created.push(e);return e},
 getBlock(p:any){d.reads++;return{typeId:"minecraft:stone",location:p,setType(){d.changed++}}}};
 return d;
};
const segment=(d:any,id:string,variant:number,x:number,z=0)=>{
 const e=new api.Entity(id,"minecraft:ender_dragon",{x,y:64,z});e.dimension=d;e.components["minecraft:skin_id"]={value:2};e.components["minecraft:variant"]={value:variant};e.rotation={x:5,y:x};return e;
};
test("construction deadline yields and resumes without an unconditional 10ms cost",()=>{
 let clock=0,remaining=20;
 const step=()=>{remaining--;clock+=3;return true};
 assert.equal(api.runConstructionSlice(step,0,()=>clock),4);assert.equal(remaining,16);
 assert.equal(api.runConstructionSlice(step,0,()=>clock),4);assert.equal(remaining,12);
 assert.equal(api.runConstructionSlice(()=>true,0,()=>0),32);
 assert.equal(api.runConstructionSlice(()=>{throw Error("must not run")},2),0);
 assert.equal(api.runConstructionSlice(()=>false),0);
});
test("revive retains side identity and live transforms, completes once without spawning duplicates",()=>{
 const d=dimension(),owner=segment(d,"body",13,0),left=segment(d,"left",14,-35,8),right=segment(d,"right",15,40,-9);
 api.beginReviveLayout(owner);left.location.y=66;right.rotation.y=75;
 assert.ok(left.events.includes("decayed:play_dead_revive"));
 assert.equal(api.completeReviveLayout(owner),true);assert.equal(d.created.length,0);
 assert.deepEqual(left.location,{x:-35,y:66,z:8});assert.equal(right.rotation.y,75);
 assert.ok(left.events.includes("decayed:phase.severed_left_no_commands"));assert.ok(right.events.includes("decayed:phase.severed_right_no_commands"));
 const events=owner.events.length;api.completeReviveLayout(owner);assert.equal(owner.events.length,events);
});
test("missing side restores saved pose; unloaded side defers through the same completion hook",()=>{
 const d=dimension(),owner=segment(d,"missing-body",13,0),left=segment(d,"missing-left",14,-45,12);
 api.beginReviveLayout(owner);left.isValid=false;d.isChunkLoaded=()=>false;
 api.listeners[0]({id:"decayed:revive_complete",sourceEntity:owner});assert.equal(d.created.length,0);
 d.isChunkLoaded=()=>true;api.scheduled.find((t:any)=>t.scope==="systems/reviveLayout/retry").run();
 assert.equal(d.created.length,1);assert.deepEqual(d.created[0].location,left.location);assert.deepEqual(d.created[0].rotation,left.rotation);
 assert.equal(d.created[0].getDynamicProperty(api.REVIVE_OWNER),owner.id);
});
test("nearby storms cannot claim each other's closest Play Dead sides",()=>{
 const d=dimension(),a=segment(d,"multi-a",13,0),b=segment(d,"multi-b",13,100),side=segment(d,"multi-side",14,90);
 assert.equal(api.captureReviveLayout(a).left,undefined);assert.equal(api.captureReviveLayout(b).left.id,side.id);
 const replacement=segment(d,"replacement",13,100);api.transferReviveLayout(b,replacement);
 assert.equal(side.getDynamicProperty(api.REVIVE_OWNER),replacement.id);
});
test("admin command applies actual sickness, respects cure immunity and selects target dimension",()=>{
 const d=dimension("nether"),p=new api.Player("player");p.dimension=d;p.location={x:3,y:64,z:4};
 const origin={dimension:dimension(),location:{x:0,y:90,z:0}};
 const run=(action:string,args:any)=>api.command.commands[action].run({origin,args});
 assert.equal(api.command.permissionLevel,2);
 assert.match(run("both",{players:[p],radius:0}),/Applied sickness exposure to 1/);
 assert.equal(p.getDynamicProperty("decayed:sickness_age"),0);
 api.scheduled.find((t:any)=>t.scope==="content/tainted/corruption").run();assert.equal(d.changed,1);assert.equal(origin.dimension.changed,0);
 run("cure",{players:[p]});assert.equal(p.getDynamicProperty("decayed:sickness_age"),undefined);
 assert.match(run("sickness",{players:[p]}),/exposure to 0/);
 assert.throws(()=>run("both",{players:[p],radius:9}),/Radius/);
 assert.throws(()=>run("sickness",{players:[p],exposure:401}),/Exposure/);
 api.world.gameRules.mobGriefing=false;assert.throws(()=>run("terrain",{players:[p]}),/mobGriefing/);api.world.gameRules.mobGriefing=true;
});
test("queued corruption and active storms share eight probes without starving admin work",()=>{
 const d=dimension(),s=new api.Entity("corruptor");s.dimension=d;s.getProperty=()=>"devour";s.addTag("decayed:withered_corruption");
 api.cache.mainStormDragons=Array(8).fill(s);assert.equal(api.queueTerrainCorruption(d,{x:0,y:64,z:0},2),true);
 const tick=api.scheduled.find((t:any)=>t.scope==="content/tainted/corruption").run;
 for(let i=0;i<35;i++){const before=d.reads;tick();assert.ok(d.reads-before<=8)}
 assert.ok(d.changed>0);
});
test("wakeup uses scoped capture/complete hooks and no global side removal",()=>{
 const timeline=JSON.parse(readFileSync("Decayed_Reality_BP/animations/witherstorm_basic.json","utf8")).animations["animation.witherstorm.wakeup"].timeline;
 assert.ok(timeline["37.0"].includes("/scriptevent decayed:revive_capture"));
 assert.deepEqual(timeline["60.72"],["/scriptevent decayed:revive_complete","/playsound ambience.storm_rise2 @a"]);
 const text=JSON.stringify(timeline);assert.ok(!text.includes("name=dead_sl"));assert.ok(!text.includes("name=dead_sr"));
});
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const terrainMocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
terrainMocks["storm_head/structureTargets.js"]="export const isStructureAttackActive=()=>true;";
const terrain=await bundle("export * from './src/clusters/floatingChunks.ts';export * from '@minecraft/server';",terrainMocks,{"floatingChunks.ts":"export {processJobs,minimumRadialRadius,pickSpacedBlock};"});
test("Commanded proximity grabs natural terrain while construction targeting remains active",()=>{
 const d:any={id:"overworld",heightRange:{min:-64,max:320},isChunkLoaded:()=>true,getEntities:()=>[],getBlock(p:any){return{...p,location:p,dimension:d,isValid:true,typeId:p.y<=64?"minecraft:stone":"minecraft:air",setType(){}}}};
 const e=new terrain.Entity("near-commanded","decayed:commanded_wither",{x:0,y:66,z:0});e.dimension=d;e.components["minecraft:mark_variant"]={value:16};e.components["minecraft:health"]={currentValue:100};
 e.addTag("decayed:structure_attack");d.getBlockFromRay=(_:any,v:any)=>v.y<0?{block:d.getBlock({x:0,y:64,z:0})}:undefined;
 terrain.cache.commandedWithers=[e];terrain.cache.mainStormDragons=[];terrain.cache.vortexSources=[];
 assert.equal(terrain.minimumRadialRadius(e),0);
 const before=terrain.spawned.length,random=Math.random;Math.random=()=>.1;
 try{assert.ok(terrain.pickSpacedBlock(e,[],0));for(let tick=0;tick<250;tick+=2){terrain.system.currentTick=tick;terrain.processJobs()}}finally{Math.random=random}
 assert.ok(terrain.spawned.length>before);assert.ok(terrain.spawned.slice(before).some((c:any)=>terrain.owners.get(c.entity.id)?.id===e.id));
});

terrainMocks["core/Scheduler.js"]="export const getSchedulerHealth=()=>({pressure:globalThis.__constructionPressure??0});";
terrainMocks["storm_head/structureTargets.js"]="export const isStructureAttackActive=()=>true,isHeadStructureAttackActive=()=>true,recordHeadStructureContact=()=>{},acknowledgeHeadStructureConversion=()=>{};";
terrainMocks["storm_head/commandedHeads.js"]="export const commandedHeadOwner=()=>undefined;";
terrainMocks["storm_head/state.js"]="export const headStates=new Map();";
terrainMocks["storm_head/source.js"]="export const sources=[];export const collectBeamSources=()=>sources;export const makeBeamSource=e=>sources.find(s=>s.entity===e);";
terrainMocks["storm_head/beamController.js"]="export const captureBeamLock=()=>true,beamRadiusAt=()=>100;";
terrainMocks["clusters/floatingChunks.js"]="export const selectTerrainCluster=()=>({shape:0,flatVariant:2}),queueTerrainClusterImpact=()=>true;";
const beam=await bundle("export * from './src/storm_head/beamClusters.ts';export * from './src/storm_head/config.ts';export * from './src/storm_head/source.js';export * from '@minecraft/server';",terrainMocks,{"beamClusters.ts":"export {spawnJobs};"});
test("construction bonus never spends natural jobs and normal work survives construction pressure",()=>{
 const natural=new beam.Entity("natural-head"),built=new beam.Entity("built-head");
 for(const [e,material] of [[natural,"minecraft:stone"],[built,"minecraft:oak_planks"]] as const){
  const d:any={id:"overworld",heightRange:{min:-64,max:320},isChunkLoaded:()=>true,getBlock(p:any){return{...p,location:p,dimension:d,typeId:p.y<=64?material:"minecraft:air",isAir:p.y>64,setType(){}}}};
  d.getBlockFromRay=()=>({block:d.getBlock({x:0,y:64,z:0})});e.dimension=d;
  beam.sources.push({entity:e,origin:{x:0,y:70,z:0},direction:{x:0,y:-1,z:0},length:100,maxDistance:100});
  beam.spawnJobs.set(e.id,{source:e,offsets:Array.from({length:80},(_,x)=>({x:x%8,z:Math.floor(x/8)})),index:0,spawned:0,visited:new Set(),startedTick:0,construction:e===built});
 }
 const random=Math.random;Math.random=()=>.99;
 try{
  (globalThis as any).__constructionPressure=2;beam.system.currentTick=1;beam.tickBeamClusters();
  assert.equal(beam.spawnJobs.get(natural.id).index,1);assert.equal(beam.spawnJobs.get(built.id).index,beam.GROUND_BEAM_CFG.constructionOperationsPerTick);
  assert.ok(beam.spawned.some((v:any)=>beam.owners.get(v.entity.id)?.id===natural.id),"natural conversion despite active construction targeting");
  (globalThis as any).__constructionPressure=0;beam.system.currentTick=2;beam.tickBeamClusters();
  assert.equal(beam.spawnJobs.get(natural.id).index,2);
  const ordinary=beam.GROUND_BEAM_CFG.constructionOperationsPerTick*2;assert.ok(beam.spawnJobs.get(built.id).index>ordinary);assert.ok(beam.spawnJobs.get(built.id).index<=ordinary+32);
 }finally{Math.random=random;delete(globalThis as any).__constructionPressure}
});
