import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import {build,transformSync} from "esbuild";
import {test} from "node:test";
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const mocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
const result=await build({stdin:{contents:"export * from './src/clusters/variantSelection.ts';export * from './src/clusters/clusterShape.ts';export * from './src/clusters/floatingChunks.ts';export * from './src/clusters/clusterConfig.ts';export * from '@minecraft/server';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"host",setup(b){
 b.onResolve({filter:/.*/},a=>{const p=resolve(a.resolveDir,a.path).replaceAll("\\","/"),k=Object.keys(mocks).find(k=>a.path===k||p.endsWith("/"+k));return k?{path:k,namespace:"mock"}:undefined});
 b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
 b.onLoad({filter:/floatingChunks\.ts$/},a=>({contents:readFileSync(a.path,"utf8")+"\nexport {processTerrainImpacts,terrainImpacts,processJobs,pickTerrainBlockNear,enqueueAtBlock,processOperation,jobs};",loader:"ts"}));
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


const destroyer=(id:string,phase=1)=>{const e=source(id);e.typeId="minecraft:ender_dragon";e.components["minecraft:variant"]={value:phase};return e};
test("all renderer variants unlock by Destroyer 5.5 independently of weights",()=>{
 const rc=json("Decayed_Reality_RP/render_controllers/entity_blocks/cluster.json").render_controllers;
 assert.equal(rc["controller.render.block"].arrays.geometries["Array.models"].length,api.NORMAL_CLUSTER_VARIANTS);
 assert.equal(rc["controller.render.flat_cluster"].arrays.geometries["Array.models"].length,api.FLAT_CLUSTER_VARIANTS);
 for(const flat of [false,true]){const last=flat?14:11;let previous=0;
 for(let phase=1;phase<=12;phase++){const stage={devour:false,phase,growth:0},[min,max]=api.clusterVariantRange(stage,flat);
 assert.equal(min,1);assert.ok(max>=previous);previous=max;
 for(let v=1;v<=max;v++){const bias=1+3*(phase-1)/11,seed=Math.floor(Math.pow((v-.5)/max,bias)*4294967296);assert.equal(api.selectPhaseClusterVariant(stage,flat,seed)+1,v)}
 }assert.equal(previous,last)}
});
test("later Destroyer weights reduce the early range while keeping it possible",()=>{
 for(const flat of [false,true]){let previous=-1;
 for(let phase=1;phase<=12;phase++){let sum=0;const stage={devour:false,phase,growth:0};
 for(let n=0;n<10000;n++)sum+=api.selectPhaseClusterVariant(stage,flat,Math.floor(n/10000*4294967296))+1;
 assert.ok(sum>=previous);previous=sum}
 const stage={devour:false,phase:12,growth:0},last=flat?14:11;let later=0;
 for(let n=0;n<10000;n++)if(api.selectPhaseClusterVariant(stage,flat,Math.floor(n/10000*4294967296))+1>=Math.ceil(last*.4))later++;
 assert.ok(later>9500);assert.equal(api.selectPhaseClusterVariant(stage,flat,0),0);
 }
});
test("grass family proportions progress from flat 75 percent to 95 percent",()=>{
 for(const [phase,expected] of [[1,.75],[6,.75+.2*5/11],[12,.95]]){
 const counts:any={flat:0,single:0,glue:0,normal:0};
 for(let n=0;n<10000;n++)counts[api.destroyerGrassKind(phase,true,Math.floor(n/10000*4294967296))]++;
 assert.ok(Math.abs(counts.flat/10000-expected)<.001);
 assert.ok(counts.flat>counts.single&&counts.single>counts.glue&&counts.normal===0);
 for(let n=0;n<100;n++)assert.notEqual(api.destroyerGrassKind(phase,false,n*42949672),"flat");
 }
});
test("real grass selector heavily prefers flat without increasing support reads",()=>{
 for(const id of ["minecraft:grass_block","minecraft:grass"]){const counts:any={flat:0,single:0,glue:0,normal:0};const g=ground(()=>64,id);
 for(let i=0;i<3000;i++){const before=g.reads(),selection=api.selectTerrainCluster(destroyer("grass-new-"+i,12),g.block);assert.ok(selection);assert.ok(g.reads()-before<=26);
 counts[selection.kind??(selection.shape===14?"flat":"normal")]++}
 assert.ok(counts.flat>counts.single&&counts.single>counts.glue&&counts.normal===0,JSON.stringify(counts));
 }
});
test("isolated exposed grass can still produce flat terrain clusters",()=>{
 const g=ground((x:number,z:number)=>x===0&&z===0?64:63,"minecraft:grass_block");let flats=0;
 for(let i=0;i<500;i++){const before=g.reads(),selection=api.selectTerrainCluster(destroyer("isolated-grass-"+i,12),g.block);assert.ok(selection);assert.ok(g.reads()-before<=26);if(selection.shape===14)flats++}
 assert.ok(flats>=430,`flat=${flats}`);
});
test("terrain exposure and crater guards still reject invalid anchors",()=>{
 for(const g of [ground(()=>67),ground((x:number,z:number)=>x===0&&z===0?64:66)])assert.equal(api.selectTerrainCluster(destroyer("crater",12),g.block),undefined);
});
test("Destroyer singular and glued extraction accept grass while Devour remains restricted",()=>{
 for(const members of [1,2]){const g=ground(()=>64,"minecraft:grass_block"),e=destroyer("extract-"+members);e.location={x:0,y:65,z:0};e.dimension=g.dimension;e.components["minecraft:health"]={currentValue:100};e.families.add("main_wither_storm");g.dimension.id="test-"+members;
 g.dimension.getBlockFromRay=()=>({block:g.block});g.dimension.getEntities=()=>[];
 assert.equal(api.enqueueAtBlock(e,"vortex",g.block,members,2),true);
 const job=api.jobs.at(-1),before=api.spawned.length;while(job.index<job.offsets.length)api.processOperation(job);
 assert.ok(api.spawned.length>before);assert.ok(api.spawned.slice(before).every((c:any)=>c.typeId==="minecraft:grass_block"));
 e.components["minecraft:skin_id"]={value:3};assert.equal(api.enqueueAtBlock(e,"vortex",g.block,members,2),false);
 }
});
test("Devour and Commanded variant ranges remain unchanged",()=>{
 for(const flat of [false,true])assert.deepEqual(api.clusterVariantRange({devour:true,phase:7,growth:0},flat),[8,flat?14:11]);
 for(let phase=1;phase<=12;phase++)assert.deepEqual(api.clusterVariantRange({devour:false,commanded:true,phase,growth:0}),[1,[1,1,2,2,3,3,4,4,5,5,6,7][phase-1]]);
 const g=ground(()=>64,"minecraft:grass_block"),e=destroyer("devour",12);e.components["minecraft:skin_id"]={value:3};e.components["minecraft:variant"]={value:22};
 for(let i=0;i<30;i++){e.id="devour-"+i;assert.equal(api.selectTerrainCluster(e,g.block).shape,14)}
});
