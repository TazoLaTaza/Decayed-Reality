import assert from "node:assert/strict";
import { readFileSync,readdirSync,existsSync } from "node:fs";
import { resolve,join } from "node:path";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { test } from "node:test";
import ts from "typescript";

const read=(path:string)=>ts.parseConfigFileTextToJson(path,readFileSync(path,"utf8")).config;
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const mocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
const stabilization=readFileSync("scripts/storm-stabilization-tests.ts","utf8");
runInNewContext(stabilization.slice(stabilization.indexOf('mocks["@minecraft/server"]+='),stabilization.indexOf("\nconst modules=")),{mocks});
mocks["core/Scheduler.js"]+="\nexport const CLUSTER_WATCHDOG_LIMITS_ENABLED=true;";
mocks["@minecraft/server"]+=`
export const worldProperties=new Map();world.getDynamicProperty=k=>worldProperties.get(k);world.setDynamicProperty=(k,v)=>worldProperties.set(k,v);
world.scoreboard.getObjectives=()=>[...objectives.values()];
Entity.prototype.getDynamicPropertyIds=function(){return [...this.dynamic.keys()]};Entity.prototype.getTags=function(){return [...this.tags]};
let eventHandler;export const bindEventHandler=fn=>eventHandler=fn;
Entity.prototype.triggerEvent=function(id){eventHandler(this,id)};
`;
const modules=["storm_head/state","core/stormIdentity","storm_head/commandedHeads","storm_head/source","storm_head/headController","storm_head/beamController","storm_head/absorption","ticking/CommandedWitherTick","ticking/WitherStormTick_evolution","ticking/legacyCatalyst","systems/reviveLayout","content/stormState","clusters/clusterUtils","clusters/phaseProgress","clusters/clusterPull","clusters/clusterConfig","core/world"];
const bundled=await build({stdin:{contents:modules.map(p=>"export * from './src/"+p+".ts';").join("\n")+"\nexport * from '@minecraft/server';export * from './src/ticking/TickBus.js';export * from './src/core/Scheduler.js';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
  b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(mocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
}}]});
let api=await import("data:text/javascript;base64,"+Buffer.from(bundled.outputFiles[0].text+"\n//# sourceURL=catalyst-migration-bundle.js").toString("base64"));
const dragon=read("Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json")["minecraft:entity"];
const shim=read("Decayed_Reality_BP/entities/wither_storm/wither_admin.json")["minecraft:entity"];
const definitions:Record<string,any>={"minecraft:ender_dragon":dragon,"decayed:commanded_wither":shim};
const commands:{entity:any;command:string}[]=[];
const matches=(e:any,f:any):boolean=>{
  if(!f)return true;if(f.all_of)return f.all_of.every((x:any)=>matches(e,x));if(f.any_of)return f.any_of.some((x:any)=>matches(e,x));
  const value=f.test==="bool_property"||f.test==="enum_property"?e.getProperty(f.domain):f.test==="is_family"?e.families.has(f.value):f.test==="is_skin_id"?(e.getComponent("minecraft:skin_id")?.value??0):f.test==="is_variant"?(e.getComponent("minecraft:variant")?.value??0):f.test==="has_component"?e.hasComponent(f.value):f.test==="actor_health"?e.getComponent("minecraft:health")?.currentValue:undefined;
  assert.notEqual(value,undefined,"unsupported event filter "+JSON.stringify(f));
  const expected=f.test==="is_family"||f.test==="has_component"?true:f.value;
  return f.operator==="!="?value!==expected:f.operator==="<="?value<=expected:value===expected;
};
const rebuild=(e:any):void=>{
  const d=definitions[e.typeId];e.components={...d.components};for(const group of e.groups)e.components={...e.components,...d.component_groups[group]};
  e.families=new Set(e.components["minecraft:type_family"]?.family??[]);
  const health=e.components["minecraft:health"];if(health)e.components["minecraft:health"]={...health,currentValue:health.value,effectiveMax:health.max??health.value,setCurrentValue(v:number){this.currentValue=Math.min(this.effectiveMax,Math.max(health.min??0,v))}};
};
const execute=(e:any,event:any):void=>{
  if(!matches(e,event.filters))return;
  for(const group of event.remove?.component_groups??[])e.groups.delete(group);
  for(const group of event.add?.component_groups??[]){assert.ok(definitions[e.typeId].component_groups[group],"unknown group "+group);e.groups.delete(group);e.groups.add(group)}
  if(event.remove||event.add)rebuild(e);
  for(const [key,value] of Object.entries(event.set_property??{})){
    assert.notEqual(value,"query.life_time","Entity event properties cannot query life_time");
    e.setProperty(key,value==="variable.storm_birth_time"?e.molang.storm_birth_time:value);
  }
  if(event.trigger){assert.ok(event.trigger.target==="self"||!event.trigger.target);e.triggerEvent(event.trigger.event)}
  for(const child of event.sequence??[])execute(e,child);
  const list=event.queue_command?.command;if(list)for(const command of Array.isArray(list)?list:[list])commands.push({entity:e,command});
};
api.bindEventHandler((e:any,id:string)=>{const event=definitions[e.typeId]?.events[id];assert.ok(event,"unknown event "+e.typeId+" "+id);execute(e,event)});
const flush=()=>{let count=0;while(commands.length){assert.ok(count++<200,"recursive command loop");const {entity,command}=commands.shift()!;const match=/^scriptevent (\S+)/.exec(command);if(match)for(const callback of api.listeners.script)callback({id:match[1],sourceEntity:entity});}};
let serial=0;
const dimension:any={id:"overworld",heightRange:{min:-64,max:320},queries:0,unloaded:false,getEntities(){this.queries++;return [...api.entities.values()].filter((e:any)=>e.isValid&&e.dimension===this)},getBlock(){},isChunkLoaded(){return !this.unloaded},spawnParticle(){},spawnEntity(type:string,location:any,options?:any){
  const e=new api.Entity("migration-"+(++serial),type,location);e.dimension=this;api.entities.set(e.id,e);
  const d=definitions[type];if(d){e.groups=new Set();e.props=new Map(Object.entries(d.description.properties??{}).map(([key,p]:any)=>[key,p.type==="float"||p.type==="int"?Number(p.default):p.default]));
    e.setProperty=(key:string,value:any)=>{assert.ok(key in d.description.properties,"undeclared property "+key);e.props.set(key,value)};rebuild(e);
    const event=options?.spawnEvent??"minecraft:entity_spawned";if(d.events[event])e.triggerEvent(event);
  }
  for(const callback of api.listeners.spawn)callback({entity:e});return e;
}};
api.startCommandedHeadSystem();api.startCommandedWitherTick();
const reset=()=>{for(const e of api.entities.values())e.isValid=false;api.entities.clear();for(const key of ["dragons","commandedWithers","mainStormDragons","stormHeadDragons","stormHeads","shakingClusters","primedFormidibombs","players"])api.cache[key]=[];commands.length=0;api.system.currentTick+=100;dimension.queries=0;dimension.unloaded=false;api.tickCommandedHeads()};
const catalyst=(stage="0.0")=>{const e=dimension.spawnEntity("minecraft:ender_dragon",{x:30,y:70,z:-20},{spawnEvent:"decayed:catalyst_spawn"});api.cache.commandedWithers.push(e);api.cache.dragons.push(e);api.setCommandedStage(e,stage);return e};
const heads=(e:any)=>api.managedCommandedHeads().filter((h:any)=>h.getDynamicProperty(api.COMMANDED_HEAD_OWNER)===e.id);
const bodyHeads=(e:any)=>api.ownedStormHeads().filter((h:any)=>h.getDynamicProperty(api.STORM_HEAD_OWNER)===e.id);

await test("actual BP events isolate vanilla, Catalyst, main body and both head roles",()=>{
  reset();const vanilla=dimension.spawnEntity("minecraft:ender_dragon",{x:0,y:100,z:0}),e=catalyst("3.0");
  assert.equal(api.isStormHostDragon(vanilla),false);assert.equal(vanilla.getComponent("minecraft:health").currentValue,200);
  vanilla.triggerEvent("decayed:stage3.9");vanilla.triggerEvent("decayed:phase5");vanilla.triggerEvent("decayed:devour_phase1");vanilla.triggerEvent("decayed:play_dead");assert.equal(vanilla.getComponent("minecraft:skin_id").value,0);
  assert.equal(api.isCatalystState(e),true);assert.equal(e.getProperty("decayed:storm_cycles"),"catalyst");assert.equal(e.getComponent("minecraft:health").currentValue,115);
  assert.equal(heads(e).length,3);for(const head of heads(e)){assert.equal(api.isStormHostDragon(head),false);assert.equal(api.commandedHeadOwner(head).id,e.id);assert.equal(head.getProperty("decayed:head_scale"),.4);assert.ok(api.makeBeamSource(head))}
  assert.equal(api.makeBeamSource(e),undefined);assert.ok(e.getComponent("minecraft:behavior.nearest_attackable_target"));assert.equal(e.hasComponent("minecraft:behavior.dragonlanding"),false);
  e.triggerEvent("decayed:play_dead");e.triggerEvent("decayed:phase5");e.triggerEvent("decayed:devour_phase1");assert.equal(api.isCatalystState(e),true);
});
await test("Catalyst startup, aggressive shooting, growth and slot restoration remain functional",()=>{
  reset();const e=catalyst();e.triggerEvent("decayed:the_start_of_the_storm");e.triggerEvent("decayed:agressive_wither_mode");
  assert.equal(e.getComponent("minecraft:shooter").def,"decayed:flaming_wither_skull_small");assert.equal(api.isPassiveCommandedStorm(e),true);
  for(const [stage,count] of [["1.6",1],["2.8",2],["3.0",3],["1.6",1]] as const){api.setCommandedStage(e,stage);assert.equal(heads(e).length,count);const ids=heads(e).map((h:any)=>h.id);api.reconcileCommandedHeads(e);assert.deepEqual(heads(e).map((h:any)=>h.id),ids)}
  const points=api.sbGet(e,"ws_pts");api.feedAbsorbedEntity(e);assert.equal(api.sbGet(e,"ws_pts"),points+1);
  const id=heads(e)[0].id;e.isValid=false;api.tickCommandedHeads();assert.ok(api.entities.get(id).isValid,"unloaded owner deleted its head");e.isValid=true;for(const callback of api.listeners.load)callback({entity:e});api.tickCommandedHeads();assert.equal(heads(e)[0].id,id);
});
await test("early Catalyst stages generate radial clusters before aggressive mode",()=>{
  reset();
  for(const stage of ["0.1","0.2","0.3"] as const){const e=catalyst(stage),mark=e.getComponent("minecraft:mark_variant")?.value??-1;assert.equal(e.getComponent("minecraft:variant")?.value??0,0,stage);assert.equal(api.isPassiveCommandedStorm(e),true,stage);assert.equal(api.commandedClusterRadius(mark),18,stage)}
  const zero=catalyst("0.0");assert.equal(api.isPassiveCommandedStorm(zero),false);zero.triggerEvent("decayed:agressive_wither_mode");assert.equal(api.isPassiveCommandedStorm(zero),true);assert.equal(api.commandedClusterRadius(0),18);
});
await test("headless Catalyst still pulls radial clusters into its original absorption core",()=>{
  reset();const e=catalyst("0.1");e.triggerEvent("decayed:the_start_of_the_storm");e.triggerEvent("decayed:agressive_wither_mode");
  const near=(type:string,x:number)=>dimension.spawnEntity(type,{x:e.location.x+x,y:e.location.y,z:e.location.z}),cluster=near("decayed:cluster",12),outer=near("minecraft:slime",3),inner=near("minecraft:slime",1.2);
  let pulls=0;cluster.applyImpulse=()=>pulls++;api.cache.vortexSources=[e];api.cache.clusterEntities=[cluster];api.cache.clusterLikeEntities=[cluster,outer,inner];api.startClusterPullSystem();
  const task=api.scheduled.find((x:any)=>x.scope==="clusters/clusterPull");for(let tick=0;tick<4;tick++){api.system.currentTick++;task.run()}
  assert.ok(pulls>0);assert.equal(outer.isValid,true);assert.equal(inner.isValid,false);assert.equal(heads(e).length,0);assert.equal(api.commandedClusterRadius(1),18);assert.equal(api.commandedClusterRadius(15),36);
});
await test("Phase 4 retains the main ID, position, rotation, scores and saved data without duplicate heads",()=>{
  reset();const e=catalyst("3.9"),other=catalyst("3.0"),old=heads(e);e.setRotation({x:5,y:83});e.setDynamicProperty("custom:persistent",42);api.sbSet(e,"ws_pts",912);
  e.lifeTime=437;const before={id:e.id,location:{...e.location},rotation:e.getRotation()},body=api.transformCommandedWither(e);flush();
  const start=read("Decayed_Reality_BP/animations/witherstorm_basic.json").animations[dragon.description.animations.storm_birth].timeline["0.0"];
  assert.deepEqual(start,["variable.storm_birth_time = query.life_time;","/event entity @s decayed:record_storm_birth_time"]);
  e.molang={storm_birth_time:e.lifeTime};e.triggerEvent("decayed:record_storm_birth_time");
  assert.equal(e.getProperty("decayed:storm_birth_time"),437);assert.equal(body,e);assert.equal(e.isValid,true);assert.equal(e.id,before.id);assert.deepEqual(e.location,before.location);assert.deepEqual(e.getRotation(),before.rotation);assert.equal(api.sbGet(e,"ws_pts"),912);assert.equal(e.getDynamicProperty("custom:persistent"),42);
  assert.equal(e.getProperty("decayed:storm_cycles"),"destroyer");assert.equal(e.getProperty("decayed:storm_phases"),"phase4");assert.ok(old.every((h:any)=>!h.isValid));assert.equal(bodyHeads(e).length,3);assert.equal(heads(other).length,3);
  for(const component of ["minecraft:shooter","minecraft:behavior.nearest_attackable_target","minecraft:heartbeat","minecraft:environment_sensor"])assert.equal(e.hasComponent(component),false,component);
  assert.equal([...e.groups].some((g:any)=>g.startsWith("decayed:catalyst_")),false);
  api.reconcileCommandedHeads(e);api.ensureStormBodyHeads(e);api.tasks.get("commanded-wither").run();assert.equal(bodyHeads(e).length,3);assert.equal(heads(e).length,0);
  assert.equal(api.isStormHostDragon(bodyHeads(e)[0]),false);
});
await test("Formidibomb eligibility, Play Dead segments and revival preserve the main ID and saved layout",()=>{
  reset();const e=catalyst("3.9");api.transformCommandedWither(e);flush();e.triggerEvent("decayed:phase5");assert.ok(e.families.has("formidable"));
  const bomb=read("Decayed_Reality_BP/animations/bomb_craters.json");assert.ok(JSON.stringify(bomb).includes("family=formidable,family=!devour"));
  e.triggerEvent("decayed:play_dead");flush();assert.equal(e.getProperty("decayed:storm_cycles"),"play_dead");assert.equal(bodyHeads(e).length,0);
  for(const callback of api.listeners.script)callback({id:"decayed:play_dead_segments",sourceEntity:e});flush();
  const layout=JSON.parse(e.getDynamicProperty(api.REVIVE_LAYOUT)),id=e.id;assert.ok(layout.left&&layout.right);const left=api.entities.get(layout.left.id),right=api.entities.get(layout.right.id);
  for(const callback of api.listeners.script)callback({id:"decayed:play_dead_segments",sourceEntity:e});flush();assert.equal([...api.entities.values()].filter((v:any)=>v.isValid&&api.isStormSegment(v)).length,2);
  left.location.x+=7;right.location.z-=9;api.beginReviveLayout(e);const positions=[{...left.location},{...right.location}];
  assert.equal(api.completeReviveLayout(e),true);flush();assert.equal(e.id,id);assert.equal(e.getProperty("decayed:storm_cycles"),"devour");assert.deepEqual([left.location,right.location],positions);assert.equal(bodyHeads(e).length,3,"main Devour heads");assert.equal(bodyHeads(left).length,3,"left Devour heads");assert.equal(bodyHeads(right).length,3,"right Devour heads");
  assert.equal(api.completeReviveLayout(e),true);assert.equal(bodyHeads(e).length,3);
});
await test("revival waits for unloaded segment chunks and resumes from its persisted request",()=>{
  reset();const e=catalyst("3.9");api.transformCommandedWither(e);e.triggerEvent("decayed:play_dead");flush();for(const callback of api.listeners.script)callback({id:"decayed:play_dead_segments",sourceEntity:e});flush();
  const layout=JSON.parse(e.getDynamicProperty(api.REVIVE_LAYOUT)),left=api.entities.get(layout.left.id);left.isValid=false;dimension.unloaded=true;
  assert.equal(api.completeReviveLayout(e),false);assert.equal(e.getDynamicProperty("decayed:revive_pending"),true);
  for(const callback of api.listeners.load)callback({entity:e});left.isValid=true;dimension.unloaded=false;api.scheduled.find((t:any)=>t.scope==="systems/reviveLayout/retry").run();
  const restored=JSON.parse(e.getDynamicProperty(api.REVIVE_LAYOUT));assert.equal(restored.left.id,left.id);assert.equal(restored.complete,true);assert.equal(e.getDynamicProperty("decayed:revive_pending"),false);
});
await test("legacy save upgrade preserves data and loaded head IDs; its shell contains no competing AI",()=>{
  reset();const e=dimension.spawnEntity("decayed:commanded_wither",{x:3,y:77,z:4});e.components["minecraft:mark_variant"]={value:16};e.setDynamicProperty("custom:data","saved");api.sbSet(e,"ws_pts",173);
  const head=dimension.spawnEntity("minecraft:ender_dragon",e.location,{spawnEvent:"decayed:storm_head_entity_commanded"});head.setDynamicProperty(api.COMMANDED_HEAD_OWNER,e.id);head.setDynamicProperty(api.COMMANDED_HEAD_SLOT,"center");e.setDynamicProperty("decayed:commanded_head_center",head.id);
  api.migrateLegacyCatalyst(e);assert.equal(e.isValid,false);const body=api.entities.get(api.worldProperties.get("decayed:legacy_catalyst_"+e.id));assert.ok(api.isCatalystState(body));assert.equal(body.getDynamicProperty("custom:data"),"saved");assert.equal(api.sbGet(body,"ws_pts"),173);assert.equal(body.getDynamicProperty("decayed:commanded_head_center"),head.id);assert.equal(api.commandedHeadOwner(head).id,body.id);
  assert.equal(shim.description.is_summonable,false);assert.equal(shim.description.scripts,undefined);assert.ok(!JSON.stringify(shim).includes("minecraft:behavior."));
});
await test("migrated normal heads attract a Formidibomb through the existing controller",()=>{
  reset();const e=catalyst("3.9");api.transformCommandedWither(e);flush();api.cache.commandedWithers=[];api.cache.stormHeadDragons=bodyHeads(e);
  api.system.currentTick+=100;api.tickHeadController();const head=bodyHeads(e)[0],bomb=dimension.spawnEntity("decayed:primed_formidibomb",{x:head.location.x+15,y:head.location.y,z:head.location.z});
  let pulled=0;bomb.applyImpulse=()=>pulled++;api.cache.primedFormidibombs=[bomb];api.system.currentTick+=100;api.tickHeadController();assert.ok(pulled>0,"migrated heads never pulled the bomb");
});
await test("legacy conversion rolls back before removal and also imports stage zero",()=>{
  reset();const e=dimension.spawnEntity("decayed:commanded_wither",{x:0,y:80,z:0});
  const original=dimension.spawnEntity;dimension.spawnEntity=function(...args:any[]){const body=original.apply(this,args);const set=body.setDynamicProperty.bind(body);body.setDynamicProperty=(id:string,v:any)=>{if(id==="custom:fail")throw new Error("injected transfer failure");set(id,v)};return body};
  e.setDynamicProperty("custom:fail",true);api.migrateLegacyCatalyst(e);dimension.spawnEntity=original;
  assert.equal(e.isValid,true);assert.equal(api.worldProperties.get("decayed:legacy_catalyst_"+e.id),undefined);assert.equal([...api.entities.values()].filter((x:any)=>x.isValid&&api.isStormBodyDragon(x)).length,0);
  e.setDynamicProperty("custom:fail",undefined);api.migrateLegacyCatalyst(e);assert.equal(e.isValid,false);assert.ok(api.isCatalystState(api.entities.get(api.worldProperties.get("decayed:legacy_catalyst_"+e.id))));
});
await test("explicit removal retires an unloaded owned head without touching another storm",()=>{
  reset();const e=catalyst("3.0"),other=catalyst("3.0"),head=heads(e)[0];head.isValid=false;api.tickCommandedHeads();api.removeStormOwner(e);
  assert.equal(api.worldProperties.get("decayed:removed_storm_"+e.id),true);head.isValid=true;for(const fn of api.listeners.load)fn({entity:head});api.tickCommandedHeads();
  assert.equal(head.isValid,false);assert.equal(heads(other).length,3);
});
await test("fresh script modules restore Catalyst, Destroyer, Play Dead and Devour ownership",async()=>{
  for(const state of ["catalyst","destroyer","play_dead","devour"]){
    reset();const e=catalyst("3.0");if(state!=="catalyst")api.transformCommandedWither(e);flush();
    if(state==="play_dead"||state==="devour"){e.triggerEvent("decayed:play_dead");flush();for(const fn of api.listeners.script)fn({id:"decayed:play_dead_segments",sourceEntity:e});flush();if(state==="devour"){api.completeReviveLayout(e);flush()}}
    const before=[...api.entities.values()].filter((x:any)=>x.isValid),headIds=before.filter((x:any)=>x.getComponent("minecraft:skin_id")?.value===10).map((x:any)=>x.id).sort(),layout=e.getDynamicProperty(api.REVIVE_LAYOUT);
    const first=before.find((x:any)=>x.getComponent("minecraft:skin_id")?.value===10);if(first)first.setProperty("decayed:has_beam",false);
    api=await import("data:text/javascript;base64,"+Buffer.from(bundled.outputFiles[0].text+"\n//# sourceURL=catalyst-reload-"+state+".js").toString("base64"));
    api.bindEventHandler((entity:any,id:string)=>execute(entity,definitions[entity.typeId].events[id]));api.startCommandedHeadSystem();api.startCommandedWitherTick();
    for(const entity of before)api.entities.set(entity.id,entity);
    api.cache.dragons=before.filter((x:any)=>x.typeId==="minecraft:ender_dragon");api.cache.commandedWithers=before.filter(api.isCatalystState);api.cache.stormHeadDragons=before.filter((x:any)=>x.getComponent("minecraft:skin_id")?.value===10);
    for(const entity of before.toReversed())for(const fn of api.listeners.load)fn({entity});
    for(let tick=0;tick<4;tick++){api.system.currentTick+=4;api.tickCommandedHeads()}
    assert.equal(e.isValid,true);assert.equal(e.getProperty("decayed:storm_cycles"),state);assert.match(api.stormState(e),state==="catalyst"?/Stage 3.0/:state==="play_dead"?/Play Dead/:new RegExp(state,"i"));assert.equal(e.getDynamicProperty(api.REVIVE_LAYOUT),layout);
    assert.deepEqual([...api.entities.values()].filter((x:any)=>x.isValid&&x.getComponent("minecraft:skin_id")?.value===10).map((x:any)=>x.id).sort(),headIds);
    if(first)assert.equal(first.getProperty("decayed:has_beam"),false,"reconciliation reset a disabled beam");
  }
});
const walk=(path:string):string[]=>readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(path,e.name)):e.name.endsWith(".json")?[join(path,e.name)]:[]);
await test("Catalyst BP group/event references and RP aliases resolve; unsupported family queries cannot return",()=>{
  const events=new Set(Object.keys(dragon.events)),groups=new Set(Object.keys(dragon.component_groups));
  const inspect=(value:any):void=>{if(!value||typeof value!=="object")return;for(const [key,v] of Object.entries(value)){if(key==="component_groups")for(const name of v as string[])assert.ok(groups.has(name),name);if(key==="event"&&typeof v==="string")assert.ok(events.has(v),"unknown Catalyst event "+v);inspect(v)}};
  for(const [name,group] of Object.entries(dragon.component_groups))if(name.startsWith("decayed:catalyst_"))inspect(group);
  const client=read("Decayed_Reality_RP/entity/wither_storm/wither_storm.json")["minecraft:client_entity"].description;
  const index=new Map<string,any>();for(const dir of ["animations","animation_controllers","render_controllers"])for(const file of walk("Decayed_Reality_RP/"+dir)){const j=read(file);for(const [id,v] of Object.entries(j[dir]??{}))index.set(id,v)}
  for(const [alias,id] of Object.entries(client.animations))if(alias.startsWith("catalyst_")){const animation=index.get(id as string);assert.ok(animation,"missing animation "+id);if((id as string).startsWith("controller."))for(const state of Object.values(animation.states) as any[])for(const entry of state.animations??[])for(const key of typeof entry==="string"?[entry]:Object.keys(entry))assert.ok(client.animations[key],"missing controller alias "+key)}
  for(const file of ["Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json","Decayed_Reality_RP/entity/wither_storm/wither_storm.json","Decayed_Reality_RP/animations/catalyst_host.json","Decayed_Reality_RP/animation_controllers/catalyst_host.json","Decayed_Reality_RP/render_controllers/catalyst_host.json"])assert.doesNotMatch(readFileSync(file,"utf8"),/\b(?:q|query)\.is_family\s*\(/);
  for(const [alias,id] of Object.entries(client.animations))if(alias.startsWith("catalyst_")){
    const animation=index.get(id as string);for(const kind of ["sound_effects","particle_effects"]){const check=(v:any):void=>{if(!v||typeof v!=="object")return;for(const [key,value] of Object.entries(v)){if(key===kind){const entries=Array.isArray(value)?value:Object.values(value as object).flat();for(const entry of entries as any[])assert.ok(client[kind][entry.effect],"missing "+kind+" alias "+entry.effect)}else check(value)}};check(animation)}
    for(const match of JSON.stringify(animation).matchAll(/(?:q|query)\\.property\\('([^']+)'\\)/g))assert.ok(dragon.description.properties[match[1]],"undeclared client property "+match[1]);
  }
  for(const [alias,path] of Object.entries(client.textures))if(alias.startsWith("catalyst_"))assert.ok([".png",".tga"].some(ext=>existsSync("Decayed_Reality_RP/"+path+ext)),"missing texture "+path);
  for(const [id,renderer] of index)if(id.startsWith("controller.render.catalyst."))for(const match of JSON.stringify(renderer).matchAll(/(?:geometry|texture|material)\\.([a-z0-9_.]+)/gi)){const kind=match[0].split(".")[0].toLowerCase(),map=kind==="geometry"?"geometry":kind==="texture"?"textures":"materials";assert.ok(client[map][match[1]],"missing render alias "+match[0])}
  assert.ok(dragon.description.scripts.animate.some((v:any)=>JSON.stringify(v).includes("query.has_any_family('main_wither_storm')")));
});

await test("confirmed head death immediately removes the entity and saved binding, then reconciles its slot",()=>{
  reset();const owner=catalyst("3.0"),dead=heads(owner)[0],slot=api.commandedHeadSlot(dead);
  api.cleanupDeadHead(dead);
  assert.equal(dead.isValid,false);assert.equal(owner.getDynamicProperty("decayed:commanded_head_"+slot),undefined);
  assert.equal(api.headBindings.has(dead.id),false);api.reconcileCommandedHeads(owner);
  assert.equal(heads(owner).length,3);assert.ok(heads(owner).every((head:any)=>head.id!==dead.id));
  const body=api.transformCommandedWither(owner),head=bodyHeads(body)[0],bodySlot=head.getDynamicProperty(api.STORM_HEAD_SLOT);
  api.cleanupDeadHead(head);assert.equal(head.isValid,false);assert.equal(body.getDynamicProperty("decayed:storm_head_"+bodySlot),undefined);
  api.ensureStormBodyHeads(body);assert.equal(bodyHeads(body).length,3);
});
await test("birth completion runs at 16.3 seconds and creates heads without scheduler work",()=>{
  reset();const birth=read("Decayed_Reality_BP/animations/witherstorm_basic.json").animations[dragon.description.animations.storm_birth];
  assert.equal(birth.animation_length,16.3);
  assert.deepEqual(birth.timeline["16.3"],["/scriptevent decayed:storm_birth_complete"]);
  assert.equal(birth.timeline["30.0"],undefined);
  const body=dimension.spawnEntity("minecraft:ender_dragon",{x:0,y:70,z:0},{spawnEvent:"decayed:owned_storm_birth"});
  assert.equal(body.getProperty("decayed:storm_birth_complete"),false);api.ensureStormBodyHeads(body);assert.equal(bodyHeads(body).length,0);
  for(const callback of api.listeners.script)callback({id:"decayed:storm_birth_complete",sourceEntity:body});
  assert.equal(body.getProperty("decayed:storm_birth_complete"),true);assert.equal(body.hasComponent("minecraft:is_chested"),false);assert.equal(bodyHeads(body).length,3);
  const onDeath=dragon.component_groups.storm_head_entity["minecraft:on_death"];
  assert.equal(onDeath.event,"decayed:vanish");assert.equal(onDeath.target,"self");
  const groups=dragon.events[onDeath.event].add.component_groups;assert.ok(groups.some((group:string)=>"minecraft:instant_despawn" in dragon.component_groups[group]));
  const head=bodyHeads(body)[0],slot=head.getDynamicProperty(api.STORM_HEAD_SLOT);api.cleanupDeadHead(head);
  assert.ok(head.groups.has("decayed:vanish"),"Cleanup activates instant despawn before fallback removal");assert.equal(head.isValid,false);
  assert.equal(body.getDynamicProperty("decayed:storm_head_"+slot),undefined);assert.equal(api.headBindings.has(head.id),false);
});
await test("vortex completion awards Catalyst growth immediately and repeated ticks award nothing",()=>{
  reset();const owner=catalyst("0.1"),before=api.sbGet(owner,"ws_pts"),cluster=dimension.spawnEntity("decayed:cluster",api.clusterAbsorptionTarget(owner));
  owner.triggerEvent("decayed:agressive_wither_mode");
  api.cache.vortexSources=[owner];api.cache.clusterEntities=[cluster];api.cache.clusterLikeEntities=[];
  api.startClusterPullSystem();const task=api.scheduled.find((x:any)=>x.scope==="clusters/clusterPull");
  api.system.currentTick=Math.ceil((api.system.currentTick+1)/2)*2;task.run();assert.equal(cluster.isValid,false);assert.equal(api.sbGet(owner,"ws_pts"),before+1);
  api.system.currentTick+=4;task.run();assert.equal(api.sbGet(owner,"ws_pts"),before+1);
});
const preciseMocks={...mocks};
delete preciseMocks["clusters/clusterData.js"];delete preciseMocks["clusters/floatingChunks.js"];
preciseMocks["storm_head/commandedHeads.js"]="export const removeCommandedHeads=e=>e.headCleanup=(e.headCleanup??0)+1;export const ownedStormHeads=()=>[];export const ownedStormBodies=()=>[];export const commandedHeadOwners=()=>[];export const commandedHeadOwner=()=>undefined;export const isCommandedHead=()=>false;export const managedCommandedHeads=()=>[];";
preciseMocks["core/Scheduler.js"]+="\nexport const getSchedulerHealth=()=>({pressure:0});";
preciseMocks["@minecraft/server"]+="\nexport const EquipmentSlot={Mainhand:'Mainhand'};export class ItemStack{constructor(typeId,amount=1){this.typeId=typeId;this.amount=amount}}";
preciseMocks["biology/crumbling.js"]="export const isCrumblingBlock=()=>false;export const landCrumblingBlock=()=>{};";
const focused=await build({stdin:{contents:["clusters/clusterData","clusters/clusterConfig","clusters/floatingChunks","clusters/stormDeathScatter","storm_head/config","storm_head/beamShape"].map(p=>"export * from './src/"+p+".ts';").join("\n")+"\nexport * from '@minecraft/server';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"focused-host",setup(b){
  b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(preciseMocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:preciseMocks[a.path],loader:"js"}));
}}]});
const actual=await import("data:text/javascript;base64,"+Buffer.from(focused.outputFiles[0].text).toString("base64"));
await test("real glued-group consumption counts members once even when a fallback removal leaves them valid",()=>{
  reset();const leader=dimension.spawnEntity("decayed:cluster",{x:0,y:0,z:0}),child=dimension.spawnEntity("decayed:cluster",{x:1,y:0,z:0});
  actual.entities.set(leader.id,leader);actual.entities.set(child.id,child);actual.registerGluedChild(leader,child,{x:1,y:0,z:0});
  leader.remove=child.remove=()=>{throw new Error("native remove unavailable")};leader.triggerEvent=child.triggerEvent=()=>{};
  assert.equal(actual.consumeClusterGroup(leader),2);assert.equal(actual.consumeClusterGroup(child),0);assert.equal(actual.consumeClusterGroup(leader),0);
});
await test("absorption offsets rotate with body yaw and stay independent across forms",()=>{
  reset();const owner=catalyst("2.0"),cfg=actual.CATALYST_CLUSTER_CONFIG.absorption,old={...cfg.offset};
  try{Object.assign(cfg.offset,{x:2,y:-3,z:4});owner.setRotation({x:0,y:90});const p=actual.clusterAbsorptionTarget(owner);
    assert.ok(Math.abs(p.x-(owner.location.x-4))<1e-8);assert.equal(p.y,owner.location.y-3);assert.ok(Math.abs(p.z-(owner.location.z+2))<1e-8);
    api.transformCommandedWither(owner);assert.equal(actual.clusterAbsorptionTarget(owner).y,owner.location.y+actual.STORM_CLUSTER_ABSORPTION.offset.y);
  }finally{Object.assign(cfg.offset,old)}
});
await test("ride checkpoints select individual slots and look limits retain vertical tracking inside the forward arc",()=>{
  assert.deepEqual(actual.COMMANDED_HEAD_RIDES.map((r:any)=>r.stage),[16,19,22,25,28,31,34,37,39]);
  const checkpoint=actual.COMMANDED_HEAD_RIDES[1],old=checkpoint.left;
  try{checkpoint.left=[-8,6,2];assert.deepEqual(actual.commandedHeadSeats(19)[1],[-8,6,2]);assert.deepEqual(actual.commandedHeadSeats(21)[1],[-8,6,2]);assert.notDeepEqual(actual.commandedHeadSeats(18)[1],[-8,6,2])}finally{checkpoint.left=old}
  for(const body of [-179,-90,0,90,179])for(const yaw of [-180,-120,0,120,180]){
    const aim=actual.clampCommandedLook(90,yaw,body),delta=((aim.y-body+540)%360)-180;
    assert.ok(Math.abs(delta)<=80.000001);assert.equal(aim.x,78);assert.equal(actual.clampCommandedLook(-90,yaw,body).x,-45);
  }
  assert.equal(actual.clampCommandedLook(25,0,0).x,25);
});
await test("larger visual beam radii and gameplay retain the same near/far ratio",()=>{
  const beam=actual.dragonBeamProfile(1),small=actual.dragonBeamProfile(.4),scale=actual.BEAM_VISUAL_CFG.radiusScale;
  assert.ok(scale>1);assert.equal(beam.endRadius,5.159375*scale);assert.equal(small.endRadius,5.159375*(.4*scale));
  assert.ok(Math.abs(beam.endRadius/beam.radius-5.159375/.080614625)<1e-8);
  const animation=read("Decayed_Reality_RP/animations/wither_storm_head/wither_storm_head.animation.json").animations["animation.wither_storm.beam_length"].bones.big_beam;
  assert.ok(animation.scale[0].includes("decayed:beam_radius_scale"));assert.ok(animation.scale[1].includes("decayed:beam_radius_scale"));
  assert.equal(dragon.description.properties["decayed:beam_radius_scale"].default,scale);
  assert.equal(dragon.events["decayed:catalyst_to_destroyer"],undefined);
});
await test("Catalyst death drops one Catalyst star at the body, disables dash, and bounds scatter by phase",()=>{
  reset();const owner=catalyst("2.9"),drops:any[]=[];dimension.spawnItem=(item:any,p:any)=>{drops.push({item,p:{...p}})};
  actual.handleCatalystDeath(owner);actual.handleCatalystDeath(owner);
  assert.equal(drops.length,1);assert.equal(drops[0].item.typeId,"decayed:command_star");assert.deepEqual(drops[0].p,owner.location);
  assert.equal(owner.getProperty("decayed:dash"),"none");assert.equal(owner.headCleanup,1);
  assert.equal(actual.catalystDeathScatterCount(29),0);assert.equal(actual.catalystDeathScatterCount(30),2);assert.equal(actual.catalystDeathScatterCount(39),5);assert.equal(actual.catalystDeathScatterCount(40),0);
  assert.equal(dragon.component_groups["decayed:catalyst_base"]["minecraft:loot"],undefined);
  assert.ok(!dragon.description.scripts.animate.some((a:any)=>a.catalyst_star_drop));
});
await test("Catalyst output attempts obey the shared interval and phase multiplier",()=>{
  reset();const owner=catalyst("1.6"),cfg=actual.CATALYST_CLUSTER_CONFIG;
  for(let i=0;i<cfg.attemptsPerInterval;i++)assert.equal(actual.claimCatalystAttempt(owner),true);
  assert.equal(actual.claimCatalystAttempt(owner),false);actual.system.currentTick+=cfg.interval;
  assert.equal(actual.claimCatalystAttempt(owner),true);
});
await test("Catalyst live and generation caps include individual extracted members",()=>{
  reset();const owner=catalyst("1.6"),cfg=actual.CATALYST_CLUSTER_CONFIG,old=cfg.maxLiveClusters;
  const block=(x:number)=>({x,y:60,z:0,location:{x,y:60,z:0},dimension,typeId:"minecraft:stone",isAir:false});
  try{
    cfg.maxLiveClusters=2;const a=actual.createForSource(owner,block(1)),b=actual.createForSource(owner,block(2));
    assert.ok(a&&b);assert.equal(actual.createForSource(owner,block(3)),undefined);a.remove();assert.ok(actual.createForSource(owner,block(4)));
    cfg.maxLiveClusters=100;for(let n=3;n<cfg.maxGeneratedPerInterval;n++)assert.ok(actual.createForSource(owner,block(n+10)));
    assert.equal(actual.createForSource(owner,block(100)),undefined);
    actual.system.currentTick+=cfg.interval;assert.ok(actual.createForSource(owner,block(101)));
  }finally{cfg.maxLiveClusters=old}
});
await test("Catalyst pull admission counts beam and vortex work against one cap",()=>{
  reset();const owner=catalyst("1.6"),cfg=api.CATALYST_CLUSTER_CONFIG,old=cfg.maxActivePulls,head=heads(owner)[0],one=dimension.spawnEntity("decayed:cluster",{x:0,y:0,z:0}),two=dimension.spawnEntity("decayed:cluster",{x:1,y:0,z:0});
  try{
    cfg.maxActivePulls=1;api.beamLocks.set(one.id,{entity:one,source:head,ownerId:owner.id});
    assert.equal(api.canPullCatalystCluster(two,owner),false);assert.equal(api.canPullCatalystCluster(one,owner),true);
    api.beamLocks.delete(one.id);assert.equal(api.canPullCatalystCluster(two,owner),true);
  }finally{cfg.maxActivePulls=old;api.beamLocks.delete(one.id)}
});
await test("completed absorption crosses a Catalyst stage threshold through ws_pts and the existing progression task",()=>{
  reset();const owner=catalyst("1.5"),points=api.sbGet(owner,"ws_pts");
  const members=Array.from({length:51},(_,n)=>dimension.spawnEntity("decayed:cluster",api.clusterAbsorptionTarget(owner)));
  api.children.set(members[0].id,members.slice(1).map(entity=>({entity,offset:{x:0,y:0,z:0}})));
  api.cache.vortexSources=[owner];api.cache.clusterEntities=[members[0]];api.cache.clusterLikeEntities=[];
  api.startClusterPullSystem();api.system.currentTick=Math.ceil((api.system.currentTick+1)/2)*2;
  api.scheduled.find((task:any)=>task.scope==="clusters/clusterPull").run();
  assert.ok(members.every(member=>!member.isValid));assert.equal(api.sbGet(owner,"ws_pts"),points+51);
  api.startCommandedWitherTick();api.tasks.get("commanded-wither").run();
  assert.equal(api.commandedStage(owner),16);assert.equal(heads(owner).length,1);
});
