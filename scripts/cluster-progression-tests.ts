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

test("Destroyer unlocks exactly models 1 through 7 at the existing phase boundaries",()=>{
 const expected=[1,1,2,2,3,3,4,4,5,5,6,7];
 expected.forEach((max,i)=>{assert.deepEqual(api.clusterVariantRange({devour:false,phase:i+1,growth:999}),[1,max]);
 const seen=new Set();for(let n=0;n<1000;n++)seen.add(api.selectPhaseClusterVariant({devour:false,phase:i+1,growth:999},false,Math.floor(n/1000*4294967296))+1);
 assert.equal(Math.max(...seen as Set<number>),max);assert.equal(Math.min(...seen as Set<number>),1)});
});
test("Devour ranges grow and phase seven excludes small normal and flat models",()=>{
 for(const flat of [false,true]){let previous=0;
 for(let phase=1;phase<=7;phase++){const [min,max]=api.clusterVariantRange({devour:true,phase,growth:0},flat);assert.ok(min>=previous);previous=min;
 for(let n=0;n<100;n++){const v=api.selectPhaseClusterVariant({devour:true,phase,growth:0},flat,n*42949672)+1;assert.ok(v>=min&&v<=max);if(phase===7)assert.ok(v>=8)}
 }assert.deepEqual(api.clusterVariantRange({devour:true,phase:7,growth:0},flat),[8,flat?14:11])}
});
test("procedural growth biases selection upward without crossing available bounds",()=>{
 for(const flat of [false,true]){let before=0,after=0;
 for(let n=0;n<1000;n++){const seed=n*4294967,a=api.selectPhaseClusterVariant({devour:true,phase:4,growth:0},flat,seed),b=api.selectPhaseClusterVariant({devour:true,phase:4,growth:100},flat,seed);assert.ok(b>=a);before+=a;after+=b}assert.ok(after>before)}
});
test("grass requires real flat support and never falls through to normal",()=>{
 const flat=ground(()=>64,"minecraft:grass_block"),slope=ground((x:number)=>64+x,"minecraft:grass_block");
 for(let i=0;i<100;i++){assert.equal(api.selectTerrainCluster(source("grass-"+i),flat.block)?.shape,14);assert.equal(api.selectTerrainCluster(source("grass-"+i),slope.block),undefined)}
});
test("crater floors and buried anchors are rejected beside higher ground",()=>{
 const crater=ground((x:number,z:number)=>x===0&&z===0?64:66),buried=ground(()=>67);
 assert.equal(api.selectTerrainCluster(source("hole"),crater.block),undefined);assert.equal(api.selectTerrainCluster(source("buried"),buried.block),undefined);
});
test("top-down terrain sampling cannot choose a cave below the exposed surface",()=>{
 const g=ground(()=>70);const block=api.pickTerrainBlockNear(g.dimension,{x:0,y:50,z:0},5);assert.equal(block?.y,70);assert.ok(g.reads()<=3*(api.SPAWN_CONFIG.verticalScan*2+1)+1);
});
test("every phase-selected flat variant resolves both its geometry and footprint",()=>{
 const rp=json("Decayed_Reality_RP/render_controllers/entity_blocks/cluster.json").render_controllers["controller.render.flat_cluster"],aliases=json("Decayed_Reality_RP/entity/wither_storm/cluster.json")["minecraft:client_entity"].description.geometry,models=json("Decayed_Reality_RP/models/entity/clusters/clusters.flat.json");
 assert.ok(rp.geometry.includes("decayed:flat_variant"));
 for(let i=0;i<14;i++){assert.ok(models[aliases[rp.arrays.geometries["Array.models"][i].split(".")[1].toLowerCase()]]);const spec=api.terrainClusterImpactSpec(14,i);assert.ok(spec.maxBlocks>0&&spec.maxBlocks<=64);assert.equal(api.createTerrainImpactShape(spec.radius,14,0,spec.maxBlocks,0,i).length,spec.maxBlocks)}
});
test("setdevourphase validates all targets before mutating any storm",()=>{
 const text=readFileSync("src/commands/stormCommands.ts","utf8"),start=text.indexOf("const phaseCommand="),end=text.indexOf("\nconst help=",start);
 let changed=0;const destroyer={typeId:"minecraft:ender_dragon",getComponent:()=>({value:1})},devour={typeId:"minecraft:ender_dragon",getComponent:()=>({value:3})};
 const invoke=(owners:any[])=>runInNewContext(transformSync(text.slice(start,end)+"\nphaseCommand;",{loader:"ts"}).code,{phaseRequest:()=>({operation:"set",form:"devour",stage:"7"}),choose:()=>owners,setPhase:()=>changed++,tickHeadController:()=>{}});
 assert.throws(()=>invoke([devour,destroyer])({action:"setdevourphase",args:{operation:"7"}}),/Destroyer/);assert.equal(changed,0);
 invoke([devour])({action:"setdevourphase",args:{operation:"7"}});assert.equal(changed,1);
});

test("real terrain marker rejects grass material for every normal variant",()=>{
 const text=readFileSync("src/clusters/clusterData.ts","utf8"),a=text.indexOf("export const markTerrainCluster="),b=text.indexOf("export const isTerrainCluster=",a);
 const marker=runInNewContext(transformSync(text.slice(a,b).replace("export const","const")+"\nmarkTerrainCluster;",{loader:"ts"}).code,{isGrassTerrain:api.isGrassTerrain,resolveClusterLeader:()=>assert.fail("grass reached normal marker")});
 for(let variant=0;variant<11;variant++)for(const id of ["minecraft:grass","minecraft:grass_block"])assert.equal(marker({},variant,id),undefined);
});
