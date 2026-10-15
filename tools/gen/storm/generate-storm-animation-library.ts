import assert from "node:assert/strict";
import { readFileSync,readdirSync,mkdirSync,unlinkSync,realpathSync } from "node:fs";
import { dirname,resolve,sep } from "node:path";
import { createHash } from "node:crypto";
import { writeGeneratedText } from "./generatedText.ts";

const root="Decayed_Reality_RP/animations/wither_storm/tentacles",sourceRoot="tools/gen/storm/animation_sources/storm_tentacles",fixturePath="tools/gen/storm/fixtures/tentacle-animation-ownership.json",indexPath="tools/gen/storm/fixtures/storm-animation-library.json";
const read=(path:string)=>JSON.parse(readFileSync(path,"utf8")),hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex"),walk=(path:string):string[]=>readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path+"/"+e.name):[path+"/"+e.name]).filter(p=>p.endsWith(".json"));
const put=(path:string,value:unknown)=>{mkdirSync(dirname(path),{recursive:true});writeGeneratedText(path,JSON.stringify(value,null,2)+"\n");};
const check=process.argv.includes("--check"),fixture=read(fixturePath);
if(process.argv.includes("--import")){
 const groups=new Map<string,any>(),clips:Record<string,any>={},removed:string[]=[];
 for(const form of ["destroyer","devour","procedural","shared"]){
  const path=`${root}/${form}/motion.animation.json`,document=read(path);removed.push(path);
  for(const[id,animation]of Object.entries(document.animations) as [string,any][]){
   const owner=fixture.owners.find((o:any)=>id.startsWith(`animation.wither_storm.tentacles.${o.name}.`));assert.ok(owner,`Unmapped owner ${id}`);
   const suffix=id.slice(`animation.wither_storm.tentacles.${owner.name}.`.length),purpose=/^phase_[45]_/.test(suffix)?"layouts":suffix==="storm_birth"?"birth":/attack|legacy_b/.test(suffix)?"attacks":/^damage_state/.test(suffix)?"damage":/idle|agitated/.test(suffix)?"idle":"transitions",group=`${form}/${purpose}`,source=groups.get(group)??{format_version:document.format_version,templates:{},clips:{}};
   const mapping=Object.fromEntries(Object.keys(animation.bones).map((name,i)=>[`bone${i}`,name])),normalized={...animation,bones:Object.fromEntries(Object.entries(animation.bones).map(([,bone],i)=>[`bone${i}`,bone]))},key=hash(normalized).slice(0,16);
   source.templates[key]??=normalized;source.clips[id]={template:key,bones:mapping};groups.set(group,source);
   clips[id]={owner:owner.name,path:`${root}/${group}/${group.split("/").at(-1)}.animation.json`,hash:hash(animation)};
  }
 }
 for(const[group,source]of groups)put(`${sourceRoot}/${group}.json`,source);
 for(const evidence of fixture.evidence)for(const part of evidence.parts)part.path=clips[part.id].path;
 put(fixturePath,fixture);put(indexPath,{clips,removed});
}
const index=read(indexPath);
if(!check){
 for(const entry of Object.values(index.clips) as any[])entry.path=entry.path.replace(/([^/]+)\/motion\.animation\.json$/, "$1/$1.animation.json");
 for(const evidence of fixture.evidence)for(const part of evidence.parts)if(index.clips[part.id])part.path=index.clips[part.id].path;
 put(indexPath,index);put(fixturePath,fixture);
}
const generated=new Set<string>();let templates=0,clipCount=0;
for(const path of walk(sourceRoot)){
 const source=read(path),animations:Record<string,any>={},group=path.slice(sourceRoot.length+1,-5);templates+=Object.keys(source.templates).length;
 for(const[id,entry]of Object.entries(source.clips) as [string,any][]){
  assert.ok(!generated.has(id),`Duplicate source identifier ${id}`);generated.add(id);
  const template=source.templates[entry.template];assert.ok(template,`Missing template ${id}`);
  assert.deepEqual(Object.keys(entry.bones),Object.keys(template.bones),`Incomplete bone mapping ${id}`);
  const animation={...template,bones:Object.fromEntries(Object.entries(template.bones).map(([key,value])=>[entry.bones[key],value]))};
  assert.equal(hash(animation),index.clips[id]?.hash,`Authored clip changed ${id}`);assert.equal(index.clips[id].path,`${root}/${group}/${group.split("/").at(-1)}.animation.json`);
  animations[id]=animation;clipCount++;
 }
 const output=`${root}/${group}/${group.split("/").at(-1)}.animation.json`,text=JSON.stringify({format_version:source.format_version,animations},null,2)+"\n";
 if(check)assert.equal(readFileSync(output,"utf8").replace(/\r\n/g,"\n"),text.replace(/\r\n/g,"\n"),`Stale animation library ${output}`);else{mkdirSync(dirname(output),{recursive:true});writeGeneratedText(output,text);for(const old of walk(dirname(output)).filter(p=>p!==output)){const duplicate=read(old);if(duplicate.format_version!==source.format_version||Object.keys(duplicate).some(k=>!["format_version","animations"].includes(k))||Object.keys(duplicate.animations??{}).length!==Object.keys(animations).length||!Object.entries(duplicate.animations??{}).every(([id,clip])=>animations[id]&&hash(clip)===hash(animations[id])))continue;const target=realpathSync(old);assert.ok(target.startsWith(realpathSync(root)+sep)&&resolve(old)===target,`Unsafe removal ${old}`);unlinkSync(target);}}
}
assert.equal(generated.size,Object.keys(index.clips).length,"Missing generated clips");
if(process.argv.includes("--import"))for(const path of index.removed){const target=realpathSync(path),allowed=realpathSync(root)+sep;assert.ok(target.startsWith(allowed)&&resolve(path)===target,`Unsafe migration removal ${path}`);unlinkSync(target);}
console.log(`${clipCount} authored clips from ${templates} shared source templates in ${walk(sourceRoot).length} purpose files; public IDs, concrete bone mappings, lengths and keyframes preserved by hashes${check?"; generated files current":""}.`);
