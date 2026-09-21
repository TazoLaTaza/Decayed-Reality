import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { build } from "esbuild";

const read=(p:string)=>JSON.parse(readFileSync(p,"utf8"));
const hash=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const files=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(`${dir}/${e.name}`):e.name.endsWith(".json")?[`${dir}/${e.name}`]:[]);
const rp="Decayed_Reality_RP/",fixture=read("scripts/fixtures/tentacle-animation-ownership.json");
const client=read(rp+"entity/wither_storm/wither_storm.json")["minecraft:client_entity"].description;
const bp=read("Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json")["minecraft:entity"];
const animations=new Map<string,any>(),controllers=new Map<string,any>(),duplicates:string[]=[];
const definitions=new Map<string,string[]>();
// These five animations are supplied by Minecraft's vanilla Ender Dragon resource pack.
const vanilla=new Set(["setup","jaw_movement","neck_head_movement","wings_limbs_movement","tail_movement"].map(name=>`animation.ender_dragon.${name}`));
for(const dir of ["animations","animation_controllers"])for(const p of files(rp+dir)){
 const j=read(p),target=dir==="animations"?animations:controllers;
 for(const[id,value]of Object.entries(j[dir]||{})){if(target.has(id))duplicates.push(id);target.set(id,value);definitions.set(id,[...definitions.get(id)||[],p]);}
}
const children=(c:any)=>Object.values(c.states).flatMap((s:any)=>(s.animations||[]).flatMap((x:any)=>typeof x==="string"?[x]:Object.keys(x)));
const reachable=(short:string,seen=new Set<string>()):Set<string>=>{
 const id=client.animations[short];assert.ok(id,`Missing alias ${short}`);if(seen.has(id))return seen;seen.add(id);
 if(controllers.has(id))for(const child of children(controllers.get(id)))reachable(child,seen);
 else assert.ok(animations.has(id)||vanilla.has(id),`Missing animation ${id}`);
 return seen;
};
const descendants=new Map<string,Set<string>>(fixture.owners.map((o:any)=>[o.name,new Set(Object.values(o.bones) as string[])]));

const object=(value:any)=>!!value&&typeof value==="object"&&!Array.isArray(value);
const animationSchema=(a:any,id:string)=>{
 assert.ok(object(a),id);
 if("bones" in a){assert.ok(object(a.bones)&&Object.keys(a.bones).length>0,`${id}: empty or invalid bones`);for(const bone of Object.keys(a.bones))assert.match(bone,/^[a-zA-Z0-9_.-]+$/);}
};
const stateSchema=(s:any,id:string)=>{
 assert.ok(object(s),id);
 if("animations" in s){assert.ok(Array.isArray(s.animations)&&s.animations.length>0,`${id}: empty or invalid animations`);for(const a of s.animations)assert.ok(typeof a==="string"&&a.length>0||object(a)&&Object.keys(a).length===1&&Object.values(a).every(v=>typeof v==="string"||typeof v==="number"),id);}
 if("transitions" in s){assert.ok(Array.isArray(s.transitions),id);for(const t of s.transitions)assert.ok(object(t)&&Object.keys(t).length===1&&Object.values(t).every(v=>typeof v==="string"||typeof v==="number"),id);}
 for(const key of ["on_entry","on_exit"])if(key in s)assert.ok(Array.isArray(s[key])&&s[key].every((v:any)=>typeof v==="string"),id);
 if("variables" in s)assert.ok(object(s.variables),id);
 if("blend_transition" in s)assert.ok(typeof s.blend_transition==="number"&&s.blend_transition>=0,id);
};
await test("Bedrock rejects empty bones and empty controller animation lists",()=>{
 assert.throws(()=>animationSchema({bones:{}},"reproduction"),/empty or invalid bones/);
 assert.throws(()=>stateSchema({animations:[]},"reproduction"),/empty or invalid animations/);
 for(const[id,a]of animations)animationSchema(a,id);
 for(const[id,c]of controllers)if(id.includes(".tentacles.")||id.startsWith("controller.animation.wither_storm.")){
  assert.ok(object(c.states)&&Object.keys(c.states).length>0,id);assert.ok((c.initial_state||"default") in c.states,id);
  for(const[name,s]of Object.entries(c.states))stateSchema(s,`${id}:${name}`);
 }
});

await test("every owner and extracted destination has its expected file, payload and live caller",()=>{
 const invoked=new Set(client.scripts.animate.flatMap((a:any)=>typeof a==="string"?[a]:Object.keys(a)));
 for(const short of invoked)reachable(short as string);
 for(const owner of fixture.owners){
  const alias=`t_${owner.name}_owner_c`,id=`controller.animation.wither_storm.tentacles.${owner.name}.owner`;
  assert.equal(client.animations[alias],id);assert.ok(invoked.has(alias),alias);
  assert.deepEqual(definitions.get(id),[`${rp}animation_controllers/wither_storm/tentacles/${owner.name}.json`]);
  const refs=reachable(alias);
  for(const e of fixture.evidence)for(const part of e.parts.filter((p:any)=>p.owner===owner.name)){
   const short=owner.animations[e.alias],a=animations.get(part.id);
   assert.equal(client.animations[short],part.id);assert.ok(refs.has(part.id),`Uncalled ${part.id}`);
   const form=e.alias==="devour_phase_idle"?"devour":owner.name.startsWith("destroyer_")?"destroyer":owner.name.startsWith("procedural_")?"procedural":"shared";
   assert.deepEqual(definitions.get(part.id),[`${rp}animations/wither_storm/tentacles/${form}/motion.animation.json`]);
   assert.ok(a&&Object.values(a.bones||{}).some((b:any)=>["position","rotation","scale"].some(k=>k in b)),`Empty owner payload ${part.id}`);
   assert.deepEqual(Object.keys(a.bones).sort(),Object.values(part.bones).map((b:any)=>b.destination).sort(),part.id);
  }
 }
 for(const e of fixture.evidence.filter((e:any)=>e.bodyRemoved)){
  assert.ok(!animations.has(e.bodyId),`Obsolete definition ${e.bodyId}`);
  assert.ok(!Object.values(client.animations).includes(e.bodyId),`Obsolete alias ${e.bodyId}`);
 }
});

await test("extracted channels reconstruct every original keyframe and metadata field",()=>{
 for(const e of fixture.evidence){
  const body=e.bodyRemoved?{...Object.fromEntries(Object.entries(animations.get(e.parts[0].id)).filter(([key])=>!["bones","sound_effects","particle_effects","timeline"].includes(key))),bones:{}}:animations.get(e.bodyId);
  assert.equal(hash(body),e.bodyHash,e.alias+" body changed");
  const boneData={...body.bones},metadata={...body};
  for(const part of e.parts){
   const animation=animations.get(part.id);assert.equal(hash(animation),part.hash,part.id);
   for(const[bone,mapping]of Object.entries(part.bones) as any){const data=animation.bones[mapping.destination];assert.equal(hash(data),mapping.hash,part.id+":"+bone);if(bone in boneData)assert.deepEqual(boneData[bone],data);boneData[bone]=data;}
   for(const key of ["sound_effects","particle_effects","timeline"])if(animation[key])metadata[key]=animation[key];
  }
  metadata.bones=Object.fromEntries(e.sourceBones.map((bone:string)=>{assert.ok(bone in boneData,`Lost ${e.alias}:${bone}`);return[bone,boneData[bone]];}));
  const reconstructed=Object.fromEntries(e.sourceKeys.map((key:string)=>[key,metadata[key]]));
  assert.equal(hash(reconstructed),e.sourceHash,e.alias+" reconstruction mismatch");
 }
});

await test("BP cluster alias resolves and birth time is captured in animation context",()=>{
 const bpAnimations=new Map<string,any>();
 for(const p of files("Decayed_Reality_BP/animations"))for(const[id,a]of Object.entries(read(p).animations||{}))bpAnimations.set(id,a);
 assert.equal(bp.description.animations.spawn_cluster,"animation.cluster_summon3");
 assert.ok(bpAnimations.has(bp.description.animations.spawn_cluster));
 assert.ok(bp.description.scripts.animate.some((a:any)=>a.spawn_cluster));
 const birth=bpAnimations.get(bp.description.animations.storm_birth);
 assert.deepEqual(birth.timeline["0.0"],["variable.storm_birth_time = query.life_time;","/event entity @s decayed:record_storm_birth_time"]);
 assert.equal(bp.events["decayed:record_storm_birth_time"].set_property["decayed:storm_birth_time"],"variable.storm_birth_time");
 assert.equal(bp.events["decayed:owned_storm_birth"].set_property["decayed:storm_birth_time"],0);
 assert.equal(birth.animation_length,30);assert.equal(birth.loop,false);
 assert.ok(birth.timeline["30.0"].includes("/scriptevent decayed:storm_birth_complete"));
});

await test("all Storm aliases resolve and the full pack has no duplicate identifiers",()=>{
 for(const short of Object.keys(client.animations))reachable(short);
 assert.deepEqual(duplicates,[],"Duplicate pack animation/controller identifiers");
 for(const c of controllers.values())for(const s of Object.values(c.states) as any[])for(const transition of s.transitions||[])assert.ok(Object.keys(transition)[0] in c.states,`Missing state ${Object.keys(transition)[0]}`);
});

await test("migrated animation graph has no unresolved aliases or duplicate identifiers",()=>{
 for(const short of Object.keys(client.animations))reachable(short);
 assert.deepEqual(duplicates.filter(id=>id.includes(".tentacles.")),[]);
 for(const c of controllers.values())for(const s of Object.values(c.states) as any[])for(const transition of s.transitions||[])assert.ok(Object.keys(transition)[0] in c.states,`Missing state ${Object.keys(transition)[0]}`);
});

await test("one logical owner controls each tentacle hierarchy",()=>{
 const occupied=new Map<string,string>();
 for(const o of fixture.owners){
  const refs=reachable(`t_${o.name}_owner_c`),allowed=descendants.get(o.name)!;
  for(const id of refs)if(animations.has(id))for(const bone of Object.keys(animations.get(id).bones||{})){
   assert.ok(allowed.has(bone),`${o.name} writes foreign bone ${bone}`);
   assert.ok(!occupied.has(bone)||occupied.get(bone)===o.name,`${bone} has two owners`);occupied.set(bone,o.name);
  }
 }
 for(const alias of ["c_wither_storm_main","c_wither_storm_main_devour","t_body_c_wither_storm_phases","t_body_c_wither_storm_damage_states","t_body_phase_procedural_idle"]){
  for(const id of reachable(alias))if(animations.has(id))for(const bone of Object.keys(animations.get(id).bones||{}))assert.ok(!occupied.has(bone),`${alias} conflicts on ${bone}`);
 }
 assert.equal(fixture.owners.length,28);
});

await test("geometry descendants and procedural names match the ownership map",()=>{
 const geometries=new Map<string,any>();
 for(const p of files(rp+"models/entity/wither_storm_models/storm_phases"))for(const g of read(p)["minecraft:geometry"]||[])geometries.set(g.description.identifier,g);
 for(const o of fixture.owners)for(const[id,bones]of Object.entries(o.geometries) as any){
  const geometry=geometries.get(id),byName=new Map(geometry.bones.map((b:any)=>[b.name,b]));
  for(const bone of bones){assert.ok(byName.has(bone),`Missing ${id}:${bone}`);let node:any=byName.get(bone),found=false;for(let i=0;i<100&&node;i++){if(node.name.replace("Devour_Big_tentacles","StageC_tentacles")===o.root){found=true;break;}node=byName.get(node.parent);}assert.ok(found,`Foreign descendant ${o.name}:${bone}`);}
 }
});

await test("legacy events route A roots and full B choreography, with a complete reset",()=>{
 assert.ok(Object.keys(bp.description.properties).length<=32);
 for(let action=0;action<=7;action++){
  const name=action===0?"disable":action<=5?`a${action}`:`b${action-5}`,properties=bp.events[`decayed:tentacle_attack_${name}`].set_property;
  assert.equal(properties["decayed:tentacle_attack"],action);
  for(let i=0;i<28;i++){const value=Math.floor(properties[`decayed:tentacles_${Math.floor(i/6)}`]/8**(i%6))%8;assert.equal(value,action>0&&action<=5&&i===action-1?1:action>=6&&i>=5?action===6?3:4:0);}
 }
 for(let i=0;i<5;i++)assert.deepEqual(bp.description.properties[`decayed:tentacles_${i}`],{type:"int",client_sync:true,default:0,range:[0,262143]});
});

await test("phase, distance, health, birth, Play Dead and render rules are preserved",()=>{
 const main=read(rp+"animation_controllers/wither_storm.json").animation_controllers;
 assert.equal(hash(Object.fromEntries(Object.entries(main).filter(([id])=>/play_dead|severed/.test(id)))),fixture.unchanged.playDead);
 assert.equal(hash(client.render_controllers),fixture.unchanged.renderControllers);
 assert.equal(hash(read(rp+"animations/wither_storm/playing_dead.animation.json")),fixture.unchanged.playDeadAnimations);
 const global=read(rp+"animation_controllers/wither_admin_stages/wither_storm_phases.json").animation_controllers;
 assert.equal(hash(global["controller.animation.wither_storm_phases"]),fixture.unchanged.phaseController);
 assert.equal(hash(global["controller.animation.wither_storm_damage_states"]),fixture.unchanged.damageController);
 for(const o of fixture.owners)for(const[form,source]of [["destroyer","controller.animation.wither_storm.main"],["devour","controller.animation.wither_storm.main_devour"]]){
  const controller=controllers.get(`controller.animation.wither_storm.tentacles.${o.name}.${form}`);
  for(const[state,expected]of Object.entries(fixture.unchanged.phaseTransitions[source])){
   const transitions=(controller.states[state].transitions||[]).filter((t:any)=>!["attack","legacy_b1","legacy_b2","forced_agitated"].includes(Object.keys(t)[0]));assert.deepEqual(transitions,expected,`${o.name}:${form}:${state}`);
   assert.equal(controller.states[state].blend_transition,fixture.unchanged.phaseBlends[source][state],`${o.name}:${form}:${state} blend`);
  }
 }
});

const molang=(expression:string,values:any):any=>Function("query","q","v","variable","math",`return (${expression});`)(values,values,values.v||{},values.v||{},{floor:Math.floor,mod:(a:number,b:number)=>a%b});
const step=(controller:any,state:string,values:any)=>{
 for(const t of controller.states[state].transitions||[]){const[to,condition]=Object.entries(t)[0];if(molang(condition as string,values))return to;}return state;
};
await test("two attacks coexist while inactive channels follow phase-specific idle",()=>{
 for(const phase of ["phase4","phase4_extras","phase5","phase5_5","phase_devour"]){
  const props={"decayed:storm_phases":phase},q={skin_id:phase==="phase_devour"?3:1,is_chested:false,health:1000,distance_from_camera:100,all_animations_finished:true,has_property:(k:string)=>k in props,property:(k:string)=>props[k],v:{} as any};
  const early=phase.startsWith("phase4"),selected=early?["destroyer_a1","destroyer_a2"]:["large_right","large_left"],form=phase==="phase_devour"?"devour":"destroyer";
  for(const o of fixture.owners){const c=controllers.get(`controller.animation.wither_storm.tentacles.${o.name}.${form}`);q.v[`t_${o.name}`]=0;let state=c.initial_state;for(let i=0;i<6;i++)state=step(c,state,q);assert.equal(state,phase==="phase_devour"?"devour_phase_idle":phase==="phase5_5"?"phase5.5_idle":phase==="phase4_extras"?"phase4_idle_extra":phase+"_idle");q.v[`t_${o.name}`]=selected.includes(o.name)?1:0;state=step(c,state,q);assert.equal(state,selected.includes(o.name)?"attack":phase==="phase_devour"?"devour_phase_idle":phase==="phase5_5"?"phase5.5_idle":phase==="phase4_extras"?"phase4_idle_extra":phase+"_idle");}
 }
});

const result=await build({entryPoints:["src/systems/tentacleControl.ts"],bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"tentacle-mocks",setup(b){b.onResolve({filter:/^@minecraft\/server$|core\/Scheduler\.js$/},a=>({path:a.path,namespace:"mock"}));b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:a.path==="@minecraft/server"?"export const system=globalThis.tentacleTest.system;export const world=globalThis.tentacleTest.world;":"export const scheduleTimeout=globalThis.tentacleTest.schedule;export const clearScheduledRun=globalThis.tentacleTest.clear;",loader:"js"}));}}]});
const callbacks=new Map<number,()=>void>();let handle=0,load:(arg:any)=>void=()=>{};
const runtime={system:{currentTick:0},world:{afterEvents:{entityLoad:{subscribe:(fn:any)=>{load=fn;}}}},schedule:(_o:string,_lane:string,fn:()=>void)=>{callbacks.set(++handle,fn);return handle;},clear:(id:number)=>callbacks.delete(id)};
(globalThis as any).tentacleTest=runtime;
const api=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
await test("same-tick writes, independent timeouts, invalid input and reload reset",()=>{
 const values=Object.fromEntries(api.TENTACLE_PROPERTIES.map((p:string)=>[p,0])),queued:any={},dynamic:any={};
 const entity={id:"test-storm",isValid:true,typeId:"minecraft:ender_dragon",getProperty:(p:string)=>values[p],setProperty:(p:string,v:number)=>{queued[p]=v;},getDynamicProperty:(p:string)=>dynamic[p],setDynamicProperty:(p:string,v:any)=>{dynamic[p]=v;}};
 api.setTentacleActions(entity,{destroyer_a1:"attack"});api.setTentacleActions({...entity},{destroyer_a2:"attack"});assert.equal(queued["decayed:tentacles_0"],9);
 Object.assign(values,queued);runtime.system.currentTick++;
 const first=[...callbacks.values()][0];first();assert.equal(queued["decayed:tentacles_0"],8,"Reset must retain the other attack");
 const snapshot=JSON.stringify(queued);assert.throws(()=>api.setTentacleActions(entity,{lower_1:"attack"}));assert.throws(()=>api.setTentacleActions(entity,{destroyer_a1:"constructor"}));assert.throws(()=>api.setTentacleActions(entity,{unknown:"auto"}));assert.equal(JSON.stringify(queued),snapshot);
 dynamic["decayed:tentacle_debug_until"]=200;load({entity});assert.ok(api.TENTACLE_PROPERTIES.every((p:string)=>queued[p]===0));assert.equal(queued["decayed:tentacle_attack"],0);assert.equal(dynamic["decayed:tentacle_debug_until"],undefined);
 assert.deepEqual(api.TENTACLE_CHANNELS,fixture.owners.map((o:any)=>o.name));
});
