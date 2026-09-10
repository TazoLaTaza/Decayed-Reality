import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import {build} from "esbuild";
import {test} from "node:test";
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const mocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
const bundle=async(contents:string,overrides:Record<string,string>,expose?:Record<string,string>)=>{
 const result=await build({stdin:{contents,resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
  b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(overrides).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:overrides[a.path],loader:"js"}));
  b.onLoad({filter:/\.ts$/},a=>{const k=Object.keys(expose??{}).find(k=>a.path.replaceAll("\\","/").endsWith(k));return k?{contents:readFileSync(a.path,"utf8")+"\n"+expose![k],loader:"ts"}:undefined});
 }}]});
 return import("data:text/javascript;base64,"+Buffer.from(result.outputFiles[0].text).toString("base64"));
};

mocks["core/Scheduler.js"]="export const CLUSTER_WATCHDOG_LIMITS_ENABLED=true;export const getSchedulerHealth=()=>({pressure:0});export const scheduleInterval=()=>{},scheduleNextTick=()=>{},scheduleTimeout=()=>{},clearScheduledRun=()=>{};";
mocks["storm_head/structureTargets.js"]="export const isStructureAttackActive=()=>false,recordHeadStructureContact=()=>{},acknowledgeHeadStructureConversion=()=>{};";
mocks["storm_head/commandedHeads.js"]="export const commandedHeadOwner=()=>undefined;";
mocks["storm_head/state.js"]="export const headStates=new Map();";
mocks["storm_head/source.js"]="export const sources=[];export const collectBeamSources=()=>sources;export const makeBeamSource=e=>sources.find(s=>s.entity===e);";
mocks["storm_head/beamController.js"]="export const captureBeamLock=()=>true,beamRadiusAt=()=>8;";
mocks["clusters/clusterData.js"]=mocks["clusters/clusterData.js"].replace("export const claimTerrainClusterSpawnBudget=()=>true;","export const claimTerrainClusterSpawnBudget=()=>{throw Error('beam used body budget')};");
mocks["clusters/displayEntity.js"]="import {Entity,spawned} from '@minecraft/server';export const createClusterFromBlock=b=>{if(b.isAir)throw Error('duplicate conversion');const e=new Entity('debris-'+spawned.length,'decayed:cluster',b.location);e.dimension=b.dimension;e.setProperty('decayed:pullable',true);spawned.push({entity:e,typeId:b.typeId,point:{...b.location}});b.setType('minecraft:air');return e};";
const api=await bundle("export * from './src/storm_head/beamClusters.ts';export * from './src/storm_head/source.js';export * from './src/storm_head/state.js';export * from './src/storm_head/config.ts';export * from '@minecraft/server';",mocks,{"beamClusters.ts":"export {spawnJobs,pendingCaptures,beamContacts};"});
let serial=0;
const setup=(material="minecraft:stone")=>{
 api.sources.length=0;api.spawnJobs.clear();api.pendingCaptures.clear();api.beamContacts.clear();api.system.currentTick+=1000;
 const removed=new Set<string>(),blocks=new Map<string,any>(),d:any={id:"world-"+(++serial),heightRange:{min:-64,max:320},isChunkLoaded:()=>true,getEntities:()=>[]};
 d.getBlock=(p:any)=>{const key=[p.x,p.y,p.z].join("|");if(blocks.has(key))return blocks.get(key);
 const b:any={...p,location:{...p},dimension:d,isValid:true,get typeId(){return p.z>=10&&!removed.has(key)?material:"minecraft:air"},get isAir(){return this.typeId==="minecraft:air"},isLiquid:false,setType(){assert.ok(!removed.has(key));removed.add(key)}};blocks.set(key,b);return b};
 d.getBlockFromRay=(o:any,v:any)=>{for(let t=0;t<150;t+=.25){const b=d.getBlock({x:Math.floor(o.x+v.x*t),y:Math.floor(o.y+v.y*t),z:Math.floor(o.z+v.z*t)});if(!b.isAir)return{block:b,faceLocation:{x:.5,y:.5,z:0}}}};
 const head=new api.Entity("head-"+serial,"minecraft:ender_dragon",{x:0,y:64,z:0});head.dimension=d;
 const body=new api.Entity("body-"+serial,"minecraft:ender_dragon");body.dimension=d;body.components["minecraft:skin_id"]={value:1};body.components["minecraft:variant"]={value:12};
 api.headStates.set(head.id,{stormId:body.id});api.cache.stormDragonDataById.set(body.id,{entity:body});
 const source={entity:head,origin:{x:.5,y:64.5,z:.5},direction:{x:0,y:0,z:1},length:150,maxDistance:150};
 api.sources.push(source);return{source,d,removed,body};
};
test("stationary cliff continuously yields models and common singles without the body budget",()=>{
 const {removed}=setup(),before=api.spawned.length,random=Math.random,now=Date.now;Math.random=()=>.2;Date.now=()=>0;
 try{for(let n=0;n<40;n++){api.system.currentTick++;const start=api.spawned.length;api.tickBeamClusters();const made=api.spawned.slice(start);assert.ok(made.length<=8);assert.ok(made.filter((v:any)=>v.entity.hasTag("terrain_clusters")).length<=2);}}
 finally{Math.random=random;Date.now=now}
 const made=api.spawned.slice(before),models=made.filter((v:any)=>v.entity.hasTag("terrain_clusters")).length;
 assert.ok(made.length>=60,made.length+" debris");assert.ok(models>0);assert.ok(made.length-models>=models);
 assert.equal(removed.size,made.length);assert.ok(made.every((v:any)=>v.typeId==="minecraft:stone"));
 assert.ok(api.getBeamClusterWorkload().rejected.terrainBudget>0,"independent model cap exercised");
});
test("moving beam generates along the current sweep without stopping or repeat conversion",()=>{
 const {source}=setup(),before=api.spawned.length,random=Math.random,now=Date.now;Math.random=()=>.9;Date.now=()=>0;
 try{for(let n=0;n<30;n++){source.origin.x=n*2+.5;source.direction={x:Math.sin(n*.1)*.1,y:0,z:1};api.system.currentTick++;api.tickBeamClusters();}}
 finally{Math.random=random;Date.now=now}
 const made=api.spawned.slice(before);assert.ok(made.length>=50);assert.ok(new Set(made.map((v:any)=>v.point.x)).size>15);
 assert.equal(new Set(made.map((v:any)=>JSON.stringify(v.point))).size,made.length);
});
test("same-tick reruns and full capture queues cannot produce runaway debris",()=>{
 setup();api.system.currentTick++;api.tickBeamClusters();const count=api.spawned.length;api.tickBeamClusters();assert.equal(api.spawned.length,count);
 for(let n=0;n<api.GROUND_BEAM_CFG.pendingCaptureLimit;n++)api.pendingCaptures.set("hold-"+n,{cluster:{isValid:true},source:{isValid:true},dueTick:api.system.currentTick+100,expires:api.system.currentTick+200});
 api.system.currentTick++;api.tickBeamClusters();assert.equal(api.spawned.length,count);
 assert.ok(api.spawnJobs.size<=api.GROUND_BEAM_CFG.maxJobs);
});

test("grass cliff rejection falls back to grass singular debris",()=>{const {body}=setup("minecraft:grass_block");body.components["minecraft:skin_id"]={value:3};body.components["minecraft:variant"]={value:22};const before=api.spawned.length,random=Math.random;Math.random=()=>.1;try{for(let n=0;n<5;n++){api.system.currentTick++;api.tickBeamClusters()}}finally{Math.random=random}const made=api.spawned.slice(before);assert.ok(made.length>0);assert.ok(made.every((v:any)=>v.typeId==="minecraft:grass_block"));});
