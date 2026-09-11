import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {dirname} from "node:path";
const rp="Decayed_Reality_RP/",walk=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+e.name+"/"):[dir+e.name]);
const exists=(p:string)=>["",".png",".tga"].some(ext=>existsSync(rp+p+ext));
const roots=["entity/cluster/","entity/withered/","entity/storm_flesh/","entity/command_block/","entity/super_beacon/","entity/falling_blocks/","entity/formidibomb/","entity/elixir/","entity/effects/","models/armor/","models/shields/","models/tools/","items/tools/","items/food/","items/withered/","ui/phasometer/","ui/sickness/","ui/fonts/","particle/phlegm/","particle/sickness/","blocks/super_beacon/"];
for(const dir of ["decayed_content","decayed_bio"])assert.ok(!existsSync(rp+"textures/"+dir),"Unmerged folder "+dir);
assert.ok(readdirSync(rp+"textures/entity",{withFileTypes:true}).every(e=>e.isDirectory()),"Loose entity textures");
let references=0,sets=0;
for(const file of walk(rp).filter(p=>p.endsWith(".json"))){
 for(const [,path]of readFileSync(file,"utf8").matchAll(/"(textures\/[^"\r\n]+)"/g)){
  assert.ok(!/^textures\/(?:decayed_content|decayed_bio)\//.test(path),file+": stale "+path);
  assert.ok(!/^textures\/entity\/(?:blocks|entity_blocks|decayed_stuff)\//.test(path),file+": stale "+path);
  if(!roots.some(root=>path.startsWith("textures/"+root)))continue;
  assert.ok(exists(path),file+": missing "+path);references++;
 }
}
for(const root of roots)for(const file of walk(rp+"textures/"+root).filter(p=>p.endsWith(".texture_set.json"))){
 const set=JSON.parse(readFileSync(file,"utf8"))["minecraft:texture_set"];
 for(const value of Object.values(set))if(typeof value==="string")assert.ok(exists(dirname(file).slice(rp.length).replaceAll("\\","/")+"/"+value),file+": missing map "+value);
 sets++;
}
for(const file of ["models/armor/rotten_ellegard/chestplate","models/armor/white_pumpkin/white_pumpkin","entity/wither_storm_body/tentacle/tentacle"])assert.ok(exists("textures/"+file),file);
console.log(`${references} integrated texture references and ${sets} texture sets validated; legacy texture folders removed.`);
