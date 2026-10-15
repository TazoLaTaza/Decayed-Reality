import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { writeGeneratedText } from "./generatedText.ts";

const root="Decayed_Reality_RP/animations/",texts=new Map<string,string>(),documents=new Map<string,any>(),get=(path:string)=>{if(!documents.has(path)){const text=process.argv.includes("--restore-format")?execFileSync("git",["show",`HEAD:${root+path}`],{encoding:"utf8",maxBuffer:16*1024*1024}):readFileSync(root+path,"utf8");texts.set(path,text);documents.set(path,JSON.parse(text));}return documents.get(path);};
const remove=(text:string,id:string)=>{
 const start=text.indexOf(JSON.stringify(id));if(start<0)return text;let end=text.indexOf("{",start),depth=0,quoted=false;
 for(;end<text.length;end++){const c=text[end];if(quoted&&c==="\\"){end++;continue;}if(c==='"')quoted=!quoted;if(quoted)continue;if(c==="{")depth++;if(c==="}"&&!--depth)break;}
 let after=end+1;while(/\s/.test(text[after]??""))after++;
 if(text[after]===","){const line=text.lastIndexOf("\n",start)+1,next=text.indexOf("\n",after);return text.slice(0,line)+text.slice(next<0?after+1:next+1);}
 let before=start;while(before>0&&/\s/.test(text[before-1]))before--;if(text[before-1]===",")before--;
 return text.slice(0,before)+text.slice(end+1);
};
const duplicates=[
 ["animation.debris_vortex.rotate","wither_storm/debris_vortex_ring.animation.json","wither_storm/wither_storm_debris_n_particles.animation.json"],
 ["animation.debris_vortex.appear6","wither_storm/debris_vortex_ring.animation.json","wither_storm/wither_storm_debris_n_particles.animation.json"],
 ["animation.wither_storm_phase5.5.ragefly","wither_storm/wither_storm_attack_n_agitated.animation.json","wither_storm/wither_storm_idle.json"],
 ["animation.wither_storm.location.severed","wither_storm/wither_storm_debris_n_particles.animation.json","wither_storm/wither_storm_idle.json"],
 ["animation.wither_storm.debris_ambience","wither_admin/commanded_wither.ambience.animation.json","wither_admin/commanded_wither_spawn.animation.json"],
];
for(const[id,keep,path]of duplicates){const retained=get(keep).animations[id],document=get(path);assert.ok(retained,`Missing retained animation ${id}`);if(document.animations[id]){assert.deepEqual(document.animations[id],retained,`Conflicting duplicate ${id}`);delete document.animations[id];texts.set(path,remove(texts.get(path)!,id));}}
const idle=get("wither_storm/wither_storm_idle.json"),id="animation.wither_storm.tentacle_grab",legacy=id+".legacy_idle";
if(idle.animations[id]){assert.ok(!idle.animations[legacy]);idle.animations[legacy]=idle.animations[id];delete idle.animations[id];const path="wither_storm/wither_storm_idle.json";texts.set(path,texts.get(path)!.replace(JSON.stringify(id),JSON.stringify(legacy)));}
for(const[path,document]of documents){const text=texts.get(path)!;assert.deepEqual(JSON.parse(text),document);if(process.argv.includes("--restore-format"))assert.deepEqual(JSON.parse(readFileSync(root+path,"utf8")),document,"Concurrent animation changes would be overwritten");writeGeneratedText(root+path,text);}
console.log("Five identical duplicate Storm definitions removed; both distinct, unreferenced legacy grabs preserved under distinct IDs.");
