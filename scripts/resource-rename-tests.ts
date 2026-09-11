import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {execFileSync} from "node:child_process";
import nbt from "prismarine-nbt";
import ts from "typescript";
import {corruptedGround} from "../src/biology/rules.ts";
const read=(p:string)=>JSON.parse(readFileSync(p,"utf8"));
const report=read("docs/resource-rename.json"),bp="Decayed_Reality_BP/",rp="Decayed_Reality_RP/";
const files=execFileSync("rg",["--files",bp,rp],{encoding:"utf8"}).trim().split(/\r?\n/).map(p=>p.replaceAll("\\","/"));
const ids=new Set<string>(),resources=new Set<string>(),failures:string[]=[];
const documents=files.filter(p=>p.endsWith(".json")&&(/\/(blocks|items|entities|entity|models|animations|animation_controllers|render_controllers|particles|block_culling)\//.test(p)));
for(const file of documents){
  const text=readFileSync(file,"utf8");if(!text.trim())continue;const parsed=ts.parseConfigFileTextToJson(file,text);assert.ok(!parsed.error,file);const j=parsed.config;
  for(const kind of ["minecraft:block","minecraft:item","minecraft:entity"])if(j[kind])ids.add(j[kind].description.identifier);
  for(const g of j["minecraft:geometry"]??[])resources.add(g.description.identifier);
  for(const section of ["animations","animation_controllers","render_controllers"])for(const id of Object.keys(j[section]??{}))resources.add(id);
  if(j.particle_effect)resources.add(j.particle_effect.description.identifier);
}
const terrain=read(rp+"textures/terrain_texture.json").texture_data,icons=read(rp+"textures/item_texture.json").texture_data;
const inheritedVanilla=new Set<string>(),baseline=new Map<string,string>();
const isInheritedVanilla=(value:string,file:string):boolean=>{
 if(!/^(loot_tables\/entities\/|textures\/entity\/)/.test(value))return false;
 const original=report.files.find((f:any)=>f.to===file)?.from;if(!original)return false;
 if(!baseline.has(original))baseline.set(original,execFileSync("git",["show","HEAD:"+original],{encoding:"utf8"}));
 if(!baseline.get(original)!.includes(JSON.stringify(value)))return false;
 inheritedVanilla.add(value);return true;
};
const existsTexture=(s:string)=>["",".png",".tga"].some(ext=>existsSync(rp+s+ext));
const walk=(v:any,key:string,file:string):void=>{
  if(typeof v==="string"){
    if(v.startsWith("loot_tables/")&&!existsSync(bp+v)&&!isInheritedVanilla(v,file))failures.push(file+": missing loot "+v);
    if(v.startsWith("textures/")&&!existsTexture(v)&&!isInheritedVanilla(v,file))failures.push(file+": missing texture "+v);
    if(/^(?:geometry|animation|controller\.render|controller\.animation)\.decayed_(content|bio)\./.test(v)&&!resources.has(v))failures.push(file+": missing resource "+v);
    if(key==="texture"&&/^(decayed_|withered_)/.test(v)&&!terrain[v]&&!icons[v])failures.push(file+": missing atlas "+v);
    if(key==="minecraft:icon"&&typeof v==="string"&&!icons[v])failures.push(file+": missing icon "+v);
    if(v.startsWith("decayed:")&&["item","block","block_type","into"].includes(key)&&!ids.has(v))failures.push(file+": missing item/entity "+v);
    if(file.includes("/loot_tables/")&&key==="name"&&v.startsWith("decayed:")&&!ids.has(v))failures.push(file+": missing loot item "+v);
    return;
  }
  if(!v||typeof v!=="object")return;
  if(v["minecraft:client_entity"]&&!ids.has(v["minecraft:client_entity"].description.identifier))failures.push(file+": missing server entity");
  if(Array.isArray(v)){for(const x of v)walk(x,key,file);return}
  for(const [k,x]of Object.entries(v))walk(x,k,file);
};
for(const {to} of report.files.filter((f:any)=>f.to.endsWith(".json"))){
  const text=readFileSync(to,"utf8"),j=JSON.parse(text);
  const ast=ts.createSourceFile(to,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JSON);
  const duplicates=(node:ts.Node):void=>{if(ts.isObjectLiteralExpression(node)){const keys=new Set<string>();for(const prop of node.properties)if(ts.isPropertyAssignment(prop)){const key=prop.name.getText(ast);if(keys.has(key))failures.push(to+": duplicate JSON key "+key);keys.add(key)}}ts.forEachChild(node,duplicates)};duplicates(ast);
  if(to!==rp+"textures/terrain_texture.json"&&to!==rp+"textures/item_texture.json")walk(j,"",to);
}
for(const [old,next] of Object.entries(report.resources) as [string,string][]){
  if(terrain[next])walk(terrain[next],"",next);
  if(icons[next])walk(icons[next],"",next);
}
for(const [key,entry]of Object.entries({...terrain,...icons}))if(key.includes("decayed_content_withered"))walk(entry,"",key);
for(const d of report.identifiers.filter((d:any)=>d.kind==="minecraft:block")){
  if(d.original&&d.id.startsWith("decayed:withered_"))assert.ok(corruptedGround(d.to),"Lost corruption eligibility "+d.to);
}
const remap=(value:string):string=>value.replace(/[A-Za-z0-9_]+/g,token=>token.includes("tainted_")?token.replaceAll("tainted_","withered_"):token.includes("sickened_")?token.replaceAll("sickened_","withered_"):report.resources[token]??token).replaceAll("/sickened/","/withered/");
for(const atlasFile of ["terrain_texture","item_texture"]){
 const file=rp+"textures/"+atlasFile+".json",original=JSON.parse(execFileSync("git",["show","HEAD:"+file],{encoding:"utf8"})).texture_data,current=read(file).texture_data;
 for(const [key,value]of Object.entries(original)){
  const next=remap(key);if(next===key&&remap(JSON.stringify(value))===JSON.stringify(value))continue;
  const expected=JSON.parse(remap(JSON.stringify(value)));if(next==="decayed_wood")expected.textures=current.decayed_log.textures;
  assert.deepEqual(current[next],expected,"Texture identity changed: "+key);
 }
}
const mapping=new Map(report.identifiers.map((d:any)=>[d.id,d.to]));
for(const structure of report.structures){
  const old=await nbt.parse(execFileSync("git",["show","HEAD:"+structure.file],{maxBuffer:32*1024*1024})),current=await nbt.parse(readFileSync(structure.file));
  const rename=(v:any):any=>{
    if(typeof v==="string")return mapping.get(v)??v;
    if(Array.isArray(v))return v.map(rename);
    if(v&&typeof v==="object"&&!Buffer.isBuffer(v))for(const key of Object.keys(v))v[key]=rename(v[key]);
    return v;
  };
  assert.deepEqual(current.parsed,rename(old.parsed),"Structure changed beyond identifiers "+structure.file);
}
if(failures.length){console.error([...new Set(failures)].join("\n"));process.exitCode=1}else console.log("Resource references, JSON keys, infection eligibility and "+report.structures.length+" structure layouts validated; "+inheritedVanilla.size+" unchanged vanilla dependencies retained.");
