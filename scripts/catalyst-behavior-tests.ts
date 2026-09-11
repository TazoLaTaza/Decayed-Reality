import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import {build} from "esbuild";
import {test} from "node:test";
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const mocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
mocks["@minecraft/server"]+="export const timers=[],scheduled=[],events=[],placements=[];\nsystem.run=fn=>{timers.push({fn,ticks:1});return timers.length};\nsystem.runTimeout=(fn,ticks)=>{timers.push({fn,ticks});return timers.length};\nsystem.afterEvents={scriptEventReceive:{subscribe:fn=>events.push(fn)}};\nworld.afterEvents.entityHurt={subscribe(){}};\nworld.getAllPlayers=()=>[];\nworld.getDynamicProperty=()=>false;world.setDynamicProperty=()=>{};\nworld.structureManager={getPackStructureIds:()=>Array.from({length:36},(_,i)=>'mystructure:endertown'+(Math.floor(i/6)+1)+'abcdef'[i%6]),place:(...v)=>placements.push(v)};\nexport const StructureRotation={Rotate270:270},StructureAnimationMode={Blocks:'Blocks'};";
mocks["@minecraft/server"]+="world.beforeEvents={explosion:{subscribe(){}}};";
mocks["@minecraft/server-ui"]='export class MessageFormData{title(){return this}body(){return this}button1(){return this}button2(){return this}show(){return Promise.resolve({selection:0})}}';
mocks["core/Scheduler.js"]='import {scheduled} from "@minecraft/server";export const CLUSTER_WATCHDOG_LIMITS_ENABLED=true;export const scheduleInterval=(scope,lane,fn)=>{scheduled.push({scope,lane,fn})};export const scheduleTimeout=()=>{},scheduleNextTick=()=>{},clearScheduledRun=()=>{},getSchedulerHealth=()=>({pressure:0});';
mocks["systems/stormAI.js"]='export const StormAI={getSkinId:e=>e.getComponent("minecraft:skin_id")?.value??0};';
mocks["ticking/commandedDash.js"]='export const commandedDashes=new Map();';
const modules=["systems/WitherCombat","systems/endertownGenerator","mobflee","clusters/clusterDarkness","clusters/clusterPull","clusters/floatingChunks","clusters/variantSelection","clusters/clusterUtils","clusters/clusterConfig","storm_head/state","storm_head/source"];
const extra:Record<string,string>={"floatingChunks.ts":"export {pickBodyTerrainBlock,activateCommandedCluster,processOperation};","clusterPull.ts":"export {bodySources};"};
const built=await build({stdin:{contents:modules.map(p=>"export * from './src/"+p+".ts';").join("\n")+"\nexport * from '@minecraft/server';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
 b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(mocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
 b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
 b.onLoad({filter:/(floatingChunks|clusterPull)\.ts$/},a=>({contents:readFileSync(a.path,"utf8")+"\n"+extra[a.path.replaceAll("\\","/").split("/").pop()!],loader:"ts"}));
}}]});
const api=await import("data:text/javascript;base64,"+Buffer.from(built.outputFiles[0].text).toString("base64"));
const dimension=()=>{const dim:any={id:"minecraft:overworld",heightRange:{min:-64,max:320},isChunkLoaded:()=>true,getEntities:()=>[],getBlockFromRay:()=>undefined,shots:[],
 getBlock(p:any){return{dimension:dim,isValid:true,isAir:p.y>63,isLiquid:false,typeId:p.y>63?"minecraft:air":"minecraft:stone",location:{...p},x:p.x,y:p.y,z:p.z}},
 spawnEntity(type:string,location:any){const shot=new api.Entity("shot"+dim.shots.length,type,location);shot.dimension=dim;shot.components.projectile={shoot:(v:any)=>{shot.velocity=v}};dim.shots.push(shot);return shot}
};return dim};
const commanded=(stage=0,active=false)=>{const e=new api.Entity("commanded","decayed:commanded_wither",{x:0,y:64,z:0});e.dimension=dimension();e.components={"minecraft:health":{currentValue:300},"minecraft:mark_variant":{value:stage},"minecraft:variant":{value:active?1:0}};return e};
await test("hostile withered mobs resist flee override while passive and neutral rules hold",()=>{
 for(const name of ["zombie","skeleton","pillager","vindicator","creeper","phantom","spider","wolf","iron_golem"])assert.equal(api.canWitheredMobFlee(new api.Entity(name,"decayed:withered_"+name)),false,name);
 for(const name of ["cow","pig","chicken","cat","parrot","villager"])assert.equal(api.canWitheredMobFlee(new api.Entity(name,"decayed:withered_"+name)),true,name);
 const bee=new api.Entity("bee","decayed:withered_bee");bee.components["minecraft:angry"]={};assert.equal(api.canWitheredMobFlee(bee),false);
});
await test("Endertown uses bounded native timers and darkening starts exactly one native interval",()=>{
 const count=api.native.size;api.startClusterDarknessSystem();api.startClusterDarknessSystem();assert.equal(api.native.size,count+1);
 assert.ok(!api.scheduled.some((v:any)=>/endertown|clusterDarkness/.test(v.scope)));
 api.tryGenerateEndertown(dimension());assert.equal(api.timers.length,1);
 for(let i=0;i<36;i++){const task=api.timers.shift();task.fn();assert.equal(api.placements.length,i+1);assert.equal(api.timers.length,1);if(i<35)assert.equal(api.timers[0].ticks,16)}
 assert.equal(api.timers[0].ticks,40);
});
await test("aggressive variant enables phase-zero proximity and its pull points toward absorption center",()=>{
 const owner=commanded();assert.equal(api.isPassiveCommandedStorm(owner),false);
 owner.components["minecraft:variant"].value=1;assert.equal(api.isPassiveCommandedStorm(owner),true);assert.equal(api.isBeamSource(owner),false);
 const points=[];for(let i=0;i<40;i++){const b=api.pickBodyTerrainBlock(owner);assert.ok(b);points.push(b.location);assert.equal(b.y,63)}
 assert.ok(points.some((p:any)=>p.x>5)&&points.some((p:any)=>p.x< -5)&&points.some((p:any)=>p.z>5)&&points.some((p:any)=>p.z< -5));
 const b=owner.dimension.getBlock({x:8,y:63,z:0}),job={source:owner,sourceId:owner.id,sourceMode:"vortex",dimension:owner.dimension,center:b.location,offsets:[{x:0,y:0,z:0}],index:0,spawned:0};
 api.processOperation(job);const cluster=api.spawned.at(-1).entity;
 assert.deepEqual(cluster.location,b.location);assert.equal(api.owners.get(cluster.id).id,owner.id);assert.ok(cluster.velocity.x<0&&cluster.velocity.y>0);assert.equal(cluster.getProperty("decayed:pullable"),true);
 api.cache.vortexSources=[owner];assert.equal(api.bodySources()[0].vortexY,71);
 owner.components["minecraft:mark_variant"].value=40;assert.equal(api.isPassiveCommandedStorm(owner),false);
});
await test("Catalyst phase controls weighted unlocks and never uses shape 9 through 14",()=>{
 let previous=0;
 for(let phase=0;phase<40;phase++){
  const stage={commanded:true,devour:false,phase,growth:0},range=api.clusterVariantRange(stage);assert.ok(range[1]>=previous&&range[1]<=6);previous=range[1];
  for(let i=0;i<100;i++){const value=api.selectPhaseClusterVariant(stage,true,(i*42949672)>>>0);assert.ok(value>=0&&value<6)}
  const owner=commanded(phase,true),block=owner.dimension.getBlock({x:0,y:63,z:0});const selected=api.selectTerrainCluster(owner,block);assert.ok(selected.shape<9);
 }
 assert.deepEqual(api.clusterVariantRange({commanded:true,devour:false,phase:101,growth:0}),api.clusterVariantRange({commanded:true,devour:false,phase:10,growth:0}));
});
await test("automatic skulls reuse normal projectile path, enforce cooldowns and retain event shots",()=>{
 const dim=dimension(),head=new api.Entity("head","minecraft:ender_dragon",{x:0,y:64,z:0}),target=new api.Player("player","minecraft:player",{x:0,y:64,z:40});
 head.dimension=target.dimension=dim;head.components={"minecraft:health":{currentValue:100},"minecraft:skin_id":{value:10}};head.setProperty("decayed:has_beam",false);
 const states:string[]=[];head.triggerEvent=(id:string)=>states.push(id);api.cache.stormHeadDragons=[head];api.cache.players=[target];api.system.currentTick=1000;
 const random=Math.random;Math.random=()=>.5;
 try{
  api.tickHeadSkulls();assert.equal(dim.shots.length,1);assert.deepEqual(states,["shoot"]);assert.equal(dim.shots[0].components.projectile.owner,head);assert.ok(dim.shots[0].velocity.z>0);
  api.system.currentTick+=20;api.tickHeadSkulls();assert.equal(dim.shots.length,1);
  head.setProperty("decayed:has_beam",true);head.addTag("bm1");api.system.currentTick+=400;Math.random=()=>.1;api.tickHeadSkulls();assert.equal(dim.shots.length,2);
  assert.equal(api.events.length,1);api.events[0]({id:"decayed:wither_hurt_shoot_skull",sourceEntity:head});assert.equal(dim.shots.length,3);
 }finally{Math.random=random}
});
