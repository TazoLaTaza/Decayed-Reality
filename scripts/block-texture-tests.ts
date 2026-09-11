import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {dirname,basename} from "node:path";
import {corruptedGround} from "../src/biology/rules.ts";
const rp="Decayed_Reality_RP/",root="textures/blocks/decayed_blocks/";
const walk=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+e.name+"/"):[dir+e.name]);
const exists=(path:string)=>["",".png",".tga"].some(ext=>existsSync(rp+path+ext));
const inheritedMissing=new Set([
 "wither_storm_death_block1","wither_storm_death_block2","wither_storm_death_block3","wither_storm_death_block4",
 "decayed_storm_flesh_blood","decayed_solidified_storm_blood","decayed_bloody_storm_flesh"
].map(name=>root+name));
let references=0,sets=0;
for(const file of walk(rp).filter(p=>p.endsWith(".json"))){
 const text=readFileSync(file,"utf8");
 for(const [,path]of text.matchAll(/"(textures\/[^"\r\n]+)"/g)){
  assert.ok(!/^textures\/decayed_(content|bio)\//.test(path),file+": stale texture path "+path);
  if(!path.startsWith(root))continue;
  if(inheritedMissing.has(path))continue;
  assert.ok(exists(path),file+": missing "+path);
  assert.ok(path.slice(root.length).includes("/"),file+": uncategorized "+path);
  references++;
 }
}
for(const file of walk(rp+root)){
 assert.notEqual(dirname(file).replaceAll("\\","/"),rp+root.slice(0,-1),"Uncategorized "+file);
 assert.ok(!/decayed_decayed_|decayed_withered_|mushroon/.test(basename(file)),"Redundant or misspelled name "+file);
 if(!file.endsWith(".texture_set.json"))continue;
 const set=JSON.parse(readFileSync(file,"utf8"))["minecraft:texture_set"];
 assert.equal(set.color,basename(file,".texture_set.json"),file+": mismatched color name");
 for(const value of Object.values(set))if(typeof value==="string")assert.ok(exists(dirname(file).slice(rp.length).replaceAll("\\","/")+"/"+value),file+": missing companion "+value);
 sets++;
}
assert.ok(exists(root+"decayed_stone/decayed_stone"));
assert.ok(exists(root+"withered_stone/withered_stone"));
assert.ok(exists(root+"withered_foliage/withered_bush"));
assert.ok(exists(root+"decayed_ground/decayed_dust_b"));
const sand=JSON.parse(readFileSync("Decayed_Reality_BP/blocks/decayed_blocks/decayed_sand.json","utf8"))["minecraft:block"];
assert.equal(sand.description.identifier,"decayed:decayed_sand");
assert.equal(sand.components["minecraft:material_instances"]["*"].texture,"decayed_sand");
assert.equal(JSON.parse(readFileSync(rp+"textures/terrain_texture.json","utf8")).texture_data.decayed_sand.textures,root+"decayed_ground/decayed_sand");
assert.ok(exists(root+"decayed_ground/decayed_sand"));
assert.ok(corruptedGround("decayed:decayed_sand"),"Renamed sand retains sickness exposure");
console.log(`${references} categorized texture references and ${sets} texture sets validated; ${inheritedMissing.size} pre-existing missing atlas paths excluded.`);
