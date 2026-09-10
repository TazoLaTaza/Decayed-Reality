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
const modules=["storm_head/commandedHeads","storm_head/headController","storm_head/beamController","storm_head/beamShape","storm_head/source","storm_head/state","ticking/CommandedWitherTick","ticking/commandedMovement","ticking/WitherStormTick_evolution","commands/stormArguments","core/world"];
const bundled=await build({stdin:{contents:modules.map(p=>"export * from './src/"+p+".ts';").join("\n")+"\nexport * from '@minecraft/server';export * from './src/ticking/TickBus.js';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(mocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}))}}]});
const api=await import("data:text/javascript;base64,"+Buffer.from(bundled.outputFiles[0].text).toString("base64"));
let serial=0;
const dim=(id="overworld")=>({id,heightRange:{min:-64,max:320},queries:0,spawnEntity(type:string,location:object,options?:{spawnEvent:string}){const e=new api.Entity("spawn-"+(++serial),type,location);e.dimension=this;api.entities.set(e.id,e);if(options?.spawnEvent)e.triggerEvent(options.spawnEvent);return e},getEntities(){this.queries++;return []},getBlock(){},isChunkLoaded(){return true},spawnParticle(){}});
const owner=(stage=0,d=dim())=>{const e=d.spawnEntity("decayed:commanded_wither",{x:0,y:70,z:0});e.components["minecraft:mark_variant"]={value:stage};e.components["minecraft:health"]={currentValue:1000};api.cache.commandedWithers.push(e);return e};
const owned=(e:any)=>api.managedCommandedHeads().filter((h:any)=>h.getDynamicProperty(api.COMMANDED_HEAD_OWNER)===e.id);
const reset=()=>{for(const e of api.entities.values())e.isValid=false;api.cache.commandedWithers=[];api.cache.mainStormDragons=[];api.cache.dragons=[];api.cache.stormHeadDragons=[];api.cache.stormHeads=[];api.cache.shakingClusters=[];api.cache.players=[];api.headBindings.clear();api.headStates.clear();api.beamLocks.clear();api.system.currentTick+=100;api.tickCommandedHeads()};
await test("progression and backward changes retain slots without duplicate heads",()=>{
 reset();const e=owner();for(const [stage,count]of [[0,0],[15,0],[16,1],[27,1],[28,2],[30,3],[39,3],[16,1],[0,0]]){
  e.components["minecraft:mark_variant"].value=stage;api.reconcileCommandedHeads(e);const ids=owned(e).map((h:any)=>h.id);api.reconcileCommandedHeads(e);
  assert.equal(owned(e).length,count);assert.deepEqual(owned(e).map((h:any)=>h.id),ids);assert.equal(new Set(owned(e).map((h:any)=>h.getDynamicProperty(api.COMMANDED_HEAD_SLOT))).size,count);
 }
});
await test("crossing owners and changed tags cannot swap persistent slots",()=>{
 reset();const a=owner(30),b=owner(30,a.dimension);api.reconcileCommandedHeads(a);api.reconcileCommandedHeads(b);const ids=owned(a).map((h:any)=>h.id);for(const h of [...owned(a),...owned(b)])h.setProperty("decayed:has_beam",false);
 for(const h of owned(a)){h.addTag("bm1");h.addTag("bm2");h.addTag("bm3")}a.location.x=40;b.location.x=-40;api.tickHeadController();
 for(const h of owned(a)){assert.equal(api.headBindings.get(h.id),a.id);assert.equal(api.headStates.get(h.id).seatIndex,api.COMMANDED_SLOTS.indexOf(h.getDynamicProperty(api.COMMANDED_HEAD_SLOT)))}
 assert.deepEqual(owned(a).map((h:any)=>h.id),ids);assert.equal(a.dimension.queries,0);
});
await test("stored pointers recover live heads and remove duplicate slots",()=>{
 reset();const e=owner(16),d=e.dimension,h=d.spawnEntity("minecraft:ender_dragon",e.location,{spawnEvent:"decayed:storm_head_entity_commanded"});
 h.setDynamicProperty(api.COMMANDED_HEAD_OWNER,e.id);h.setDynamicProperty(api.COMMANDED_HEAD_SLOT,"center");e.setDynamicProperty("decayed:commanded_head_center",h.id);api.reconcileCommandedHeads(e);assert.equal(owned(e)[0].id,h.id);
 const duplicate=d.spawnEntity("minecraft:ender_dragon",e.location,{spawnEvent:"decayed:storm_head_entity_commanded"});duplicate.setDynamicProperty(api.COMMANDED_HEAD_OWNER,e.id);duplicate.setDynamicProperty(api.COMMANDED_HEAD_SLOT,"center");api.cache.stormHeadDragons=[h,duplicate];api.tickCommandedHeads();assert.equal(duplicate.isValid,false);assert.equal(owned(e).length,1);
});
await test("dimension changes carry heads and disappearing owners clean up",()=>{
 reset();const e=owner(30);api.reconcileCommandedHeads(e);const heads=owned(e);e.dimension=dim("nether");api.reconcileCommandedHeads(e);assert.ok(heads.every((h:any)=>h.dimension.id==="nether"));e.remove();api.tickCommandedHeads();assert.ok(heads.every((h:any)=>!h.isValid));
});
await test("event registration is idempotent",()=>{api.startCommandedHeadSystem();api.startCommandedHeadSystem();assert.equal(api.listeners.load.length,1);assert.equal(api.listeners.die.length,1);assert.equal(api.listeners.script.length,1)});
await test("forced catalyst stage clears queued growth and reconciles immediately",()=>{
 reset();const e=owner(0);api.feedCommandedWither(e,800);api.setCommandedStage(e,"1.6");assert.equal(owned(e).length,1);assert.equal(api.sbGet(e,"ws_pts"),150);api.startCommandedWitherTick();api.tasks.get("commanded-wither").run();assert.equal(e.components["minecraft:mark_variant"].value,16);assert.equal(owned(e).length,1);
 assert.throws(()=>api.setCommandedStage(e,"1.61"));assert.equal(api.sbGet(e,"ws_pts"),150);
});
await test("transformation removes only the selected owner and its heads",()=>{
 reset();const a=owner(30),b=owner(30,a.dimension);api.reconcileCommandedHeads(a);api.reconcileCommandedHeads(b);const old=owned(a),body=api.transformCommandedWither(a);assert.equal(a.isValid,false);assert.equal(b.isValid,true);assert.equal(owned(b).length,3);assert.ok(old.every((h:any)=>!h.isValid));assert.equal(body.events[0],"decayed:owned_storm_birth");
});
await test("birth and phase repair use three persistent main body slots",()=>{
 reset();const d=dim(),body=d.spawnEntity("minecraft:ender_dragon",{x:0,y:70,z:0},{spawnEvent:"decayed:owned_storm_birth"});api.ensureStormBodyHeads(body);const heads=api.ownedStormHeads();api.ensureStormBodyHeads(body);assert.equal(api.ownedStormHeads().length,3);for(const h of heads)assert.equal(api.stormHeadOwner(h).id,body.id);
});
await test("cone includes collision edges, corners and caps, excluding outside bounds",()=>{
 const s={origin:{x:0,y:0,z:0},direction:{x:0,y:0,z:1},length:100,radius:.1,endRadius:5,height:.1,endHeight:6};
 for(const [center,extent]of [[{x:2.9,y:0,z:50},{x:.4,y:.9,z:.4}],[{x:4.9,y:5.9,z:99},{x:.2,y:.2,z:.2}],[{x:0,y:0,z:100.2},{x:.3,y:.9,z:.3}]])assert.equal(api.beamIntersectsBounds(s,{center,extent}),true);
 for(const center of [{x:6,y:0,z:50},{x:0,y:0,z:101}])assert.equal(api.beamIntersectsBounds(s,{center,extent:{x:.3,y:.3,z:.3}}),false);
 for(const direction of [{x:0,y:1,z:0},{x:1,y:0,z:0},{x:.6,y:0,z:.8}])assert.equal(api.beamIntersectsBounds({...s,direction},{center:{x:direction.x*50,y:direction.y*50,z:direction.z*50},extent:{x:.3,y:.3,z:.3}}),true);
});
await test("small cone profile tracks native scale and requested length",()=>{
 reset();const e=owner(16);api.reconcileCommandedHeads(e);const source=api.makeBeamSource(owned(e)[0]);assert.equal(source.maxDistance,128);assert.equal(source.length,128);assert.equal(source.endRadius,api.dragonBeamProfile(false).endRadius*.4);
 const anim=JSON.parse(readFileSync("Decayed_Reality_RP/animations/wither_storm_head/wither_storm_head.animation.json","utf8")).animations["animation.wither_storm.beam_length"];assert.ok(JSON.stringify(anim).includes("decayed:head_scale"));
});
await test("player edge contact starts pull, overlay and sound despite crowded queries",()=>{
 reset();const e=owner(16);api.reconcileCommandedHeads(e);const head=owned(e)[0];head.rotation={x:0,y:0};const s=api.makeBeamSource(head),t=100,width=s.radius+(s.endRadius-s.radius)*t/s.length,p=new api.Player("edge","minecraft:player",{x:s.origin.x+width+.2,y:s.origin.y-.9+s.direction.y*t,z:s.origin.z+s.direction.z*t});p.dimension=e.dimension;api.cache.players=[p];
 api.tickBeamAcquisition(1);assert.equal(api.isBeamLocked(p),true);assert.ok(p.sounds.includes("mob.wither_storm.tractor_beam.activate"));assert.equal(p.getProperty("decayed:is_on_beam"),true);api.system.currentTick++;api.tickBeamEntityLocks();assert.ok(p.impulses>0);api.releaseBeamLock(p,false);assert.equal(p.getProperty("decayed:is_on_beam"),false);assert.equal(e.dimension.queries,1);
});
await test("creative players are excluded and outage releases capture",()=>{
 reset();const e=owner(16);api.reconcileCommandedHeads(e);const head=owned(e)[0],p=new api.Player("creative","minecraft:player",{x:0,y:70,z:20});p.dimension=e.dimension;p.mode="creative";assert.equal(api.captureBeamLock(p,head),false);p.mode="survival";assert.equal(api.captureBeamLock(p,head),true);head.setProperty("decayed:has_beam",false);api.tickBeamEntityLocks();assert.equal(api.isBeamLocked(p),false);
});
await test("cluster handoff retains its head owner beside a second storm",()=>{
 reset();const a=owner(16),b=owner(30,a.dimension);api.reconcileCommandedHeads(a);api.reconcileCommandedHeads(b);const head=owned(a)[0],s=api.makeBeamSource(head),cluster=a.dimension.spawnEntity("decayed:cluster",{x:s.origin.x+s.direction.x*12,y:s.origin.y+s.direction.y*12,z:s.origin.z+s.direction.z*12});assert.equal(api.captureBeamLock(cluster,head),true);
 for(let i=0;i<100&&api.isBeamLocked(cluster);i++){api.system.currentTick++;api.tickClusterBeamLocks()}
 assert.equal(cluster.isValid,true);assert.equal(api.owners.get(cluster.id).id,a.id);assert.equal(api.owners.get(cluster.id).mode,"vortex");
});
await test("bodies cannot steal beam-owned or foreign vortex clusters",()=>{
 reset();const a=owner(16),b=owner(16,a.dimension),cluster=a.dimension.spawnEntity("decayed:cluster",{x:0,y:70,z:1});api.cache.shakingClusters=[cluster];api.owners.set(cluster.id,{mode:"beam",id:"some-head"});api.tasks.get("commanded-wither").run();assert.equal(cluster.isValid,true);api.owners.set(cluster.id,{mode:"vortex",id:b.id});api.tasks.get("commanded-wither").run();assert.equal(api.sbGet(a,"ws_pts"),150);assert.equal(api.sbGet(b,"ws_pts"),151);
});
await test("movement corrects vertical-only targets and caps delayed travel",()=>{
 reset();const e=owner(16),target=e.dimension.spawnEntity("minecraft:player",{x:0,y:100,z:0});api.moveCommandedWither(e,target,2);assert.ok(e.location.y>70);
 target.location={x:100,y:70,z:0};const before={...e.location};api.system.currentTick+=200;api.moveCommandedWither(e,target,2);assert.ok(Math.hypot(e.location.x-before.x,e.location.y-before.y,e.location.z-before.z)<2);assert.ok(Math.abs(e.rotation.y)<8);
});
await test("commands reject rounding, missing values, fractional devour and injection",()=>{
 assert.deepEqual(api.phaseRequest("phases","setdestroyer","4.5"),{operation:"set",form:"destroyer",stage:"4.5"});assert.equal(api.phaseRequest("devour","start").stage,"1");assert.equal(api.phaseRequest("setcatalystphase","2.8").stage,"2.8");
 for(const v of ["4.55","NaN","","4;kill @e","8","Infinity"])assert.throws(()=>api.phaseRequest("phases","setdestroyer",v));
 assert.throws(()=>api.phaseRequest("devour","set","2.5"));assert.throws(()=>api.boundedNumber("",0,100));assert.throws(()=>api.boundedNumber("1.5",0,5,true));
});

await test("registry preserves entity selectors and location values",()=>{
 const source=readFileSync("src/commands/registry.ts","utf8"),names=["normalizeArgValue","normalizeNumericArgValue","unwrapRawArgs","normalizeRawArgs","buildArgsMap"];
 const declarations=names.map(name=>{const start=source.indexOf("function "+name+"("),end=source.indexOf("\nfunction ",start+1);assert.ok(start>=0);return source.slice(start,end<0?source.length:end)});
 const entity={id:"selected-body",isValid:true},selected=[entity],location={x:1,y:2,z:3},types={EntitySelector:"entity",PlayerSelector:"player",Location:"location",Float:"float",Integer:"integer"};
 const mapped=runInNewContext(declarations.join("\n")+"\nbuildArgsMap(params,args);",{CustomCommandParamType:types,reportCaughtError:()=>{},params:[{name:"entity",type:"entity"},{name:"location",type:"location"}],args:[selected,location]});
 assert.equal(mapped.entity,selected);assert.equal(mapped.location,location);
});
await test("visible Commanded cone and script profile share dimensions",()=>{
 const file=JSON.parse(readFileSync("Decayed_Reality_RP/models/entity/wither_storm_models/commanded_phases/commanded_tractor_cone.geo.json","utf8")),vertices=file["minecraft:geometry"][0].bones[0].poly_mesh.positions;
 const xs=vertices.map((p:number[])=>Math.abs(p[0])*2.5/16),zs=vertices.map((p:number[])=>p[2]*2.5/16);
 reset();const e=owner(15);api.reconcileCommandedHeads(e);const source=api.makeBeamSource(e);
 assert.ok(Math.abs(Math.min(...xs)-source.radius)<1e-6);assert.ok(Math.abs(Math.max(...xs)-source.endRadius)<1e-6);assert.ok(Math.abs(Math.max(...zs)-Math.min(...zs)-source.length)<1e-6);
});
