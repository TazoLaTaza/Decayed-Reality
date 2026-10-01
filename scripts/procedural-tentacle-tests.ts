import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import type { Entity } from "@minecraft/server";
import { TENTACLE_CHAIN, TENTACLE_REST, TENTACLE_LOCATOR, TENTACLE_MODEL_SCALE, TENTACLE_LENGTH, TENTACLE_SCALES, TENTACLE_COLLISION, TENTACLE_IDLE, CURL_DEGREES, tentacleGrip, tentacleArticulation, TENTACLE_TIMING, tentacleTip, tentacleJoints, tentacleBoneRotation, punchTentaclePose, reachTentaclePose, tentacleDistance, smoothTentaclePose, tentacleLocalToWorld, tentacleWorldToLocal } from "../src/systems/proceduralTentacleMath.ts";
import type { TentaclePose } from "../src/systems/proceduralTentacleMath.ts";

const read=<T>(path:string)=>JSON.parse(readFileSync(path,"utf8")) as T;
type BP={"minecraft:entity":{description:{properties:Record<string,{type:string;range:number[];default:number;client_sync:boolean}>};components:Record<string,unknown>;component_groups:Record<string,Record<string,unknown>>;events:Record<string,unknown>}};
type Client={"minecraft:client_entity":{description:{scripts:{scale:string;animate:string[];initialize:string[];pre_animation:string[]};animations:Record<string,string>;particle_effects:Record<string,string>}}};
type Animation={animations:Record<string,{bones:Record<string,{rotation:(string|number)[]}>;particle_effects:Record<string,{effect:string;locator:string;bind_to_actor?:boolean}[]>}>};
const bp=read<BP>("Decayed_Reality_BP/entities/decayed_bio/tentacle.json")["minecraft:entity"],client=read<Client>("Decayed_Reality_RP/entity/wither_storm/tentacle.json")["minecraft:client_entity"].description,animation=read<Animation>("Decayed_Reality_RP/animations/decayed_bio/tentacle_procedural.animation.json").animations[client.animations.procedural];
const molang=(expression:string,variables:Record<string,number>,dt:number,pose:TentaclePose,ticks=0,idle=0)=>new Function("v","dt","ticks","property","math",expression.replaceAll("q.delta_time","dt").replaceAll("q.time_stamp","ticks").replaceAll("q.property","property"))(variables,dt,ticks,(name:string)=>name==="decayed:tentacle_idle"?idle:pose[name.replace("decayed:tentacle_","") as keyof TentaclePose],{...Object.fromEntries(Object.getOwnPropertyNames(Math).map(key=>[key,Reflect.get(Math,key)])),sin:(degrees:number)=>Math.sin(degrees*Math.PI/180),mod:(a:number,b:number)=>(a%b+b)%b,clamp:(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))});

type Geometry={"minecraft:geometry":{description:{visible_bounds_width:number;visible_bounds_height:number};bones:{name:string;parent?:string;pivot:number[];rotation?:number[];locators?:Record<string,number[]>}[]}[]};
const geometry=read<Geometry>("Decayed_Reality_RP/models/entity/decayed_bio/geometry_tentacle.json")["minecraft:geometry"][0];
const visualTip=(pose:TentaclePose,scale=1,ticks=0,idle=0,index=58)=>{
 const source=index===58?Object.values(TENTACLE_LOCATOR):Object.values(TENTACLE_CHAIN[index].pivot);
 let point=[-source[0],source[1],source[2]];
 for(const bone of geometry.bones.slice(0,index===58?60:index+3).reverse()){
  const pivot=[-bone.pivot[0],bone.pivot[1],bone.pivot[2]],variables={...Object.fromEntries(Object.entries(pose).map(([key,value])=>[`tentacle_${key}`,value])),tentacle_idle_time:(ticks%TENTACLE_IDLE.PERIOD_TICKS)/20,tentacle_idle:idle};
  const delta=animation.bones[bone.name]?.rotation.map(value=>typeof value==="number"?value:molang(`return ${value};`,variables,0,pose))??[0,0,0];
  const angles=delta.map((value,axis)=>(value+(bone.rotation?.[axis]??0))*(axis===2?1:-1)*Math.PI/180);
  const[x,y,z]=angles,cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
  const matrix=[[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]];
  const offset=point.map((value,axis)=>value-pivot[axis]);point=matrix.map((row,axis)=>pivot[axis]+row.reduce((sum,value,column)=>sum+value*offset[column],0));
 }
 return{x:-point[0]*TENTACLE_MODEL_SCALE*scale/16,y:point[1]*TENTACLE_MODEL_SCALE*scale/16,z:-point[2]*TENTACLE_MODEL_SCALE*scale/16};
};
const visualGrip=(pose:TentaclePose,scale=1)=>{
 const tip=visualTip(pose,scale),points=Array.from({length:27},(_,index)=>visualTip(pose,scale,0,0,index+32)),weight=Math.max(0,Math.min(1,(pose.curl-0.55)/0.45));
 const center=points.reduce((sum,point)=>({x:sum.x+point.x/27,y:sum.y+point.y/27,z:sum.z+point.z/27}),{x:0,y:0,z:0});
 return{x:tip.x+(center.x-tip.x)*weight,y:tip.y+(center.y-tip.y)*weight,z:tip.z+(center.z-tip.z)*weight};
};
type TestSolid={min:{x:number;y:number;z:number};max:{x:number;y:number;z:number}};
let serial=0;
const host=async()=>{
 const listeners=new Map<string,((event:Record<string,unknown>)=>void)[]>(),tasks:(()=>void)[]=[],lanes:string[]=[],particles:{id:string;position:{x:number;y:number;z:number}}[]=[],errors:unknown[]=[],players:TestPlayer[]=[],allEntities:TestEntity[]=[],queries:{location:{x:number;y:number;z:number};maxDistance:number}[]=[];
 const signal=(name:string)=>({subscribe:(fn:(event:Record<string,unknown>)=>void)=>listeners.set(name,[...(listeners.get(name)??[]),fn])});
 const sounds:{id:string;point:{x:number;y:number;z:number}}[]=[];
 const solids:TestSolid[]=[],rays:{tick:number;from:{x:number;y:number;z:number};to:{x:number;y:number;z:number}}[]=[],pressure={value:0};
 const raycast=(from:{x:number;y:number;z:number},direction:{x:number;y:number;z:number},options:{maxDistance:number;includeLiquidBlocks:boolean;includePassableBlocks:boolean})=>{
  assert.equal(options.includeLiquidBlocks,false);assert.equal(options.includePassableBlocks,false);
  rays.push({tick:system.currentTick,from:{...from},to:{x:from.x+direction.x*options.maxDistance,y:from.y+direction.y*options.maxDistance,z:from.z+direction.z*options.maxDistance}});
  let nearest=Infinity,hit:undefined|{block:{location:TestSolid["min"]};faceLocation:TestSolid["min"];face:string};
  for(const box of solids){
   let enter=0,exit=options.maxDistance,face="Up";
   for(const axis of ["x","y","z"] as const){
    if(Math.abs(direction[axis])<1e-9){if(from[axis]<box.min[axis]||from[axis]>box.max[axis])exit=-1;continue;}
    const a=(box.min[axis]-from[axis])/direction[axis],b=(box.max[axis]-from[axis])/direction[axis],near=Math.min(a,b),far=Math.max(a,b);
    if(near>enter){enter=near;face=axis==="x"?(direction.x>0?"West":"East"):axis==="y"?(direction.y>0?"Down":"Up"):(direction.z>0?"North":"South");}
    exit=Math.min(exit,far);
   }
   if(enter>exit||exit<0||enter>options.maxDistance||enter>=nearest)continue;
   nearest=enter;const point={x:from.x+direction.x*enter,y:from.y+direction.y*enter,z:from.z+direction.z*enter};
   hit={block:{location:{...box.min}},faceLocation:{x:point.x-box.min.x,y:point.y-box.min.y,z:point.z-box.min.z},face};
  }return hit;
 };
 const dimension={playSound:(id:string,point:{x:number;y:number;z:number})=>sounds.push({id,point}),getBlockFromRay:raycast,id:"overworld",heightRange:{min:-64,max:320},loaded:true,isChunkLoaded:()=>dimension.loaded,spawnParticle:(id:string,position:{x:number;y:number;z:number})=>particles.push({id,position}),getEntities:(options:{location:{x:number;y:number;z:number};maxDistance:number;excludeFamilies:string[]})=>{queries.push(options);assert.deepEqual(options.excludeFamilies,["wither_storm"]);return allEntities.filter(entity=>entity.isValid&&entity.dimension.id===dimension.id&&!options.excludeFamilies.some(family=>entity.families.includes(family))&&tentacleDistance(entity.location,options.location)<=options.maxDistance);}};
 class TestEntity{
  id=`tentacle-${serial++}`;typeId="decayed:tentacle";isValid=true;dimension=dimension;location={x:0,y:70,z:0};rotation={x:0,y:0};scale=1;
  properties=new Map<string,number>([...Object.entries(TENTACLE_REST).map(([key,value])=>[`decayed:tentacle_${key}`,value] as [string,number]),["decayed:tentacle_idle",1]]);writes=0;
  knockbacks:{force:{x:number;z:number};lift:number}[]=[];applyKnockback=(force:{x:number;z:number},lift:number)=>this.knockbacks.push({force,lift});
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
 const startup:(()=>void)[]=[];
 const system={currentTick:100,run:(fn:()=>void)=>startup.push(fn),runInterval:(fn:()=>void,interval:number)=>{tasks.push(fn);lanes.push(interval===5?"visual":"gameplay");return tasks.length;},afterEvents:{scriptEventReceive:signal("script")}};
 const advance=(tick:number)=>{for(const entity of allEntities){for(const[key,value]of entity.pending)entity.properties.set(key,value);entity.pending.clear();}system.currentTick=tick;for(const callback of startup.splice(0))callback();};
 Object.assign(globalThis,{proceduralHost:{Player:TestPlayer,system,world:{afterEvents:{entitySpawn:signal("spawn"),entityLoad:signal("load"),entityRemove:signal("remove"),entityDie:signal("die"),entityHurt:signal("hurt")},getDimension:(id:string)=>({getEntities:()=>allEntities.filter(entity=>entity.isValid&&entity.typeId==="decayed:tentacle"&&entity.dimension.id===id)}),getAbsoluteTime:()=>system.currentTick,getAllPlayers:()=>players,getEntity:(id:string)=>allEntities.find(entity=>entity.id===id&&entity.isValid)},startup,tasks,lanes,errors,pressure}});
 const bundled=await build({stdin:{contents:'export * from "./src/systems/proceduralTentacle.ts";export * from "./src/systems/proceduralTentacleTerrain.ts";',resolveDir:process.cwd(),sourcefile:"procedural-test-host.ts"},bundle:true,write:false,platform:"node",format:"esm",plugins:[{name:"host",setup(b){
  b.onResolve({filter:/^@minecraft\/server$|(?:core\/Scheduler|core\/diagnostics)\.js$/},a=>({path:a.path,namespace:"mock"}));
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:a.path==="@minecraft/server"?"const h=globalThis.proceduralHost;export const Player=h.Player,system=h.system,world=h.world,EntityDamageCause={entityAttack:'entityAttack'},GameMode={Survival:'Survival',Creative:'Creative',Spectator:'Spectator'};":a.path.endsWith("Scheduler.js")?(()=>{throw new Error("Standalone tentacle must use native callbacks without Decayed scheduler");})():"export const reportCaughtError=(...args)=>globalThis.proceduralHost.errors.push(args);"}));
 }}]});
 const api=await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text+`\n// host ${serial++}`).toString("base64")}`) as typeof import("../src/systems/proceduralTentacle.js")&typeof import("../src/systems/proceduralTentacleTerrain.js");
 api.TENTACLE_ATTACK.SLAM_WEIGHT=0;
 const emit=(name:string,event:Record<string,unknown>)=>listeners.get(name)?.forEach(fn=>fn(event));
 const tentacle=(scale=1)=>{const e=new TestEntity();e.scale=scale;emit("spawn",{entity:e});return e;};
 const player=new TestPlayer();players.push(player);
 const hurt=(entity:TestEntity,cause="entityAttack",attacker:TestEntity=player,projectile?:TestEntity)=>emit("hurt",{hurtEntity:entity,damageSource:{cause,damagingEntity:attacker,damagingProjectile:projectile}});
 const cast=(entity:TestEntity)=>entity as unknown as Entity;
 const gameplay=()=>tasks[lanes.indexOf("gameplay")](),visual=()=>tasks[lanes.indexOf("visual")]();
 const tick=(count=1)=>{for(let i=0;i<count;i++){advance(system.currentTick+2);gameplay();}};
 const holding=(entity:TestEntity)=>{for(let i=0;i<100&&api.readTentacleGrabState(entity.id)?.state==="grabbing";i++)tick();assert.equal(api.readTentacleGrabState(entity.id)?.state,"holding",JSON.stringify(api.readTentacleGrabState(entity.id)));};
 const addMob=()=>new TestMob();
 const addPlayer=()=>{const p=new TestPlayer();players.push(p);return p;};
 return{sounds,holding,api,solids,rays,pressure,tentacle,player,addPlayer,addMob,hurt,emit,system,advance,tick,gameplay,visual,tasks,lanes,particles,errors,queries,dimension,cast,TestEntity};
};

await test("script reload enrolls existing loaded tentacles once and respects the active cap",async()=>{
 const h=await host(),entities=Array.from({length:10},()=>new h.TestEntity());
 assert.deepEqual(h.lanes,["gameplay","visual"]);
 assert.equal(h.api.readTentacleGrabState(entities[0].id),undefined);
 h.tick();
 assert.ok(h.api.readTentacleGrabState(entities[0].id));
 assert.ok(h.api.readTentacleGrabState(entities[7].id));
 assert.equal(h.api.readTentacleGrabState(entities[8].id),undefined);
 const late=new h.TestEntity();h.tick();assert.equal(h.api.readTentacleGrabState(late.id),undefined);
 assert.equal(h.errors.length,0);
});

await test("four bounded synchronized controls and idle weight replace default combat without deleting authored assets",()=>{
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
 assert.equal(CURL_DEGREES,180);assert.equal(TENTACLE_CHAIN.slice(0,32).reduce((sum,b)=>sum+b.curl,0),0);
 assert.ok(Math.abs(TENTACLE_CHAIN.slice(32).reduce((sum,b)=>sum+b.curl*CURL_DEGREES,0)-180)<1e-9);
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
 x.tick(20);assert.equal(x.queries.length,4);assert.ok(e.writes>24&&e.writes<=80,"Idle intent is applied every two ticks, with at most four property writes per update");assert.equal(x.api.readTentacleGrabState(e.id)?.state,"idle");
 const spectator=x.addPlayer();spectator.mode="Spectator";spectator.location={x:0,y:70,z:2};
 const dead=x.addPlayer();dead.health.currentValue=0;dead.location={x:0,y:70,z:2};
 const foreign=x.addPlayer();foreign.dimension={...x.dimension,id:"nether"};foreign.location={x:0,y:70,z:2};
 x.player.location={x:0,y:70,z:12};x.tick(5);assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,x.player.id);
 const closer=x.addPlayer();closer.location={x:0,y:70,z:3};const queries=x.queries.length;x.tick(8);assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,x.player.id);assert.equal(x.queries.length,queries);
 x.player.location={x:0,y:70,z:30};x.tick();assert.equal(x.api.readTentacleGrabState(e.id)?.targetId,closer.id);
 assert.deepEqual(x.errors,[]);
});

await test("ground-level cardinal targets are reached by the visible distal chain instead of an origin grab",async()=>{
 for(const location of [{x:6,y:70,z:0},{x:-6,y:70,z:0},{x:0,y:70,z:6},{x:0,y:70,z:-6}]){
  const x=await host(),e=x.tentacle();x.player.location=location;
  x.tick(2);assert.notEqual(x.api.readTentacleGrabState(e.id)?.state,"grabbing");assert.equal(x.player.teleports.length,0);
  let captured=false;for(let i=0;i<160;i++){x.tick();const state=x.api.readTentacleGrabState(e.id)!;if(state.state==="grabbing"){
   const point={...x.player.location,y:x.player.location.y+0.9},joints=tentacleArticulation(e.location,e.rotation,state.motion);
   const contact=joints.slice(32).findIndex(joint=>joint.y>=point.y&&tentacleDistance(joint,point)<=x.api.TENTACLE_GRAB.GRAB_RADIUS);assert.ok(contact>=0);
   const visual=tentacleLocalToWorld(visualTip(state.motion,1,0,0,contact+32),e.rotation),rendered={x:e.location.x+visual.x,y:e.location.y+visual.y,z:e.location.z+visual.z};assert.ok(tentacleDistance(rendered,point)<=x.api.TENTACLE_GRAB.GRAB_RADIUS);captured=true;break;
  }}
  assert.ok(captured,JSON.stringify({location,state:x.api.readTentacleGrabState(e.id),pose:x.api.readTentaclePose(x.cast(e))}));x.player.floor=70;x.holding(e);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"holding",JSON.stringify({location,pose:x.api.readTentaclePose(x.cast(e))}));assert.ok(x.player.teleports.every(move=>move.position.y>=70));assert.deepEqual(x.errors,[]);
 }
});

const capture=async(mode="Survival",scale=1)=>{
 const x=await host(),e=x.tentacle(scale);x.player.mode=mode;
 const pose={...TENTACLE_REST,pitch:45,extension:0.3};for(const[key,value]of Object.entries(pose))e.properties.set(`decayed:tentacle_${key}`,value);e.properties.set("decayed:tentacle_idle",0);x.emit("remove",{removedEntityId:e.id});x.emit("spawn",{entity:e});const tip=tentacleTip(e.location,e.rotation,pose,e.scale);x.player.location={...tip,y:tip.y-0.9};
 x.tick(2);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"grabbing");return{...x,e};
};

await test("grab curls over time, holds at moving FK, damages periodically and releases through cooldown",async()=>{
 const x=await capture(),states:string[]=[x.api.readTentacleGrabState(x.e.id)!.state];
 x.tick();assert.ok(x.api.readTentaclePose(x.cast(x.e)).curl>0&&x.api.readTentaclePose(x.cast(x.e)).curl<1);
 x.holding(x.e);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"holding");states.push("holding");
 const start=x.player.location;for(let i=0;i<40;i++){x.tick();const state=x.api.readTentacleGrabState(x.e.id)!;if(state.state==="holding"){
  const visual=tentacleLocalToWorld(visualGrip(state.motion),x.e.rotation),rendered={x:x.e.location.x+visual.x,y:x.e.location.y+visual.y,z:x.e.location.z+visual.z};assert.ok(tentacleDistance(rendered,{...x.player.location,y:x.player.location.y+0.9})<1e-9);assert.ok(state.anchorError<1e-9);assert.ok(tentacleDistance({...x.player.location,y:x.player.location.y+0.9},tentacleGrip(x.e.location,x.e.rotation,state.motion))<1e-9);
 }}
 assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"releasing");states.push("releasing");assert.ok(tentacleDistance(start,x.player.location)>0.2);assert.equal(x.player.damage.length,3);
 assert.ok(x.player.damage.every(hit=>hit.amount===2));assert.equal(x.player.damage[1].tick-x.player.damage[0].tick,20);assert.equal(new Set(x.player.teleports.map(t=>t.tick)).size,x.player.teleports.length);
 const moves=x.player.teleports.length;x.tick(10);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"cooldown");states.push("cooldown");x.tick(29);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"cooldown");assert.equal(x.player.teleports.length,moves);
 x.tick();assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"idle");states.push("idle");assert.deepEqual(states,["grabbing","holding","releasing","cooldown","idle"]);assert.deepEqual(x.errors,[]);
});

await test("Creative movement and damage are separately configurable",async()=>{
 const x=await capture("Creative");x.holding(x.e);x.tick(10);assert.ok(x.player.teleports.length>0);assert.equal(x.player.damage.length,0);
 x.api.TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS=true;x.tick(10);assert.equal(x.player.damage.length,1);assert.equal(x.player.health.currentValue,20);
 const y=await host(),e=y.tentacle();y.player.mode="Creative";y.api.TENTACLE_GRAB.TARGET_CREATIVE_PLAYERS=false;y.tick(8);assert.equal(y.api.readTentacleGrabState(e.id)?.state,"idle");assert.equal(y.player.teleports.length,0);assert.deepEqual(y.errors,[]);
});

await test("release handles manual input, blocked movement, escape, dimension changes, death and removal",async()=>{
 for(const reason of ["manual","blocked","far","dimension","victim-death","tentacle-death","victim-remove","tentacle-remove","unloaded"]){
  const x=await capture();x.holding(x.e);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"holding");const moves=x.player.teleports.length;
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
 const pose={...TENTACLE_REST,pitch:45,extension:0.3};for(const entity of [a,b]){for(const[key,value]of Object.entries(pose))entity.properties.set(`decayed:tentacle_${key}`,value);entity.properties.set("decayed:tentacle_idle",0);x.emit("remove",{removedEntityId:entity.id});x.emit("spawn",{entity});}const firstTip=tentacleTip(a.location,a.rotation,pose),secondTip=tentacleTip(b.location,b.rotation,pose);x.player.location={...firstTip,y:firstTip.y-0.9};second.location={...secondTip,y:secondTip.y-0.9};x.tick(2);
 assert.equal(x.api.readTentacleGrabState(a.id)?.victimId,x.player.id);assert.equal(x.api.readTentacleGrabState(b.id)?.victimId,second.id);x.holding(a);x.holding(b);assert.ok(x.player.teleports.length&&second.teleports.length);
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
 const y=await capture();y.player.health.currentValue=2;y.holding(y.e);y.tick(10);assert.equal(y.player.damage.length,1);assert.equal(y.api.readTentacleGrabState(y.e.id)?.state,"releasing");const moves=y.player.teleports.length;y.tick(5);assert.equal(y.player.teleports.length,moves);assert.deepEqual(y.errors,[]);
});

const captureMob=async(headHeight=1.8,scale=1)=>{
 const x=await host(),e=x.tentacle(scale),mob=x.addMob();mob.headHeight=headHeight;x.player.location={x:100,y:70,z:100};
 const pose={...TENTACLE_REST,pitch:45,extension:0.3};for(const[key,value]of Object.entries(pose))e.properties.set(`decayed:tentacle_${key}`,value);e.properties.set("decayed:tentacle_idle",0);x.emit("remove",{removedEntityId:e.id});x.emit("spawn",{entity:e});
 const tip=tentacleTip(e.location,e.rotation,pose,e.scale);mob.location={...tip,y:tip.y-Math.max(0.1,headHeight*0.5)};x.tick(2);
 assert.equal(x.api.readTentacleGrabState(e.id)?.victimId,mob.id);return{...x,e,mob};
};

await test("mobs of different heights curl, stay attached, take damage and release",async()=>{
 for(const height of [0.4,1.8,4]){
  const x=await captureMob(height);x.holding(x.e);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"holding");assert.equal(x.api.readTentaclePose(x.cast(x.e)).curl,1);
  for(let i=0;i<40;i++){x.tick();const state=x.api.readTentacleGrabState(x.e.id)!;if(state.state==="holding"){
   const tip=tentacleGrip(x.e.location,x.e.rotation,state.motion),point={...x.mob.location,y:x.mob.location.y+Math.max(0.1,height*0.5)};assert.ok(tentacleDistance(tip,point)<1e-9);assert.ok(state.anchorError<1e-9);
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
 const y=await captureMob();y.holding(y.e);const moves=y.mob.teleports.length;y.mob.families.push("wither_storm");y.tick();assert.equal(y.api.readTentacleGrabState(y.e.id)?.state,"releasing");assert.equal(y.mob.teleports.length,moves);assert.equal(y.mob.damage.length,0);assert.deepEqual(y.errors,[]);
});

await test("held mobs release on blocked teleport, death, removal and dimension change",async()=>{
 for(const reason of ["blocked","death","remove","dimension"]){
  const x=await captureMob();x.holding(x.e);const moves=x.mob.teleports.length;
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
 const z=await captureMob();z.mob.health.currentValue=2;z.holding(z.e);z.tick(10);assert.equal(z.mob.damage.length,1);assert.equal(z.api.readTentacleGrabState(z.e.id)?.state,"releasing");assert.deepEqual(z.errors,[]);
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
 const x=await host(),e=x.tentacle(0.5);x.player.location={x:100,y:70,z:100};x.tick(20);assert.ok(e.writes>24&&e.writes<=80);
 x.player.location={x:40,y:70,z:0};x.visual();const state=x.api.readTentacleGrabState(e.id)!;assert.ok(tentacleDistance(x.particles.at(-1)!.position,tentacleTip(e.location,e.rotation,state.motion,e.scale,0,0,1))<1e-9);
 x.player.location={x:0,y:70,z:3};x.tick(5);assert.equal(x.api.readTentacleGrabState(e.id)?.idle,0);x.advance(x.system.currentTick+1);assert.equal(e.properties.get("decayed:tentacle_idle"),0);assert.deepEqual(x.errors,[]);
});

await test("each size scales reach, radius, FK hold and damage-release lifecycle, with one successful shake",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await capture("Survival",scale),physical=x.api.tentaclePhysics(x.cast(x.e));
  assert.equal(physical.range,14*scale);assert.equal(physical.radius,1.5*scale);assert.equal(physical.holdRise,3*scale);assert.equal(physical.breakDistance,8*scale);
  assert.equal(x.queries[0].maxDistance,physical.range);assert.equal(x.player.commands.length,0,"Detecting contact alone must not shake");
  x.holding(x.e);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"holding");assert.equal(x.api.readTentaclePose(x.cast(x.e)).curl,1);
  assert.deepEqual(x.player.commands,["camerashake add @s 0.25 0.45 positional"]);
  for(let i=0;i<40;i++){x.tick();const state=x.api.readTentacleGrabState(x.e.id)!;if(state.state==="holding"){
   const local=visualGrip(state.motion,scale),rendered=tentacleLocalToWorld(local,x.e.rotation),point={x:x.e.location.x+rendered.x,y:x.e.location.y+rendered.y,z:x.e.location.z+rendered.z};
   assert.ok(tentacleDistance(point,{...x.player.location,y:x.player.location.y+0.9})<1e-9);assert.equal(state.idle,0);
  }}
  assert.equal(x.player.commands.length,1);assert.equal(x.player.damage.length,3);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"releasing");
  x.tick(10);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"cooldown");x.tick(30);assert.equal(x.api.readTentacleGrabState(x.e.id)?.state,"idle");assert.deepEqual(x.errors,[]);
  const y=await captureMob(1.8,scale);y.holding(y.e);y.tick(10);assert.equal(y.api.readTentacleGrabState(y.e.id)?.state,"holding");assert.equal(y.mob.damage.length,1);assert.ok(y.mob.teleports.length>0);assert.deepEqual(y.errors,[]);
 }
});

await test("scaled ground targets are acquired by the visible distal chain and hold above the floor",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES))for(const axis of ["x","z"] as const)for(const sign of [-1,1]){
  const x=await host(),e=x.tentacle(scale);x.player.location={x:0,y:70,z:0,[axis]:6*scale};
  let captured=false;for(let i=0;i<180;i++){x.tick();const state=x.api.readTentacleGrabState(e.id)!;if(state.state==="grabbing"){captured=true;assert.ok(tentacleArticulation(e.location,e.rotation,state.motion,scale).slice(32).some(point=>point.y>=70.9&&tentacleDistance(point,{...x.player.location,y:70.9})<=1.5*scale));break;}}
  assert.ok(captured,JSON.stringify({scale,axis,sign,state:x.api.readTentacleGrabState(e.id)}));x.player.floor=70;x.holding(e);
  assert.equal(x.api.readTentacleGrabState(e.id)?.state,"holding");assert.ok(x.player.teleports.every(move=>move.position.y>=70));assert.equal(x.player.commands.length,1);assert.deepEqual(x.errors,[]);
 }
});

await test("blocked grabs never shake, command failures do not drop victims, and resizing releases safely",async()=>{
 const blocked=await capture();blocked.player.blocked=true;blocked.tick(6);assert.equal(blocked.player.commands.length,0);assert.equal(blocked.api.readTentacleGrabState(blocked.e.id)?.state,"releasing");assert.deepEqual(blocked.errors,[]);
 const failed=await capture();failed.player.shakeFails=true;failed.holding(failed.e);assert.equal(failed.player.commands.length,1);assert.equal(failed.api.readTentacleGrabState(failed.e.id)?.state,"holding");assert.equal(failed.errors.length,1);
 const resized=await capture();resized.holding(resized.e);const moves=resized.player.teleports.length;resized.e.scale=0.5;resized.tick();assert.equal(resized.api.readTentacleGrabState(resized.e.id)?.state,"releasing");assert.equal(resized.player.teleports.length,moves);assert.deepEqual(resized.errors,[]);
});

await test("mixed sizes remain independent, debug distances scale, and punching preserves controls",async()=>{
 const x=await host(),a=x.tentacle(1),b=x.tentacle(0.5),second=x.addPlayer();b.location={x:25,y:70,z:0};
 const pose={...TENTACLE_REST,pitch:45,extension:0.3};
 for(const e of [a,b]){for(const[key,value]of Object.entries(pose))e.properties.set(`decayed:tentacle_${key}`,value);e.properties.set("decayed:tentacle_idle",0);x.emit("remove",{removedEntityId:e.id});x.emit("spawn",{entity:e});}
 const at=tentacleTip(a.location,a.rotation,pose,a.scale),bt=tentacleTip(b.location,b.rotation,pose,b.scale);x.player.location={...at,y:at.y-0.9};second.location={...bt,y:bt.y-0.9};x.tick(2);x.holding(a);x.holding(b);
 assert.equal(x.api.readTentacleGrabState(a.id)?.victimId,x.player.id);assert.equal(x.api.readTentacleGrabState(b.id)?.victimId,second.id);
 assert.equal(x.player.commands.length,1);assert.equal(second.commands.length,1);assert.equal(x.api.readTentacleGrabState(b.id)?.scale,0.5);
 x.emit("script",{id:"decayed:tentacle_debug",message:"details",sourceEntity:second});x.visual();
 const tip=tentacleTip(b.location,b.rotation,x.api.readTentacleGrabState(b.id)!.motion,b.scale);
 assert.ok(x.particles.some(p=>p.id==="decayed_debug:path"&&Math.abs(tentacleDistance(p.position,tip)-0.75)<1e-9));
 x.emit("script",{id:"decayed:tentacle_read",message:"",sourceEntity:second});assert.match(second.messages.at(-1)!,/scale=0.50 state=holding attack=grab grabProgress=0.00 yaw=.*pitch=.*curl=.*extension=.*tip=.*grabRadius=0.75 targetDistance=/);
 const yaw=x.api.readTentaclePose(x.cast(b)).yaw;x.player.location={x:b.location.x+3,y:70,z:0};x.hurt(b);assert.notEqual(x.api.readTentaclePose(x.cast(b)).yaw,yaw);assert.equal(x.api.readTentaclePose(x.cast(a)).curl,1);assert.deepEqual(x.errors,[]);
 for(const scale of Object.values(TENTACLE_SCALES)){
  const y=await capture("Survival",scale);y.api.TENTACLE_GRAB.GRAB_TIP_OFFSET={x:0.2,y:0.1,z:-0.15};y.holding(y.e);y.tick();
  const state=y.api.readTentacleGrabState(y.e.id)!,offset=tentacleLocalToWorld({x:0.2*scale,y:0.1*scale,z:-0.15*scale},y.e.rotation),base=tentacleGrip(y.e.location,y.e.rotation,state.motion,scale);
  assert.ok(tentacleDistance(state.anchor!,{x:base.x+offset.x,y:base.y+offset.y,z:base.z+offset.z})<1e-9);
  const yawBefore=y.api.readTentaclePose(y.cast(y.e)).yaw;y.player.location={x:y.e.location.x+3,y:y.e.location.y,z:y.e.location.z};y.hurt(y.e);
  assert.notEqual(y.api.readTentaclePose(y.cast(y.e)).yaw,yawBefore);assert.deepEqual(y.errors,[]);
 }
});

await test("six physical FK samples match the exact tip and tiny client waves stay inside clearance",()=>{
 for(const scale of Object.values(TENTACLE_SCALES))for(const yaw of [-80,0,70])for(const pitch of [-20,35,80]){
  const pose={yaw,pitch,curl:0.3,extension:0.65},origin={x:0,y:70,z:0},rotation={x:0,y:40};
  for(const search of [0,1]){
   const joints=tentacleJoints(origin,rotation,pose,scale,search);assert.equal(joints.length,6);assert.ok(tentacleDistance(joints[5],tentacleTip(origin,rotation,pose,scale,0,0,search))<1e-9);
  }
  const physical=tentacleTip({x:0,y:0,z:0},{x:0,y:0},pose,scale,0,0,1);
  for(const time of [0,73,290,479])assert.ok(tentacleDistance(physical,visualTip(pose,scale,time,1))<0.15*scale,"Client-only wobble stays within physical clearance");
 }
});

await test("open idle searches visibly, retracts irregularly, retains inertia and differs per entity",async()=>{
 const x=await host(),a=x.tentacle(),b=x.tentacle();b.location={x:30,y:70,z:0};x.player.location={x:100,y:70,z:100};
 const snapshots:{a:TentaclePose;b:TentaclePose}[]=[];
 for(let i=0;i<200;i++){x.tick();if(i%4===0)snapshots.push({a:x.api.readTentaclePose(x.cast(a)),b:x.api.readTentaclePose(x.cast(b))});}
 assert.ok(Math.max(...snapshots.map(p=>p.a.yaw))-Math.min(...snapshots.map(p=>p.a.yaw))>25);
 assert.ok(Math.max(...snapshots.map(p=>p.a.extension))-Math.min(...snapshots.map(p=>p.a.extension))>0.15);
 assert.ok(snapshots.some(p=>Math.abs(p.a.yaw-p.b.yaw)>10));assert.ok(snapshots.every(p=>p.a.curl<=0.4));
 assert.ok(a.writes>204&&a.writes<=800&&b.writes>204&&b.writes<=800);assert.deepEqual(x.errors,[]);
 const state=x.api.createTentacleTerrain("inertia-test"),pose={yaw:0,pitch:0,curl:0,extension:1},desired={...pose,yaw:80,extension:0.3};
 const result=x.api.resolveTentacleTerrain(x.cast(a),state,pose,desired,pose,x.system.currentTick,1,0,0);assert.ok(result.pose.yaw>0&&result.pose.yaw<4);assert.ok(result.pose.extension>0.9);
});

await test("walls and overhangs reject blocked poses and select tested local alternatives within the probe cap",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES))for(const surface of ["wall","overhang"]){
  const x=await host(),e=x.tentacle(scale),state=x.api.createTentacleTerrain(surface),pose={yaw:0,pitch:0,curl:0,extension:1};
  x.api.resolveTentacleTerrain(x.cast(e),state,pose,pose,pose,100,1,0,0,true);
  const desired={...pose,yaw:surface==="wall"?65:0,pitch:surface==="wall"?30:65,extension:0.8},tip=tentacleTip(e.location,e.rotation,desired,scale);
  const path=tentacleJoints(e.location,e.rotation,desired,scale),mid={x:(path[2].x+path[3].x)/2,y:(path[2].y+path[3].y)/2,z:(path[2].z+path[3].z)/2};
  if(surface==="wall")x.solids.push({min:{x:2.5*scale,y:70,z:2.2*scale},max:{x:3*scale,y:100,z:3.3*scale}});
  else x.solids.push({min:{x:-4*scale,y:mid.y,z:mid.z-0.4*scale},max:{x:4*scale,y:mid.y+0.5*scale,z:mid.z+0.4*scale}});
  x.advance(102);const result=x.api.resolveTentacleTerrain(x.cast(e),state,pose,desired,pose,102,1,0,0,true);
  assert.ok(state.blocked,JSON.stringify({scale,surface,tip,mid,state}));
  assert.ok(state.probes.some(p=>p.hit));assert.ok(state.probes.length<=24);assert.ok(x.rays.filter(ray=>ray.tick===102).length<=24);
  assert.ok(result.accepted&&state.avoidance!=="retract/search",JSON.stringify({scale,surface,avoidance:state.avoidance,result}));
  assert.ok(state.probes.some(ray=>ray.kind.startsWith(state.avoidance)));assert.ok(tentacleDistance(state.desiredTip!,state.correctedTip!)>0.01);assert.deepEqual(x.errors,[]);
 }
});

await test("ground-aware search samples uneven surfaces and all collision lengths scale",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await host(),e=x.tentacle(scale),state=x.api.createTentacleTerrain("ground"),pose={...TENTACLE_REST};
  x.solids.push({min:{x:-30,y:65,z:-30},max:{x:30,y:70,z:30}},{min:{x:-5,y:70,z:-5},max:{x:5,y:71,z:5}});
  const desired=x.api.searchingTentaclePose(x.cast(e),state,pose,100,0);
  assert.ok(state.ground);assert.ok(state.intent!.y>=state.ground!.y+0.5*scale);assert.equal(state.probes[0].kind,"ground");assert.ok(Math.abs(tentacleDistance(state.probes[0].from,state.probes[0].to)-14*scale)<1e-9);
  x.api.resolveTentacleTerrain(x.cast(e),state,pose,desired,pose,100,1,1,0);assert.ok(state.probes.length<=24);assert.ok(x.rays.length<=24);assert.deepEqual(x.errors,[]);
 }
});

await test("thickness probes admit a small tentacle through a gap that blocks the large variant",async()=>{
 const pose={yaw:0,pitch:0,curl:0,extension:1};
 for(const scale of [1,0.5]){
  const x=await host(),e=x.tentacle(scale),state=x.api.createTentacleTerrain("gap"),joints=tentacleJoints(e.location,e.rotation,pose,scale),tip=joints[5],start=joints[4];
  const direction={x:tip.x-start.x,y:tip.y-start.y,z:tip.z-start.z},horizontal=Math.hypot(direction.x,direction.z)||1;
  const offset={x:-direction.z/horizontal*0.35*0.707,y:-0.35*0.707,z:direction.x/horizontal*0.35*0.707};
  const midpoint={x:(start.x+tip.x)/2+offset.x,y:(start.y+tip.y)/2+offset.y,z:(start.z+tip.z)/2+offset.z};
  x.solids.push({min:{x:midpoint.x-0.04,y:midpoint.y-0.04,z:midpoint.z-0.04},max:{x:midpoint.x+0.04,y:midpoint.y+0.04,z:midpoint.z+0.04}});
  x.api.resolveTentacleTerrain(x.cast(e),state,pose,pose,pose,100,1,0,0,true);
  assert.equal(state.blocked,scale===1,JSON.stringify({scale,probes:state.probes}));assert.ok(state.probes.length<=24);assert.deepEqual(x.errors,[]);
 }
});

await test("terrain failures, unloaded chunks and scheduler pressure keep probes bounded",async()=>{
 const x=await host(),e=x.tentacle(),state=x.api.createTentacleTerrain("bounded"),pose={...TENTACLE_REST};x.dimension.loaded=false;
 const result=x.api.resolveTentacleTerrain(x.cast(e),state,pose,{...pose,yaw:80},pose,100,1,0,0);
 assert.equal(result.accepted,false);assert.equal(x.rays.length,0);assert.ok(state.probes.some(ray=>ray.unknown));assert.ok(state.probes.length<=24);
 x.dimension.loaded=true;x.player.location={x:100,y:70,z:100};x.pressure.value=2;x.tick(32);
 assert.ok(e.writes>20&&e.writes<=128);const counts=new Map<number,number>();for(const ray of x.rays)counts.set(ray.tick,(counts.get(ray.tick)??0)+1);assert.ok([...counts.values()].every(count=>count<=18));assert.deepEqual(x.errors,[]);
});

await test("terrain debug particles show measured rays, FK samples, desired and accepted tips",async()=>{
 const x=await host(),e=x.tentacle();x.player.location={x:40,y:70,z:0};x.tick(8);
 const state=x.api.readTentacleGrabState(e.id)!;assert.equal(state.terrain.joints.length,6);assert.ok(state.terrain.rays.length>0);
 x.emit("script",{id:"decayed:tentacle_debug",message:"details",sourceEntity:x.player});x.visual();
 for(const point of tentacleArticulation(e.location,e.rotation,state.motion,e.scale,state.idle))assert.ok(x.particles.some(p=>p.id==="decayed_debug:node"&&tentacleDistance(p.position,point)<1e-9));
 x.player.location={x:1,y:70,z:0};x.emit("script",{id:"decayed:tentacle_read",message:"",sourceEntity:x.player});assert.match(x.player.messages.at(-1)!,/probes=\d+ blocked=[01] avoidance=/);assert.deepEqual(x.errors,[]);
});

await test("contact probes prevent grabs through a thin wall even inside the grab radius",async()=>{
 const x=await host(),e=x.tentacle(),pose={...TENTACLE_REST,pitch:45,extension:0.3};
 for(const[key,value]of Object.entries(pose))e.properties.set(`decayed:tentacle_${key}`,value);e.properties.set("decayed:tentacle_idle",0);x.emit("remove",{removedEntityId:e.id});x.emit("spawn",{entity:e});
 const tip=tentacleTip(e.location,e.rotation,pose);x.player.location={x:tip.x+0.8,y:tip.y-0.9,z:tip.z};
 x.solids.push({min:{x:tip.x+0.3,y:tip.y-0.3,z:tip.z-0.3},max:{x:tip.x+0.5,y:tip.y+0.3,z:tip.z+0.3}});
 x.tick(2);assert.notEqual(x.api.readTentacleGrabState(e.id)?.state,"grabbing");assert.equal(x.player.commands.length,0);assert.equal(x.player.teleports.length,0);
 assert.ok(x.api.readTentacleGrabState(e.id)!.terrain.rays.some(ray=>ray.kind==="grab-contact"&&ray.hit));assert.deepEqual(x.errors,[]);
});

await test("pursuit attempts local avoidance at a low wall, then still grabs after clearance",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await host(),e=x.tentacle(scale);x.api.TENTACLE_GRAB.GRAB_RADIUS=0.01;x.player.location={x:6*scale,y:70,z:0};
  x.solids.push({min:{x:2.5*scale,y:70,z:-1.2*scale},max:{x:3.5*scale,y:72*scale+70*(1-scale),z:1.2*scale}});
  let blocked=0,avoided=0;
  for(let i=0;i<120;i++){x.tick();const state=x.api.readTentacleGrabState(e.id)!;if(state.terrain.blocked)blocked++;if(state.terrain.avoidance!=="none"&&state.terrain.avoidance!=="retract/search")avoided++;if(state.state==="grabbing")break;}
  assert.ok(blocked>0&&avoided>0,JSON.stringify({scale,blocked,avoided,state:x.api.readTentacleGrabState(e.id)}));assert.ok(x.api.readTentacleGrabState(e.id)?.targetId===x.player.id||x.api.readTentacleGrabState(e.id)?.victimId===x.player.id);
  for(const count of new Set(x.rays.map(ray=>ray.tick)))assert.ok(x.rays.filter(ray=>ray.tick===count).length<=24);
  x.solids.length=0;x.api.TENTACLE_GRAB.GRAB_RADIUS=1.5;let grabbed=false;for(let i=0;i<180;i++){x.tick();if(["grabbing","holding"].includes(x.api.readTentacleGrabState(e.id)!.state)){grabbed=true;break;}}
  assert.ok(grabbed);x.holding(e);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"holding");assert.equal(x.player.commands.length,1);assert.deepEqual(x.errors,[]);
 }
});

await test("idle responds repeatedly to walls, overhangs and uneven ground without unbounded scans",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await host(),e=x.tentacle(scale);x.player.location={x:40,y:70,z:0};
  x.solids.push({min:{x:-30,y:65,z:-30},max:{x:30,y:70,z:30}},{min:{x:2.5*scale,y:70,z:-4*scale},max:{x:3.5*scale,y:80*scale+70*(1-scale),z:4*scale}},{min:{x:-4*scale,y:76*scale+70*(1-scale),z:4*scale},max:{x:4*scale,y:77*scale+70*(1-scale),z:9*scale}});
  const poses:TentaclePose[]=[];let blocked=0,avoided=0;
  for(let i=0;i<120;i++){x.tick();if(i%4===0){const state=x.api.readTentacleGrabState(e.id)!;poses.push(x.api.readTentaclePose(x.cast(e)));if(state.terrain.blocked)blocked++;if(state.terrain.avoidance!=="none"&&state.terrain.avoidance!=="retract/search")avoided++;}}
  assert.ok(blocked>0&&avoided>0,JSON.stringify({scale,blocked,avoided,pose:poses.at(-1),terrain:x.api.readTentacleGrabState(e.id)?.terrain}));assert.ok(poses.some(p=>tentacleDistance({x:p.yaw,y:p.pitch,z:p.extension},{x:poses[0].yaw,y:poses[0].pitch,z:poses[0].extension})>5));
  for(const tick of new Set(x.rays.map(ray=>ray.tick)))assert.ok(x.rays.filter(ray=>ray.tick===tick).length<=24);assert.deepEqual(x.errors,[]);
 }
});

await test("failed native rays stay conservative, and unreachable targets keep receiving bounded avoidance attempts",async()=>{
 const failed=await host(),e=failed.tentacle(),state=failed.api.createTentacleTerrain("ray-error"),pose={...TENTACLE_REST};
 failed.dimension.getBlockFromRay=()=>{throw new Error("Native ray failed");};
 const result=failed.api.resolveTentacleTerrain(failed.cast(e),state,pose,{...pose,yaw:80},pose,100,1,0,0);
 assert.equal(result.accepted,false);assert.ok(state.probes.every(ray=>ray.unknown));assert.ok(failed.errors.length>0&&failed.errors.length<=24);
 const x=await host(),tentacle=x.tentacle();x.player.location={x:6,y:70,z:0};
 x.solids.push({min:{x:2,y:65,z:-30},max:{x:3,y:110,z:30}});
 let blocked=0,attempted=0;for(let i=0;i<100;i++){x.tick();const current=x.api.readTentacleGrabState(tentacle.id)!;if(current.terrain.blocked)blocked++;if(current.terrain.rays.some(ray=>/left|right|up|down|retract/.test(ray.kind)))attempted++;}
 assert.ok(blocked>0&&attempted>10);assert.equal(x.player.teleports.length,0);assert.equal(x.player.commands.length,0);assert.equal(x.api.readTentacleGrabState(tentacle.id)?.targetId,x.player.id);
 for(const tick of new Set(x.rays.map(ray=>ray.tick)))assert.ok(x.rays.filter(ray=>ray.tick===tick).length<=24);assert.deepEqual(x.errors,[]);
});

await test("idle base stays anchored while downstream waves and searching controls travel independently",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  for(const ticks of [0,80,170,360]){
   const pose={yaw:70,pitch:50,curl:0.4,extension:0.1};
   assert.deepEqual(tentacleBoneRotation(pose,0,ticks,1),{x:0,y:0,z:0});
   const distal=TENTACLE_CHAIN.slice(2).map((_,index)=>tentacleBoneRotation(pose,index+2,ticks,1));
   assert.ok(distal.filter(rotation=>Math.abs(rotation.z)>0.001).length>45);
  }
  const x=await host(),e=x.tentacle(scale),initial={...e.rotation};x.player.location={x:100,y:70,z:100};x.tick(100);
  assert.deepEqual(e.rotation,initial);assert.deepEqual(x.errors,[]);
 }
});

await test("all 58 articulation points agree with the exact FK tip and coarse samples",()=>{
 for(const scale of Object.values(TENTACLE_SCALES))for(const search of [0,1])for(const pose of [TENTACLE_REST,{yaw:90,pitch:-90,curl:1,extension:0}]){
  const origin={x:12,y:70,z:25},rotation={x:15,y:123},all=tentacleArticulation(origin,rotation,pose,scale,search),coarse=tentacleJoints(origin,rotation,pose,scale,search);
  assert.equal(all.length,59);
  for(const[index,joint]of [0,12,24,36,48,58].entries())assert.ok(tentacleDistance(all[joint],coarse[index])<1e-9);
  for(let index=0;index<58;index++)assert.ok(Math.abs(tentacleDistance(all[index],all[index+1])-TENTACLE_CHAIN[index].length*TENTACLE_MODEL_SCALE*scale/16)<1e-9);
 }
});

await test("distributed angular bounds and reduced curl prevent the previous concentrated fold",()=>{
 for(const yaw of [-90,0,90])for(const pitch of Array.from({length:61},(_,index)=>index*3-90))for(const curl of [0,0.3,0.55,0.7,1])for(const extension of [0,0.5,1]){
  const pose={yaw,pitch,curl,extension};let consecutive=0;
  for(let index=0;index<58;index++){
   const rotation=tentacleBoneRotation(pose,index);
   assert.ok(Math.abs(rotation.y)<=TENTACLE_CHAIN[index].limit&&Math.abs(rotation.z)<=TENTACLE_CHAIN[index].limit);
   consecutive=Math.abs(rotation.y)>=TENTACLE_CHAIN[index].limit-1e-6?consecutive+1:0;
   if(curl<0.8)assert.ok(consecutive<3,JSON.stringify({pose,index,consecutive}));
  }
 }
 const steering=TENTACLE_CHAIN.filter(segment=>segment.bend>0);
 assert.equal(steering.length,13);assert.ok(steering[0].bend<0.5);
 assert.equal(TENTACLE_CHAIN.filter(segment=>segment.contract<0).length,24);
 assert.equal(TENTACLE_CHAIN.filter(segment=>segment.contract>0).length,24);
});

await test("waypoints are bounded, tested, temporary and cleared when the direct obstruction disappears",async()=>{
 const x=await host(),e=x.tentacle(),state=x.api.createTentacleTerrain("route"),pose={...TENTACLE_REST,extension:1},target={x:0,y:80,z:8};
 x.solids.push({min:{x:-0.5,y:73,z:3},max:{x:0.5,y:75,z:4}});
 const points=x.api.routeTentacle(x.cast(e),state,target,pose,100);
 assert.ok(points.length>0&&points.length<=2,JSON.stringify(state));assert.ok(state.probes.some(ray=>ray.kind==="route/direct"&&ray.hit));
 assert.ok(state.probes.length<=24);
 x.solids.length=0;x.api.routeTentacle(x.cast(e),state,target,pose,102);assert.equal(state.waypoints.length,0);
 assert.deepEqual(x.errors,[]);
});

await test("distal contact captures a target even when the endpoint is outside grab range",async()=>{
 const x=await host(),e=x.tentacle(),pose={yaw:0,pitch:45,curl:0.55,extension:0.3};
 for(const[key,value]of Object.entries(pose))e.properties.set(`decayed:tentacle_${key}`,value);e.properties.set("decayed:tentacle_idle",0);x.emit("remove",{removedEntityId:e.id});x.emit("spawn",{entity:e});
 const points=tentacleArticulation(e.location,e.rotation,pose),point=points.slice(32,57).find(point=>tentacleDistance(point,points[58])>2&&tentacleDistance(point,e.location)<13)!;
 assert.ok(point);x.player.location={...point,y:point.y-0.9};assert.ok(tentacleDistance(points[58],point)>x.api.TENTACLE_GRAB.GRAB_RADIUS);
 x.tick(2);assert.equal(x.api.readTentacleGrabState(e.id)?.state,"grabbing");x.holding(e);
 const state=x.api.readTentacleGrabState(e.id)!;assert.equal(state.attached,true);assert.ok(tentacleDistance(state.anchor!,tentacleTip(e.location,e.rotation,state.motion))>0.5);
 assert.deepEqual(x.errors,[]);
});

await test("native idle updates keep interpolating between intent solves despite external scheduler pressure",async()=>{
 const x=await host(),e=x.tentacle();x.player.location={x:100,y:70,z:100};x.pressure.value=3;
 x.tick(4);const before=e.writes,pose=x.api.readTentaclePose(x.cast(e));x.tick();const after=x.api.readTentaclePose(x.cast(e));
 assert.ok(e.writes>before);assert.notDeepEqual(after,pose);assert.deepEqual(x.lanes,["gameplay","visual"]);assert.deepEqual(x.errors,[]);
});

await test("committed grab curls further while ordinary reach retains its anti-fold bounds",()=>{
 const base={yaw:0,pitch:0,extension:1},reach=TENTACLE_CHAIN.reduce((sum,_,index)=>sum+Math.abs(tentacleBoneRotation({...base,curl:0.55},index).y),0),closed=TENTACLE_CHAIN.reduce((sum,_,index)=>sum+Math.abs(tentacleBoneRotation({...base,curl:1},index).y),0);
 assert.ok(reach<=180);assert.ok(closed>250&&closed<=300);
 for(const scale of Object.values(TENTACLE_SCALES)){const pose={...base,curl:1};assert.ok(tentacleDistance(tentacleGrip({x:0,y:0,z:0},{x:0,y:0},pose,scale),visualGrip(pose,scale))<1e-9);}
});

await test("weighted attack selection is centralized and selected once per attack cycle",async()=>{
 const x=await host();x.api.TENTACLE_ATTACK.SLAM_WEIGHT=0.65;
 assert.equal(x.api.chooseTentacleAttack(0),"grab");assert.equal(x.api.chooseTentacleAttack(0.34),"grab");
 assert.equal(x.api.chooseTentacleAttack(0.35),"slam");assert.equal(x.api.chooseTentacleAttack(0.99),"slam");
 x.api.TENTACLE_ATTACK.GRAB_WEIGHT=0;const e=x.tentacle();x.player.location={x:0,y:70,z:6};x.tick();
 assert.equal(x.api.readTentacleGrabState(e.id)?.attack,"slam");x.api.TENTACLE_ATTACK.GRAB_WEIGHT=1;x.api.TENTACLE_ATTACK.SLAM_WEIGHT=0;x.tick(8);
 assert.equal(x.api.readTentacleGrabState(e.id)?.attack,"slam");assert.deepEqual(x.errors,[]);
});

await test("grab closing delays movement and bounds each attachment step until the visual FK arrives",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await capture("Survival",scale),at=x.system.currentTick;let last={...x.player.location},attached=false;
  x.tick(4);assert.equal(x.player.teleports.length,0);assert.equal(x.api.readTentacleGrabState(x.e.id)?.attached,false);
  for(let i=0;i<100;i++){
   const before=x.api.readTentacleGrabState(x.e.id)!;x.tick();const state=x.api.readTentacleGrabState(x.e.id)!;
   if(!before.attached)assert.ok(tentacleDistance(last,x.player.location)<=x.api.TENTACLE_ATTACK.ATTACH_STEP*scale+1e-9);
   last={...x.player.location};
   if(state.attached){
    attached=true;assert.ok(x.system.currentTick-at>=TENTACLE_TIMING.CLOSE);
    assert.ok(state.anchorError<x.api.TENTACLE_ATTACK.ARRIVAL_ERROR*scale);
    assert.ok(state.tipError<x.api.TENTACLE_ATTACK.ARRIVAL_ERROR*scale);
    const local=visualGrip(state.motion,scale),world=tentacleLocalToWorld(local,x.e.rotation),visual={x:x.e.location.x+world.x,y:x.e.location.y+world.y,z:x.e.location.z+world.z};
    assert.ok(tentacleDistance(visual,state.anchor!)<1e-9);break;
   }
  }
  assert.ok(attached);assert.deepEqual(x.errors,[]);
 }
});

const slam=async(scale=1)=>{
 const x=await host(),e=x.tentacle(scale);x.api.TENTACLE_ATTACK.GRAB_WEIGHT=0;x.api.TENTACLE_ATTACK.SLAM_WEIGHT=1;
 x.player.location={x:0,y:70,z:6*scale};return{...x,e};
};
await test("slam visibly winds up, strikes, impacts once and recovers at all scales",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await slam(scale),seen=new Set<string>(),trajectory:{x:number;y:number;z:number}[]=[];let impactTick=0;
  for(let i=0;i<100;i++){
   x.tick();const state=x.api.readTentacleGrabState(x.e.id)!;seen.add(state.state);
   trajectory.push(tentacleTip(x.e.location,x.e.rotation,state.motion,scale));
   if(state.impact&&!impactTick)impactTick=x.system.currentTick;
   if(state.state==="cooldown")break;
  }
  assert.deepEqual([...seen],["slam_windup","slam_strike","slam_follow","slam_recover","cooldown"],JSON.stringify({state:x.api.readTentacleGrabState(x.e.id),damage:x.player.damage}));
  assert.equal(x.player.damage.length,1);assert.equal(x.player.damage[0].amount,6);assert.equal(x.player.damage[0].tick,impactTick);
  assert.equal(x.player.knockbacks.length,1);assert.equal(x.player.commands.length,1);assert.equal(x.sounds.length,1);
  const state=x.api.readTentacleGrabState(x.e.id)!;assert.ok(state.slamTrajectory.length>1&&state.slamTrajectory.length<=12);
  assert.ok(trajectory.some(point=>point.y>72*scale+70*(1-scale)));assert.equal(x.player.teleports.length,0);assert.deepEqual(x.errors,[]);
 }
});

await test("slam impacts terrain before the victim and cannot damage through the blocking wall",async()=>{
 const x=await slam(),wall={min:{x:-8,y:72,z:3},max:{x:8,y:73,z:12}};x.solids.push(wall);
 for(let i=0;i<100;i++){x.tick();if(x.api.readTentacleGrabState(x.e.id)?.state==="cooldown")break;}
 assert.equal(x.player.damage.length,0,JSON.stringify(x.api.readTentacleGrabState(x.e.id)));assert.equal(x.player.teleports.length,0);
 const state=x.api.readTentacleGrabState(x.e.id)!;
 assert.ok(state.impact,JSON.stringify(state));assert.ok(state.impact.y>wall.max.y);assert.equal(x.sounds.length,1);
 assert.ok(state.terrain.rays.every(ray=>!ray.unknown));assert.deepEqual(x.errors,[]);
});

await test("local articulation routes past a single low block without removing the obstacle",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await host(),e=x.tentacle(scale);x.player.location={x:6*scale,y:70,z:0};
  x.solids.push({min:{x:2.5*scale,y:70,z:-0.5*scale},max:{x:3.5*scale,y:71*scale+70*(1-scale),z:0.5*scale}});
  let grabbed=false,routed=false;
  for(let i=0;i<250;i++){x.tick();const state=x.api.readTentacleGrabState(e.id)!;if(state.terrain.waypoints.length)routed=true;if(state.victimId){grabbed=true;break;}}
  assert.ok(grabbed&&routed,JSON.stringify({scale,grabbed,routed,state:x.api.readTentacleGrabState(e.id)}));assert.deepEqual(x.errors,[]);
 }
});

await test("all scale variants reach through a simple two-block gap with clear FK points",async()=>{
 for(const scale of Object.values(TENTACLE_SCALES)){
  const x=await host(),e=x.tentacle(scale);x.player.location={x:6*scale,y:70,z:0};
  for(const sign of [-1,1])x.solids.push({min:{x:2.5*scale,y:70,z:(sign<0?-2:0.7)*scale},max:{x:3.5*scale,y:75*scale+70*(1-scale),z:(sign<0?-0.7:2)*scale}});
  let grabbed=false;
  for(let i=0;i<250;i++){x.tick();if(x.api.readTentacleGrabState(e.id)?.victimId){grabbed=true;break;}}
  assert.ok(grabbed,JSON.stringify({scale,state:x.api.readTentacleGrabState(e.id)}));
  const state=x.api.readTentacleGrabState(e.id)!;
  for(const point of tentacleArticulation(e.location,e.rotation,state.motion,scale))for(const box of x.solids)assert.ok(point.x<box.min.x||point.x>box.max.x||point.y<box.min.y||point.y>box.max.y||point.z<box.min.z||point.z>box.max.z);
  assert.deepEqual(x.errors,[]);
 }
});
