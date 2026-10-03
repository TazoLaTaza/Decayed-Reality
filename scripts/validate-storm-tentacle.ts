import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { STORM_POSE_MAX, STORM_POSE_PROPERTIES } from "../src/systems/stormTentaclePose.ts";

const read=(path:string)=>JSON.parse(readFileSync(path,"utf8"));
const bpPath="Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json",clientPath="Decayed_Reality_RP/entity/wither_storm/wither_storm.json",controllerPath="Decayed_Reality_RP/animation_controllers/wither_storm/tentacles/destroyer_a1.json",geometryPath="Decayed_Reality_RP/models/entity/wither_storm_models/storm_phases/wither_storm_phases.geo.json",clipPath="Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/a1.animation.json";
const layers=(prefix:string)=>{const alias=`t_destroyer_${prefix}`;return[{[`${alias}_phase4_idle`]:`(1.0 - v.${prefix}_extra) * v.${prefix}_idle_weight`},{[`${alias}_phase4_idle_extra`]:`v.${prefix}_extra * v.${prefix}_idle_weight`},{[`${alias}_idle_frozen`]:`(1.0 - v.${prefix}_extra) * (1.0 - v.${prefix}_idle_weight)`},{[`${alias}_idle_extra_frozen`]:`v.${prefix}_extra * (1.0 - v.${prefix}_idle_weight)`},`${alias}_procedural_grab`,{[`${alias}_sleep`]:`0.25 * v.${prefix}_proc_weight * v.${prefix}_sleep_amount`}];};
const walk=(path:string):string[]=>readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path+"/"+e.name):[path+"/"+e.name]).filter(p=>p.endsWith(".json"));
const originalHashes={bp:"969e9f059e8eff2cdc6228ed211a52c9ae9d9f8a9b84d186c565a11472ef9938",client:"167bc449ae65dc9c0aeda56cddc37b6619755ad7ac1353ceae586d2d7574d69c",controller:"7b2e05bd446833e1c8cf4f289bedebdd8248cc8fdbddedaf5dd769d31d866d5d",geometry:"55d4337d87442d3359edf8b440c67693fa181bd91a6b24656e89c33f8332bf99"};
const unchanged=(key:keyof typeof originalHashes,value:any)=>assert.equal(createHash("sha256").update(JSON.stringify(value)).digest("hex"),originalHashes[key],`Original ${key} changed beyond A1 additions`);
export const validateStormDocuments=(bp:any,client:any,controller:any,geometry:any,clip:any,profiles:any)=>{
 const properties=bp["minecraft:entity"].description.properties,description=client["minecraft:client_entity"].description,rig=geometry["minecraft:geometry"].find((g:any)=>g.description.identifier==="geometry.wither_storm_phases"),bones=new Set(rig.bones.map((b:any)=>b.name));
 assert.ok(Object.keys(properties).length<=32,"Entity Property overflow");
 for(const p of STORM_POSE_PROPERTIES)assert.deepEqual(properties[p],{type:"int",range:[0,STORM_POSE_MAX],default:0,client_sync:true},`Invalid packed property ${p}`);
 assert.equal(profiles.length,5,"Missing owner geometry mapping");
 const owned=new Set<string>();for(const[i,p]of profiles.entries()){
  assert.equal(p.owner,`destroyer_a${i+1}`);assert.equal(p.slot,i);assert.equal(p.root,["Tentacle6","Tentacle1","Tentacle3","Tentacle4","Tentacle5"][i]);
  for(const b of p.bones){assert.ok(bones.has(b.name),`Unknown owner bone ${b.name}`);assert.ok(!owned.has(b.name),`Cross-owner bone ${b.name}`);owned.add(b.name);}
 }
 const ownerBones=new Set(profiles[0].bones.map((b:any)=>b.name)),id="animation.wither_storm.tentacles.destroyer_a1.procedural_grab",animation=clip.animations[id],aimId="animation.wither_storm.tentacles.destroyer_a1.attack_aim",aim=clip.animations[aimId];
 assert.equal(Object.keys(clip.animations).length,2,"Unexpected animation identifier");assert.ok(animation&&Object.keys(animation.bones).length>0,"Empty animation bones");
 assert.ok(aim&&Object.keys(aim.bones).length>0,"Missing authored attack aim correction");
 for(const[name,bone]of Object.entries(aim.bones) as [string,any][])assert.ok(ownerBones.has(name)&&Object.keys(bone).every(k=>k==="rotation"||name==="Part59"&&k==="scale")&&bone.rotation[0]===0,`Invalid aim bone ${name}`);
 for(const name of Object.keys(animation.bones))assert.ok(bones.has(name)&&ownerBones.has(name),`Unknown or competing bone ${name}`);
 assert.equal(description.animations.t_destroyer_a1_procedural_grab,id,"Missing animation alias");
 assert.equal(description.animations.t_destroyer_a1_attack_aim,aimId,"Missing aim alias");
 assert.ok(!description.animations.t_storm_a1_isolation&&!description.scripts.pre_animation.some((e:string)=>e.includes("isolate")),"Obsolete visual isolation remains");
 const controllerId="controller.animation.wither_storm.tentacles.destroyer_a1.destroyer",states=controller.animation_controllers[controllerId]?.states;assert.ok(states?.procedural_grab,"Missing A1 controller");
 assert.deepEqual(states.procedural_grab.animations,layers("a1"),"Invalid grab and sleep layers");
 assert.deepEqual(animation.bones.Part59.scale,["1.0 + (v.a1_stretch - 1.0) * v.a1_proc_weight",1,1],"Stretch must affect only local X");
 assert.deepEqual(aim.bones.Part59.scale,["1.0 + (v.a1_stretch - 1.0) * v.a1_proc_weight",1,1]);
 const reached=new Set<string>(),visitAlias=(alias:string)=>{if(reached.has(alias))return;reached.add(alias);const nested=controller.animation_controllers[description.animations[alias]];if(nested)for(const s of Object.values(nested.states) as any[])for(const a of s.animations??[])for(const name of typeof a==="string"?[a]:Object.keys(a))visitAlias(name);};
 for(const a of description.scripts.animate)for(const name of typeof a==="string"?[a]:Object.keys(a))visitAlias(name);
 const controllerAlias=Object.entries(description.animations).find(([,value])=>value===controllerId)?.[0];assert.ok(controllerAlias&&reached.has(controllerAlias),"Unregistered A1 controller");
 for(const t of states.procedural_grab.transitions)for(const name of Object.keys(t))assert.ok(states[name],`Missing state ${name}`);
 assert.ok(states.attack.animations.some((a:any)=>a.t_destroyer_a1_attack_aim),"Unregistered attack aim");
 const expressions=[...description.scripts.pre_animation.filter((s:string)=>/^v\.a[1-5]_/.test(s)),...[...Object.values(animation.bones),...Object.values(aim.bones)].flatMap((b:any)=>Object.values(b).flat()),...Object.values(states).flatMap((s:any)=>(s.transitions??[]).filter((t:any)=>t.procedural_grab).map((t:any)=>t.procedural_grab)),...states.procedural_grab.transitions.flatMap((t:any)=>Object.values(t)),...states.attack.animations.filter((a:any)=>a.t_destroyer_a1_attack_aim).map((a:any)=>a.t_destroyer_a1_attack_aim)] .filter((e):e is string=>typeof e==="string");
 const variables=new Set<string>();for(const e of [...description.scripts.initialize,...description.scripts.pre_animation])for(const m of e.matchAll(/\b(v\.a[1-5]_\w+)\s*=/g))variables.add(m[1]);
 for(const expression of expressions){
  let depth=0,ternary=0,quoted=false;
  for(const c of expression){if(c==="'"){quoted=!quoted;continue;}if(quoted)continue;if(c==="(")depth++;if(c===")")depth--;assert.ok(depth>=0,"Unbalanced Molang parentheses");if(c==="?")ternary++;if(c===":")ternary--;}
  assert.ok(!quoted&&depth===0&&ternary===0,"Malformed Molang expression");assert.ok(!/[{}`\[\]]/.test(expression),"Unsupported Molang syntax");
  for(const m of expression.matchAll(/\bq\.(?:has_property|property)\('([^']+)'\)/g))assert.ok(properties[m[1]],`Unsupported property ${m[1]}`);
  for(const m of expression.matchAll(/\bv\.a[1-5]_\w+/g))assert.ok(variables.has(m[0]),`Undefined variable ${m[0]}`);
  for(const m of expression.matchAll(/\bmath\.(\w+)/g))assert.ok(["clamp","mod","floor","pow","max","min"].includes(m[1]),`Unsupported math function ${m[1]}`);
  assert.ok(!/\/\s*0(?:\.0)?(?:\D|$)/.test(expression),"Division by zero");
 }
 for(const[name,parent]of [["storm_a1_tip","offset21"],["storm_a1_grip","Part68"],["storm_a1_root","Tentacle6"]])assert.ok(rig.bones.find((b:any)=>b.name===parent)?.locators?.[name],`Missing ${name} locator`);
};
const damage=read("Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/a1_damage.animation.json").animations;
const ownerBones=new Set(read("scripts/fixtures/storm-tentacle-geometry.json")[0].bones.map((b:any)=>b.name));
for(const kind of ["hurt_low","hurt","panic"]){const clip=damage[`animation.wither_storm.tentacles.destroyer_a1.${kind}`];assert.ok(clip&&Object.keys(clip.bones).length>0);for(const name of Object.keys(clip.bones))assert.ok(ownerBones.has(name),`Damage clip crosses owner ${name}`);}
const sleepSource=read("scripts/animation_sources/storm_a1_sleep.json").animations["animation.wither_storm.tentacles.destroyer_a1.sleep"];
assert.deepEqual(damage["animation.wither_storm.tentacles.destroyer_a1.sleep"],JSON.parse(JSON.stringify(sleepSource).replaceAll("query.life_time","v.a1_sleep_time")),"User sleep source drifted");
const panic=damage["animation.wither_storm.tentacles.destroyer_a1.panic"].bones;
assert.deepEqual(read(clipPath).animations["animation.wither_storm.tentacles.destroyer_a1.procedural_grab"].bones.Part62.scale,["v.a1_distal","v.a1_distal","v.a1_distal"],"Severing must scale the verified distal hierarchy");
assert.ok(Object.values(panic).some((bone:any)=>bone.rotation&&Object.keys(bone.rotation).length>1),"Severed panic must retain authored motion");
const hitbox=read("Decayed_Reality_BP/entities/tentacles/storm_tentacle_hitbox.json")["minecraft:entity"];assert.equal(hitbox.description.identifier,"decayed:storm_tentacle_hitbox");assert.ok(!Object.keys(hitbox.components).some(k=>k.startsWith("minecraft:behavior.")));
const documents=[read(bpPath),read(clientPath),read(controllerPath),read(geometryPath),read(clipPath),read("scripts/fixtures/storm-tentacle-geometry.json")];
validateStormDocuments(...documents as [any,any,any,any,any,any]);
const validateOwner=(owner:number,controller:any,clips:any,damage:any)=>{
 const profile=documents[5][owner-1],prefix=`a${owner}`,alias=`t_destroyer_${prefix}`,id=`animation.wither_storm.tentacles.destroyer_${prefix}`,allowed=new Set(profile.bones.map((b:any)=>b.name)),client=documents[1]["minecraft:client_entity"].description,states=controller.animation_controllers[`controller.animation.wither_storm.tentacles.destroyer_${prefix}.destroyer`]?.states;
 assert.ok(states?.procedural_grab&&states?.panic&&states?.hurt&&states?.hurt_low,"Missing independent owner states");
 assert.deepEqual(states.procedural_grab.animations,layers(prefix));
 for(const[kind,file]of [["procedural_grab",clips],["attack_aim",clips],["sleep",damage],["hurt_low",damage],["hurt",damage],["panic",damage]] as const){assert.equal(client.animations[`${alias}_${kind}`],`${id}.${kind}`);const clip=file.animations[`${id}.${kind}`];assert.ok(clip&&Object.keys(clip.bones).length>0);for(const bone of Object.keys(clip.bones))assert.ok(allowed.has(bone),`Owner ${owner} crosses bone ${bone}`);}
 assert.ok(states.attack.animations.some((entry:any)=>entry[`${alias}_attack_aim`]));assert.ok(states.attack.animations.some((entry:any)=>entry[`${alias}_sleep`]));
 for(const state of Object.values(states) as any[])for(const target of (state.transitions??[]).flatMap((t:any)=>Object.keys(t)))assert.ok(states[target],`Owner ${owner} missing state ${target}`);
 const expression=JSON.stringify(clips)+JSON.stringify(damage)+JSON.stringify(controller);for(const variable of expression.matchAll(/v\.a([1-5])_/g))assert.equal(Number(variable[1]),owner,"Cross-owner pose variable");
 for(const kind of ["root","tip","grip"])assert.ok(documents[3]["minecraft:geometry"].find((g:any)=>g.description.identifier==="geometry.wither_storm_phases").bones.some((b:any)=>b.locators?.[`storm_${prefix}_${kind}`]));
};
for(let owner=1;owner<=5;owner++){
 const controller=read(`Decayed_Reality_RP/animation_controllers/wither_storm/tentacles/destroyer_a${owner}.json`),clips=read(`Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/a${owner}.animation.json`),damage=read(`Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/a${owner}_damage.animation.json`);validateOwner(owner,controller,clips,damage);
 const idle=read(`Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/a${owner}_idle.animation.json`).animations,client=documents[1]["minecraft:client_entity"].description,allowed=new Set(documents[5][owner-1].bones.map((b:any)=>b.name));
 assert.equal(Object.keys(idle).length,6,"Missing synchronized idle and delta layers");
 for(const[identifier,clip]of Object.entries(idle) as [string,any][]){assert.ok(Object.values(client.animations).includes(identifier));assert.ok(clip.loop&&clip.anim_time_update.includes(`v.a${owner}_`));for(const bone of Object.keys(clip.bones))assert.ok(allowed.has(bone),"Idle layer crosses owner");}
 const bad=structuredClone(clips);bad.animations[`animation.wither_storm.tentacles.destroyer_a${owner}.procedural_grab`].bones[documents[5][owner%5].root]={rotation:[0,0,0]};assert.throws(()=>validateOwner(owner,controller,bad,damage));
}
const ids=new Map<string,string[]>();for(const file of [...walk("Decayed_Reality_RP/animations"),...walk("Decayed_Reality_RP/animation_controllers")]){const json=read(file);for(const id of Object.keys(json.animations??json.animation_controllers??{})){const files=ids.get(id)??[];files.push(file);ids.set(id,files);}}
const duplicates=[...ids].filter(([,files])=>files.length>1);for(const[id,files]of duplicates)assert.ok(!files.includes(clipPath)&&!id.startsWith("controller.animation.wither_storm.tentacles.destroyer_a1."),`Duplicate migrated identifier ${id}`);
const newBp=structuredClone(documents[0]);assert.deepEqual(newBp["minecraft:entity"].events.head_inactive.set_property,{"decayed:has_beam":false});delete newBp["minecraft:entity"].events.head_inactive.set_property;for(const p of STORM_POSE_PROPERTIES)delete newBp["minecraft:entity"].description.properties[p];for(let i=0;i<5;i++){assert.deepEqual(newBp["minecraft:entity"].description.properties[`decayed:tentacles_${i}`].range,[0,STORM_POSE_MAX]);newBp["minecraft:entity"].description.properties[`decayed:tentacles_${i}`].range=[0,262143];}unchanged("bp",newBp);
const newClient=structuredClone(documents[1])["minecraft:client_entity"].description;for(const [key,value]of Object.entries({tentacle_panic:"mob.tentacle.death",tentacle_idle:"mob.tentacle.idle",tentacule_hurt:"mob.tentacle.hurt"})){assert.equal(newClient.sound_effects[key],value);delete newClient.sound_effects[key];}for(const [key,value]of Object.entries({obsidian_break:"decayed:debris_break",cool_effect:"decayed:tentacle_decay"})){assert.equal(newClient.particle_effects[key],value);delete newClient.particle_effects[key];}for(let owner=1;owner<=5;owner++){delete newClient.sound_effects[`t_destroyer_a${owner}_pain`];for(const kind of ["procedural_grab","attack_aim","sleep","hurt_low","hurt","panic","idle_delta","idle_extra_delta","idle_frozen","idle_extra_frozen"])delete newClient.animations[`t_destroyer_a${owner}_${kind}`];}for(let owner=1;owner<=5;owner++)for(const kind of ["phase4_idle","phase4_idle_extra"])newClient.animations[`t_destroyer_a${owner}_${kind}`]=`animation.wither_storm.tentacles.destroyer_a${owner}.${kind}`;delete newClient.sound_effects.t_destroyer_a1_pain;delete newClient.animations.t_destroyer_a1_procedural_grab;delete newClient.animations.t_destroyer_a1_attack_aim;delete newClient.animations.t_destroyer_a1_sleep;for(const kind of ["hurt_low","hurt","panic"])delete newClient.animations[`t_destroyer_a1_${kind}`];for(const key of ["initialize","pre_animation"])newClient.scripts[key]=newClient.scripts[key].filter((s:string)=>!/^v\.a[1-5]_/.test(s));unchanged("client",newClient);
const newController=structuredClone(documents[2]);const states=newController.animation_controllers["controller.animation.wither_storm.tentacles.destroyer_a1.destroyer"].states;assert.deepEqual(states.phase4_idle.animations,layers("a1"));assert.deepEqual(states.phase4_idle_extra.animations,layers("a1"));states.phase4_idle.animations=["t_destroyer_a1_phase4_idle"];states.phase4_idle_extra.animations=["t_destroyer_a1_phase4_idle_extra"];delete states.procedural_grab;for(const kind of ["hurt_low","hurt","panic"])delete states[kind];assert.equal(states.attack.blend_transition,0.8);states.attack.blend_transition=2;states.attack.animations=states.attack.animations.filter((a:any)=>typeof a==="string"||!a.t_destroyer_a1_attack_aim&&!a.t_destroyer_a1_sleep);for(const s of Object.values(states) as any[])if(s.transitions)s.transitions=s.transitions.filter((t:any)=>!t.procedural_grab&&!t.hurt_low&&!t.hurt&&!t.panic);unchanged("controller",newController);
const newGeometry=structuredClone(documents[3]);for(const g of newGeometry["minecraft:geometry"])for(const b of g.bones){for(const name of ["tentacle_A1_hurt","tentacle_A3_hurt","tentacle_A4_hurt","tentacle_A5_hurt","tentacle_A6_hurt"])if(b.locators)delete b.locators[name];if(b.name==="main_body"){assert.deepEqual(b.locators.debris,[-845.73036,-1115.5272,856.16195]);b.locators.debris=[-992.73036,-998.5272,856.16195];}}for(const g of newGeometry["minecraft:geometry"])for(const b of g.bones){for(const key of Array.from({length:5},(_,i)=>["tip","grip","root"].map(kind=>`storm_a${i+1}_${kind}`)).flat())if(b.locators)delete b.locators[key];if(b.locators&&!Object.keys(b.locators).length)delete b.locators;}assert.ok(!newGeometry["minecraft:geometry"][0].bones.some((b:any)=>b.name==="attack_areas"),"Preserve removed legacy attack locator bone");newGeometry["minecraft:geometry"][0].bones.push({name:"attack_areas",pivot:[-658,-19,-255],locators:{attack5:[-658,-19,-255],attack:[746,-19,-253],attack2:[746,-19,434],attack3:[-683,-19,434],attack4:[-174,-19,-131],attack6:[165,-19,-128]}});unchanged("geometry",newGeometry);
for(const mutate of [
 (d:any[])=>d[0]["minecraft:entity"].description.properties["decayed:extra"]={},
 (d:any[])=>d[0]["minecraft:entity"].description.properties[STORM_POSE_PROPERTIES[0]].range[1]++,
 (d:any[])=>delete d[1]["minecraft:client_entity"].description.animations.t_destroyer_a1_procedural_grab,
 (d:any[])=>d[2].animation_controllers={},
 (d:any[])=>Object.values(d[4].animations).forEach((a:any)=>a.bones={}),
 (d:any[])=>Object.values(d[4].animations).forEach((a:any)=>a.bones.unknown={rotation:[0,0,0]}),
 (d:any[])=>d[5].pop(),
 (d:any[])=>d[1]["minecraft:client_entity"].description.scripts.pre_animation.push("v.a1_bad = q.property('decayed:missing');"),
 (d:any[])=>d[1]["minecraft:client_entity"].description.scripts.pre_animation.push("v.a1_bad = math.clamp((1, 0, 1);"),
 (d:any[])=>d[2].animation_controllers["controller.animation.wither_storm.tentacles.destroyer_a1.destroyer"].states.procedural_grab.animations=[],
]){const bad=structuredClone(documents);mutate(bad);assert.throws(()=>validateStormDocuments(...bad as [any,any,any,any,any,any]));}
execFileSync(process.execPath,["--experimental-strip-types","scripts/generate-storm-tentacle.ts","--check"],{stdio:"pipe"});
console.log(`A1 JSON, property/alias/controller/bone chain, ownership, Molang structure and deterministic-source checks passed; 10 invalid-resource mutations rejected. ${duplicates.length} pre-existing duplicate RP identifiers remain outside this migration. Engine Molang/Content Log validation remains required.`);
