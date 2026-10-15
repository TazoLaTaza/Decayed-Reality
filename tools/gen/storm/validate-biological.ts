import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const fs=require("node:fs"),path=require("node:path"),cp=require("node:child_process"),ts=require("typescript"),assert=require("node:assert/strict");
const manifest=JSON.parse(fs.readFileSync("docs/biological-assets.json","utf8"));
const read=(f:string):any=>{const result=ts.parseConfigFileTextToJson(f,fs.readFileSync(f,"utf8"));assert.ok(!result.error,f+": "+result.error?.messageText);return result.config};
const changed=[...new Set([...cp.execFileSync("git",["diff","--name-only"],{encoding:"utf8"}).trim().split(/\r?\n/),...cp.execFileSync("git",["ls-files","--others","--exclude-standard"],{encoding:"utf8"}).trim().split(/\r?\n/)])].filter(Boolean);
const existing=new Set(cp.execFileSync("git",["ls-files"],{encoding:"utf8"}).split(/\r?\n/));
let strict=0,jsonc=0;
for(const f of changed){
  if(f.endsWith(".json")){
    read(f);try{JSON.parse(fs.readFileSync(f,"utf8"));strict++}catch(error){assert.ok(existing.has(f),"New JSON must be strict: "+f);jsonc++}
  }
  if(/\.(json|ts|lang|js)$/.test(f)&&!f.startsWith("docs/")&&!f.startsWith("tools/gen/storm/")){
    const value=fs.readFileSync(f,"utf8");assert.ok(!/(?:witherstormmod|cwsbp|symbiont):/i.test(value),"Stale namespace: "+f);
  }
}
const values=(v:any):string[]=>typeof v==="string"?[v]:v&&typeof v==="object"?Object.values(v).flatMap(values):[];
const ids=new Set<string>(),definitions=new Set<string>(),entities:any[]=[];
for(const f of manifest.files.filter((f:string)=>f.endsWith(".json"))){
  const j=read(f),e=j["minecraft:entity"],item=j["minecraft:item"];
  if(e||item){const id=(e??item).description.identifier;assert.ok(id.startsWith("decayed:"),f);assert.ok(!ids.has(id),"Duplicate new identifier "+id);ids.add(id);if(e)entities.push({f,e})}
  for(const section of ["animations","animation_controllers","render_controllers"])for(const id of Object.keys(j[section]??{})){assert.ok(!definitions.has(id),"Duplicate resource "+id);definitions.add(id)}
  for(const g of j["minecraft:geometry"]??[])definitions.add(g.description.identifier);
  if(j.particle_effect)definitions.add(j.particle_effect.description.identifier);
}
for(const {f,e} of entities){
  const walk=(v:any):void=>{if(!v||typeof v!=="object")return;for(const [key,x] of Object.entries(v)){
    if(key==="component_groups"&&Array.isArray(x))for(const id of x)assert.ok(e.component_groups?.[id],f+": missing component group "+id);
    if((key==="event"||key==="trigger")&&typeof x==="string"&&!x.startsWith("minecraft:"))assert.ok(e.events?.[x],f+": missing event "+x);
    walk(x);
  }};
  walk(e.events);walk(e.components);walk(e.component_groups);
}
for(const f of manifest.files.filter((f:string)=>f.endsWith(".json")&&f.startsWith("Decayed_Reality_RP/")&&!["Decayed_Reality_RP/sounds.json","Decayed_Reality_RP/sounds/sound_definitions.json","Decayed_Reality_RP/ui/hud_screen.json","Decayed_Reality_RP/textures/item_texture.json"].includes(f))){
  for(const value of values(read(f))){
    if(value.startsWith("textures/"))assert.ok(["",".png",".tga"].some(ext=>fs.existsSync("Decayed_Reality_RP/"+value+ext)),f+": missing texture "+value);
    if(/^(geometry\.|animation\.|controller\.animation\.|controller\.render\.)decayed_bio\./.test(value))assert.ok(definitions.has(value),f+": missing resource "+value);
    if(/^decayed:(wither_sickness|withered_smoke|withered_bee_particle)$/.test(value))assert.ok(definitions.has(value),f+": missing particle "+value);
  }
}
for(const copy of manifest.copies)assert.ok(fs.readFileSync(copy.source).equals(fs.readFileSync(copy.target)),"Asset copy mismatch: "+copy.target);
for(const id of ids){
  let matches="";try{matches=cp.execFileSync("git",["grep","-n","-F",'"'+id+'"',"HEAD","--","Decayed_Reality_BP/entities","Decayed_Reality_BP/items"],{encoding:"utf8"})}catch(error){assert.equal((error as any).status,1)}
  assert.ok(!matches.split(/\r?\n/).some((l:string)=>l.includes('"identifier"')),"Identifier collides with existing pack: "+id);
}
const tentacle=entities.find(({e}:any)=>e.description.identifier==="decayed:tentacle").e;
assert.ok(!tentacle.description.animations&&!tentacle.component_groups.grab["minecraft:rideable"],"Tentacle must not lock riders");
assert.equal(tentacle.component_groups.authored_test["minecraft:timer"].time,45);
assert.ok(!tentacle.components["minecraft:timer"],"Standalone procedural test must not expire during calibration");
const hud=read("Decayed_Reality_RP/ui/hud_screen.json"),uiDefs=read("Decayed_Reality_RP/ui/_ui_defs.json").ui_defs;
assert.equal(uiDefs.filter((f:string)=>f==="ui/decayed_sickness_hearts.json").length,1);
assert.ok(hud.decayed_phaseometer,"Existing phaseometer UI was lost");
assert.ok(definitions.has("decayed:withered_smoke"));
console.log(JSON.stringify({strictJson:strict,existingJsonc:jsonc,entities:entities.length,newIdentifiers:ids.size,resources:definitions.size,copiedAssets:manifest.copies.length,staleNamespaces:0}));
