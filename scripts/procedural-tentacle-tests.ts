import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import type { Entity } from "@minecraft/server";
import { TENTACLE_CHAIN, TENTACLE_REST, TENTACLE_LOCATOR, TENTACLE_MODEL_SCALE, TENTACLE_LENGTH, TENTACLE_SCALES, TENTACLE_COLLISION, TENTACLE_IDLE, CURL_DEGREES, tentacleTip, tentacleBoneRotation, punchTentaclePose, reachTentaclePose, tentacleDistance, smoothTentaclePose, tentacleLocalToWorld, tentacleWorldToLocal } from "../src/systems/proceduralTentacleMath.ts";
import type { TentaclePose } from "../src/systems/proceduralTentacleMath.ts";

const read=<T>(path:string)=>JSON.parse(readFileSync(path,"utf8")) as T;
type BP={"minecraft:entity":{description:{properties:Record<string,{type:string;range:number[];default:number;client_sync:boolean}>};components:Record<string,unknown>;component_groups:Record<string,Record<string,unknown>>;events:Record<string,unknown>}};
type Client={"minecraft:client_entity":{description:{scripts:{scale:string;animate:string[];initialize:string[];pre_animation:string[]};animations:Record<string,string>;particle_effects:Record<string,string>}}};
type Animation={animations:Record<string,{bones:Record<string,{rotation:(string|number)[]}>;particle_effects:Record<string,{effect:string;locator:string;bind_to_actor?:boolean}[]>}>};
const bp=read<BP>("Decayed_Reality_BP/entities/decayed_bio/tentacle.json")["minecraft:entity"],client=read<Client>("Decayed_Reality_RP/entity/wither_storm/tentacle.json")["minecraft:client_entity"].description,animation=read<Animation>("Decayed_Reality_RP/animations/decayed_bio/tentacle_procedural.animation.json").animations[client.animations.procedural];
const molang=(expression:string,variables:Record<string,number>,dt:number,pose:TentaclePose,ticks=0,idle=0)=>new Function("v","dt","ticks","property","math",expression.replaceAll("q.delta_time","dt").replaceAll("q.time_stamp","ticks").replaceAll("q.property","property"))(variables,dt,ticks,(name:string)=>name==="decayed:tentacle_idle"?idle:pose[name.replace("decayed:tentacle_","") as keyof TentaclePose],{...Object.fromEntries(Object.getOwnPropertyNames(Math).map(key=>[key,Reflect.get(Math,key)])),sin:(degrees:number)=>Math.sin(degrees*Math.PI/180),mod:(a:number,b:number)=>(a%b+b)%b,clamp:(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))});

type Geometry={"minecraft:geometry":{description:{visible_bounds_width:number;visible_bounds_height:number};bones:{name:string;parent?:string;pivot:number[];rotation?:number[];locators?:Record<string,number[]>}[]}[]};
const geometry=read<Geometry>("Decayed_Reality_RP/models/entity/decayed_bio/geometry_tentacle.json")["minecraft:geometry"][0];
const visualTip=(pose:TentaclePose,scale=1,ticks=0,idle=0)=>{
 let point=[-TENTACLE_LOCATOR.x,TENTACLE_LOCATOR.y,TENTACLE_LOCATOR.z];
 for(const bone of [...geometry.bones].reverse()){
  const pivot=[-bone.pivot[0],bone.pivot[1],bone.pivot[2]],variables={...Object.fromEntries(Object.entries(pose).map(([key,value])=>[`tentacle_${key}`,value])),tentacle_idle_time:(ticks%TENTACLE_IDLE.PERIOD_TICKS)/20,tentacle_idle:idle};
  const delta=animation.bones[bone.name]?.rotation.map(value=>typeof value==="number"?value:molang(`return ${value};`,variables,0,pose))??[0,0,0];
  const angles=delta.map((value,axis)=>(value+(bone.rotation?.[axis]??0))*(axis===2?1:-1)*Math.PI/180);
  const[x,y,z]=angles,cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
  const matrix=[[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]];
  const offset=point.map((value,axis)=>value-pivot[axis]);point=matrix.map((row,axis)=>pivot[axis]+row.reduce((sum,value,column)=>sum+value*offset[column],0));
 }
 return{x:-point[0]*TENTACLE_MODEL_SCALE*scale/16,y:point[1]*TENTACLE_MODEL_SCALE*scale/16,z:-point[2]*TENTACLE_MODEL_SCALE*scale/16};
};
let serial=0;
const host=async()=>{
 const listeners=new Map<string,((event:Record<string,unknown>)=>void)[]>(),tasks:(()=>void)[]=[],lanes:string[]=[],particles:{id:string;position:{x:number;y:number;z:number}}[]=[],errors:unknown[]=[],players:TestPlayer[]=[],allEntities:TestEntity[]=[],queries:{location:{x:number;y:number;z:number};maxDistance:number}[]=[];
 const signal=(name:string)=>({subscribe:(fn:(event:Record<string,unknown>)=>void)=>listeners.set(name,[...(listeners.get(name)??[]),fn])});
 const dimension={id:"overworld",heightRange:{min:-64,max:320},loaded:true,isChunkLoaded:()=>dimension.loaded,spawnParticle:(id:string,position:{x:number;y:number;z:number})=>particles.push({id,position}),getEntities:(options:{location:{x:number;y:number;z:number};maxDistance:number;excludeFamilies:string[]})=>{queries.push(options);assert.deepEqual(options.excludeFamilies,["wither_storm"]);return allEntities.filter(entity=>entity.isValid&&entity.dimension.id===dimension.id&&!options.excludeFamilies.some(family=>entity.families.includes(family))&&tentacleDistance(entity.location,options.location)<=options.maxDistance);}};
 class TestEntity{
  id=`tentacle-${serial++}`;typeId="decayed:tentacle";isValid=true;dimension=dimension;location={x:0,y:70,z:0};rotation={x:0,y:0};scale=1;
  properties=new Map<string,number>([...Object.entries(TENTACLE_REST).map(([key,value])=>[`decayed:tentacle_${key}`,value] as [string,number]),["decayed:tentacle_idle",1]]);writes=0;
  pending=new Map<string,number>();families=["wither_storm"];headHeight=1.8;hasHealth=true;
  constructor(){allEntities.push(this);}
  health={currentValue:999,effectiveMax:1000,setCurrentValue:(value:number)=>this.health.currentValue=value};
  getProperty=(key:string)=>this.properties.get(key);
  setProperty=(key:string,value:number)=>{this.pending.set(key,value);this.writes++;};
  getRotation=()=>this.rotation;
  setRotation=(rotation:{x:number;y:number})=>this.rotation={...rotation};
  getHeadLocation=()=>({...this.location,y:this.location.y+this.headHeight});
  getComponent=(key:string)=>key==="minecraft:health"?(this.hasHealth?this.health:undefined):key==="minecraft:scale"?{value:this.scale}:key==="minecraft:type_family"?{hasTypeFamily:(family:string)=>this.families.includes(family)}:undefined;
 }
 class TestMob extends TestEntity{
  typeId="minecraft:zombie";families=["mob"];blocked=false;floor=-Infinity;teleports:{tick:number;position:{x:number;y:number;z:number}}[]=[];damage:{tick:number;amount:number}[]=[];clears=0;
  constructor(){super();this.health.currentValue=20;this.health.effectiveMax=20;}
  clearVelocity=()=>this.clears++;
  tryTeleport=(position:{x:number;y:number;z:number},options:{checkForBlocks:boolean;keepVelocity:boolean})=>{assert.equal(options.checkForBlocks,true);assert.equal(options.keepVelocity,false);if(this.blocked||position.y<this.floor)return false;this.location={...position};this.teleports.push({tick:system.currentTick,position});return true;};
  applyDamage=(amount:number)=>{this.damage.push({tick:system.currentTick,amount});this.health.currentValue-=amount;return true;};
 }
 class TestPlayer extends TestEntity{
  typeId="minecraft:player";families=["player"];isOnGround=true;isSneaking=false;isSprinting=false;viewY=0;messages:string[]=[];
  commands:string[]=[];shakeFails=false;runCommand=(command:string)=>{this.commands.push(command);if(this.shakeFails)throw new Error("Camera shake unavailable");return{successCount:1};};
  mode="Survival";blocked=false;floor=-Infinity;teleports:{tick:number;position:{x:number;y:number;z:number}}[]=[];damage:{tick:number;amount:number}[]=[];clears=0;
  constructor(){super();this.health.currentValue=20;this.health.effectiveMax=20;}
  getGameMode=()=>this.mode;
  clearVelocity=()=>this.clears++;
  tryTeleport=(position:{x:number;y:number;z:number},options:{checkForBlocks:boolean;keepVelocity:boolean})=>{assert.equal(options.checkForBlocks,true);assert.equal(options.keepVelocity,false);if(this.blocked||position.y<this.floor)return false;this.location={...position};this.teleports.push({tick:system.currentTick,position});return true;};
  applyDamage=(amount:number)=>{this.damage.push({tick:system.currentTick,amount});if(this.mode!=="Creative")this.health.currentValue-=amount;return this.mode!=="Creative";};
  sendMessage=(value:string)=>this.messages.push(value);
  getViewDirection=()=>({x:0,y:this.viewY,z:1});
 }
 const system={currentTick:100,afterEvents:{scriptEventReceive:signal("script")}};
 const advance=(tick:number)=>{for(const entity of allEntities){for(const[key,value]of entity.pending)entity.properties.set(key,value);entity.pending.clear();}system.currentTick=tick;};
 Object.assign(globalThis,{proceduralHost:{Player:TestPlayer,system,world:{afterEvents:{entitySpawn:signal("spawn"),entityLoad:signal("load"),entityRemove:signal("remove"),entityDie:signal("die"),entityHurt:signal("hurt")},getAbsoluteTime:()=>system.currentTick,getAllPlayers:()=>players,getEntity:(id:string)=>allEntities.find(entity=>entity.id===id&&entity.isValid)},tasks,lanes,errors}});
 const bundled=await build({entryPoints:["src/systems/proceduralTentacle.ts"],bundle:true,write:false,platform:"node",format:"esm",plugins:[{name:"host",setup(b){
  b.onResolve({filter:/^@minecraft\/server$|(?:core\/Scheduler|core\/diagnostics)\.js$/},a=>({path:a.path,namespace:"mock"}));
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:a.path==="@minecraft/server"?"const h=globalThis.proceduralHost;export const Player=h.Player,system=h.system,world=h.world,EntityDamageCause={entityAttack:'entityAttack'},GameMode={Survival:'Survival',Creative:'Creative',Spectator:'Spectator'};":a.path.endsWith("Scheduler.js")?"export const scheduleInterval=(_scope,lane,fn)=>{globalThis.proceduralHost.tasks.push(fn);globalThis.proceduralHost.lanes.push(lane);};":"export const reportCaughtError=(...args)=>globalThis.proceduralHost.errors.push(args);"}));
 }}]});
 const api=await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text+`\n// host ${serial++}`).toString("base64")}`) as typeof import("../src/systems/proceduralTentacle.js");
 const emit=(name:string,event:Record<string,unknown>)=>listeners.get(name)?.forEach(fn=>fn(event));
 const tentacle=(scale=1)=>{const e=new TestEntity();e.scale=scale;emit("spawn",{entity:e});return e;};
 const player=new TestPlayer();players.push(player);
 const hurt=(entity:TestEntity,cause="entityAttack",attacker:TestEntity=player,projectile?:TestEntity)=>emit("hurt",{hurtEntity:entity,damageSource:{cause,damagingEntity:attacker,damagingProjectile:projectile}});
 const cast=(entity:TestEntity)=>entity as unknown as Entity;
 const gameplay=()=>tasks[lanes.indexOf("gameplay")](),visual=()=>tasks[lanes.indexOf("visual")]();
 const tick=(count=1)=>{for(let i=0;i<count;i++){advance(system.currentTick+2);gameplay();}};
 const addMob=()=>new TestMob();
 const addPlayer=()=>{const p=new TestPlayer();players.push(p);return p;};
 return{api,tentacle,player,addPlayer,addMob,hurt,emit,system,advance,tick,gameplay,visual,tasks,particles,errors,queries,dimension,cast,TestEntity};
};

await test("four bounded synchronized controls replace default combat without deleting authored assets",()=>{
 assert.equal(Object.keys(bp.description.properties).length,5);
 for(const[key,value]of Object.entries(TENTACLE_REST))assert.deepEqual(bp.description.properties[`decayed:tentacle_${key}`],{type:"float",range:key==="yaw"||key==="pitch"?[-90,90]:[0,1],default:value,client_sync:true});
 for(const key of ["minecraft:timer","minecraft:target_nearby_sensor","minecraft:behavior.nearest_attackable_target"])assert.ok(!(key in bp.components));
 assert.equal((bp.component_groups.authored_test["minecraft:timer"] as {time:number}).time,45);
 assert.deepEqual(client.scripts.animate,["procedural"]);
 for(const name of ["asleep","attack","grab"])assert.equal(client.animations[name],`animation.decayed_bio.tentacle.${name}`);
 assert.equal(Number(client.scripts.scale),1.7);
 assert.deepEqual(bp.description.properties["decayed:tentacle_idle"],{type:"float",range:[0,1],default:1,client_sync:true});
});

await test("Molang smoothing is frame-rate independent, bounded and avoids the 180-degree tie trap",()=>{
 const target:TentaclePose={yaw:90,pitch:-30,curl:1,extension:0},results:Record<string,number>[]=[];
 for(const fps of [30,60,144]){
  const variables:Record<string,number>={};client.scripts.initialize.forEach(s=>molang(s,variables,0,TENTACLE_REST));
  for(let frame=0;frame<fps;frame++)client.scripts.pre_animation.forEach(s=>molang(s,variables,1/fps,target));
  results.push(variables);
 }
 for(const key of Object.keys(TENTACLE_REST))for(const result of results)assert.ok(Math.abs(result[`tentacle_${key}`]-results[0][`tentacle_${key}`])<1e-9);
 const variables={tentacle_yaw:-90,tentacle_pitch:0,tentacle_curl:0,tentacle_extension:0.8,tentacle_smoothing:12};
 client.scripts.pre_animation.forEach(s=>molang(s,variables,1/60,target));assert.ok(variables.tentacle_yaw> -90&&variables.tentacle_yaw<90);
});

await test("RP expressions match the geometry chain and server bone weighting",()=>{

 for(const[ index,segment]of TENTACLE_CHAIN.entries()){
  const bone=geometry.bones.find(b=>b.name===segment.bone)!;assert.deepEqual(bone.pivot,Object.values(segment.pivot));assert.equal(bone.parent,index?TENTACLE_CHAIN[index-1].bone:"root");assert.deepEqual(bone.rotation??[0,0,0],index?[0,0,0]:[0,0,90]);
  for(const pose of [TENTACLE_REST,{yaw:67,pitch:-42,curl:0.9,extension:0.2}]){
   const variables={...Object.fromEntries(Object.entries(pose).map(([key,value])=>[`tentacle_${key}`,value])),tentacle_idle:0,tentacle_idle_time:0};
   const rp=animation.bones[segment.bone].rotation.map(s=>typeof s==="number"?s:molang(`return ${s};`,variables,0,pose));const expected=tentacleBoneRotation(pose,index);assert.deepEqual(rp,[expected.x,expected.y,expected.z]);
  }
 }
 assert.ok(Math.abs(TENTACLE_CHAIN.reduce((sum,b)=>sum+b.bend,0)-1)<1e-9);assert.ok(Math.abs(TENTACLE_CHAIN.reduce((sum,b)=>sum+b.curl,0)-1)<1e-9);
 assert.equal(TENTACLE_CHAIN.length,58);assert.ok(geometry.description.visible_bounds_width>=TENTACLE_LENGTH*TENTACLE_MODEL_SCALE/8);assert.ok(geometry.description.visible_bounds_height>=TENTACLE_LENGTH*TENTACLE_MODEL_SCALE/8);assert.deepEqual(Object.keys(animation.bones),TENTACLE_CHAIN.map(b=>b.bone));assert.deepEqual(geometry.bones.at(-1)!.locators?.procedural_tip,Object.values(TENTACLE_LOCATOR));assert.equal(client.particle_effects.procedural_tip,"decayed:tentacle_visual_tip");assert.equal(animation.particle_effects["0.0"][0].locator,"procedural_tip");
 assert.ok(!("bind_to_actor" in animation.particle_effects["0.0"][0]),"Animation particle timelines reject bind_to_actor");
});

await test("FK matches independent rendered geometry, bind rotations, scale and entity rotation",()=>{
 const straight:TentaclePose={yaw:0,pitch:0,curl:0,extension:1},origin={x:0,y:0,z:0},zero={x:0,y:0},rest=visualTip(straight);
 assert.ok(rest.y>22&&rest.y<23);assert.ok(Math.abs(rest.x-0.78459*1.7/16)<1e-9);
 for(const pose of [{yaw:60,pitch:20,curl:0.8,extension:0.1},{yaw:-90,pitch:90,curl:1,extension:1},straight]){
  const expected=visualTip(pose),tip=tentacleTip(origin,zero,pose);assert.ok(tentacleDistance(tip,expected)<1e-9);
  assert.ok(tentacleDistance(tentacleTip(origin,zero,pose,2),{x:expected.x*2,y:expected.y*2,z:expected.z*2})<1e-9);
 }
 assert.ok(tentacleTip(origin,zero,{...straight,extension:0}).y<rest.y);assert.ok(tentacleDistance(tentacleTip(origin,zero,{...straight,curl:1}),rest)>1);
 const local=visualTip({...straight,yaw:45}),rotated=tentacleTip({x:10,y:20,z:30},{x:0,y:90},{...straight,yaw:45});assert.ok(Math.abs(rotated.x-10+local.z)<1e-9);assert.ok(Math.abs(rotated.z-30-local.x)<1e-9);
 assert.ok(visualTip({...straight,yaw:45}).x>0);assert.ok(visualTip({...straight,yaw:-45}).x<0);
 assert.ok(visualTip({...straight,pitch:45}).z>0);assert.ok(visualTip({...straight,pitch:-45}).z<0);
 assert.equal(CURL_DEGREES,300);assert.equal(TENTACLE_CHAIN.slice(0,32).reduce((sum,b)=>sum+b.curl,0),0);
 assert.ok(Math.abs(TENTACLE_CHAIN.slice(32).reduce((sum,b)=>sum+b.curl*CURL_DEGREES,0)-300)<1e-9);
});

await test("cardinal punches accumulate away from the attacker and clamp independently",()=>{
 const origin={x:0,y:0,z:0},rest:TentaclePose={yaw:0,pitch:0,curl:0,extension:1};
 for(const attacker of [{x:3,y:0,z:0},{x:-3,y:0,z:0},{x:0,y:0,z:3},{x:0,y:0,z:-3}]){
  const pose=punchTentaclePose(rest,origin,0,attacker,0),tip=tentacleTip(origin,{x:0,y:0},pose);assert.ok(tip.x*attacker.x+tip.z*attacker.z<0);
 }
 let pose=rest;for(let i=0;i<20;i++)pose=punchTentaclePose(pose,origin,0,{x:3,y:0,z:0},0);assert.equal(pose.yaw,-90);assert.equal(pose.curl,0);
 assert.equal(punchTentaclePose(rest,origin,90,{x:0,y:0,z:3},0).yaw,-15);
 assert.ok(punchTentaclePose(rest,origin,0,{x:3,y:0,z:0},1).pitch>punchTentaclePose(rest,origin,0,{x:3,y:0,z:0},-1).pitch);
});

await test("hurt controls are deterministic, reversible, scoped and avoid unchanged writes",async()=>{
 const x=await host(),a=x.tentacle(),b=x.tentacle();x.player.location={x:3,y:70,z:0};
 x.hurt(a);assert.equal(a.getProperty("decayed:tentacle_yaw"),0,"Native property writes are deferred until the next tick");assert.match(x.player.messages[0],/yaw=-15\.0/);x.hurt(a);assert.equal(x.api.readTentaclePose(x.cast(a)).yaw,-30);assert.deepEqual(x.api.readTentaclePose(x.cast(b)),TENTACLE_REST);assert.equal(a.health.currentValue,1000);
 const count=a.writes;assert.equal(x.api.writeTentaclePose(x.cast(a),x.api.readTentaclePose(x.cast(a))),0);assert.equal(a.writes,count);
 x.player.isSneaking=true;x.hurt(a);assert.equal(x.api.readTentaclePose(x.cast(a)).curl,0.1);x.player.isOnGround=false;x.hurt(a);assert.equal(x.api.readTentaclePose(x.cast(a)).curl,0);
 x.player.isSneaking=false;x.player.isSprinting=true;x.player.isOnGround=true;x.hurt(a);assert.equal(x.api.readTentaclePose(x.cast(a)).extension,0.9);x.player.isOnGround=false;x.hurt(a);assert.equal(x.api.readTentaclePose(x.cast(a)).extension,0.8);
 const unchanged=a.writes;x.hurt(a,"projectile");x.hurt(a,"entityAttack",new x.TestEntity());x.hurt(a,"entityAttack",x.player,new x.TestEntity());assert.equal(a.writes,unchanged);
 assert.equal(x.player.messages.length,6);assert.match(x.player.messages[0],/^\[TentacleProcedural\].*tip=/);assert.deepEqual(x.errors,[]);
 x.advance(101);assert.equal(a.getProperty("decayed:tentacle_yaw"),-30);a.properties.set("decayed:tentacle_yaw",0);assert.equal(x.api.writeTentaclePose(x.cast(a),{...x.api.readTentaclePose(x.cast(a)),yaw:30}),1,"External property edits cannot leave the write cache stale");
 assert.throws(()=>x.api.writeTentaclePose(x.cast(a),{yaw:NaN,pitch:0,curl:0,extension:1}),RangeError);
});

await test("FK particles and optional rest are bounded, unloaded-safe and never rewrite idle controls",async()=>{
 const x=await host(),entities=Array.from({length:12},()=>x.tentacle());x.visual();assert.equal(x.particles.length,4);assert.ok(entities.every(e=>e.writes===0));
 x.dimension.loaded=false;x.visual();assert.equal(x.particles.length,4);x.dimension.loaded=true;
 const e=entities[0];x.api.writeTentaclePose(x.cast(e),{yaw:60,pitch:0,curl:0,extension:0.8});x.api.TENTACLE_TEST.RETURN_TO_REST=true;
 x.advance(106);x.visual();const pose=x.api.readTentaclePose(x.cast(e));assert.ok(pose.yaw<60&&pose.yaw>0);
 const count=e.writes;x.advance(111);x.visual();x.visual();assert.equal(e.writes,count,"Rest runs at most once per ten ticks per entity, regardless of tick phase");
 x.emit("remove",{removedEntityId:e.id});e.isValid=false;x.visual();assert.ok(x.particles.every(p=>p.id==="decayed:tentacle_server_tip"));assert.deepEqual(x.errors,[]);
});

await test("reach solving preserves proven coordinates, safe limits and opening room for grab curl",()=>{
 const origin={x:0,y:0,z:0};
 for(const rotation of [{x:0,y:0},{x:23,y:147}]){
  const point={x:3,y:6,z:-4},roundTrip=tentacleWorldToLocal(tentacleLocalToWorld(point,rotation),rotation);assert.ok(tentacleDistance(point,roundTrip)<1e-9);
 }
 for(const target of [{x:6,y:0.9,z:0},{x:-6,y:0.9,z:0},{x:0,y:0.9,z:6},{x:0,y:0.9,z:-6}]){
  const rotation={x:0,y:Math.atan2(-target.x,target.z)*180/Math.PI};let pose={...TENTACLE_REST};
  for(let i=0;i<16;i++)pose=reachTentaclePose(origin,rotation,target,pose);
  assert.ok(tentacleDistance(tentacleTip(origin,rotation,pose),target)<1.5,JSON.stringify({target,pose}));assert.ok(pose.curl<=0.7);assert.ok(Math.abs(pose.yaw)<=90&&Math.abs(pose.pitch)<=90&&pose.extension>=0&&pose.extension<=1);
 }
 const near=reachTentaclePose(origin,{x:0,y:0},{x:0,y:8,z:0},TENTACLE_REST),far=reachTentaclePose(origin,{x:0,y:0},{x:0,y:14,z:0},TENTACLE_REST);assert.ok(far.extension>=near.extension);
 const target:TentaclePose={yaw:90,pitch:-40,curl:1,extension:0};let pose={...TENTACLE_REST};for(let i=0;i<10;i++)pose=smoothTentaclePose(pose,target,0.1);assert.ok(Math.abs(pose.yaw-smoothTentaclePose(TENTACLE_REST,target,1).yaw)<1e-9);
});

await test("acquisition is bounded, retains its target and ignores dead, foreign and spectator players",async()=>{
 const x=await host(),e=x.tentacle();x.api.TENTACLE_GRAB.GRAB_RADIUS=0.01;x.player.location={x:0,y:70,z:40};
 x.tick(20);assert.equal(x.queries.length,4);assert.equal(e.writes,0);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"idle");
 const spectator=x.addPlayer();spectator.mode="Spectator";spectator.location={x:0,y:70,z:2};
 const dead=x.addPlayer();dead.health.currentValue=0;dead.location={x:0,y:70,z:2};
 const foreign=x.addPlayer();foreign.dimension={...x.dimension,id:"nether"};foreign.location={x:0,y:70,z:2};
 x.player.location={x:0,y:70,z:12};x.tick(5);assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,x.player.id);
 const closer=x.addPlayer();closer.location={x:0,y:70,z:3};const queries=x.queries.length;x.tick(8);assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,x.player.id);assert.equal(x.queries.length,queries);
 x.player.location={x:0,y:70,z:30};x.tick();assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,closer.id);
 assert.deepEqual(x.errors,[]);
});

await test("ground-level cardinal targets are reached by the actual tip instead of an origin grab",async()=>{
 for(const location of [{x:6,y:70,z:0},{x:-6,y:70,z:0},{x:0,y:70,z:6},{x:0,y:70,z:-6}]){
  const x=await host(),e=x.tentacle();x.player.location=location;
  x.tick(2);assert.notEqual(x.api.readTentacleGrabState(e.id)?.state,"grabbing");assert.equal(x.player.teleports.length,0);
  let captured=false;for(let i=0;i<160;i++){x.tick();const state=x.api.readTentacleGrabState(e.id)!;if(state.state==="grabbing"){
   const tip=tentacleTip(e.location,e.getRotation(),state.motion);assert.ok(tentacleDistance(tip,{...x.player.location,y:x.player.location.y+0.9})<=x.api.TENTACLE_GRAB.GRAB_RADIUS);const visual=tentacleLocalToWorld(visualTip(state.motion),e.getRotation()),rendered={x:e.location.x+visual.x,y:e.location.y+visual.y,z:e.location.z+visual.z};assert.ok(tentacleDistance(rendered,{...x.player.location,y:x.player.location.y+0.9})<=x.api.TENTACLE_GRAB.GRAB_RADIUS);captured=true;break;
  }}
  assert.ok(captured,JSON.stringify({location,state:x.api.readTentacleGrabState(e.id),pose:x.api.readTentaclePose(x.cast(e))}));x.player.floor=70;x.tick(12);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"holding",JSON.stringify({location,pose:x.api.readTentaclePose(x.cast(e))}));assert.ok(x.player.teleports.every(move=>move.position.y>=70));assert.deepEqual(x.errors,[]);
 }
});

const capture=async(mode="Survival",scale=1)=>{
 const x=await host(),e=x.tentacle(scale);x.player.mode=mode;
 const pose={...TENTACLE_REST,pitch:60,extension:0.3};for(const[key,value]of Object.entries(pose))e.properties.set(`decayed:tentacle_${key}`,value);x.emit("remove",{removedEntityId:e.id});x.emit("spawn",{entity:e});const tip=tentacleTip(e.location,e.rotation,pose,e.scale);x.player.location={...tip,y:tip.y-0.9};
 x.tick(2);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"grabbing");return{...x,e};
};

await test("grab curls over time, holds at moving FK, damages periodically and releases through cooldown",async()=>{
 const x=await capture(),states:string[]=[x.api.readTentacleGrabState(x.e.id)!.state];
 x.tick();assert.ok(x.api.readTentaclePose(x.cast(x.e)).curl>0&&x.api.readTentaclePose(x.cast(x.e)).curl<1);
 for(let i=0;i<4;i++)x.tick();assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"holding");states.push("holding");
 const start=x.player.location;for(let i=0;i<40;i++){x.tick();const state=x.api.readTentacleGrabState(x.e.id)!;if(state.state==="holding"){
  const visual=tentacleLocalToWorld(visualTip(state.motion),x.e.rotation),rendered={x:x.e.location.x+visual.x,y:x.e.location.y+visual.y,z:x.e.location.z+visual.z};assert.ok(tentacleDistance(rendered,{...x.player.location,y:x.player.location.y+0.9})<1e-9);assert.ok(state.anchorError<1e-9);assert.ok(tentacleDistance({...x.player.location,y:x.player.location.y+0.9},tentacleTip(x.e.location,x.e.rotation,state.motion))<1e-9);
 }}
 assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"releasing");states.push("releasing");assert.ok(tentacleDistance(start,x.player.location)>0.2);assert.equal(x.player.damage.length,3);
 assert.ok(x.player.damage.every(hit=>hit.amount===2));assert.equal(x.player.damage[1].tick-x.player.damage[0].tick,20);assert.equal(new Set(x.player.teleports.map(t=>t.tick)).size,x.player.teleports.length);
 const moves=x.player.teleports.length;x.tick(10);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"cooldown");states.push("cooldown");x.tick(29);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"cooldown");assert.equal(x.player.teleports.length,moves);
 x.tick();assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"idle");states.push("idle");assert.deepEqual(states,["grabbing","holding","releasing","cooldown","idle"]);assert.deepEqual(x.errors,[]);
});

await test("Creative movement and damage are separately configurable",async()=>{
 const x=await capture("Creative");x.tick(16);assert.ok(x.player.teleports.length>0);assert.equal(x.player.damage.length,0);
 x.api.TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS=true;x.tick(10);assert.equal(x.player.damage.length,1);assert.equal(x.player.health.currentValue,20);
 const y=await host(),e=y.tentacle();y.player.mode="Creative";y.api.TENTACLE_GRAB.TARGET_CREATIVE_PLAYERS=false;y.tick(8);assert.equal(y.api.readTentacleGrabState(e.id)?.state,"idle");assert.equal(y.player.teleports.length,0);assert.deepEqual(y.errors,[]);
});

await test("release handles manual input, blocked movement, escape, dimension changes, death and removal",async()=>{
 for(const reason of ["manual","blocked","far","dimension","victim-death","tentacle-death","victim-remove","tentacle-remove","unloaded"]){
  const x=await capture();x.tick(5);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"holding");const moves=x.player.teleports.length;
  if(reason==="manual")x.emit("script",{id:"decayed:tentacle_release",message:"",sourceEntity:x.player});
  if(reason==="blocked")x.player.blocked=true;
  if(reason==="far")x.player.location={x:100,y:70,z:100};
  if(reason==="dimension")x.player.dimension={...x.dimension,id:"nether"};
  if(reason==="victim-death"){x.player.health.currentValue=0;x.emit("die",{deadEntity:x.player});}
  if(reason==="tentacle-death"){x.e.health.currentValue=0;x.emit("die",{deadEntity:x.e});}
  if(reason==="victim-remove"){x.player.isValid=false;x.emit("remove",{removedEntityId:x.player.id});}
  if(reason==="tentacle-remove"){x.e.isValid=false;x.emit("remove",{removedEntityId:x.e.id});}
  if(reason==="unloaded")x.dimension.loaded=false;
  x.tick();assert.ok(["releasing",undefined].includes(x.api.readTentacleGrabState(x.e.id)?.state),reason);assert.equal(x.player.teleports.length,moves,reason);assert.deepEqual(x.errors,[],reason);
 }
});

await test("two tentacles retain independent targets and cannot anchor the same victim",async()=>{
 const x=await host(),a=x.tentacle(),b=x.tentacle();b.location={x:25,y:70,z:0};const second=x.addPlayer();
 const pose={...TENTACLE_REST,pitch:60,extension:0.3};for(const entity of [a,b]){for(const[key,value]of Object.entries(pose))entity.properties.set(`decayed:tentacle_${key}`,value);x.emit("remove",{removedEntityId:entity.id});x.emit("spawn",{entity});}const firstTip=tentacleTip(a.location,a.rotation,pose),secondTip=tentacleTip(b.location,b.rotation,pose);x.player.location={...firstTip,y:firstTip.y-0.9};second.location={...secondTip,y:secondTip.y-0.9};x.tick(2);
 assert.equal(x.api.readTentacleGrabState(a.id)?.victimId,x.player.id);assert.equal(x.api.readTentacleGrabState(b.id)?.victimId,second.id);x.tick(6);assert.ok(x.player.teleports.length&&second.teleports.length);
 const y=await capture(),other=y.tentacle();y.tick(10);assert.equal(y.api.readTentacleGrabState(other.id)?.victimId,undefined);assert.equal(new Set(y.player.teleports.map(t=>t.tick)).size,y.player.teleports.length);assert.deepEqual(y.errors,[]);
});

await test("punches pause autonomous solving and turning, then targeting resumes; debug toggles stop particles",async()=>{
 const x=await host(),e=x.tentacle();x.player.location={x:6,y:70,z:0};x.tick(4);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"reaching");
 x.hurt(e);const pose=x.api.readTentaclePose(x.cast(e)),rotation={...e.rotation},writes=e.writes;x.tick(19);assert.deepEqual(x.api.readTentaclePose(x.cast(e)),pose);assert.deepEqual(e.rotation,rotation);assert.equal(e.writes,writes);
 x.tick();assert.notDeepEqual(e.rotation,rotation);
 x.emit("script",{id:"decayed:tentacle_debug",message:"off",sourceEntity:x.player});x.visual();assert.equal(x.particles.length,0);
 x.emit("script",{id:"decayed:tentacle_debug",message:"details",sourceEntity:x.player});x.visual();assert.ok(x.particles.length>1);
 x.emit("script",{id:"decayed:tentacle_read",message:"",sourceEntity:x.player});assert.match(x.player.messages.at(-1)!,/targetTipLag=.*anchorError=/);
 assert.deepEqual(x.errors,[]);
});

await test("tracking reacts to vertical motion and held damage releases a dead victim",async()=>{
 const x=await host(),e=x.tentacle();x.api.TENTACLE_GRAB.GRAB_RADIUS=0.01;x.player.location={x:0,y:70,z:6};x.tick(30);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"reaching");const low=x.api.readTentaclePose(x.cast(e));
 x.player.location.y+=6;x.tick(30);const high=x.api.readTentaclePose(x.cast(e));assert.ok(high.pitch<low.pitch,JSON.stringify({low,high,state:x.api.readTentacleGrabState(e.id)}));assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,x.player.id);assert.deepEqual(x.errors,[]);
 const y=await capture();y.player.health.currentValue=2;y.tick(15);assert.equal(y.player.damage.length,1);assert.equal(y.api.readTentacleGrabState(y.e.id)?.state,"releasing");const moves=y.player.teleports.length;y.tick(5);assert.equal(y.player.teleports.length,moves);assert.deepEqual(y.errors,[]);
});

const captureMob=async(headHeight=1.8,scale=1)=>{
 const x=await host(),e=x.tentacle(scale),mob=x.addMob();mob.headHeight=headHeight;x.player.location={x:100,y:70,z:100};
 const pose={...TENTACLE_REST,pitch:60,extension:0.3};for(const[key,value]of Object.entries(pose))e.properties.set(`decayed:tentacle_${key}`,value);x.emit("remove",{removedEntityId:e.id});x.emit("spawn",{entity:e});
 const tip=tentacleTip(e.location,e.rotation,pose,e.scale);mob.location={...tip,y:tip.y-Math.max(0.1,headHeight*0.5)};x.tick(2);
 assert.equal(x.api.readTentacleGrabState(e.id)?.victimId,mob.id);return{...x,e,mob};
};

await test("mobs of different heights curl, stay attached, take damage and release",async()=>{
 for(const height of [0.4,1.8,4]){
  const x=await captureMob(height);x.tick(5);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"holding");assert.equal(x.api.readTentaclePose(x.cast(x.e)).curl,1);
  for(let i=0;i<40;i++){x.tick();const state=x.api.readTentacleGrabState(x.e.id)!;if(state.state==="holding"){
   const tip=tentacleTip(x.e.location,x.e.rotation,state.motion),point={...x.mob.location,y:x.mob.location.y+Math.max(0.1,height*0.5)};assert.ok(tentacleDistance(tip,point)<1e-9);assert.ok(state.anchorError<1e-9);
  }}
  assert.equal(x.mob.damage.length,3);assert.ok(x.mob.damage.every(hit=>hit.amount===2));assert.equal(x.mob.damage[1].tick-x.mob.damage[0].tick,20);
  assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"releasing");const moves=x.mob.teleports.length;x.tick(10);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"cooldown");assert.equal(x.mob.teleports.length,moves);assert.deepEqual(x.errors,[]);
 }
});

await test("wither_storm family is excluded during scanning, reaching and holding",async()=>{
 const x=await host(),e=x.tentacle();x.player.location={x:100,y:70,z:100};
 const excluded=x.addMob();excluded.typeId="custom:storm_part";excluded.families=["mob","wither_storm"];excluded.location={x:0,y:70,z:1};
 const dead=x.addMob();dead.health.currentValue=0;dead.location={x:0,y:70,z:2};
 const item=x.addMob();item.typeId="minecraft:item";item.hasHealth=false;item.location={x:0,y:70,z:2};
 x.tick(20);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"idle");assert.equal(excluded.teleports.length,0);assert.equal(excluded.damage.length,0);
 const eligible=x.addMob();eligible.location={x:0,y:70,z:6};x.tick(5);assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,eligible.id);
 eligible.families.push("wither_storm");x.tick();assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,undefined);assert.deepEqual(x.errors,[]);
 const y=await captureMob();y.tick(5);const moves=y.mob.teleports.length;y.mob.families.push("wither_storm");y.tick();assert.equal(y.api.readTentacleGrabState(y.e.id)?.state,"releasing");assert.equal(y.mob.teleports.length,moves);assert.equal(y.mob.damage.length,0);assert.deepEqual(y.errors,[]);
});

await test("held mobs release on blocked teleport, death, removal and dimension change",async()=>{
 for(const reason of ["blocked","death","remove","dimension"]){
  const x=await captureMob();x.tick(5);const moves=x.mob.teleports.length;
  if(reason==="blocked")x.mob.blocked=true;
  if(reason==="death"){x.mob.health.currentValue=0;x.emit("die",{deadEntity:x.mob});}
  if(reason==="remove"){x.mob.isValid=false;x.emit("remove",{removedEntityId:x.mob.id});}
  if(reason==="dimension")x.mob.dimension={...x.dimension,id:"nether"};
  x.tick();assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"releasing",reason);assert.equal(x.mob.teleports.length,moves,reason);assert.deepEqual(x.errors,[],reason);
 }
});

await test("players and mobs share nearest-target selection and one-victim ownership",async()=>{
 const x=await host(),e=x.tentacle(),mob=x.addMob();x.api.TENTACLE_GRAB.GRAB_RADIUS=0.01;x.player.location={x:0,y:70,z:6};mob.location={x:0,y:70,z:3};x.tick();
 assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,mob.id);assert.deepEqual(x.errors,[]);
 const y=await captureMob(),other=y.tentacle();y.tick(10);assert.equal(y.api.readTentacleGrabState(y.e.id)?.victimId,y.mob.id);assert.equal(y.api.readTentacleGrabState(other.id)?.victimId,undefined);
 assert.equal(new Set(y.mob.teleports.map(move=>move.tick)).size,y.mob.teleports.length);assert.deepEqual(y.errors,[]);
 const z=await captureMob();z.mob.health.currentValue=2;z.tick(15);assert.equal(z.mob.damage.length,1);assert.equal(z.api.readTentacleGrabState(z.e.id)?.state,"releasing");assert.deepEqual(z.errors,[]);
});

await test("exclusive BP size events preserve the base renderer multiplier and native collision scaling",()=>{
 assert.deepEqual(bp.components["minecraft:scale"],{value:1});
 for(const[size,scale]of Object.entries(TENTACLE_SCALES)){
  const group=`decayed:scale_${size}`,groups=Object.keys(TENTACLE_SCALES).map(name=>`decayed:scale_${name}`);
  assert.deepEqual(bp.component_groups[group],{"minecraft:scale":{value:scale},"minecraft:collision_box":TENTACLE_COLLISION});
  assert.deepEqual(bp.events[group],{sequence:[{remove:{component_groups:groups}},{add:{component_groups:[group]}}]});
  assert.ok(TENTACLE_COLLISION.height*scale>=6&&TENTACLE_COLLISION.width*scale<=3);
 }
 assert.deepEqual(bp.events["minecraft:entity_spawned"],{add:{component_groups:["decayed:scale_large"]}});
});

await test("idle Molang matches independent geometry and FK at every size, time and pose",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES))for(const ticks of [0,37,100,479,481,10000037])for(const idle of [0,1]){
  const expected=visualTip(TENTACLE_REST,scale,ticks,idle),tip=tentacleTip({x:0,y:0,z:0},{x:0,y:0},TENTACLE_REST,scale,ticks,idle);
  assert.ok(tentacleDistance(tip,expected)<1e-9);
  const variables:Record<string,number>={};client.scripts.initialize.forEach(line=>molang(line,variables,0,TENTACLE_REST,ticks,idle));client.scripts.pre_animation.forEach(line=>molang(line,variables,0,TENTACLE_REST,ticks,idle));
  assert.equal(variables.tentacle_idle,idle);assert.equal(variables.tentacle_idle_time,ticks%480/20);
 }
 assert.ok(tentacleDistance(visualTip(TENTACLE_REST,1,37,1),visualTip(TENTACLE_REST))>0.01);
 const x=await host(),e=x.tentacle(0.5);x.player.location={x:100,y:70,z:100};x.tick(20);assert.equal(e.writes,0);
 x.player.location={x:40,y:70,z:0};x.visual();const state=x.api.readTentacleGrabState(e.id)!;assert.ok(tentacleDistance(x.particles.at(-1)!.position,tentacleTip(e.location,e.rotation,state.motion,e.scale,x.system.currentTick,1))<1e-9);
 x.player.location={x:0,y:70,z:3};x.tick(5);assert.equal(x.api.readTentacleGrabState(e.id)?.idle,0);x.advance(x.system.currentTick+1);assert.equal(e.properties.get("decayed:tentacle_idle"),0);assert.deepEqual(x.errors,[]);
});

await test("each size scales reach, radius, FK hold and damage-release lifecycle, with one successful shake",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await capture("Survival",scale),physical=x.api.tentaclePhysics(x.cast(x.e));
  assert.equal(physical.range,14*scale);assert.equal(physical.radius,1.5*scale);assert.equal(physical.holdRise,3*scale);assert.equal(physical.breakDistance,8*scale);
  assert.equal(x.queries[0].maxDistance,physical.range);assert.equal(x.player.commands.length,0,"Detecting contact alone must not shake");
  x.tick(5);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"holding");assert.equal(x.api.readTentaclePose(x.cast(x.e)).curl,1);
  assert.deepEqual(x.player.commands,["camerashake add @s 0.25 0.45 positional"]);
  for(let i=0;i<40;i++){x.tick();const state=x.api.readTentacleGrabState(x.e.id)!;if(state.state==="holding"){
   const local=visualTip(state.motion,scale),rendered=tentacleLocalToWorld(local,x.e.rotation),point={x:x.e.location.x+rendered.x,y:x.e.location.y+rendered.y,z:x.e.location.z+rendered.z};
   assert.ok(tentacleDistance(point,{...x.player.location,y:x.player.location.y+0.9})<1e-9);assert.equal(state.idle,0);
  }}
  assert.equal(x.player.commands.length,1);assert.equal(x.player.damage.length,3);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"releasing");
  x.tick(10);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"cooldown");x.tick(30);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"idle");assert.deepEqual(x.errors,[]);
  const y=await captureMob(1.8,scale);y.tick(15);assert.equal(y.api.readTentacleGrabState(y.e.id)?.state,"holding");assert.equal(y.mob.damage.length,1);assert.ok(y.mob.teleports.length>0);assert.deepEqual(y.errors,[]);
 }
});

await test("scaled ground targets are acquired by the visible tip and hold above the floor",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES))for(const axis of ["x","z"] as const)for(const sign of [-1,1]){
  const x=await host(),e=x.tentacle(scale);x.player.location={x:0,y:70,z:0,[axis]:6*scale};
  let captured=false;for(let i=0;i<180;i++){x.tick();const state=x.api.readTentacleGrabState(e.id)!;if(state.state==="grabbing"){captured=true;assert.ok(tentacleDistance(tentacleTip(e.location,e.rotation,state.motion,scale),{...x.player.location,y:70.9})<=1.5*scale);break;}}
  assert.ok(captured,JSON.stringify({scale,axis,sign,state:x.api.readTentacleGrabState(e.id)}));x.player.floor=70;x.tick(12);
  assert.equal(x.api.readTentacleGrabState(e.id)?.state,"holding");assert.ok(x.player.teleports.every(move=>move.position.y>=70));assert.equal(x.player.commands.length,1);assert.deepEqual(x.errors,[]);
 }
});

await test("blocked grabs never shake, command failures do not drop victims, and resizing releases safely",async()=>{
 const blocked=await capture();blocked.player.blocked=true;blocked.tick();assert.equal(blocked.player.commands.length,0);assert.equal(blocked.api.readTentacleGrabState(blocked.e.id)?.state,"releasing");assert.deepEqual(blocked.errors,[]);
 const failed=await capture();failed.player.shakeFails=true;failed.tick(12);assert.equal(failed.player.commands.length,1);assert.equal(failed.api.readTentacleGrabState(failed.e.id)?.state,"holding");assert.equal(failed.errors.length,1);
 const resized=await capture();resized.tick(5);const moves=resized.player.teleports.length;resized.e.scale=0.5;resized.tick();assert.equal(resized.api.readTentacleGrabState(resized.e.id)?.state,"releasing");assert.equal(resized.player.teleports.length,moves);assert.deepEqual(resized.errors,[]);
});

await test("mixed sizes remain independent, debug distances scale, and punching preserves controls",async()=>{
 const x=await host(),a=x.tentacle(1),b=x.tentacle(0.5),second=x.addPlayer();b.location={x:25,y:70,z:0};
 const pose={...TENTACLE_REST,pitch:60,extension:0.3};
 for(const e of [a,b]){for(const[key,value]of Object.entries(pose))e.properties.set(`decayed:tentacle_${key}`,value);x.emit("remove",{removedEntityId:e.id});x.emit("spawn",{entity:e});}
 const at=tentacleTip(a.location,a.rotation,pose,a.scale),bt=tentacleTip(b.location,b.rotation,pose,b.scale);x.player.location={...at,y:at.y-0.9};second.location={...bt,y:bt.y-0.9};x.tick(7);
 assert.equal(x.api.readTentacleGrabState(a.id)?.victimId,x.player.id);assert.equal(x.api.readTentacleGrabState(b.id)?.victimId,second.id);
 assert.equal(x.player.commands.length,1);assert.equal(second.commands.length,1);assert.equal(x.api.readTentacleGrabState(b.id)?.scale,0.5);
 x.emit("script",{id:"decayed:tentacle_debug",message:"details",sourceEntity:second});x.visual();
 const tip=tentacleTip(b.location,b.rotation,x.api.readTentacleGrabState(b.id)!.motion,b.scale);
 assert.ok(x.particles.some(p=>p.id==="decayed_debug:path"&&Math.abs(tentacleDistance(p.position,tip)-0.75)<1e-9));
 x.emit("script",{id:"decayed:tentacle_read",message:"",sourceEntity:second});assert.match(second.messages.at(-1)!,/scale=0.50 state=holding yaw=.*pitch=.*curl=.*extension=.*tip=.*grabRadius=0.75 targetDistance=/);
 const yaw=x.api.readTentaclePose(x.cast(b)).yaw;x.player.location={x:b.location.x+3,y:70,z:0};x.hurt(b);assert.notEqual(x.api.readTentaclePose(x.cast(b)).yaw,yaw);assert.equal(x.api.readTentaclePose(x.cast(a)).curl,1);assert.deepEqual(x.errors,[]);
 for(const scale of Object.values(TENTACLE_SCALES)){
  const y=await capture("Survival",scale);y.api.TENTACLE_GRAB.GRAB_TIP_OFFSET={x:0.2,y:0.1,z:-0.15};y.tick();
  const state=y.api.readTentacleGrabState(y.e.id)!,offset=tentacleLocalToWorld({x:0.2*scale,y:0.1*scale,z:-0.15*scale},y.e.rotation),base=tentacleTip(y.e.location,y.e.rotation,state.motion,scale);
  assert.ok(tentacleDistance(state.anchor!,{x:base.x+offset.x,y:base.y+offset.y,z:base.z+offset.z})<1e-9);
  const yawBefore=y.api.readTentaclePose(y.cast(y.e)).yaw;y.player.location={x:y.e.location.x+3,y:y.e.location.y,z:y.e.location.z};y.hurt(y.e);
  assert.notEqual(y.api.readTentaclePose(y.cast(y.e)).yaw,yawBefore);assert.deepEqual(y.errors,[]);
 }
});
