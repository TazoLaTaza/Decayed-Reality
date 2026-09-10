import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import {build} from "esbuild";
import {test} from "node:test";
const legacy=readFileSync("scripts/storm-regression-tests.mjs","utf8");
const mocks=runInNewContext(legacy.slice(legacy.indexOf("const mocks="),legacy.indexOf("const modules="))+"\nmocks;") as Record<string,string>;
const modules=["storm_head/state","storm_head/source","storm_head/beamController","storm_head/beamClusters","clusters/clusterPull","clusters/clusterConfig"];
const extra:Record<string,string>={"clusterPull.ts":"export {collectLeaders,applyVortexPull};","beamClusters.ts":"export {queueCapture,tickPendingCaptures,pendingCaptures};"};
const bundle=await build({stdin:{contents:modules.map(p=>"export * from './src/"+p+".ts';").join("\n")+"\nexport * from '@minecraft/server';",resolveDir:resolve(".")},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"bedrock-test-host",setup(b){
  b.onResolve({filter:/.*/},args=>{const path=resolve(args.resolveDir,args.path).replaceAll("\\","/"),key=Object.keys(mocks).find(k=>args.path===k||path.endsWith("/"+k));return key?{path:key,namespace:"mock"}:undefined});
  b.onLoad({filter:/.*/,namespace:"mock"},args=>({contents:mocks[args.path],loader:"js"}));
  b.onLoad({filter:/(clusterPull|beamClusters)\.ts$/},args=>({contents:readFileSync(args.path,"utf8")+"\n"+extra[args.path.replaceAll("\\","/").split("/").pop()!],loader:"ts"}));
}}]});
const api=await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const setup=()=>{
  for(const key of ["beamLocks","headStates","headBindings","escapeCooldowns","pendingCaptures"])api[key].clear();
  for(const key of Object.keys(api.cache))api.cache[key]=[];
  api.cache.stormDragonDataById=new Map();api.owners.clear();api.children.clear();api.errors.length=0;
  const dim={id:"minecraft:overworld",getEntities:()=>[],getBlock:()=>undefined,getBlockFromRay:()=>undefined,isChunkLoaded:()=>true};
  const entity=(id:string,type="minecraft:ender_dragon",x=0)=>{const e=new api.Entity(id,type,{x,y:80,z:0});e.dimension=dim;return e};
  const storm=entity("storm");storm.families.add("main_wither_storm");storm.components={"minecraft:health":{currentValue:100},"minecraft:skin_id":{value:1},"minecraft:variant":{value:8}};
  api.cache.mainStormDragons=[storm];api.cache.stormDragonDataById.set(storm.id,{entity:storm});
  const head=(id:string,x=0,owner=storm)=>{const e=entity(id,undefined,x);e.components["minecraft:skin_id"]={value:10};e.setProperty("decayed:beam_distance",196);e.addTag("bm1");api.headBindings.set(id,owner.id);api.cache.stormHeadDragons.push(e);return e};
  const cluster=entity("cluster","decayed:cluster");cluster.location={x:0,y:83,z:80};cluster.setDynamicProperty("decayed:beam_body_owner",storm.id);api.cache.clusterEntities=[cluster];
  return {storm,head,cluster,entity};
};
await test("post-activation capture prioritizes original beam without teleporting",()=>{
  const {head,cluster}=setup(),original=head("original",3);head("closer");
  const before={...cluster.location};
  assert.equal(api.relockGeneratedCluster(cluster,original,api.collectBeamSources()),true);
  assert.equal(api.beamLocks.get(cluster.id).source.id,original.id);assert.deepEqual(cluster.location,before);
});
await test("missing original selects nearby same-body beam and never steals a valid lock",()=>{
  const {head,cluster,entity}=setup(),original=head("original",100),other=entity("other");
  api.cache.stormDragonDataById.set(other.id,{entity:other});
  head("foreign",0,other);const replacement=head("replacement",2);original.isValid=false;
  assert.equal(api.relockGeneratedCluster(cluster,original,api.collectBeamSources()),true);
  assert.equal(api.beamLocks.get(cluster.id).source.id,replacement.id);
  const closer=head("new");assert.equal(api.relockGeneratedCluster(cluster,closer,api.collectBeamSources()),true);
  assert.equal(api.beamLocks.get(cluster.id).source.id,replacement.id);
});
await test("distant beams cannot capture generated clusters",()=>{
  const {head,cluster}=setup(),original=head("original",100);head("far",200);
  assert.equal(api.relockGeneratedCluster(cluster,original,api.collectBeamSources()),false);
});
await test("shaking holds capture until activation and grace prevents vortex takeover",()=>{
  const {head,cluster}=setup(),original=head("original");cluster.setProperty("decayed:pullable",false);
  api.queueCapture(cluster,original);api.system.currentTick++;api.tickPendingCaptures();
  assert.equal(api.beamLocks.size,0);
  cluster.setProperty("decayed:pullable",true);assert.equal(api.collectLeaders(10).length,0);
  api.system.currentTick+=4;api.tickPendingCaptures();
  assert.equal(api.beamLocks.get(cluster.id).source.id,original.id);
  assert.equal(cluster.getDynamicProperty("decayed:beam_capture_until"),undefined);assert.equal(api.pendingCaptures.size,0);
});
await test("failed capture retries are bounded then permit vortex fallback",()=>{
  const {head,cluster}=setup(),original=head("original",100);
  api.queueCapture(cluster,original);api.system.currentTick++;
  for(let i=0;i<4;i++){api.tickPendingCaptures();assert.equal(api.collectLeaders(10).length,0);api.system.currentTick+=8}
  api.tickPendingCaptures();assert.equal(api.pendingCaptures.size,0);assert.equal(api.collectLeaders(10).length,1);
});
await test("non-beam vortex is tighter and radially dominant with bounded acceleration",()=>{
  const {storm,cluster}=setup(),cfg={...api.getClusterPullConfig(),oscillationStrength:0,laneRadius:0};
  assert.equal(cfg.farRadius,20);assert.equal(cfg.innerRadius,6);assert.equal(api.getClusterPullConfig().laneRadius,2);
  assert.equal(cfg.basePull,1.16);assert.equal(cfg.directPullSpeed,3);assert.equal(cfg.vortexImpulseLimit,.84);assert.equal(cfg.pullAcceleration,.2);
  cluster.location={x:100,y:80,z:0};
  const source={id:storm.id,entity:storm,location:storm.location,vortexY:80,radiusMultiplier:1,intensity:1,pullMultiplier:1};
  const state={strength:0,nearTicks:0,mustPull:false};
  api.applyVortexPull(cluster,source,{x:0,y:0,z:0},cfg,state,1);
  assert.ok(state.strength<=.2);assert.ok(-cluster.velocity.x>Math.abs(cluster.velocity.z));assert.ok(Math.abs(cluster.velocity.z)>0);
  for(let i=0;i<20;i++){cluster.clearVelocity();api.applyVortexPull(cluster,source,{x:0,y:0,z:0},cfg,state,1)}
  assert.ok(Math.hypot(cluster.velocity.x,cluster.velocity.z)<=.840001);assert.ok(-cluster.velocity.x>.65);
  assert.deepEqual(cluster.location,{x:100,y:80,z:0});assert.equal(api.errors.length,0,JSON.stringify(api.errors,(_,v)=>v instanceof Error?v.message:v));
});

await test("swayed beam captures across the recovery margin and moves glued children smoothly",()=>{
  const {head,cluster,entity}=setup(),original=head("original"),source=api.makeBeamSource(original),t=80;
  cluster.location={x:source.origin.x+api.beamRadiusAt(source,t)+3,y:source.origin.y,z:source.origin.z+t};
  const before={...cluster.location};
  assert.equal(api.captureBeamLock(cluster,original),false);
  assert.equal(api.relockGeneratedCluster(cluster,original,api.collectBeamSources()),true);
  assert.deepEqual(cluster.location,before);
  const child=entity("child","decayed:cluster");child.location={x:before.x+1,y:before.y,z:before.z};
  api.children.set(cluster.id,[{entity:child,offset:{x:1,y:0,z:0}}]);
  api.system.currentTick+=2;api.tickBeamLocks();
  assert.ok(Math.hypot(cluster.location.x-before.x,cluster.location.y-before.y,cluster.location.z-before.z)<10);
  assert.ok(cluster.location.x<before.x);
  assert.equal(child.location.x,cluster.location.x+1);assert.equal(child.location.z,cluster.location.z);
});
