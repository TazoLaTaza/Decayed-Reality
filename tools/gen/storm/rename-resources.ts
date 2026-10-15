import {readFileSync,writeFileSync,existsSync,mkdirSync,renameSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const manifestPath="docs/resource-rename.json";
const hash=(data:Buffer|string)=>createHash("sha256").update(data).digest("hex");
const files=execFileSync("rg",["--files","Decayed_Reality_BP","Decayed_Reality_RP","src","scripts"],{encoding:"utf8"}).trim().split(/\r?\n/).map(p=>p.replaceAll("\\","/"));
const read=(p:string)=>readFileSync(p,"utf8");
const blocks=files.filter(p=>/^Decayed_Reality_BP\/(blocks|items|entities)\//.test(p)&&p.endsWith(".json")).flatMap(p=>{
  const text=read(p);if(!/tainted_|sickened_|withered_/.test(text))return[];
  const j=JSON.parse(text);return ["minecraft:block","minecraft:item","minecraft:entity"].flatMap(kind=>j[kind]?[{file:p,kind,id:j[kind].description.identifier}]:[]);
});
if(process.argv.includes("--apply")){
  assert.ok(!existsSync(manifestPath),"Migration already applied");
  const oldNames=["withered_cobblestone","withered_cobblestone_slab","withered_cobblestone_stairs","withered_cobblestone_wall","withered_dirt","withered_dust","withered_planks","withered_mushroom","withered_log","withered_leaves","withered_sandstone","withered_sandstone_slab","withered_sandstone_stairs","withered_sandstone_wall","withered_wood","withered_stone","withered_stone_slab","smooth_withered_sandstone","smooth_withered_sandstone_slab","smooth_withered_sandstone_stairs","withered_stone_stair","withered_plank_slab","withered_plank_fence","withered_wood_stairs"];
  const tokens=new Map<string,string>(oldNames.map(name=>[name,name.startsWith("smooth_")?name.replace("smooth_withered","decayed_smooth"):name.replace("withered","decayed")]));
  const old=blocks.filter(d=>oldNames.includes(d.id.slice(8)));
  const newDefs=blocks.filter(d=>/tainted_|sickened_/.test(d.id));
  const terrain=JSON.parse(read("Decayed_Reality_RP/textures/terrain_texture.json")).texture_data;
  const icons=JSON.parse(read("Decayed_Reality_RP/textures/item_texture.json")).texture_data;
  const oldKeys=new Set<string>();
  for(const d of old){
    for(const m of read(d.file).matchAll(/"(?:texture|minecraft:icon)"\s*:\s*"([^"]+)"/g))if(/withered/.test(m[1]))oldKeys.add(m[1]);
    const stem=d.file.split("/").pop()!.split(".")[0];tokens.set(stem,stem.replace(d.id.slice(8),tokens.get(d.id.slice(8))!));
  }
  oldKeys.add("decayed_withered_mushroom");oldKeys.add("decayed:withered_dust");
  for(const key of oldKeys){
    for(const token of key.match(/[A-Za-z0-9_]+/g)??[])if(token.includes("withered"))tokens.set(token,token.replace("withered","decayed"));
    const entry=terrain[key]??icons[key];
    for(const m of JSON.stringify(entry??{}).matchAll(/textures\/[^"]+/g)){
      const stem=m[0].split("/").pop()!.replace(/\.(png|tga)$/,"");
      if(stem.includes("withered"))tokens.set(stem,stem.replace("withered","decayed"));
    }
  }
  const rewrite=(s:string):string=>s.replace(/[A-Za-z0-9_]+/g,token=>{
    if(token.includes("tainted_"))return token.replaceAll("tainted_","withered_");
    if(token.includes("sickened_"))return token.replaceAll("sickened_","withered_");
    return tokens.get(token)??token;
  }).replaceAll("/sickened/","/withered/");
  const scope=files.filter(p=>!p.endsWith("/main.js")&&p!=="tools/gen/storm/rename-resources.ts");
  if(existsSync("docs/biological-assets.json"))scope.push("docs/biological-assets.json");
  const changes:{from:string;to:string;data:Buffer;before:string}[]=[];
  for(const from of scope){
    const before=readFileSync(from),text=/\.(json|ts|js|mjs|lang|mcfunction)$/.test(from);
    let data=before,to=from.startsWith("Decayed_Reality_")?rewrite(from):from;
    if(text){
      let content=read(from);
      if(from.endsWith(".lang"))content=content.split("\n").map(line=>{
        const i=line.indexOf("=");if(i<0)return line;const key=line.slice(0,i),value=line.slice(i+1),next=rewrite(key);
        if(key===next)return line;
        return next+"="+(/tainted_|sickened_/.test(key)?value.replace(/\b(Tainted|Sickened)\b/g,"Withered"):value.replace(/\bWithered\b/g,"Decayed"));
      }).join("\n");
      else if(from==="src/clusters/stormDeathScatter.ts")continue;
      else content=rewrite(content);
      data=Buffer.from(content);
    }
    if(to!==from||!before.equals(data))changes.push({from,to,data,before:hash(before)});
  }
  const destinations=new Set<string>(),moving=new Set(changes.filter(c=>c.from!==c.to).map(c=>c.from));
  for(const c of changes){assert.ok(!destinations.has(c.to),"Destination collision "+c.to);destinations.add(c.to);assert.ok(c.to===c.from||!existsSync(c.to)||moving.has(c.to),"Would overwrite "+c.to)}
  const identifiers=[...old,...newDefs].map(d=>({...d,to:rewrite(d.id),target:rewrite(d.file),original:old.includes(d)}));
  const rewrittenIds=new Set<string>();
  for(const d of blocks){const key=d.kind+":"+rewrite(d.id);assert.ok(!rewrittenIds.has(key),"Identifier collision "+key);rewrittenIds.add(key)}
  const assets=changes.filter(c=>!/\.(json|ts|js|mjs|lang|mcfunction)$/.test(c.from)).map(c=>({from:c.from,to:c.to,sha256:c.before}));
  const definitions=identifiers.map(d=>({file:d.target,sha256:hash(rewrite(read(d.file)))}));
  const report={identifiers,resources:Object.fromEntries(tokens),assets,definitions,files:changes.map(c=>({from:c.from,to:c.to}))};
  for(const c of changes.filter(c=>c.from!==c.to)){const source=resolve(c.from),dest=resolve(c.to);assert.ok(source.startsWith(resolve(".")+"/")||source.startsWith(resolve(".")+"\\"));assert.ok(dest.startsWith(resolve(".")+"/")||dest.startsWith(resolve(".")+"\\"));mkdirSync(dirname(c.to),{recursive:true});renameSync(c.from,c.to)}
  for(const c of changes)writeFileSync(c.to,c.data);
  mkdirSync(dirname(manifestPath),{recursive:true});writeFileSync(manifestPath,JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify({definitions:identifiers.length,originals:old.length,assets:assets.length,files:changes.length}));
}else{
  const report=JSON.parse(read(manifestPath));
  for(const asset of report.assets)assert.equal(hash(readFileSync(asset.to)),asset.sha256,"Visual asset changed: "+asset.to);
  for(const d of report.definitions)assert.equal(hash(readFileSync(d.file)),d.sha256,"Renamed definition changed beyond reference mapping: "+d.file);
  for(const d of report.identifiers){const j=JSON.parse(read(d.target));assert.equal(j[d.kind].description.identifier,d.to)}
  const ids=new Set<string>();
  for(const p of files.filter(p=>/^Decayed_Reality_BP\/(blocks|items|entities)\//.test(p)&&p.endsWith(".json"))){
    const j=JSON.parse(read(p));for(const kind of ["minecraft:block","minecraft:item","minecraft:entity"])if(j[kind]){
      const id=j[kind].description.identifier,key=kind+":"+id;assert.ok(!ids.has(key),"Duplicate "+key);ids.add(key);
      assert.ok(!/tainted_|sickened_/.test(id),"Stale identifier "+id);
    }
  }
  for(const {to} of report.files){
    if(to.endsWith(".json"))JSON.parse(read(to));
    if(/\.(json|ts|lang|mcfunction)$/.test(to)&&to.startsWith("Decayed_Reality_"))assert.ok(!/tainted_|sickened_/.test(read(to)),"Stale reference "+to);
  }
  console.log(JSON.stringify({renamedDefinitions:report.identifiers.length,preservedAssets:report.assets.length,duplicateIdentifiers:0,files:report.files.length}));
}
