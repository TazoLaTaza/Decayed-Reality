import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {runInNewContext} from "node:vm";
import ts from "typescript";
import {test} from "node:test";
const json=(p:string)=>JSON.parse(readFileSync(p,"utf8"));
const prop=(n:any,k:string)=>n?.properties?.find((p:any)=>p.name?.text===k)?.initializer;
test("entity float property defaults and ranges use float literals",()=>{
 for(const file of readdirSync("Decayed_Reality_BP/entities",{recursive:true}).filter(p=>String(p).endsWith(".json"))){
  const p="Decayed_Reality_BP/entities/"+file,j=ts.parseJsonText(p,readFileSync(p,"utf8"));
  const visit=(n:any)=>{if(prop(n,"type")?.text==="float")for(const v of [prop(n,"default"),...(prop(n,"range")?.elements??[])])if(v)assert.ok(!/^-?\d+$/.test(v.getText(j)),p+": "+v.getText(j));ts.forEachChild(n,visit)};visit(j);
 }
});
test("Commanded environment sensor declares triggers",()=>{
 const e=json("Decayed_Reality_BP/entities/wither_storm/wither_admin.json")["minecraft:entity"];
 assert.ok(Array.isArray(e.components["minecraft:environment_sensor"].triggers));
 assert.equal(e.components["minecraft:environment_sensor"].on_environment,undefined);
 assert.ok(e.events[e.components["minecraft:environment_sensor"].triggers[0].event]);
});
test("reported animation tracks do not combine expressions with precomputed cubic interpolation",()=>{
 for(const f of ["skybox.animation.json","wither_admin/commanded_wither_idle_n_misc.animation.json","wither_admin/commanded_wither_spawn.animation.json","wither_stages/commanded_wither_stages.animation.json"]){
  const j=json("Decayed_Reality_RP/animations/"+f);
  for(const a of Object.values(j.animations) as any[])for(const b of Object.values(a.bones??{}) as any[])for(const key of ["rotation","position","scale"]){const text=JSON.stringify(b[key])??"";assert.ok(!(text.includes("catmullrom")&&/(?:query\.|q\.|math\.|this)/i.test(text)),f+" "+key)}
 }
});
test("ported block placements and item icons resolve",()=>{
 const ids=new Set(readdirSync("Decayed_Reality_BP/blocks",{recursive:true}).filter(p=>String(p).endsWith(".json")).map(p=>json("Decayed_Reality_BP/blocks/"+p)["minecraft:block"]?.description?.identifier));
 for(const f of ["withered_dust","withered_mushroom"]){const j=json("Decayed_Reality_BP/blocks/decayed_content/"+f+".json");for(const c of j["minecraft:block"].components["minecraft:placement_filter"].conditions)for(const id of c.block_filter)if(typeof id==="string"&&id.startsWith("decayed:"))assert.ok(ids.has(id),id)}
 const atlas=json("Decayed_Reality_RP/textures/item_texture.json").texture_data;
 for(const f of ["withered_dust","withered_flesh_veins","withered_mushroom","withered_torch"]){const p=atlas["decayed_content_"+f].textures;assert.ok([".png",".tga"].some(ext=>existsSync("Decayed_Reality_RP/"+p+ext)),p)}
 const blocks=json("Decayed_Reality_RP/blocks.json");for(const [id,v]of Object.entries(blocks) as any)if(/^decayed:(withered_|stripped_withered_)/.test(id))assert.equal(v.textures,undefined,id);
});
const compile=(p:string)=>ts.transpileModule(readFileSync(p,"utf8").replace(/^import .*;\r?$/gm,""),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
test("config reads wait for world readiness and persisted settings survive reload",()=>{
 const store=new Map(),callbacks:any={},out:any={};let reads=0,ready=false;
 const world={getDynamicProperty(k:string){assert.ok(ready,"early native read");reads++;return store.get(k)},setDynamicProperty(k:string,v:any){store.set(k,v)},getAllPlayers:()=>[],afterEvents:{worldLoad:{subscribe(fn:any){callbacks.load=fn}}}};
 runInNewContext(compile("src/customComponents/config.ts"),{exports:out,world,system:{currentTick:0},scheduleInterval:(_:any,__:any,fn:any)=>{callbacks.tick=fn},reportCaughtError:(_:any,__:any,e:any)=>{throw e},console});
 assert.equal(out.Config.get("sample",42),42);assert.equal(out.Config.has("sample"),false);assert.equal(reads,0);
 ready=true;callbacks.load();assert.equal(out.Config.isLoaded(),true);assert.equal(out.Config.set("sample",17),true);assert.equal(out.Config.flush(),true);out.Config.reload();assert.equal(out.Config.get("sample",42),17);
});
test("removed entities do not trigger native component or death snapshot reads",()=>{
 const out:any={},invalid:any={id:"removed",isValid:false,getComponent(){assert.fail("invalid component read")},getProperty(){assert.fail("invalid property read")},hasTag(){assert.fail("invalid tag read")}};
 runInNewContext(compile("src/clusters/clusterUtils.ts"),{exports:out,reportCaughtError:(_:any,__:any,e:any)=>{throw e}});
 assert.equal(out.getComponentValue(invalid,"minecraft:skin_id",-1),-1);
 const context:any={exports:{},cache:{},system:{currentTick:0},validEntity:(e:any)=>e.isValid,reportCaughtError:(_:any,__:any,e:any)=>{throw e}};
 const helpers=runInNewContext(compile("src/clusters/stormDeathScatter.ts")+"\n({health,stringProperty,hasTag,rememberBody,rememberSevered,knownBodies,knownSevereds});",context);
 const snapshot={skin:1,location:{x:0,y:64,z:0}};helpers.knownBodies.set(invalid.id,snapshot);
 assert.equal(helpers.health(invalid),Infinity);assert.equal(helpers.stringProperty(invalid,"x"),"");assert.equal(helpers.hasTag(invalid,"x"),false);assert.equal(helpers.rememberBody(invalid),snapshot);assert.equal(helpers.rememberSevered(invalid),undefined);
});
