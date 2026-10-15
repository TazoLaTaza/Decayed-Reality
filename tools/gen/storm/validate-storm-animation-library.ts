import assert from "node:assert/strict";
import { readFileSync,readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const read=(path:string)=>JSON.parse(readFileSync(path,"utf8")),walk=(path:string):string[]=>readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path+"/"+e.name):[path+"/"+e.name]).filter(p=>p.endsWith(".json")),hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const fixture=read("tools/gen/storm/fixtures/tentacle-animation-ownership.json"),index=read("tools/gen/storm/fixtures/storm-animation-library.json"),client=read("Decayed_Reality_RP/entity/wither_storm/wither_storm.json")["minecraft:client_entity"].description,properties=read("Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json")["minecraft:entity"].description.properties;
const geometries=new Map<string,Map<string,any>>(),owners=new Map<string,string>();
for(const owner of fixture.owners)for(const[id,names]of Object.entries(owner.geometries) as [string,string[]][]){
 let bones=geometries.get(id);if(!bones){const file=`Decayed_Reality_RP/models/entity/wither_storm_models/storm_phases/${id.slice("geometry.".length)}.geo.json`,geometry=read(file)["minecraft:geometry"].find((g:any)=>g.description.identifier===id);assert.ok(geometry,`Missing geometry ${id}`);bones=new Map(geometry.bones.map((b:any)=>[b.name,b]));geometries.set(id,bones);}
 const roots=names.filter(name=>!names.includes(bones.get(name)?.parent));assert.equal(roots.length,1,`Disconnected owner hierarchy ${id}/${owner.name}`);
 for(const name of names){assert.ok(bones.has(name),`Missing ${id}/${name}`);const key=id+"/"+name;assert.ok(!owners.has(key),`Competing bone ${key}`);owners.set(key,owner.name);let bone=bones.get(name);while(bone&&bone.name!==roots[0])bone=bones.get(bone.parent);assert.ok(bone,`Bone outside owner hierarchy ${key}`);}
}
const definitions=new Map<string,{file:string;clip:any}[]>(),controllers=new Map<string,any>();
for(const file of [...walk("Decayed_Reality_RP/animations"),...walk("Decayed_Reality_RP/animation_controllers")]){const document=read(file);for(const[id,clip]of Object.entries(document.animations??document.animation_controllers??{})){const list=definitions.get(id)??[];list.push({file,clip});definitions.set(id,list);if(document.animation_controllers)controllers.set(id,clip);}}
const validateExpression=(expression:string)=>{
 let depth=0,quoted=false,ternary=0;for(const c of expression){if(c==="'"){quoted=!quoted;continue;}if(quoted)continue;if(c==="(")depth++;if(c===")")depth--;assert.ok(depth>=0,"Unbalanced Molang");if(c==="?")ternary++;if(c===":")ternary--;}
 assert.ok(!quoted&&depth===0&&ternary===0,"Malformed Molang");assert.ok(!/[`\[\]]/.test(expression),"Unsupported Molang syntax");
 for(const m of expression.matchAll(/\b(?:q|query)\.(?:property|has_property)\('([^']+)'\)/g))assert.ok(properties[m[1]],`Unknown Storm property ${m[1]}`);
};
export const validateLibraryClip=(clip:any,owned:Set<string>)=>{
 assert.ok(clip.bones&&Object.keys(clip.bones).length>0,"Empty required animation");
 if(clip.animation_length!==undefined)assert.ok(Number.isFinite(clip.animation_length)&&clip.animation_length>0,"Invalid animation length");
 const vector=(value:any)=>{if(typeof value==="number")assert.ok(Number.isFinite(value));else if(typeof value==="string")validateExpression(value);else{assert.ok(Array.isArray(value)&&value.length===3,"Invalid transform vector");for(const axis of value)assert.ok(typeof axis==="number"&&Number.isFinite(axis)||typeof axis==="string","Invalid axis");for(const axis of value)if(typeof axis==="string")validateExpression(axis);}};
 for(const[name,bone]of Object.entries(clip.bones) as [string,any][]){assert.ok(owned.has(name),`Unknown or competing owner bone ${name}`);for(const[channel,track]of Object.entries(bone)){if(channel==="relative_to"){assert.deepEqual(track,{rotation:"entity"});continue;}assert.ok(["position","rotation","scale"].includes(channel),`Unsupported bone channel ${channel}`);if(typeof track!=="object"||Array.isArray(track))vector(track);else for(const[time,key]of Object.entries(track as any) as [string,any][]){assert.ok(Number.isFinite(Number(time))&&Number(time)>=0,"Invalid keyframe time");if(Array.isArray(key))vector(key);else{assert.ok(key&&("post" in key||"pre" in key),"Missing keyframe value");if(key.pre!==undefined)vector(key.pre);if(key.post!==undefined)vector(key.post);assert.ok(!key.lerp_mode||["linear","catmullrom"].includes(key.lerp_mode),"Invalid interpolation");}}}}
};
for(const[id,entry]of Object.entries(index.clips) as [string,any][]){
 const list=definitions.get(id);assert.equal(list?.length,1,`Duplicate/missing animation ${id}`);const {file,clip}=list![0];assert.equal(file,entry.path,`Wrong purpose file ${id}`);assert.equal(hash(clip),entry.hash,`Authored channels changed ${id}`);
 const owner=fixture.owners.find((o:any)=>o.name===entry.owner);validateLibraryClip(clip,new Set(Object.values(owner.bones) as string[]));
}
let parts=0;
for(const evidence of fixture.evidence)for(const part of evidence.parts){const entry=index.clips[part.id];assert.equal(entry?.hash,part.hash,`Ownership evidence changed ${part.id}`);assert.equal(part.path,entry.path);parts++;}
let aliases=0;
for(const[id,controller]of controllers)if(id.startsWith("controller.animation.wither_storm.tentacles.")){
 for(const[name,state]of Object.entries(controller.states) as [string,any][]){for(const entry of state.animations??[])for(const alias of typeof entry==="string"?[entry]:Object.keys(entry)){const resource=client.animations[alias];assert.ok(resource&&definitions.has(resource),`Unresolved alias ${alias} in ${id}/${name}`);aliases++;if(typeof entry==="object")validateExpression(entry[alias]);}
 for(const entry of state.transitions??[])for(const[to,expression]of Object.entries(entry) as [string,string][]){assert.ok(controller.states[to],`Unresolved state ${to}`);validateExpression(expression);}}
}
const sample=definitions.get("animation.wither_storm.tentacles.destroyer_a1.attack_A1")![0].clip,owned=new Set(fixture.owners[0].geometries["geometry.wither_storm_phases"] as string[]);
for(const mutate of [(c:any)=>c.bones={},(c:any)=>c.bones.missing={rotation:[0,0,0]},(c:any)=>c.animation_length=-1,(c:any)=>c.bones.Tentacle6.rotation={bad:[0,0,0]},(c:any)=>c.bones.Tentacle6.rotation="q.property('decayed:unknown')",(c:any)=>c.bones.Tentacle6.rotation="math.sin((1)"]){const bad=structuredClone(sample);mutate(bad);assert.throws(()=>validateLibraryClip(bad,owned));}
execFileSync(process.execPath,["--experimental-strip-types","tools/gen/storm/generate-storm-animation-library.ts","--check"],{stdio:"pipe"});
const duplicates=[...definitions].filter(([,list])=>list.length>1),inScope=duplicates.filter(([id,list])=>id.startsWith("animation.wither_storm.")||id.startsWith("controller.animation.wither_storm.")||list.some(e=>e.file.startsWith("Decayed_Reality_RP/animations/wither_storm/")));assert.equal(inScope.length,0,`Duplicate Storm identifiers: ${inScope.map(([id])=>id).join(", ")}`);
console.log(`${Object.keys(index.clips).length} authored hashes, ${parts} ownership records, ${aliases} controller aliases, ${owners.size} owned bones across ${geometries.size} actual geometries, strict JSON/keyframe/length/bone/property/Molang-structure checks and six invalid mutations passed. ${duplicates.length} unrelated legacy duplicate IDs remain; engine parsing requires a fresh Content Log.`);
