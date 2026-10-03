import { access, readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

const root=resolve("src"),failures=[],unchecked=[];
const files=[];
const visit=async directory=>{
  for(const entry of await readdir(directory,{withFileTypes:true})){
    const path=resolve(directory,entry.name);
    if(entry.isDirectory())await visit(path);else if(entry.isFile()&&entry.name.endsWith(".ts"))files.push(path);
  }
};
await visit(root);
for(const file of files){
  const source=await readFile(file,"utf8"),relative=file.slice(root.length+1).replaceAll("\\","/");
  if(/runCommandAsync/.test(source))failures.push(`${relative}: removed runCommandAsync API`);
  const nativeCalls=[...source.matchAll(/system\.run(?:Timeout|Interval)?\s*\(/g)].length;
  const nativeLimit=relative==="core/Scheduler.ts"?Infinity:relative==="systems/proceduralTentacle.ts"?3:relative==="systems/stormTentacle.ts"?1:relative==="systems/endertownGenerator.ts"?5:relative==="clusters/clusterDarkness.ts"?1:0;
  if(nativeCalls>nativeLimit)failures.push(relative+": untracked system.run* call");
  if(/\bonPlayerDestroy\s*[:(]/.test(source))failures.push(`${relative}: removed onPlayerDestroy custom-component callback`);
  if(/\bGameMode\.(?:creative|survival|adventure|spectator)\b/.test(source))failures.push(`${relative}: obsolete lowercase GameMode member`);
  if(/\.getEquipment\(\s*["'](?:Mainhand|Offhand)["']\s*\)/.test(source))failures.push(`${relative}: string equipment slot instead of EquipmentSlot enum`);
  const marker=source.indexOf("@ts-nocheck");
  if(marker>source.indexOf("\n"))failures.push(`${relative}: @ts-nocheck is not a leading directive`);
  else if(marker>=0)unchecked.push(relative);
}
try{await access(resolve("Decayed_Reality_BP/manifest.json"))}catch{failures.push("Decayed_Reality_BP/manifest.json is missing")}
if(failures.length){console.error(failures.join("\n"));process.exitCode=1}
else console.info(`Static audit passed for ${files.length} TypeScript files; ${unchecked.length} legacy files remain unchecked.`);
