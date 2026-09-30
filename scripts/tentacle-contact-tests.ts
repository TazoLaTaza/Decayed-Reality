import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";

const read=(p:string)=>JSON.parse(readFileSync(p,"utf8"));
const source=readFileSync("src/systems/tentacleattacks.ts","utf8");
const bp=read("Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json")["minecraft:entity"];
const compiled=await build({stdin:{contents:'export {default as debugCommand} from "./src/commands/debugCommands.ts";export * from "./src/systems/tentacleContact.ts";export * from "./src/systems/tentacleContactProfiles.ts";export * from "./src/systems/tentacleControl.ts";export * from "./src/systems/stormBlockRules.ts";import "./src/systems/tentacleattacks.ts";',resolveDir:process.cwd()},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"contact-host",setup(b){
 b.onResolve({filter:/^@minecraft\/server$|(?:clusters\/cache|customComponents\/config|core\/Scheduler|core\/diagnostics|ticking\/TickBus|systems\/commandHelpers|systems\/stormHunt)\.js$/},a=>({path:a.path,namespace:"mock"}));
 b.onLoad({filter:/.*/,namespace:"mock"},a=>({loader:"js",contents:a.path==="@minecraft/server"?'const h=globalThis.contactHost;export const system=h.system,world=h.world,BlockPermutation={resolve:id=>({typeId:id})},CommandPermissionLevel={Any:0,Admin:1,GameDirectors:2},CustomCommandParamType={Enum:"enum",Float:"float",String:"string"};':a.path.endsWith("commandHelpers.js")?'export const sourcePlayer=origin=>origin.sourceEntity,getStorms=()=>globalThis.contactHost.cache.dragons,ok=message=>({status:"ok",message}),fail=message=>({status:"fail",message});':a.path.endsWith("stormHunt.js")?'export const clearStormDebugMode=()=>0,setStormDebugOverlay=()=>false;':a.path.endsWith("cache.js")?'export const cache=globalThis.contactHost.cache;':a.path.endsWith("config.js")?'export const Config={get:(k,f)=>globalThis.contactHost.config[k]??f};':a.path.endsWith("Scheduler.js")?'const h=globalThis.contactHost;export const scheduleInterval=h.interval,scheduleTimeout=h.timeout,scheduleNextTick=(s,l,f)=>h.timeout(s,l,f,1),clearScheduledRun=h.clear;':a.path.endsWith("TickBus.js")?'export const registerTickTask=o=>globalThis.contactHost.tasks.push(o);':'export const reportCaughtError=(...args)=>globalThis.contactHost.errors.push(args);'}));
}}]});
let serial=0;
const host=async(config:Record<string,unknown>={})=>{
 const intervals:any[]=[],timers=new Map<number,any>(),tasks:any[]=[],errors:any[]=[],spawns:any[]=[],explosions:any[]=[],rays:any[]=[],reads:any[]=[],removed:any[]=[],particles:any[]=[],beforeExplosions:any[]=[],blocks=new Map<string,string>();let next=0,loaded=true,solid=true;
 const dimension:any={id:"minecraft:overworld",heightRange:{min:-64,max:320},isChunkLoaded:()=>loaded,getEntities:()=>[],getBlock:(p:any)=>{
  const q={x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z)},key=JSON.stringify(q);reads.push(q);
  return {location:q,typeId:blocks.get(key)??"minecraft:stone",setPermutation:(air:any)=>{assert.ok(loaded);assert.notEqual(blocks.get(key),"minecraft:air","duplicate block removal");blocks.set(key,air.typeId);removed.push(q);}};
 },getBlockFromRay:(p:any,d:any,o:any)=>{assert.ok(loaded);rays.push({p:{...p},d,o});return solid?{block:dimension.getBlock(p)}:undefined;},spawnParticle:(id:string,p:any)=>particles.push({id,p}),spawnEntity:(id:string,p:any,options:any)=>{const entity={id:`spawn-${spawns.length}`,typeId:id,isValid:true,triggerEvent:()=>{}};spawns.push({id,p,options,tick:h.system.currentTick,entity,blockAtSpawn:dimension.getBlock(p).typeId});return entity;},createExplosion:(p:any,power:number,options:any)=>explosions.push({p,power,options})};
 const h:any={system:{currentTick:100},world:{beforeEvents:{explosion:{subscribe:(fn:any)=>beforeExplosions.push(fn)}},afterEvents:{entityLoad:{subscribe:()=>{}}}},cache:{dragons:[],commandedWithers:[],players:[]},config:{"tentacles.contact.player_distance":0,...config},tasks,errors,interval:(scope:string,lane:string,fn:()=>void,interval:number)=>{intervals.push({scope,lane,fn,interval});return++next;},timeout:(scope:string,lane:string,fn:()=>void,delay:number)=>{const id=++next;timers.set(id,{scope,lane,fn,at:h.system.currentTick+delay});return id;},clear:(id:number)=>timers.delete(id)};
 (globalThis as any).contactHost=h;
 const api=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text+`\n// host ${serial++}`).toString("base64")}`);
 const entity=(id:string,variant=7,skin=1,typeId="minecraft:ender_dragon")=>{
  const properties:any=Object.fromEntries(api.TENTACLE_PROPERTIES.map((p:string)=>[p,0])),dynamic:any={},events:string[]=[],components:any={"minecraft:skin_id":{value:skin},"minecraft:variant":{value:variant},"minecraft:mark_variant":{value:35},"minecraft:health":{currentValue:1000}};
  const e:any={id,isValid:true,typeId,location:{x:0,y:100,z:0},dimension,properties,dynamic,events,components,getRotation:()=>({x:0,y:0}),getProperty:(p:string)=>properties[p],setProperty:(p:string,v:any)=>{properties[p]=v;},getDynamicProperty:(p:string)=>dynamic[p],setDynamicProperty:(p:string,v:any)=>{dynamic[p]=v;},getComponent:(p:string)=>components[p],triggerEvent:(name:string)=>{events.push(name);Object.assign(properties,bp.events[name]?.set_property??{});}};
  properties["decayed:tentacle_attack"]=0;return e;
 };
 const tick=(n:number,pressure=0)=>{h.system.currentTick=n;return api.runTentacleContact(n,pressure);};
 const dispatch=(n=102)=>{h.system.currentTick=n;intervals.find(i=>i.scope==="systems/tentacleattacks"&&i.interval===2).fn();};
 const timersAt=(n:number)=>{h.system.currentTick=n;for(const[id,t]of timers)if(t.at<=n){timers.delete(id);t.fn();}};
 return{api,h,dimension,entity,tick,dispatch,timersAt,intervals,timers,spawns,explosions,rays,reads,removed,blocks,particles,beforeExplosions,setLoaded:(v:boolean)=>{loaded=v;},setSolid:(v:boolean)=>{solid=v;}};
};

await test("helper asset remains manual-only and shockwave values alone are halved",()=>{
 const paths=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?paths(`${dir}/${e.name}`):e.name.endsWith(".ts")?[`${dir}/${e.name}`]:[]);
 for(const p of paths("src")){const text=readFileSync(p,"utf8");if(text.includes("decayed:attack_tentacle"))assert.equal(p,"src/world_mechanics/storm_related_scripts.ts","Unexpected runtime helper reference");}
 assert.ok(read("Decayed_Reality_BP/entities/wither_storm/attack_tentacle.json")["minecraft:entity"].events.small);
 const shock=read("Decayed_Reality_BP/entities/wither_storm/tentacle_shockwave.json")["minecraft:entity"],roar=shock.components["minecraft:behavior.knockback_roar"];
 assert.deepEqual([roar.knockback_range,roar.knockback_damage,roar.knockback_horizontal_strength,roar.knockback_vertical_strength],[3,3,2.5,2.5]);
 assert.equal(roar.duration,3);assert.equal(roar.attack_time,2.5);assert.equal(roar.cooldown_time,10.1);assert.equal(roar.knockback_filters.value,"wither_storm");assert.equal(roar.damage_filters.value,"inanimate");assert.ok(shock.component_groups.despawn["minecraft:instant_despawn"]);
 for(const literal of ["shockwave_ring_radius: 22","A_RADIUS_MAIN = 26","A_RADIUS_BOTTOM = 25","B_RADIUS = 90","big_phase_close_radius: 46"])assert.ok(source.includes(literal),literal);
 assert.ok(!source.includes("drillObstruction"));assert.ok(!source.includes("spawnSmall"));
});

await test("profiles follow actual phase visibility, birth, Play Dead and procedural gates",async()=>{
 const {api,entity}=await host(),e=entity("visibility",1);
 const owners=()=>api.contactProfiles(api.contactForm(e)).map((p:any)=>p.owner);
 assert.equal(owners().length,5);e.components["minecraft:variant"].value=4;assert.ok(owners().includes("lower_3"));assert.ok(!owners().includes("lower_1"));
 e.components["minecraft:variant"].value=5;assert.ok(!owners().includes("destroyer_a5"));
 e.components["minecraft:variant"].value=6;assert.ok(!owners().includes("destroyer_a3"));assert.ok(owners().includes("lower_1"));
 e.components["minecraft:variant"].value=7;assert.deepEqual(owners(),["large_right","large_left","lower_1","lower_2","lower_3","lower_4","lower_5","lower_6"]);
 e.components["minecraft:health"].currentValue=299;assert.ok(!owners().includes("lower_6"));e.components["minecraft:health"].currentValue=1000;
 e.components["minecraft:variant"].value=12;e.properties["decayed:proc_active"]=true;assert.equal(owners().length,23);
 e.components["minecraft:skin_id"].value=3;e.components["minecraft:variant"].value=16;assert.equal(owners().length,8);e.components["minecraft:variant"].value=22;assert.equal(owners().length,23);
 e.components["minecraft:skin_id"].value=2;assert.equal(api.contactForm(e),undefined);e.components["minecraft:skin_id"].value=3;e.components["minecraft:is_chested"]={};assert.equal(api.contactForm(e),undefined);
});

await test("idle and independent attacks remove blocks locally, then return to idle priority",async()=>{
 const x=await host(),e=x.entity("independent");x.h.cache.dragons=[e];
 const idle=x.tick(100);assert.ok(idle.removed>0);assert.equal(idle.attackOwners,0);assert.ok(idle.idleOwners<=2);
 x.api.setTentacleActions(e,{large_right:"attack"},80);const attack=x.tick(102);assert.equal(attack.attackOwners,1);assert.ok(attack.removed>0);
 assert.equal(x.api.getTentacleActionValues(e)[6],0);assert.ok(x.rays.slice(-3).every((r:any)=>r.p.x<0&&r.p.z>0),"Right arm must stay in its own sector");
 x.api.setTentacleActions(e,{large_right:"auto"});assert.equal(x.tick(104).attackOwners,0);
 assert.ok(x.spawns.length>0);assert.ok(x.spawns.every((s:any)=>s.id==="decayed:storm_explosion"&&s.options===undefined&&s.blockAtSpawn==="minecraft:stone"));assert.equal(x.explosions.length,0);assert.deepEqual(x.h.errors,[]);
});

await test("native contact explosions start in solid terrain and retain asymmetric attack carving",async()=>{
 const definition=read("Decayed_Reality_BP/entities/bombs/explosion.json")["minecraft:entity"];
 assert.equal(definition.events["minecraft:entity_spawned"].sequence[0].trigger.event,"minecraft:explode");
 assert.ok(definition.events["minecraft:explode"].add.component_groups.includes("minecraft:exploding"));
 assert.equal(definition.component_groups["minecraft:exploding"]["minecraft:explode"].power,6);
 for(const obstruction of [false,true]){
  const spans:number[]=[];
  for(const scale of [1,undefined]){
   const config:any={"tentacles.contact.idle_probes_per_tick":0};if(scale)config["tentacles.contact.attack_radius_scale"]=scale;if(obstruction)config["tentacles.contact.attack_probes_per_tick"]=0;
   const x=await host(config),e=x.entity("width");x.h.cache.dragons=[e];x.api.setTentacleActions(e,{large_right:"attack"});
   if(obstruction)x.api.queueTentacleObstruction(e,{x:-18,y:90,z:18},{x:-25,y:86,z:25},"large_right");
   assert.ok(x.tick(100).removed>0);assert.equal(x.spawns.length,1);
   const effect=x.spawns[0];assert.equal(effect.id,"decayed:storm_explosion");assert.equal(effect.options,undefined);assert.equal(effect.blockAtSpawn,"minecraft:stone");
   assert.ok(x.removed.some((p:any)=>effect.p.x===p.x+0.5&&effect.p.y===p.y+0.5&&effect.p.z===p.z+0.5));
   const points=x.removed.slice(0,7);spans.push(Math.max(...points.map((p:any)=>p.x))-Math.min(...points.map((p:any)=>p.x)));
   x.tick(102);assert.equal(x.spawns.length,1,"Effect cooldown must span multiple contacts");
  }
  assert.ok(spans[1]>spans[0],"Default attack footprint must expand for contact and obstruction");
  assert.ok(Math.abs(spans[1]-2*spans[0])<=2,"Doubled asymmetric footprint stays within block rounding tolerance");
 }
 const x=await host(),e=x.entity("failed-effect");x.h.cache.dragons=[e];x.dimension.spawnEntity=()=>{throw new Error("spawn unavailable");};
 assert.ok(x.tick(100).removed>0);assert.equal(x.h.errors.length,1);assert.equal(x.h.errors[0][1],"spawn contact explosion");
});

await test("shared Storm protection filters govern both contact and ordinary destruction",async()=>{
 const x=await host(),e=x.entity("protected");x.h.cache.dragons=[e];
 const protectedIds=["water","flowing_water","lava","flowing_lava","bedrock","command_block","chain_command_block","repeating_command_block","barrier","structure_block","structure_void","obsidian"].map(id=>"minecraft:"+id).concat("decayed:command_block");
 for(const typeId of protectedIds)assert.equal(x.api.canStormDestroy({typeId}),false,typeId);
 for(const typeId of ["minecraft:stone","minecraft:oak_log","minecraft:oak_planks"])assert.equal(x.api.canStormDestroy({typeId}),true);
 const get=x.dimension.getBlock;x.dimension.getBlock=(p:any)=>({...get(p),typeId:"minecraft:bedrock"});assert.equal(x.tick(100).removed,0);assert.equal(x.spawns.length,0);
 x.h.config["stormBehavior.destruction.filters.eat_bedrock"]=true;assert.ok(x.tick(160).removed>0);
 const destruction=readFileSync("src/systems/destruction.ts","utf8");assert.ok(destruction.includes("canStormDestroy as canEat"));assert.ok(destruction.includes("filters:getStormBlockFilters()"));
});

await test("budgets, same-tick guard, staggering and pressure hold with multiple Storms",async()=>{
 const x=await host(),storms=Array.from({length:12},(_,i)=>{const e=x.entity("budget"+i,12);e.location.x=i*160;e.properties["decayed:proc_active"]=true;return e;});x.h.cache.dragons=storms;
 for(const e of storms)x.api.setTentacleActions(e,{large_right:"attack",large_left:"attack"},80);
 for(let tick=100;tick<120;tick++){
  const s=x.tick(tick);assert.ok(s.owners<=6);assert.ok(s.probes<=12);assert.ok(s.reads<=96);assert.ok(s.removed<=24);assert.ok(Object.values(s.perStorm).every(n=>Number(n)<=8));assert.equal(x.tick(tick).probes,0);
 }
 assert.ok(x.removed.some((p:any)=>p.x>1500),"Later Storms must receive work");
 for(let tick=100;tick<120;tick++)assert.ok(x.spawns.filter((s:any)=>s.tick===tick).length<=4,"Global effect cap");
 for(const e of storms){const effects=x.spawns.filter((s:any)=>Math.abs(s.p.x-e.location.x)<80);for(let i=1;i<effects.length;i++)assert.ok(effects[i].tick-effects[i-1].tick>=10,"Per-Storm effect cooldown");}
 const high=x.tick(140,3);assert.equal(high.idleOwners,0);assert.ok(high.attackOwners>0);assert.ok(high.removed<=3);
 const task=x.h.tasks.find((t:any)=>t.id==="tentacle-contact");assert.equal(task.lane,"gameplay");assert.equal(task.interval,1);assert.ok(!task.budgetExempt);
});

await test("unloaded, distant, disabled and Play Dead contact does no block work",async()=>{
 const x=await host(),e=x.entity("skip");x.h.cache.dragons=[e];x.setLoaded(false);assert.equal(x.tick(100).removed,0);assert.equal(x.rays.length,0);assert.equal(x.reads.length,0);
 x.setLoaded(true);e.components["minecraft:skin_id"].value=2;assert.equal(x.tick(130).probes,0);
 e.components["minecraft:skin_id"].value=1;x.h.config["tentacles.contact.player_distance"]=100;assert.equal(x.tick(180).probes,0);
 x.h.config["tentacles.contact.player_distance"]=0;x.h.config["tentacles.contact.enabled"]=false;assert.equal(x.tick(240).probes,0);
 assert.equal(x.spawns.length,0);
});

await test("underbody, Commanded point and close strikes keep explosions and delayed shockwaves",async()=>{
 for(const kind of ["under","commanded","close"]){
  const x=await host({"tentacles.big_phase_enabled":kind==="close"}),e=x.entity(kind,7,1,kind==="commanded"?"decayed:commanded_wither":"minecraft:ender_dragon"),player=x.entity("player");
  player.location=kind==="under"?{x:0,y:80,z:0}:kind==="commanded"?{x:5,y:100,z:0}:{x:1,y:100,z:0};x.h.cache.players=[player];
  x.h.cache[kind==="commanded"?"commandedWithers":"dragons"]=[e];x.setSolid(false);x.dispatch();
  assert.ok(x.explosions.length>0,kind);assert.equal(x.spawns.length,0,kind+" shockwave should be delayed");x.timersAt(109);assert.equal(x.spawns.length,0);x.timersAt(110);assert.ok(x.spawns.some((s:any)=>s.id==="decayed:shockwave"),kind);
  assert.ok(!x.spawns.some((s:any)=>s.id==="decayed:attack_tentacle"));if(kind!=="commanded")assert.ok(x.api.getTentacleActionValues(e).includes(1));assert.deepEqual(x.h.errors,[]);
 }
});

await test("A and B area events retain immediate impacts and packed ownership",async()=>{
 for(const variant of [1,7]){
  const x=await host({"tentacles.big_phase_enabled":false}),e=x.entity("area"+variant,variant),player=x.entity("target");player.location={x:-20,y:variant===1?95:100,z:20};x.h.cache.dragons=[e];x.h.cache.players=[player];x.setSolid(false);x.dispatch();
  assert.ok(e.events.some((name:string)=>name.startsWith(variant===1?"decayed:tentacle_attack_a":"decayed:tentacle_attack_b")));assert.ok(x.spawns.some((s:any)=>s.id==="decayed:shockwave"&&s.tick===102));assert.ok(x.explosions.length);assert.ok(x.api.getTentacleActionValues(e).some((v:number)=>v===1||v===3||v===4));
 }
});

await test("obstructions use the bounded task, deduplicate and stop with owner reset",async()=>{
 const x=await host({"tentacles.contact.attack_probes_per_tick":0,"tentacles.contact.idle_probes_per_tick":0}),e=x.entity("obstruction");x.h.cache.dragons=[e];x.api.setTentacleActions(e,{large_right:"attack"},80);
 const start={x:-18,y:90,z:18},target={x:-25,y:86,z:25};x.api.queueTentacleObstruction(e,start,target,"large_right");x.api.queueTentacleObstruction(e,start,target,"large_right");const stats=x.tick(100);assert.ok(stats.removed>0);assert.equal(stats.probes,1);assert.equal(x.explosions.length,0);
 x.api.setTentacleActions(e,{large_right:"auto"});assert.equal(x.tick(101).probes,0);
 const commanded=x.entity("cmd-obstruction",0,0,"decayed:commanded_wither");x.api.queueTentacleObstruction(commanded,{x:40,y:90,z:0},{x:44,y:90,z:0});assert.ok(x.tick(102).removed>0);assert.equal(x.explosions.length,0);
 x.api.setTentacleActions(e,{large_right:"attack"});x.api.queueTentacleObstruction(e,{x:0,y:90,z:0},{x:0,y:80,z:0},"large_right");assert.ok(x.tick(104).removed>0,"Underbody obstructions within physical reach remain clearable");
});

await test("blocked combat retains one damage blast without a terrain explosion chain",async()=>{
 const x=await host({"tentacles.big_phase_enabled":false}),e=x.entity("blocked-commanded",0,0,"decayed:commanded_wither"),player=x.entity("target");player.location={x:8,y:100,z:0};x.h.cache.commandedWithers=[e];x.h.cache.players=[player];x.dispatch();
 assert.equal(x.explosions.length,0);x.timersAt(104);assert.equal(x.explosions.length,1);assert.equal(x.explosions[0].power,3);assert.equal(x.explosions[0].options.breaksBlocks,false);
 assert.equal(x.intervals.filter((i:any)=>i.interval===2).length,1,"No per-strike drilling interval");x.dispatch(108);x.timersAt(110);assert.equal(x.explosions.length,1);
});

await test("physical scale and local offsets rotate with yaw and stay owner/Storm specific",async()=>{
 const x=await host(),e=x.entity("tuned"),other=x.entity("other");
 assert.equal(Object.keys(x.api.CONTACT_DEFAULTS).length,28);
 const profile=()=>x.api.contactProfiles(x.api.contactForm(e),e.id).find((p:any)=>p.owner==="large_right");
 const position={x:0,y:0,z:0},base=x.api.contactPoint(position,0,profile(),100,0,0.65);
 assert.ok(x.api.setContactTuning(e.id,"large_right","scale",{x:1,y:1,z:1}));
 const unit=x.api.contactPoint(position,0,profile(),100,0,0.65);
 for(const axis of ["x","y","z"])assert.ok(Math.abs(base[axis]-2*unit[axis])<1e-9);
 assert.ok(x.api.setContactTuning(e.id,"large_right","offset",{x:3,y:5,z:7}));
 const point=x.api.contactPoint(position,90,profile(),100,0,0.65);
 assert.ok(Math.abs(point.x+unit.z+7)<1e-9);assert.ok(Math.abs(point.z-unit.x-3)<1e-9);assert.equal(point.y,unit.y+5);
 const outline=x.api.contactVolume(profile(),90,2);assert.ok(Math.abs(outline[1].z-3)<1e-9);assert.ok(Math.abs(outline[1].x)<1e-9);
 assert.deepEqual(x.api.getContactTuning(e.id,"large_left"),{scale:{x:2,y:2,z:2},offset:{x:0,y:0,z:0}});
 assert.deepEqual(x.api.getContactTuning(other.id,"large_right"),x.api.CONTACT_DEFAULTS.large_right);
 for(const value of [{x:0,y:1,z:1},{x:NaN,y:1,z:1},{x:5,y:1,z:1}])assert.equal(x.api.setContactTuning(e.id,"large_right","scale",value),false);
 assert.equal(x.api.setContactTuning(e.id,"wrong","offset",position),false);
 assert.equal(x.api.setContactTuning(e.id,"large_right","offset",{x:257,y:0,z:0}),false);
 const form={variant:22,devour:true,procedural:true,health:1000,growth:1},profiles=x.api.contactProfiles(form);
 assert.ok(profiles.find((p:any)=>p.large).radius>profiles.find((p:any)=>p.slot===7).radius);
 assert.ok(profiles.find((p:any)=>p.slot===7).radius>profiles.find((p:any)=>p.slot===13).radius);
});

await test("surface dedup spans Storms, cooldown expires, and cleared terrain never respawns",async()=>{
 const x=await host(),a=x.entity("surface-a"),b=x.entity("surface-b"),block={location:{x:8,y:90,z:8},typeId:"minecraft:stone",isLiquid:false};
 x.h.cache.dragons=[a,b];x.dimension.getBlockFromRay=()=>({block});
 x.tick(100);assert.equal(x.spawns.length,1);
 x.tick(110);assert.equal(x.spawns.length,1);
 x.tick(140);assert.equal(x.spawns.length,2,"Persistent solid contact can explode after cell cooldown");
 block.typeId="minecraft:air";x.tick(180);assert.equal(x.spawns.length,2);
 block.typeId="minecraft:bedrock";x.tick(220);assert.equal(x.spawns.length,2);
 block.typeId="minecraft:stone";block.isLiquid=true;x.tick(260);assert.equal(x.spawns.length,2);
});

await test("contact native blast filters protected blocks, bounds affected blocks, and fails closed",async()=>{
 const x=await host(),e=x.entity("blast");x.h.cache.dragons=[e];x.tick(100);
 const stones=Array.from({length:400},()=>({typeId:"minecraft:stone"})),protectedBlocks=["bedrock","barrier","command_block","structure_block","structure_void","obsidian"].map(id=>({typeId:`minecraft:${id}`}));
 let impacted:any[]=[];
 const event={source:x.spawns[0].entity,cancel:false,getImpactedBlocks:()=>[...protectedBlocks,...stones],setImpactedBlocks:(blocks:any[])=>impacted=blocks};
 x.beforeExplosions[0](event);assert.ok(impacted.length<=256);assert.ok(impacted.length>0);assert.ok(impacted.every(b=>b.typeId==="minecraft:stone"));assert.equal(event.cancel,false);
 const untouched={source:{id:"other-explosion"},getImpactedBlocks:()=>{throw new Error("must not inspect unrelated explosions");}};x.beforeExplosions[0](untouched);
 x.tick(140);const failed={...event,source:x.spawns.at(-1).entity,getImpactedBlocks:()=>{throw new Error("unavailable blocks");}};x.beforeExplosions[0](failed);assert.equal(failed.cancel,true);
});

await test("debug is opt-in, bounded, owner filtered, expires and reports independent sampling",async()=>{
 const x=await host(),e=x.entity("debug");x.h.cache.dragons=[e];x.tick(100);assert.equal(x.particles.length,0);
 x.setSolid(false);x.api.setTentacleActions(e,{large_right:"attack"});assert.equal(x.api.toggleContactDebug(e,"large_right"),true);
 x.tick(103);assert.ok(x.particles.some((p:any)=>p.id==="decayed_debug:node"));assert.ok(x.particles.some((p:any)=>p.id==="decayed_debug:path"));assert.ok(x.particles.length<=64);
 assert.match(x.api.contactDebugReport(e),/large_right: mode=attack .*samples=3/);assert.ok(!x.api.contactDebugReport(e).includes("large_left"));
 const count=x.particles.length;x.tick(1301);assert.equal(x.particles.length,count);assert.equal(x.api.contactDebugReport(e),"Contact debug is OFF.");
 assert.equal(x.api.getTentacleActionValues(e)[6],0);
});

await test("Storm debug commands validate input, select active nearest Storm and expose tuning",async()=>{
 const x=await host(),e=x.entity("command"),playDead=x.entity("play-dead",7,2),player=x.entity("player");e.location.x=10;x.h.cache.dragons=[playDead,e];
 const command=(name:string,args:any={})=>x.api.debugCommand.commands[name].run({origin:{sourceEntity:player},args});
 assert.deepEqual(x.api.debugCommand.parameters.map((p:any)=>[p.name,p.optional]),[["owner",true],["x",true],["y",true],["z",true]]);
 assert.equal(command("tentacle_scale",{owner:"large_right",x:3,y:2,z:1}).status,"ok");
 assert.deepEqual(x.api.getContactTuning(e.id,"large_right").scale,{x:3,y:2,z:1});assert.deepEqual(x.api.getContactTuning(playDead.id,"large_right").scale,{x:2,y:2,z:2});
 assert.equal(command("tentacle_offset",{owner:"large_left",x:3,y:-5,z:2}).status,"ok");
 for(const args of [{owner:"wrong"},{owner:"large_right",x:0,y:1,z:1},{owner:"large_right",x:1,y:1}])assert.equal(command("tentacle_scale",args).status,"fail");
 assert.match(command("tentacle_contact",{owner:"large_right"}).message,/ON/);assert.match(command("tentacle_contact",{owner:"large_right"}).message,/OFF/);
 command("clear");assert.deepEqual(x.api.getContactTuning(e.id,"large_right").scale,{x:2,y:2,z:2});
});

await test("attack rays are denser than idle rays and pressure removes idle work first",async()=>{
 const x=await host({"tentacles.contact.idle_probes_per_tick":1,"tentacles.contact.attack_probes_per_tick":1}),e=x.entity("density");x.h.cache.dragons=[e];x.setSolid(false);
 const idle=x.tick(100);assert.equal(idle.idleOwners,1);assert.equal(idle.probes,2);
 x.api.setTentacleActions(e,{large_right:"attack"});const attack=x.tick(102);assert.equal(attack.attackOwners,1);assert.equal(attack.idleOwners,1);assert.equal(attack.probes,5,"Three attack rays plus two independent large idle rays");assert.equal(x.api.getTentacleActionValues(e)[6],0);
 const pressure=x.tick(104,3);assert.equal(pressure.attackOwners,1);assert.equal(pressure.probes,3);assert.equal(pressure.idleOwners,0);
 const p=await host(),storm=p.entity("pressure-spawns");p.h.cache.dragons=[storm];p.api.setTentacleActions(storm,{large_right:"attack",large_left:"attack"});p.tick(100,3);assert.ok(p.spawns.length<=1);assert.ok(p.spawns.length>0);
});
