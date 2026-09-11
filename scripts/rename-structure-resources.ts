import {readFileSync,writeFileSync,existsSync,renameSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import nbt from "prismarine-nbt";
const p="docs/resource-rename.json",report=JSON.parse(readFileSync(p,"utf8"));
assert.ok(!report.structures,"Structure migration already applied");
const hash=(data:Buffer|string)=>createHash("sha256").update(data).digest("hex");
const files=execFileSync("rg",["-l","sickened","Decayed_Reality_BP","Decayed_Reality_RP","-g","!main.js"],{encoding:"utf8"}).trim().split(/\r?\n/).map(p=>p.replaceAll("\\","/"));
const shared="Decayed_Reality_BP/loot_tables/decayed_bio/entities/sickened.json";if(existsSync(shared))files.push(shared);
for(const from of new Set(files)){
  const to=from.replace(/\bsickened\b/g,"withered"),data=readFileSync(from,"utf8").replace(/\bsickened\b/g,"withered");
  if(from!==to){assert.ok(!existsSync(to));renameSync(from,to)}
  writeFileSync(to,data);if(!report.files.some((f:any)=>f.to===from))report.files.push({from,to});else report.files.find((f:any)=>f.to===from).to=to;
  const definition=report.definitions.find((d:any)=>d.file===to);if(definition)definition.sha256=hash(data);
}
report.resources.sickened="withered";
const structures=execFileSync("rg",["-a","-l","tainted_|sickened_|decayed:withered_|decayed:smooth_withered_","Decayed_Reality_BP/structures"],{encoding:"utf8"}).trim().split(/\r?\n/).map(p=>p.replaceAll("\\","/"));
const ids=new Map(report.identifiers.map((d:any)=>[d.id,d.to]));
report.structures=[];
for(const file of structures){
  const before=readFileSync(file),{parsed,type}=await nbt.parse(before);let count=0;
  const replace=(v:any):any=>{
    if(typeof v==="string"&&ids.has(v)){count++;return ids.get(v)}
    if(Array.isArray(v))return v.map(replace);
    if(v&&typeof v==="object"&&!Buffer.isBuffer(v))for(const key of Object.keys(v))v[key]=replace(v[key]);
    return v;
  };
  replace(parsed);if(!count)continue;
  const bytes=nbt.writeUncompressed(parsed,type);const next=await nbt.parse(bytes);assert.deepEqual(next.parsed,parsed,"NBT round-trip "+file);
  writeFileSync(file,bytes);report.structures.push({file,references:count,sha256:hash(bytes)});report.files.push({from:file,to:file});
}
writeFileSync(p,JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify({structures:report.structures.length,references:report.structures.reduce((n:number,s:any)=>n+s.references,0)}));
