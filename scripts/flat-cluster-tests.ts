import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import {build,transformSync} from "esbuild";
import {test} from "node:test";
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const mocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
const result=await build({stdin:{contents:"export * from './src/clusters/clusterShape.ts';export * from './src/clusters/floatingChunks.ts';export * from './src/clusters/clusterConfig.ts';export * from '@minecraft/server';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
 b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(mocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
 b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
 b.onLoad({filter:/floatingChunks\.ts$/},a=>({contents:readFileSync(a.path,"utf8")+"\nexport {processTerrainImpacts,terrainImpacts,processJobs};",loader:"ts"}));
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
test("flat surfaces select shape 14 with at most 26 support reads",()=>{
 let flats=0;for(let i=0;i<50;i++){const g=ground(),before=g.reads();if(api.selectTerrainClusterShape(source("surface-"+i),g.block)===14)flats++;assert.ok(g.reads()-before<=26)}
 assert.ok(flats>=15&&flats<=40);
});
test("steep, buried, artificial and tree anchors never select flat",()=>{
 for(const g of [ground((x,z)=>64+x),ground(()=>70),ground(()=>64,"minecraft:oak_planks"),ground(()=>64,"minecraft:oak_log")])
 for(let i=0;i<20;i++)assert.notEqual(api.selectTerrainClusterShape(source("reject-"+i),g.block),14);
});
test("flat footprint is one layer and wider than it is deep",()=>{
 const s=api.terrainClusterImpactSpec(14),m=api.createTerrainImpactShape(s.radius,14,0,s.maxBlocks);
 assert.equal(new Set(m.map((v:any)=>v.y)).size,1);assert.equal(m.length,6);
 assert.equal(Math.max(...m.map((v:any)=>v.x))-Math.min(...m.map((v:any)=>v.x))+1,3);
});
test("asymmetric footprint follows yaw instead of random seed",()=>{
 const s=api.terrainClusterImpactSpec(2),a=api.createTerrainImpactShape(s.radius,2,0,s.maxBlocks),b=api.createTerrainImpactShape(s.radius,2,99,s.maxBlocks,90);
 const keys=(m:any[])=>m.map(v=>[v.x||0,v.y||0,v.z||0].join(",")).sort();
 assert.deepEqual(keys(b),keys(a.map((v:any)=>({x:-v.z,y:v.y,z:v.x}))));
 assert.deepEqual(a,api.createTerrainImpactShape(s.radius,2,99,s.maxBlocks));
});
test("all normal models and flat model have bounded nonempty distinct layered masks",()=>{
 const signatures=new Set();
 for(const id of [...Array(11).keys(),14]){const s=api.terrainClusterImpactSpec(id),m=api.createTerrainImpactShape(s.radius,id,0,s.maxBlocks);
  assert.ok(m.length>0&&m.length<=64);assert.equal(new Set(m.map((v:any)=>[v.x,v.y,v.z].join(","))).size,m.length);assert.equal(s.maxBlocks,m.length);
  assert.ok(m.every((v:any)=>Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<=s.radius));signatures.add(JSON.stringify(m));
 }assert.ok(signatures.size>=10);
});
test("shape 14 has a declared range and resolves an existing flat geometry exclusively",()=>{
 const bp=json("Decayed_Reality_BP/entities/wither_storm/cluster.json")["minecraft:entity"].description.properties;
 assert.deepEqual(bp["decayed:terrain_shape"].range,[0,14]);
 const rp=json("Decayed_Reality_RP/entity/wither_storm/cluster.json")["minecraft:client_entity"].description;
 const rc=json("Decayed_Reality_RP/render_controllers/entity_blocks/cluster.json").render_controllers;
 const flat=rc["controller.render.flat_cluster"].geometry.split(".")[1].toLowerCase();
 assert.ok(json("Decayed_Reality_RP/models/entity/clusters/clusters.flat.json")[rp.geometry[flat]]);
 assert.ok(rp.render_controllers.some((v:any)=>v["controller.render.flat_cluster"]?.includes("== 14")));
 assert.ok(rp.render_controllers.some((v:any)=>v["controller.render.block"]?.includes("!= 14")));
 for(const model of rc["controller.render.block"].arrays.geometries["Array.models"])assert.ok(json("Decayed_Reality_RP/models/entity/clusters/clusters.json")[rp.geometry[model.split(".")[1].toLowerCase()]]);
});
test("impact processing keeps global removal/probe caps and protects construction",()=>{
 api.terrainImpacts.length=0;
 const g=ground(),e=new api.Entity("impact");e.dimension=g.dimension;
 for(let i=0;i<16;i++)assert.equal(api.queueTerrainClusterImpact(e,{x:i*10,y:64,z:0},7),true);
 assert.equal(api.queueTerrainClusterImpact(e,{x:0,y:64,z:0},7),false);
 const reads=g.reads();api.processTerrainImpacts();assert.ok(g.removed()<=6);assert.ok(g.reads()-reads<=24);
 api.terrainImpacts.length=0;
 const built=ground(()=>64,"minecraft:oak_planks");e.dimension=built.dimension;api.queueTerrainClusterImpact(e,{x:0,y:64,z:0},14);api.processTerrainImpacts();assert.equal(built.removed(),0);
});
test("queued cavities retain spawn yaw and skip unloaded chunks",()=>{
 api.terrainImpacts.length=0;const g=ground(),e=new api.Entity("yaw");e.dimension=g.dimension;e.rotation.y=90;
 api.queueTerrainClusterImpact(e,{x:0,y:64,z:0},14);
 const offsets=JSON.stringify(api.terrainImpacts[0].offsets);e.rotation.y=180;
 assert.equal(JSON.stringify(api.terrainImpacts[0].offsets),offsets);
 g.dimension.isChunkLoaded=()=>false;api.processTerrainImpacts();assert.equal(g.removed(),0);
});

test("real terrain marker writes shape 14 without clamping and retains material state",()=>{
 const sourceText=readFileSync("src/clusters/clusterData.ts","utf8");
 const start=sourceText.indexOf("export const markTerrainCluster="),end=sourceText.indexOf("export const isTerrainCluster=",start);
 const marker=transformSync(sourceText.slice(start,end).replace("export const","const")+"\nmarkTerrainCluster;",{loader:"ts",format:"cjs"}).code;
 const properties=json("Decayed_Reality_BP/entities/wither_storm/cluster.json")["minecraft:entity"].description.properties;
 const values=new Map(),tags=new Set();
 const e={setProperty(k:string,v:any){assert.ok(properties[k]);if(properties[k].type==="int")assert.ok(v>=properties[k].range[0]&&v<=properties[k].range[1]);values.set(k,v)}};
 const mark=runInNewContext(marker,{resolveClusterLeader:()=>e,TERRAIN_CLUSTER_CONFIG:api.TERRAIN_CLUSTER_CONFIG,terrainClusterVisual:()=>({material:4,grass:true,transparent:false}),setTag:(_:any,t:string,on:boolean)=>on?tags.add(t):tags.delete(t),CLUSTER_TAGS:api.CLUSTER_TAGS,setDynamic:()=>{},CLUSTER_DYNAMIC:api.CLUSTER_DYNAMIC,CLUSTER_PROPERTIES:api.CLUSTER_PROPERTIES,reportCaughtError:(_:any,__:any,error:any)=>{throw error}});
 mark(e,14,"minecraft:grass_block");assert.equal(values.get("decayed:terrain_shape"),14);assert.equal(values.get("decayed:terrain_grass"),true);assert.ok(tags.has("terrain_cluster_variant_14"));
});

test("Commanded Wither autonomously extracts terrain without a beam or leaves",()=>{
 const g=ground(),e=new api.Entity("autonomous-commanded","decayed:commanded_wither",{x:0,y:70,z:0});
 e.dimension=g.dimension;e.components["minecraft:mark_variant"]={value:16};e.components["minecraft:health"]={currentValue:100};
 g.dimension.getBlockFromRay=(_origin:any,direction:any)=>direction.y<0?{block:g.block}:undefined;
 g.dimension.getEntities=()=>[];api.cache.commandedWithers=[e];api.cache.mainStormDragons=[];api.cache.vortexSources=[];
 const count=api.spawned.length,random=Math.random;Math.random=()=>.1;
 try{for(let tick=0;tick<250;tick+=2){api.system.currentTick=tick;api.processJobs()}}finally{Math.random=random}
 assert.ok(api.spawned.length>count,"autonomous terrain creation must run");
 assert.ok(api.spawned.slice(count).some((c:any)=>api.owners.get(c.entity.id)?.id===e.id));
});
