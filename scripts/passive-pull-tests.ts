import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import {build,transformSync} from "esbuild";
import {test} from "node:test";
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const mocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
mocks["clusters/displayEntity.js"]="import {Entity,spawned} from '@minecraft/server';export const createClusterFromBlock=(b,p)=>{if(b.typeId==='minecraft:air')return;const e=new Entity('new:'+spawned.length,'decayed:cluster',p??b.location);e.dimension=b.dimension;spawned.push({entity:e,typeId:b.typeId,point:p,block:{...b.location}});b.setType('minecraft:air');return e};";
const result=await build({stdin:{contents:"export * from './src/clusters/clusterUtils.ts';export * from './src/clusters/clusterPull.ts';export * from './src/clusters/variantSelection.ts';export * from './src/clusters/clusterShape.ts';export * from './src/clusters/floatingChunks.ts';export * from './src/clusters/clusterConfig.ts';export * from '@minecraft/server';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
 b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(mocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
 b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
 b.onLoad({filter:/clusterPull\.ts$/},a=>({contents:readFileSync(a.path,"utf8")+"\nexport {bodySources};",loader:"ts"}));
 b.onLoad({filter:/floatingChunks\.ts$/},a=>({contents:readFileSync(a.path,"utf8")+"\nexport {processTerrainImpacts,terrainImpacts,processJobs,pickTerrainBlockNear};",loader:"ts"}));
}}]});
const api=await import("data:text/javascript;base64,"+Buffer.from(result.outputFiles[0].text).toString("base64"));
const json=(p:string)=>JSON.parse(readFileSync(p,"utf8"));
const ground=(height:(x:number,z:number)=>number=()=>64,material="minecraft:stone")=>{
 const changed=new Map<string,string>();let reads=0,removed=0;
 const dimension:any={id:"overworld",heightRange:{min:-64,max:320},isChunkLoaded:()=>true,getBlock(p:any){
  reads++;const key=JSON.stringify(p),typeId=changed.get(key)??(p.y<=height(p.x,p.z)?material:"minecraft:air");
  return{...p,location:p,dimension,isValid:true,typeId,setType(t:string){changed.set(key,t);removed++}};
 }};
 return{dimension,block:dimension.getBlock({x:0,y:64,z:0}),reads:()=>reads,removed:()=>removed};
};
const source=(id:string)=>{const e=new api.Entity(id);e.components["minecraft:skin_id"]={value:1};e.components["minecraft:variant"]={value:8};return e};


test("early and covered Commanded stages qualify for passive sources without a beam",()=>{
 for(const stage of [1,5,10,101,102,103,104,11,15,16,20,39]){
 const e=new api.Entity("gate-"+stage,"decayed:commanded_wither",{x:0,y:65,z:0});e.components["minecraft:health"]={currentValue:100};e.components["minecraft:mark_variant"]={value:stage};
 e.dimension={id:"overworld"};assert.equal(api.isPassiveCommandedStorm(e),true);api.cache.vortexSources=[e];assert.equal(api.bodySources()[0]?.id,e.id);
 assert.ok(api.commandedClusterRadius(stage)>0);
 }
 for(const stage of [0,40]){const e=new api.Entity("inactive","decayed:commanded_wither");e.components["minecraft:health"]={currentValue:100};e.components["minecraft:mark_variant"]={value:stage};assert.equal(api.isPassiveCommandedStorm(e),false)}
});
test("passive conversion works before and after 1.6 at the consumed block Y",()=>{
 for(const stage of [1,10,101,15,16]){
 const g=ground(),e=new api.Entity("passive-"+stage,"decayed:commanded_wither",{x:0,y:66,z:0});
 e.dimension=g.dimension;g.dimension.id="stage-"+stage;e.components["minecraft:health"]={currentValue:100};e.components["minecraft:mark_variant"]={value:stage};
 g.dimension.getBlockFromRay=()=>({block:g.block});g.dimension.getEntities=()=>[];
 api.cache.commandedWithers=[e];api.cache.mainStormDragons=[];api.cache.vortexSources=[e];
 const start=api.spawned.length,random=Math.random;Math.random=()=>.1;
 try{for(let n=0;n<250;n+=2){api.system.currentTick=stage*1000+n;api.processJobs()}}finally{Math.random=random}
 const made=api.spawned.slice(start);assert.ok(made.length>0,"stage "+stage);
 for(const c of made){assert.equal(c.point.y,c.block.y);assert.equal(c.point.x,c.block.x+.5);assert.equal(c.point.z,c.block.z+.5)}
 assert.equal(new Set(made.map((c:any)=>JSON.stringify(c.block))).size,made.length,"no source block converted twice");
 }
});
test("real cluster factory refuses an already consumed block and retains requested position",()=>{
 const text=readFileSync("src/clusters/displayEntity.ts","utf8"),code=text.slice(text.indexOf("export const createClusterFromBlock="));
 let spawned=0;const location={x:3.5,y:64,z:-2.5},block:any={isValid:true,isAir:false,isLiquid:false,x:3,y:64,z:-3,dimension:{spawnEntity(_:string,p:any){spawned++;assert.deepEqual(p,location);return{}}}};
 const create=runInNewContext(transformSync(code.replace("export const","const")+"\ncreateClusterFromBlock;",{loader:"ts"}).code,{CLUSTER_ENTITY_TYPE:"decayed:cluster",reportCaughtError:(_:any,__:any,e:any)=>{throw e},claimBlockForEntity:()=>{block.isAir=true;return true}});
 assert.ok(create(block,location));assert.equal(create(block,location),undefined);assert.equal(spawned,1);
});
