import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const fs=require("node:fs"),path=require("node:path"),cp=require("node:child_process");
const root=process.cwd(),bp="Decayed_Reality_BP",rp="Decayed_Reality_RP",failures:string[]=[];
const changed=[...new Set([...cp.execFileSync("git",["-c","core.quotepath=false","diff","--name-only"],{encoding:"utf8"}).split(/\r?\n/),...cp.execFileSync("git",["-c","core.quotepath=false","ls-files","--others","--exclude-standard"],{encoding:"utf8"}).split(/\r?\n/)])].filter(Boolean);
const walk=(dir:string):string[]=>fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).flatMap((e:any)=>e.isDirectory()?walk(dir+"/"+e.name):[dir+"/"+e.name]):[];
const ts=require("typescript");
const read=(file:string):any=>{
  const text=fs.readFileSync(file,"utf8");
  try{return JSON.parse(text)}catch{}
  if(file.includes("/decayed_content/")||file.includes("decayed_content."))return JSON.parse(text);
  const result=ts.parseConfigFileTextToJson(file,text);if(result.error)throw new Error(file+": "+result.error.messageText);return result.config;
};
let jsonCount=0;
for(const file of changed){
 if(!fs.existsSync(file))continue;
 if(file.endsWith(".json"))try{read(file);jsonCount++}catch(error){failures.push(file+": "+error)}
 if(/\.(ts|json|lang|mcfunction)$/.test(file)&&!file.startsWith("tools/gen/storm/")&&!file.startsWith("docs/")){
  const text=fs.readFileSync(file,"utf8");if(/witherstormmod[:.]|symbiont:|falling_block:|misc:(?:phlegm_container|crystal|beam)/.test(text))failures.push(file+": stale source identifier");
 }
}
const local=[...walk(bp+"/blocks/decayed_content"),...walk(bp+"/items/decayed_content"),...walk(bp+"/entities/decayed_content"),...walk(bp+"/loot_tables/blocks/decayed_content"),...walk(bp+"/loot_tables/entities/decayed_content"),...walk(bp+"/recipes/decayed_content"),...walk(rp+"/models/blocks/decayed_content"),...walk(rp+"/models/entity/decayed_content"),...walk(rp+"/animations/decayed_content"),...walk(rp+"/entity/decayed_content"),...walk(rp+"/attachables/decayed_content"),...walk(rp+"/particles/decayed_content"),rp+"/render_controllers/decayed_content.json",rp+"/block_culling/decayed_content_withered_leaves.json"].filter(f=>f.endsWith(".json"));
const documents=local.map(f=>({file:f,json:read(f)})),ids=new Set<string>(),geometry=new Set<string>(),animations=new Set<string>(),controllers=new Set<string>(),culling=new Set<string>(),components=new Set<string>();
const terrain=read(rp+"/textures/terrain_texture.json").texture_data,icons=read(rp+"/textures/item_texture.json").texture_data,sounds=read(rp+"/sounds/sound_definitions.json").sound_definitions;
for(const {json:j} of documents){
 for(const kind of ["minecraft:block","minecraft:item","minecraft:entity"])if(j[kind])ids.add(j[kind].description.identifier);
 for(const g of j["minecraft:geometry"]??[])geometry.add(g.description.identifier);
 for(const a of Object.keys(j.animations??{}))animations.add(a);
 for(const c of Object.keys(j.render_controllers??{}))controllers.add(c);
 if(j["minecraft:block_culling_rules"])culling.add(j["minecraft:block_culling_rules"].description.identifier);
}
const textureExists=(name:string)=>[".png",".tga"].some(ext=>fs.existsSync(rp+"/"+name+ext));
for(const file of ["blocks/decayed_blocks","blocks/super_beacon","models/tools","entity/super_beacon","entity/command_block","particle/phlegm"].flatMap(dir=>walk(rp+"/textures/"+dir)).filter(f=>f.endsWith(".texture_set.json"))){
  const set=read(file)["minecraft:texture_set"];
  for(const value of Object.values(set))if(typeof value==="string"&&![".png",".tga"].some(ext=>fs.existsSync(path.dirname(file)+"/"+value+ext)))failures.push(file+": missing texture-set map "+value);
}
const visit=(value:any,key:string,file:string):void=>{
 if(typeof value==="string"){
  if(value.startsWith("textures/")&&!textureExists(value))failures.push(file+": missing texture "+value);
  if(value.startsWith("geometry.decayed_content.")&&!geometry.has(value))failures.push(file+": missing geometry "+value);
  if(value.startsWith("animation.decayed_content.")&&!animations.has(value))failures.push(file+": missing animation "+value);
  if(value.startsWith("controller.render.decayed_content.")&&!controllers.has(value))failures.push(file+": missing controller "+value);
  if(value.startsWith("loot_tables/")&&!fs.existsSync(bp+"/"+value))failures.push(file+": missing loot table "+value);
  if(value.startsWith("decayed_content_")&&(key==="texture"||key==="minecraft:icon")&&!terrain[value]&&!icons[value])failures.push(file+": missing atlas key "+value);
  if(key==="culling"&&!culling.has(value))failures.push(file+": missing culling rule "+value);
  return;
 }
 if(Array.isArray(value)){for(const v of value)visit(v,key,file);return}
 if(!value||typeof value!=="object")return;
 for(const [k,v]of Object.entries(value))visit(v,k,file);
};
for(const {file,json} of documents){
 visit(json,"",file);
 if(file.includes("/loot_tables/")||file.includes("/recipes/"))for(const m of JSON.stringify(json).matchAll(/"(decayed:[a-z0-9_.]+)"/g))if(!ids.has(m[1]))failures.push(file+": unresolved content item "+m[1]);
 const block=json["minecraft:block"];if(block)for(const c of [block.components,...(block.permutations??[]).map((p:any)=>p.components)])for(const id of Object.keys(c))if(id.startsWith("decayed:"))components.add(id);
 const entity=json["minecraft:client_entity"]?.description,attachable=json["minecraft:attachable"]?.description;
 for(const d of [entity,attachable].filter(Boolean))if(!ids.has(d.identifier))failures.push(file+": client identifier has no BP definition");
}
for(const [key,entry]of Object.entries({...terrain,...icons}))if(key.startsWith("decayed_content_"))visit(entry,"",key);
for(const [key,entry]of Object.entries(sounds))if(key.startsWith("decayed:")&&/phlegm|bowels|super_beacon/.test(key))for(const s of (entry as any).sounds){const name=typeof s==="string"?s:s.name;if(!fs.existsSync(rp+"/"+name+".ogg"))failures.push(key+": missing sound "+name)}
const source=walk("src/content").map(f=>fs.readFileSync(f,"utf8")).join("\n");
for(const id of components)if(!source.includes('"'+id+'"'))failures.push("Unregistered block component "+id);
const lang=fs.readFileSync(rp+"/texts/en_US.lang","utf8");
for(const {file,json}of documents){const component=json["minecraft:item"]?.components;const key=component?.["minecraft:display_name"]?.value;if(key?.startsWith("item.")||key?.startsWith("tile."))if(!lang.includes(key+"="))failures.push(file+": missing language key "+key)}
if(failures.length){console.error([...new Set(failures)].join("\n"));process.exitCode=1}else console.log(jsonCount+" changed JSON files parsed; "+documents.length+" content documents and "+components.size+" custom components checked; no stale identifiers or missing content references.");
