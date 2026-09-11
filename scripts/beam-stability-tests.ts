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
await test("player capture survives cone drift and repeated same-tick calls do not double pull",()=>{
 const {head,player,health,capture,step}=setup();capture();step(40);
 const state=api.beamLocks.get(player.id);head.rotation.y=20;step(10);head.rotation.y=0;step();
 assert.equal(api.beamLocks.get(player.id),state);assert.equal(health.currentValue,20);
 const impulses=player.impulses;api.tickBeamLocks();assert.equal(player.impulses,impulses);
 assert.equal(player.titles.filter((t:string)=>t==="§o§u§t§l§i§n§e").length,1);
});
await test("sustained escape halves health once and prevents fall damage until landing",()=>{
 const {player,head,health,capture,step}=setup();capture();step();head.rotation.y=60;step(22);
 assert.equal(api.beamLocks.has(player.id),false);assert.equal(health.currentValue,10);assert.equal(player.hasTag("decayed:beam_no_fall_damage"),true);
 step(10);assert.equal(health.currentValue,10);player.isOnGround=true;step();assert.equal(player.hasTag("decayed:beam_no_fall_damage"),false);
 const sensor=JSON.parse(readFileSync("Decayed_Reality_BP/entities/important/player.json","utf8"))["minecraft:entity"].components["minecraft:damage_sensor"];
 assert.ok(JSON.stringify(sensor).includes("decayed:beam_no_fall_damage"));assert.ok(JSON.stringify(sensor).includes("decayed:bounce_no_fall_damage"));
});
await test("manual escape is guarded; beam shutdown and unrelated falls do not halve health",()=>{
 const {player,head,health,capture,step}=setup();capture();player.inputInfo.getMovementVector=()=>({x:1,y:0});step(80);assert.equal(health.currentValue,10);step(36);capture();api.beamLocks.get(player.id).manualTicks=79;step();assert.equal(health.currentValue,10);
 const next=setup();next.capture();next.head.setProperty("decayed:has_beam",false);next.step();assert.equal(next.health.currentValue,20);
 const ordinary=setup();ordinary.player.isOnGround=false;ordinary.step(20);assert.equal(ordinary.health.currentValue,20);assert.equal(ordinary.player.hasTag("decayed:beam_no_fall_damage"),false);
});
await test("player pull ramps and reaches the head center instead of stopping at the beam origin",()=>{
 const {player,head,capture}=setup();capture();const state=api.beamLocks.get(player.id),source=api.makeBeamSource(head),zero={x:0,y:0,z:0};
 api.applyPlayerPull(player,state,source,zero);const initial=-player.velocity.z;player.clearVelocity();api.system.currentTick+=30;api.applyPlayerPull(player,state,source,zero);assert.ok(-player.velocity.z>initial*2);
 player.location={x:0,y:60,z:20};player.clearVelocity();
 for(let i=0;i<240;i++){api.system.currentTick++;api.applyPlayerPull(player,state,source,zero);player.velocity.y=(player.velocity.y-.08)*.98;player.velocity.x*=.98;player.velocity.z*=.98;for(const axis of ["x","y","z"])player.location[axis]+=player.velocity[axis]}
 assert.ok(Math.hypot(player.location.x,player.location.y-head.location.y,player.location.z)<1,JSON.stringify(player.location));
 assert.ok(api.errors.length===0);
});
await test("cluster orbit basis stays continuous across near-vertical threshold and lock stays authoritative",()=>{
 const {head,dim}=setup(),state:any={};
 const a=api.orbitBasis({x:0,y:.919,z:Math.sqrt(1-.919**2)},state),b=api.orbitBasis({x:0,y:.921,z:Math.sqrt(1-.921**2)},state);
 assert.ok(a.u.x*b.u.x+a.u.y*b.u.y+a.u.z*b.u.z>.99);
 const cluster=new api.Entity("cluster","decayed:cluster",{x:0,y:79,z:80});cluster.dimension=dim;
 assert.equal(api.captureBeamLock(cluster,head),true);api.system.currentTick++;api.tickClusterBeamLocks();const p={...cluster.location};api.tickClusterBeamLocks();assert.deepEqual(cluster.location,p);assert.equal(api.beamLocks.has(cluster.id),true);
});
await test("normal skulls use flaming projectile and all successful shots animate on their own head",()=>{
 const {head,dim}=setup(),random=Math.random;
 try{Math.random=()=>.5;assert.equal(api.fireStormHeadSkull(head,{x:0,y:60,z:40}),true);assert.equal(dim.shots[0].typeId,"decayed:flaming_wither_skull");assert.equal(dim.shots[0].components.projectile.owner,head);assert.equal(head.getProperty("decayed:head_skull_shot"),1);assert.equal(head.getProperty("decayed:has_beam"),true);
 Math.random=()=>0;assert.equal(api.fireStormHeadSkull(head),true);assert.equal(dim.shots[1].typeId,"decayed:flaming_wither_skull_tormented");assert.equal(head.getProperty("decayed:head_skull_shot"),2);
 const c=JSON.parse(readFileSync("Decayed_Reality_RP/animation_controllers/wither_storm_head.json","utf8")).animation_controllers["controller.animation.wither_storm.shooting"];assert.ok(c.states.default.transitions[0].shooting1.includes("decayed:head_skull_shot"));assert.deepEqual(c.states.shooting1.animations,["shoot"]);
 }finally{Math.random=random}
});
await test("dragon head native target rotation cannot fight scripted transforms",()=>{
 const bp=JSON.parse(readFileSync("Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json","utf8"))["minecraft:entity"];
 assert.equal(bp.component_groups.head_active["minecraft:behavior.look_at_target"],undefined);
 const rp=JSON.parse(readFileSync("Decayed_Reality_RP/animations/wither_storm_head/wither_storm_head.animation.json","utf8"));
 assert.ok(rp.animations["animation.wither_storm.look_at_target"].bones.wither_storm_head.rotation.every((v:string)=>v.startsWith("query.skin_id==10 ? 0")));
});

await test("captured target crossing head center keeps mounted heading stable",()=>{
 const {head,player,dim}=setup(),body=new api.Entity("body","minecraft:ender_dragon",{x:0,y:80,z:0});
 body.dimension=dim;body.families.add("main_wither_storm");body.components["minecraft:skin_id"]={value:1};body.setProperty("decayed:storm_phases","phase4");
 api.cache.dragons=[body,head];api.cache.mainStormDragons=[body];api.cache.stormDragonDataById.set(body.id,{entity:body,isHead:false});api.headBindings.set(head.id,body.id);head.addTag("bm1");
 api.tickHeadController();const before={...head.rotation};api.attackTargets.set(head.id,player);
 for(let i=0;i<20;i++){player.location={x:head.location.x+(i%2?1:-1),y:head.location.y,z:head.location.z};api.system.currentTick++;api.tickHeadController()}
 assert.ok(Math.abs(head.rotation.y-before.y)<3);assert.ok(Math.abs(head.rotation.x-before.x)<3);assert.equal(api.headBindings.get(head.id),body.id);
});
