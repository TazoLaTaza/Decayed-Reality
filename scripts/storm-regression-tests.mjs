import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { resolve } from "node:path";

const mocks={
  "@minecraft/server":`
    export const native=new Map(),errors=[],spawned=[],owners=new Map(),children=new Map();
    export const cache={dragons:[],stormHeads:[],stormHeadDragons:[],commandedWithers:[],vortexSources:[],clusterEntities:[],clusterLikeEntities:[]};
    let next=0;
    export const system={currentTick:0,runInterval:fn=>{const id=++next;native.set(id,fn);return id},clearRun:id=>native.delete(id)};
    export const world={afterEvents:{entitySpawn:{subscribe(){}}}};
    export const GameMode={Survival:'survival',Creative:'creative'};
    export class Entity{
      constructor(id,typeId='decayed:cluster',location={x:0,y:64,z:80}){this.id=id;this.typeId=typeId;this.location={...location};this.rotation={x:0,y:0};this.tags=new Set();this.props=new Map([['decayed:has_beam',true],['decayed:pullable',true]]);this.dynamic=new Map();this.velocity={x:0,y:0,z:0};this.isValid=true;this.families=new Set();this.components={};this.impulses=0}
      getRotation(){return {...this.rotation}} setRotation(r){this.rotation={...r}}
      getViewDirection(){const yaw=this.rotation.y*Math.PI/180,pitch=this.rotation.x*Math.PI/180;return {x:-Math.sin(yaw)*Math.cos(pitch),y:-Math.sin(pitch),z:Math.cos(yaw)*Math.cos(pitch)}}
      getHeadLocation(){return {...this.location}} getProperty(k){return this.props.get(k)} setProperty(k,v){this.props.set(k,v)}
      getDynamicProperty(k){return this.dynamic.get(k)} setDynamicProperty(k,v){this.dynamic.set(k,v)}
      hasTag(t){return this.tags.has(t)} addTag(t){this.tags.add(t)} removeTag(t){this.tags.delete(t)}
      getComponent(k){if(k==='minecraft:type_family')return {hasTypeFamily:f=>this.families.has(f)};return this.components[k]}
      hasComponent(k){return !!this.getComponent(k)} getEffect(){} getVelocity(){return {...this.velocity}}
      teleport(p,o={}){if(this.failTeleport)throw new Error('destination unavailable');this.location={...p};if(o.rotation)this.setRotation(o.rotation);if(o.dimension)this.dimension=o.dimension;if(o.keepVelocity===false)this.clearVelocity()}
      clearVelocity(){this.velocity={x:0,y:0,z:0}} applyImpulse(v){this.impulses++;for(const axis of ['x','y','z'])this.velocity[axis]+=v[axis]}
      remove(){this.isValid=false} runCommand(){return {successCount:1}} triggerEvent(){}
    }
    export class Player extends Entity{getGameMode(){return GameMode.Survival}inputInfo={getMovementVector:()=>({x:0,y:0})};onScreenDisplay={setActionBar(){}}}
  `,
  "core/diagnostics.js":`import {errors} from '@minecraft/server';export const reportCaughtError=(...args)=>errors.push(args);export const logDiagnostic=(...args)=>errors.push(args);`,
  "clusters/cache.js":`export {cache} from '@minecraft/server';`,
  "customComponents/config.js":`export const Config={get:(key,fallback)=>fallback};`,
  "systems/stormDistraction.js":`export const getStormDistractionFocus=()=>undefined;`,
  "systems/stormHuntEligibility.js":`export const isStormHuntEligible=()=>true;`,
  "clusters/clusterData.js":`
    import {owners,children,system} from '@minecraft/server';
    export const resolveClusterLeader=e=>e.isValid?e:undefined,isClusterPullable=e=>e.getProperty('decayed:pullable')===true;
    export const getClusterMembers=e=>[{entity:e,offset:{x:0,y:0,z:0}},...(children.get(e.id)??[])];
    export const setClusterPullOwner=(e,mode,id)=>{owners.set(e.id,{mode,id});e.setDynamicProperty('decayed:cluster_pull_mode',mode);e.setDynamicProperty('decayed:cluster_source_id',id)};
    export const markClusterPulled=e=>{e.lastPull=system.currentTick};
    export const syncGluedChildren=e=>{for(const c of children.get(e.id)??[])c.entity.teleport({x:e.location.x+c.offset.x,y:e.location.y+c.offset.y,z:e.location.z+c.offset.z},{keepVelocity:false})};
    export const consumeClusterGroup=e=>{for(const m of getClusterMembers(e))m.entity.remove()};
    export const registerGluedChild=(root,entity,offset)=>children.set(root.id,[...(children.get(root.id)??[]),{entity,offset}]);
  `,
  "clusters/displayEntity.js":`
    import {Entity,spawned} from '@minecraft/server';
    export const createClusterFromBlock=b=>{const e=new Entity('spawn:'+spawned.length,'decayed:cluster',b.location);e.dimension=b.dimension;spawned.push({entity:e,typeId:b.typeId,point:{...b.location}});b.typeId='minecraft:air';b.isAir=true;return e};
  `
};
const modules=["core/Scheduler","storm_head/math","storm_head/config","storm_head/state","storm_head/source","storm_head/headController","storm_head/beamController","storm_head/beamClusters","storm_head/structureTargets","systems/constructionBlocks","clusters/clusterPull"];
const bundle=await build({stdin:{contents:modules.map(p=>`export * from './src/${p}.ts';`).join('\n')+`\nexport * from '@minecraft/server';`,resolveDir:resolve('.')},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"bedrock-test-host",setup(b){
  b.onResolve({filter:/.*/},args=>{const path=resolve(args.resolveDir,args.path).replaceAll('\\','/'),key=Object.keys(mocks).find(k=>args.path===k||path.endsWith('/'+k));return key?{path:key,namespace:"mock"}:undefined});
  b.onLoad({filter:/.*/,namespace:"mock"},args=>({contents:mocks[args.path],loader:"js"}));
}}]});
const api=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
let clock=0;
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>clock}});
const step=(ticks=1)=>{for(let i=0;i<ticks;i++){clock=0;api.system.currentTick++;for(const run of [...api.native.values()])run()}};
const dimension=()=>({id:'minecraft:overworld',heightRange:{min:-64,max:320},loaded:true,blocks:new Map(),rays:0,reads:0,
  isChunkLoaded(){return this.loaded},getEntities(){return []},spawnParticle(){},
  getBlock(p){this.reads++;return this.blocks.get(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`)},
  getBlockFromRay(origin,direction,options){this.rays++;return this.ray?.(origin,direction,options)}
});
const block=(dim,typeId,x=0,y=64,z=60)=>{const b={dimension:dim,typeId,location:{x,y,z},x,y,z,isAir:false,isLiquid:false};dim.blocks.set(`${x},${y},${z}`,b);return b};
const setup=()=>{
  for(const key of ['beamLocks','attackTargets','headStates','headBindings','carrierStates','headAimTargets','headModeOverrides','explicitHeadTargets','escapeCooldowns'])api[key].clear();
  for(const key of Object.keys(api.cache))api.cache[key]=[];
  api.errors.length=0;api.spawned.length=0;api.children.clear();api.owners.clear();
  const dim=dimension(),head=new api.Entity('head','minecraft:ender_dragon',{x:0,y:80,z:0}),storm=new api.Entity('storm','minecraft:ender_dragon',{x:0,y:80,z:-15});
  head.dimension=storm.dimension=dim;head.components['minecraft:skin_id']={value:10};head.addTag('bm1');
  storm.families.add('main_wither_storm');storm.components={'minecraft:health':{currentValue:100},'minecraft:skin_id':{value:1},'minecraft:variant':{value:8}};
  api.cache.dragons=[storm,head];api.cache.stormHeadDragons=[head];
  return {dim,head,storm};
};
const putEntity=(dim,id='cluster',type='decayed:cluster',p={x:0,y:83,z:100})=>{const e=new api.Entity(id,type,p);e.dimension=dim;return e};
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);

await test('more than 2048 tasks register, preserve offsets, cancel without leaking',()=>{
  const before=api.getSchedulerDiagnostics().length,disposers=[];let runs=0;
  try{for(let i=0;i<2050;i++)disposers.push(api.registerScheduledTask({id:`capacity:${i}`,interval:10000,offset:10000,run:()=>runs++}));assert.equal(api.getSchedulerDiagnostics().length,before+2050);step();assert.equal(runs,0)}
  finally{for(const dispose of disposers)dispose()}
  assert.equal(api.getSchedulerDiagnostics().length,before);
});
await test('lane budgets still defer work and timeouts retain their delay',()=>{
  const ran=[],dispose=[];api.setSchedulerPressureForTesting(0);
  for(const [id,lane,cost,priority] of [['critical1','critical',4,100],['critical2','critical',0,50],['gameplay','gameplay',4,50]])dispose.push(api.registerScheduledTask({id,lane,priority,interval:100,offset:1,run:()=>{ran.push(id);clock+=cost}}));
  const handle=api.scheduleTimeout('delay','visual',()=>ran.push('delay'),3);
  try{step();assert.deepEqual(ran,['critical1','gameplay']);assert.equal(api.getSchedulerHealth().deferredLastTick,1);step();assert.ok(!ran.includes('delay'));step();assert.ok(ran.includes('delay'))}
  finally{dispose.forEach(fn=>fn());api.clearScheduledRun(handle);api.setSchedulerPressureForTesting(0)}
});
await test('construction classification includes stairs, metals and crafted blocks; excludes terrain and protected blocks',()=>{
  for(const id of ['oak_planks','brick_block','glass','glass_pane','white_concrete','stone_bricks','stonebrick','oak_door','dark_oak_fence','oak_stairs','stone_brick_stairs','stone_block_slab2','iron_block','gold_block','netherite_block','waxed_oxidized_copper','crafting_table','chiseled_bookshelf','red_bed','polished_deepslate','copper_grate','purpur_block'])assert.ok(api.constructionWeight('minecraft:'+id)>0,id);
  for(const id of ['air','water','lava','stone','deepslate','dirt','grass_block','sand','oak_leaves','oak_log','bedrock','command_block','barrier','coal_ore','torchflower','hardened_clay'])assert.equal(api.constructionWeight('minecraft:'+id),0,id);
  assert.equal(api.constructionWeight('decayed:air_stairs'),0);
});
await test('beam aim compensates the emitter height and dragon pitch offset',()=>{
  const {head}=setup();
  for(const point of [{x:0,y:64,z:50},{x:20,y:70,z:40},{x:-10,y:100,z:20}]){head.setRotation(api.beamAimRotation(head,head.location,point));const source=api.makeBeamSource(head);near(api.dist(point,api.pointOnRay(source.origin,source.direction,api.closestRayT(point,source.origin,source.direction))),0)}
});
await test('heads retain their seat and limit speed/acceleration across target changes',()=>{
  const {head,dim}=setup();api.tickHeadController();const seat={...head.location},target=putEntity(dim,'target','minecraft:zombie');api.setHeadTarget(head,target);
  let previous={...head.rotation},lastVelocity=0,moved=0;
  for(let i=0;i<160;i++){
    target.location={x:i<80?-80:80,y:50,z:60};api.system.currentTick++;api.tickHeadController();
    const dy=api.wrap180(head.rotation.y-previous.y);assert.ok(Math.abs(dy)<=api.HEAD_CFG.maxYawStep+1e-8);assert.ok(Math.abs(head.rotation.x-previous.x)<=api.HEAD_CFG.maxPitchStep+1e-8);
    if(i===80)assert.ok(Math.abs(dy-lastVelocity)<=api.HEAD_CFG.angularAcceleration+1e-8,'target reversal snapped angular velocity');
    moved+=Math.abs(dy);lastVelocity=dy;previous={...head.rotation};near(api.dist(head.location,seat),0);
  }
  assert.ok(moved>20,'head stopped moving');
});
await test('yaw wrap follows the short path at +/-180 degrees',()=>{
  let yaw=179,velocity=0;
  for(let i=0;i<200;i++){velocity=api.easedAngularStep(api.wrap180(-179-yaw),velocity,api.halfLifeAlpha(20),1.5,.12);assert.ok(Math.abs(velocity)<=1.5);yaw=api.wrap180(yaw+velocity)}
  assert.ok(Math.abs(api.wrap180(-179-yaw))<.01);
});
await test('captured clusters remain on a rotating/translating beam past grace and reach the origin',()=>{
  const {head,dim}=setup(),cluster=putEntity(dim),child=putEntity(dim,'child');api.children.set(cluster.id,[{entity:child,offset:{x:1,y:0,z:0}}]);
  assert.ok(api.captureBeamLock(cluster,head));let previous=api.beamLocks.get(cluster.id).beamT;
  for(let i=0;i<500&&cluster.isValid;i++){
    api.system.currentTick++;head.rotation.y=i<40?i:90+(i-40)*.2;head.location.x+=.05;api.tickBeamLocks();
    if(!cluster.isValid)break;assert.ok(api.isBeamLocked(cluster),'lock released on head turn');const state=api.beamLocks.get(cluster.id),source=api.makeBeamSource(head);
    assert.ok(state.beamT<previous);previous=state.beamT;near(api.dist(cluster.location,api.pointOnRay(source.origin,source.direction,state.beamT)),0);near(child.location.x-cluster.location.x,1);
    assert.equal(api.attackTargets.has(head.id),false,'head chased its own cluster');
  }
  assert.equal(cluster.isValid,false,'cluster stalled at absorption boundary');assert.equal(child.isValid,false);assert.equal(api.beamLocks.size,0);
});
await test('capture behind a turning head retains travel distance instead of instant consumption',()=>{
  const {head,dim}=setup(),cluster=putEntity(dim);head.rotation.y=180;assert.ok(api.captureBeamLock(cluster,head));api.system.currentTick++;api.tickBeamLocks();assert.ok(cluster.isValid);assert.ok(api.beamLocks.get(cluster.id).beamT>90);
});
await test('deferred beam work catches up at most four ticks and does not advance twice in one tick',()=>{
  const {head,dim}=setup(),cluster=putEntity(dim);api.captureBeamLock(cluster,head);const before=api.beamLocks.get(cluster.id).beamT;
  api.system.currentTick+=100;api.tickBeamLocks();const after=api.beamLocks.get(cluster.id).beamT;near(before-after,api.BEAM_CFG.clusterBeamShrinkFar*4);
  api.tickBeamLocks();near(api.beamLocks.get(cluster.id).beamT,after);
});
await test('beam outage, dimension change and source teleport release ownership',()=>{
  for(const change of [head=>head.setProperty('decayed:has_beam',false),head=>head.dimension=dimension(),head=>head.location.x+=30]){
    const {head,dim}=setup(),cluster=putEntity(dim);assert.ok(api.captureBeamLock(cluster,head));change(head);if(head.dimension!==dim)head.dimension.id='minecraft:nether';api.system.currentTick++;api.tickBeamLocks();assert.equal(api.isBeamLocked(cluster),false);assert.equal(api.owners.get(cluster.id).mode,'vortex');assert.equal(cluster.hasTag('decayed:tractor_locked'),false);
  }
});
await test('failed cluster movement reports context and releases the lock',()=>{
  const {head,dim}=setup(),cluster=putEntity(dim);api.captureBeamLock(cluster,head);cluster.failTeleport=true;api.system.currentTick++;api.tickBeamLocks();assert.equal(api.isBeamLocked(cluster),false);assert.ok(api.errors.some(e=>e[1]==='advance beam lock'&&e[3]?.details?.entityId===cluster.id));
});
await test('player teleport escape still works and an empty runtime performs no queries',()=>{
  const {head,dim}=setup(),player=new api.Player('player','minecraft:player',{x:0,y:83,z:30});player.dimension=dim;api.captureBeamLock(player,head);player.location.x+=30;api.system.currentTick++;api.tickBeamLocks();assert.equal(api.isBeamLocked(player),false);
  setup();for(const key of Object.keys(api.cache))api.cache[key]=[];api.headStates.clear();api.tickHeadController();api.tickHeadStructureTargets();api.tickBeamLocks();assert.equal(api.beamLocks.size,0);
});
await test('structure scans are bounded, cached, expire, and reject destroyed or unloaded targets',()=>{
  const {head,dim}=setup();api.tickHeadController();const state=api.headStates.get(head.id),b=block(dim,'minecraft:oak_stairs');dim.ray=()=>({block:b});
  api.scanHeadStructure(state,api.system.currentTick);assert.ok(api.getHeadStructureTarget(head));assert.ok(dim.rays<=api.STRUCTURE_RAYS_PER_STEP);const rays=dim.rays;
  api.scanHeadStructure(state,api.system.currentTick+1);assert.equal(dim.rays,rays,'cached target rescanned');
  b.typeId='minecraft:air';dim.ray=()=>undefined;api.system.currentTick+=21;api.scanHeadStructure(state,api.system.currentTick);assert.equal(api.getHeadStructureTarget(head),undefined);assert.ok(dim.rays-rays<=api.STRUCTURE_RAYS_PER_STEP);
  b.typeId='minecraft:glass';dim.ray=()=>({block:b});api.system.currentTick+=21;api.scanHeadStructure(state,api.system.currentTick);assert.ok(api.getHeadStructureTarget(head));
  api.system.currentTick+=201;assert.equal(api.getHeadStructureTarget(head),undefined,'expired target remained visible');dim.loaded=false;api.scanHeadStructure(state,api.system.currentTick);assert.equal(api.getHeadStructureTarget(head),undefined);
});
await test('structure targeting beats ordinary mobs while explicit targets still win',()=>{
  const {head,dim}=setup();api.tickHeadController();const state=api.headStates.get(head.id),mob=putEntity(dim,'mob','minecraft:zombie',{x:-80,y:60,z:50});
  state.structure={dimensionId:dim.id,point:{x:80,y:60,z:50},expires:api.system.currentTick+100,nextCheck:999999,cursor:0};api.attackTargets.set(head.id,mob);api.tickHeadController();assert.equal(state.mode,'tracking');assert.ok(state.angularVelocity.y<0);
  api.setHeadTarget(head,mob);for(let i=0;i<12;i++)api.tickHeadController();assert.ok(state.angularVelocity.y>0);
});
await test('roof discoveries require line of sight and multiple heads share a fixed scan allowance',()=>{
  const {head,dim}=setup();api.tickHeadController();const state=api.headStates.get(head.id),roof=block(dim,'minecraft:brick_block');let roofReturned=false;
  dim.ray=(origin,direction)=>{if(direction.y===-1){roofReturned=true;return {block:roof}}return undefined};
  state.structure={dimensionId:dim.id,expires:0,nextCheck:0,cursor:1};api.scanHeadStructure(state,api.system.currentTick);
  assert.ok(roofReturned);assert.equal(api.getHeadStructureTarget(head),undefined,'unverified roof became a target');
  for(let i=0;i<8;i++){const extra=putEntity(dim,'head'+i,'minecraft:ender_dragon',head.location);extra.components['minecraft:skin_id']={value:10};api.headStates.set(extra.id,{...state,entity:extra,structure:undefined})}
  const before=dim.rays;api.system.currentTick+=21;api.tickHeadStructureTargets();assert.ok(dim.rays-before<=api.STRUCTURE_RAYS_PER_STEP);
});
await test('beam creation samples the actual thin wall hit and leaves natural neighbors alone',()=>{
  const {head,dim}=setup(),wall=block(dim,'minecraft:glass',0,64,60),dirt=block(dim,'minecraft:dirt',0,68,60);head.setRotation(api.beamAimRotation(head,head.location,{x:.5,y:64.5,z:60.5}));dim.ray=()=>({block:wall});
  const random=Math.random;Math.random=()=>.99;
  try{assert.ok(api.summonGroundClusters(head)>0)}finally{Math.random=random}
  assert.equal(api.spawned[0].typeId,'minecraft:glass');assert.equal(dirt.typeId,'minecraft:dirt');
});
await test('the body vortex cannot overwrite beam-owned clusters or captured mobs',()=>{
  const {head,storm,dim}=setup(),cluster=putEntity(dim),slime=putEntity(dim,'slime','minecraft:slime'),free=putEntity(dim,'free','decayed:cluster',{x:10,y:70,z:10});
  api.cache.vortexSources=[storm];api.cache.clusterEntities=[cluster,free];api.cache.clusterLikeEntities=[cluster,slime];api.captureBeamLock(cluster,head);api.captureBeamLock(slime,head);
  api.startClusterPullSystem();api.setSchedulerPressureForTesting(0);step(4);
  assert.equal(cluster.impulses,0);assert.equal(slime.impulses,0);assert.equal(api.owners.get(cluster.id).mode,'beam');assert.ok(free.impulses>0,'vortex failed to process unlocked clusters: '+api.errors.map(e=>String(e[2]?.message??e[2])).join('; '));
});
