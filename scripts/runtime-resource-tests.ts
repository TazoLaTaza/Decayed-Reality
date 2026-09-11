import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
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
mocks["@minecraft/server"]+="Entity.prototype.playAnimation=function(name,options){this.animations??=[];this.animations.push({name,options,tick:system.currentTick})};Entity.prototype.playSound=function(){};";
const modules=["systems/WitherCombat","storm_head/state","storm_head/source","storm_head/beamController","storm_head/headController"];
const extra:Record<string,string>={"beamController.ts":"export {playerFalls,orbitBasis,applyPlayerPull};"};
const built=await build({stdin:{contents:modules.map(p=>"export * from './src/"+p+".ts';").join("\n")+"\nexport * from '@minecraft/server';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
 b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(mocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
 b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
 b.onLoad({filter:/beamController\.ts$/},a=>({contents:readFileSync(a.path,"utf8")+"\n"+extra["beamController.ts"],loader:"ts"}));
}}]});
const api=await import("data:text/javascript;base64,"+Buffer.from(built.outputFiles[0].text).toString("base64"));
let nextId=0;
const setup=()=>{
 for(const key of ["beamLocks","headBindings","headStates","escapeCooldowns","playerFalls"])api[key].clear();
 api.system.currentTick+=1000;api.errors.length=0;
 const dim:any={id:"minecraft:overworld",getEntities:()=>[],shots:[],spawnEntity(type:string,p:any){const e=new api.Entity("shot"+nextId++,type,p);e.components.projectile={shoot:(v:any)=>e.velocity=v};this.shots.push(e);return e}};
 const head=new api.Entity("head"+nextId++,"minecraft:ender_dragon",{x:0,y:80,z:0});head.dimension=dim;head.components["minecraft:skin_id"]={value:10};head.components["minecraft:health"]={currentValue:100};head.setProperty("decayed:beam_distance",196);
 api.cache.stormHeadDragons=[head];api.cache.stormHeads=[];api.cache.players=[];api.cache.dragons=[];api.cache.mainStormDragons=[];api.cache.stormDragonDataById=new Map();
 const player=new api.Player("player"+nextId++,"minecraft:player",{x:0,y:79,z:40});player.dimension=dim;
 const health={currentValue:20,setCurrentValue(v:number){this.currentValue=v}};player.components["minecraft:health"]=health;api.cache.players=[player];
 const capture=()=>assert.equal(api.captureBeamLock(player,head),true);
 const step=(n=1)=>{for(let i=0;i<n;i++){api.system.currentTick++;api.tickBeamEntityLocks()}};
 return{head,player,health,dim,capture,step};
};
await test("catalog matches every base menu definition and preserves all catalog groups",()=>{
 const catalog=JSON.parse(readFileSync("Decayed_Reality_BP/item_catalog/crafting_item_catalog.json","utf8"))["minecraft:crafting_items_catalog"],wanted=new Map<string,any>(),seen=new Set<string>();
 for(const c of catalog.categories)for(const g of c.groups)for(const id of g.items){assert.equal(wanted.has(id),false,"duplicate catalog "+id);wanted.set(id,{category:c.category_name,group:g.group_identifier.name})}
 const paths=execFileSync("rg",["--files","Decayed_Reality_BP/blocks","Decayed_Reality_BP/items"],{encoding:"utf8"}).trim().split(/\r?\n/);
 for(const path of paths){if(!path.endsWith(".json"))continue;const j=JSON.parse(readFileSync(path,"utf8")),d=(j["minecraft:block"]??j["minecraft:item"])?.description;if(!d||!wanted.has(d.identifier))continue;seen.add(d.identifier);assert.equal(d.menu_category?.category,wanted.get(d.identifier).category,path);assert.equal(d.menu_category?.group,wanted.get(d.identifier).group,path)}
 for(const id of wanted.keys())assert.ok(seen.has(id),"unresolved catalog "+id);
});
await test("cluster rotation uses initialized motion accumulators",()=>{
 const client=JSON.parse(readFileSync("Decayed_Reality_RP/entity/wither_storm/cluster.json","utf8"))["minecraft:client_entity"].description;
 const animation=JSON.parse(readFileSync("Decayed_Reality_RP/animations/cluster.animation.json","utf8")).animations.animation_cluster_always;
 const s=readFileSync("Decayed_Reality_RP/animations/cluster.animation.json","utf8");assert.ok(!/v\.roll_[xz]/.test(s));assert.ok(s.includes("v.x_rot")&&s.includes("v.z_rot"));assert.ok(client.scripts.initialize.join("").includes("v.x_rot = 0"));assert.ok(client.scripts.pre_animation.join("").includes("v.z_rot = v.z_rot"));
});
await test("storm death scatter block IDs and structure load names resolve",()=>{
 const paths=execFileSync("rg",["--files","Decayed_Reality_BP/blocks"],{encoding:"utf8"}).trim().split(/\r?\n/),ids=new Set();
 for(const p of paths)if(p.endsWith(".json")){const j=JSON.parse(readFileSync(p,"utf8"));ids.add(j["minecraft:block"]?.description.identifier)}
 const pool=readFileSync("src/clusters/stormDeathScatter.ts","utf8").match(/export const STORM_WITHERED_BLOCK_IDS=\[([\s\S]*?)\]/)![1];for(const m of pool.matchAll(/"([^"]+)"/g))assert.ok(ids.has(m[1]),m[1]);
 const deposit=JSON.parse(readFileSync("Decayed_Reality_BP/entities/flesh_deposit.json","utf8")),structures=new Set(execFileSync("rg",["--files","Decayed_Reality_BP/structures"],{encoding:"utf8"}).trim().split(/\r?\n/).map(p=>p.replaceAll("\\","/").split("/").pop()!.replace(".mcstructure","")));
 for(const m of JSON.stringify(deposit).matchAll(/structure load ([^ ]+) /g))assert.ok(structures.has(m[1]),"unresolved structure "+m[1]);assert.ok(!JSON.stringify(deposit).includes("structure load  "));
});
await test("beam-owned clusters drive full smoothed yaw and pitch and matching render properties",()=>{
 const {head,dim}=setup(),body=new api.Entity("owner","minecraft:ender_dragon",{x:0,y:90,z:0});body.dimension=dim;body.families.add("main_wither_storm");body.components["minecraft:skin_id"]={value:1};body.setProperty("decayed:storm_phases","phase4");
 api.cache.dragons=[body,head];api.cache.mainStormDragons=[body];api.cache.stormDragonDataById.set(body.id,{entity:body,isHead:false});api.headBindings.set(head.id,body.id);head.addTag("bm1");api.tickHeadController();
 const cluster=new api.Entity("held-cluster","decayed:cluster",{x:head.location.x+25,y:head.location.y-35,z:head.location.z+40});cluster.dimension=dim;
 api.beamLocks.set(cluster.id,{entity:cluster,source:head});api.attackTargets.clear();api.headAimTargets.clear();
 let previous={...head.rotation};for(let i=0;i<180;i++){api.system.currentTick++;api.tickHeadController();assert.ok(Math.abs(head.rotation.x-previous.x)<=1.01);assert.ok(Math.abs(head.rotation.y-previous.y)<=1.51);previous={...head.rotation}}
 assert.ok(head.rotation.x>25,"downward pitch "+head.rotation.x);assert.ok(head.rotation.y< -20,"diagonal yaw "+head.rotation.y);
 assert.ok(Math.abs(head.getProperty("decayed:head_aim_pitch")-head.rotation.x)<.1);assert.ok(Math.abs(head.getProperty("decayed:head_aim_yaw")-head.rotation.y)<.1);
 const beam=api.makeBeamSource(head);assert.ok(beam.direction.y<-.4);assert.ok(beam.direction.x>.2);
 cluster.location={x:head.location.x-20,y:head.location.y-20,z:head.location.z+30};
 for(let i=0;i<180;i++){api.system.currentTick++;api.tickHeadController()}
 assert.ok(head.rotation.y>20,"follows moving owned target");
 const rp=JSON.parse(readFileSync("Decayed_Reality_RP/animations/wither_storm_head/wither_storm_head.animation.json","utf8")).animations["animation.wither_storm.look_at_target"].bones.wither_storm_head.rotation;
 assert.ok(rp[0].includes("decayed:head_aim_pitch"));assert.ok(rp[1].includes("decayed:head_aim_yaw"));
});
