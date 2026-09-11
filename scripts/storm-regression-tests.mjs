import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { resolve } from "node:path";

const mocks={
  "@minecraft/server":`
    export const native=new Map(),errors=[],spawned=[],owners=new Map(),children=new Map();
    export const cache={dragons:[],stormHeads:[],stormHeadDragons:[],mainStormDragons:[],commandedWithers:[],vortexSources:[],beamSources:[],clusterEntities:[],clusterLikeEntities:[],shakingClusters:[],stormDragonDataById:new Map()};
    let next=0;
    export const system={currentTick:0,runInterval:fn=>{const id=++next;native.set(id,fn);return id},clearRun:id=>native.delete(id)};
    export const scoreboardReads=[],scoreboardFailure={error:undefined},objectives=new Map();
    export const world={afterEvents:{entitySpawn:{subscribe(){}}},scoreboard:{
      getObjective:name=>objectives.get(name),addObjective(name){
        const scores=new Map(),objective={getScore(p){scoreboardReads.push(p);if(scoreboardFailure.error)throw scoreboardFailure.error;if(p instanceof Entity&&!p.scoreboardIdentity)throw new Error("Failed to resolve identity for ''.");return scores.get(typeof p==='string'?p:p.id)},setScore(p,n){if(p instanceof Entity){p.scoreboardIdentity??={id:p.id,isValid:true};p=p.scoreboardIdentity}scores.set(typeof p==='string'?p:p.id,n)}};
        objectives.set(name,objective);return objective;
      }
    }};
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
    export class Player extends Entity{getGameMode(){return GameMode.Survival}inputInfo={getMovementVector:()=>({x:0,y:0})};titles=[];onScreenDisplay={setActionBar:t=>{this.actionBar=t},setTitle:t=>this.titles.push(t)}}
  `,
  "core/diagnostics.js":`import {errors} from '@minecraft/server';export const reportCaughtError=(...args)=>errors.push(args);export const logDiagnostic=(...args)=>errors.push(args);`,
  "clusters/cache.js":`export {cache} from '@minecraft/server';`,
  "customComponents/config.js":`export const Config={get:(key,fallback)=>fallback};`,
  "systems/stormDistraction.js":`export const getStormDistractionFocus=()=>undefined;`,
  "systems/stormHuntEligibility.js":`export const isStormHuntEligible=()=>true;`,
  "procedural/index.js":`export const addProceduralGrowth=()=>0,resetProceduralGrowth=()=>{};export const getProceduralState=e=>({level:Number(e.getDynamicProperty('decayed:procedural_level'))||0});`,
  "clusters/clusterData.js":`
    import {owners,children,system} from '@minecraft/server';
    export const resolveClusterLeader=e=>e.isValid?e:undefined,isClusterPullable=e=>e.getProperty('decayed:pullable')===true;
    export const getClusterPullOwner=e=>{const owner=owners.get(e.id);return owner?{mode:owner.mode,sourceId:owner.id}:{mode:'vortex',sourceId:undefined}};
    export const getClusterMembers=e=>[{entity:e,offset:{x:0,y:0,z:0}},...(children.get(e.id)??[])];
    export const setClusterPullOwner=(e,mode,id)=>{owners.set(e.id,{mode,id});e.setDynamicProperty('decayed:cluster_pull_mode',mode);e.setDynamicProperty('decayed:cluster_source_id',id)};
    export const markClusterActivated=e=>{e.setProperty('decayed:pullable',true);e.lastPull=system.currentTick};
    export const markClusterPulled=e=>{e.lastPull=system.currentTick};
    export const claimTerrainClusterSpawnBudget=()=>true;
    export const markTerrainCluster=(e,variant)=>{e.addTag('terrain_clusters');e.setProperty('decayed:terrain_cluster',true);e.setProperty('decayed:terrain_variant',variant);return e};
    export const syncGluedChildren=e=>{for(const c of children.get(e.id)??[])c.entity.teleport({x:e.location.x+c.offset.x,y:e.location.y+c.offset.y,z:e.location.z+c.offset.z},{keepVelocity:false})};
    export const consumeClusterGroup=e=>{for(const m of getClusterMembers(e))m.entity.remove()};
    export const registerGluedChild=(root,entity,offset)=>children.set(root.id,[...(children.get(root.id)??[]),{entity,offset}]);
  `,
  "clusters/displayEntity.js":`
    import {Entity,spawned} from '@minecraft/server';
    export const createClusterFromBlock=(b,location,activationTicks)=>{const e=new Entity('spawn:'+spawned.length,'decayed:cluster',b.location);e.dimension=b.dimension;spawned.push({entity:e,typeId:b.typeId,point:{...b.location},activationTicks});b.typeId='minecraft:air';b.isAir=true;return e};
  `
};
const modules=["core/Scheduler","core/world","storm_head/math","storm_head/config","storm_head/state","storm_head/source","storm_head/headController","storm_head/beamController","storm_head/beamClusters","storm_head/structureTargets","systems/constructionBlocks","systems/stormHuntFlight","clusters/clusterPull","clusters/clusterDarkness","clusters/clusterConfig","clusters/clusterShape","ticking/WitherStormTick_evolution"];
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
  api.cache.stormDragonDataById=new Map();
  api.errors.length=0;api.spawned.length=0;api.children.clear();api.owners.clear();
  const dim=dimension(),head=new api.Entity('head','minecraft:ender_dragon',{x:0,y:80,z:0}),storm=new api.Entity('storm','minecraft:ender_dragon',{x:0,y:80,z:-15});
  head.dimension=storm.dimension=dim;head.components['minecraft:skin_id']={value:10};head.setProperty('decayed:beam_distance',196);head.addTag('bm1');
  storm.families.add('main_wither_storm');storm.components={'minecraft:health':{currentValue:100},'minecraft:skin_id':{value:1},'minecraft:variant':{value:8}};
  api.cache.dragons=[storm,head];api.cache.stormHeadDragons=[head];api.cache.mainStormDragons=[storm];api.cache.stormDragonDataById.set(storm.id,{entity:storm});
  return {dim,head,storm};
};
const putEntity=(dim,id='cluster',type='decayed:cluster',p={x:0,y:83,z:100})=>{const e=new api.Entity(id,type,p);e.dimension=dim;return e};
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);

await test('beam darkness uses a fixed tractor-beam zone and a bounded visual step',()=>{
  near(api.beamDarknessProgress(120,96,3),0);
  near(api.beamDarknessProgress(96,96,3),0);
  near(api.beamDarknessProgress(49.5,96,3),.5);
  near(api.beamDarknessProgress(3,96,3),1);
  near(api.beamDarknessProgress(0,96,3),1);
  near(api.beamDarknessProgress(Number.NaN,96,3),0);
  near(api.limitBeamDarkness(0,39,.65),.65);
  near(api.limitBeamDarkness(12,39,.65),12.65);
  near(api.limitBeamDarkness(12,5,.65),12);
  let value=0;for(let i=0;i<10;i++)value=api.limitBeamDarkness(value,39,.65);near(value,6.5);
});

await test('shaking clusters cannot tractor-lock or darken before pullable activation',()=>{
  const {head,dim}=setup(),source=api.makeBeamSource(head),cluster=putEntity(dim,'dark-shaking','decayed:cluster',api.pointOnRay(source.origin,source.direction,50));
  cluster.setProperty('decayed:pullable',false);cluster.addTag('beam_ground_cluster');api.cache.clusterEntities=[cluster];api.cache.beamSources=[head];
  assert.equal(api.captureBeamLock(cluster,head),false);api.startClusterDarknessSystem();step(3);
  assert.equal(api.isBeamLocked(cluster),false);assert.equal(Number(cluster.getProperty('decayed:stormdist')??0),0);
  assert.equal(cluster.getProperty('decayed:pullable'),false);
});

await test('survival player beam locks show and clear the tractor beam screen overlay',()=>{
  const {head,dim}=setup(),player=new api.Player('overlay-player','minecraft:player',{x:0,y:83,z:30});player.dimension=dim;
  assert.ok(api.captureBeamLock(player,head));
  assert.equal(player.titles.at(-1),'§o§u§t§l§i§n§e');
  assert.equal(player.getProperty('decayed:is_on_beam'),true);
  api.system.currentTick+=31;api.releaseBeamLock(player,false);
  assert.equal(player.titles.at(-1),'§o§u§t§l§i§n§e§n§e§d');
  assert.equal(player.getProperty('decayed:is_on_beam'),false);
});
await test('player beam pull keeps full impulse strength but caps inward travel at one third speed',()=>{
  const {head,dim}=setup(),source=api.makeBeamSource(head),distance=30,player=new api.Player('slow-pull-player','minecraft:player',api.pointOnRay(source.origin,source.direction,distance));player.dimension=dim;
  assert.ok(api.captureBeamLock(player,head));api.system.currentTick++;api.tickBeamLocks();
  near(-api.dot(player.velocity,source.direction),api.BEAM_CFG.playerAxialMaxImpulse);
  for(let i=0;i<20;i++){api.system.currentTick++;api.tickBeamLocks()}
  const previousEquilibrium=distance*api.BEAM_CFG.playerSpring/api.BEAM_CFG.playerDamping;
  near(-api.dot(player.velocity,source.direction),previousEquilibrium/3);near(api.BEAM_CFG.playerAxialSpeedScale,1/3);
});

await test('manual procedural growth and natural evolution resolve through one active property',()=>{
  const {storm}=setup();storm.components['minecraft:variant']={value:12};storm.setProperty('decayed:storm_cycles','destroyer');storm.setProperty('decayed:storm_phases','phase5_5');
  storm.setDynamicProperty('decayed:procedural_level',8);api.sbSet(storm,'ws_dg',12304);api.syncProceduralEvolutionState(storm);
  assert.equal(storm.getProperty('decayed:proc_active'),true);assert.equal(api.sbGet(storm,'ws_pe'),1);
  storm.setDynamicProperty('decayed:procedural_level',0);api.sbSet(storm,'ws_dg',13999);api.syncProceduralEvolutionState(storm);
  assert.equal(storm.getProperty('decayed:proc_active'),false);assert.equal(api.sbGet(storm,'ws_pe'),0);
  api.sbSet(storm,'ws_dg',14000);api.syncProceduralEvolutionState(storm);
  assert.equal(storm.getProperty('decayed:proc_active'),true);assert.equal(api.sbGet(storm,'ws_pe'),1);
  storm.components['minecraft:variant']={value:11};storm.setProperty('decayed:storm_phases','phase5_4');storm.setDynamicProperty('decayed:procedural_level',8);api.syncProceduralEvolutionState(storm);
  assert.equal(storm.getProperty('decayed:proc_active'),false);
});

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
await test('cluster watchdog toggle controls both ten-millisecond cluster scheduler lanes',()=>{
  const ran=[],dispose=[];api.setSchedulerPressureForTesting(0);
  try{
    for(const lane of ['cluster','clusterSmall'])for(let i=1;i<=3;i++)dispose.push(api.registerScheduledTask({id:`test:${lane}:${i}`,lane,priority:999000-i,interval:100,offset:1,run:()=>{ran.push(`${lane}:${i}`);clock+=6}}));
    step();
    assert.deepEqual(ran,api.CLUSTER_WATCHDOG_LIMITS_ENABLED?['cluster:1','cluster:2','clusterSmall:1','clusterSmall:2']:['cluster:1','cluster:2','cluster:3','clusterSmall:1','clusterSmall:2','clusterSmall:3']);
    assert.equal(api.SMALL_INDIVIDUAL_CLUSTER_CONFIG.sliceMs,10);assert.ok(api.getSchedulerHealth().laneDurationMs.clusterSmall>=12);
    assert.equal(api.smallIndividualAttemptBudget(0,0),2);assert.equal(api.smallIndividualAttemptBudget(1,0),4);assert.equal(api.smallIndividualAttemptBudget(1,1),3);assert.equal(api.smallIndividualAttemptBudget(1,2),2);assert.equal(api.smallIndividualAttemptBudget(1,3),1);
  }finally{dispose.forEach(fn=>fn());api.setSchedulerPressureForTesting(0)}
});
await test('construction classification includes stairs, metals and crafted blocks; excludes terrain and protected blocks',()=>{
  for(const id of ['oak_planks','brick_block','glass','glass_pane','white_concrete','stone_bricks','stonebrick','oak_door','dark_oak_fence','oak_stairs','stone_brick_stairs','stone_block_slab2','iron_block','gold_block','netherite_block','waxed_oxidized_copper','crafting_table','chiseled_bookshelf','red_bed','polished_deepslate','copper_grate','purpur_block','stripped_oak_log','stripped_crimson_stem','terracotta','red_terracotta','red_glazed_terracotta','hardened_clay','stained_hardened_clay'])assert.ok(api.constructionWeight('minecraft:'+id)>0,id);
  for(const id of ['air','water','lava','stone','deepslate','dirt','grass_block','sand','gravel','oak_leaves','oak_log','log','log2','oak_wood','crimson_stem','warped_hyphae','bedrock','command_block','barrier','coal_ore','torchflower'])assert.equal(api.constructionWeight('minecraft:'+id),0,id);
  assert.equal(api.constructionWeight('decayed:air_stairs'),0);
});
await test('terrain cluster sources include natural terrain and leaves but exclude construction materials',()=>{
  for(const id of ['dirt','grass_block','stone','sand','gravel','deepslate','netherrack','mud','clay','snow','packed_ice','oak_log','oak_wood','oak_leaves','coal_ore'])assert.equal(api.isTerrainClusterSourceBlock('minecraft:'+id),true,id);
  for(const id of ['oak_planks','brick_block','stone_bricks','cobblestone','white_concrete','terracotta','glass','oak_door','oak_trapdoor','oak_fence','stone_brick_wall','oak_stairs','stone_slab','redstone_wire','iron_block','crafting_table','stripped_oak_log'])assert.equal(api.isTerrainClusterSourceBlock('minecraft:'+id),false,id);
  assert.deepEqual(api.terrainClusterVisual('minecraft:grass_block'),{material:1,grass:true,transparent:false});
  assert.deepEqual(api.terrainClusterVisual('minecraft:oak_leaves'),{material:37,grass:false,transparent:true});
  assert.deepEqual(api.terrainClusterVisual('minecraft:deepslate'),{material:180,grass:false,transparent:false});
});
await test('terrain impact masks are capped, radius bounded and variant specific',()=>{
  const a=api.createTerrainImpactShape(6,3,12345,36),b=api.createTerrainImpactShape(6,7,12345,36);
  assert.equal(a.length,36);assert.equal(b.length,36);
  for(const offset of [...a,...b])assert.ok(offset.d2<=36,JSON.stringify(offset));
  assert.notDeepEqual(a.map(({x,y,z})=>[x,y,z]),b.map(({x,y,z})=>[x,y,z]));
});
await test('terrain cluster size selection forces trees small and gates large ground variants',()=>{
  for(const id of ['oak_leaves','oak_log','oak_wood'])assert.ok(api.selectTerrainClusterVariant('minecraft:'+id,1,13,1)<=2,id);
  assert.ok(api.selectTerrainClusterVariant('minecraft:stone',.5,13,1)>=3&&api.selectTerrainClusterVariant('minecraft:stone',.5,13,1)<=5);
  assert.ok(api.selectTerrainClusterVariant('minecraft:stone',1,13,1)>=6);
  assert.ok(api.selectTerrainClusterVariant('minecraft:stone',1,13,0x7fffffff)<=5);
  assert.ok(api.selectTerrainClusterVariant('minecraft:stone',1,4,1)<=2);
});
await test('terrain cluster impact scale grows with visual variant',()=>{
  const specs=[0,2,3,5,6,7].map(api.terrainClusterImpactSpec);
  for(let i=1;i<specs.length;i++){assert.ok(specs[i].radius>=specs[i-1].radius);assert.ok(specs[i].maxBlocks>=specs[i-1].maxBlocks)}
  assert.deepEqual(api.terrainClusterImpactSpec(0),{radius:1,maxBlocks:1,size:'small'});
  assert.deepEqual(api.terrainClusterImpactSpec(7),{radius:5,maxBlocks:64,size:'large'});
});
await test('chase translation uses an 80/92 block hysteresis without changing chase intent',()=>{
  assert.equal(api.CHASE_STOP_RADIUS,80);assert.equal(api.CHASE_RESUME_RADIUS,92);
  assert.equal(api.chaseTranslationAllowed(true,80),false);
  assert.equal(api.chaseTranslationAllowed(false,88),false);
  assert.equal(api.chaseTranslationAllowed(true,88),true);
  assert.equal(api.chaseTranslationAllowed(false,92),true);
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
await test('beam-locked clusters move in bounded steps and hand off alive to the storm body',()=>{
  const {head,storm,dim}=setup(),cluster=putEntity(dim),child=putEntity(dim,'child');api.children.set(cluster.id,[{entity:child,offset:{x:1,y:0,z:0}}]);
  assert.ok(api.captureBeamLock(cluster,head));let previousLocation={...cluster.location},steps=0;
  while(api.isBeamLocked(cluster)&&steps++<400){
    api.system.currentTick++;head.rotation.y+=.03;head.location.x+=.01;api.tickBeamLocks();
    const moved=api.dist(previousLocation,cluster.location);assert.ok(moved<=api.BEAM_CFG.clusterBeamMaxStep+.0001,`beam step ${moved}`);previousLocation={...cluster.location};
    assert.ok(cluster.isValid,'head deleted the cluster');near(child.location.x-cluster.location.x,1);assert.equal(api.attackTargets.has(head.id),false,'head chased its own cluster');
  }
  assert.equal(api.isBeamLocked(cluster),false,'cluster never handed off');assert.equal(cluster.isValid,true);assert.equal(child.isValid,true);assert.equal(api.owners.get(cluster.id).mode,'vortex');assert.equal(api.owners.get(cluster.id).id,storm.id);assert.equal(cluster.getProperty('decayed:pullable'),true);
});
await test('beam cone follows visual length and rejects far off-axis capture',()=>{
  const {head,dim}=setup();head.setProperty('decayed:beam_distance',48);const short=api.makeBeamSource(head);head.setProperty('decayed:beam_distance',196);const long=api.makeBeamSource(head),t=40;
  assert.ok(api.beamRadiusAt(short,t)>api.beamRadiusAt(long,t),'short beam was not wider at the same axial distance');
  const axis=api.pointOnRay(long.origin,long.direction,160),radius=api.beamRadiusAt(long,160),cluster=putEntity(dim,'far-cluster','decayed:cluster',{x:axis.x+radius+api.BEAM_CFG.clusterCaptureMargin+.1,y:axis.y,z:axis.z});
  assert.equal(api.captureBeamLock(cluster,head),false,'long thin beam captured outside its cone margin');
});
await test('soft beam capture margin guides clusters inward before orbiting',()=>{
  const {head,dim}=setup(),source=api.makeBeamSource(head),t=160,axis=api.pointOnRay(source.origin,source.direction,t),radius=api.beamRadiusAt(source,t),cluster=putEntity(dim,'soft-margin','decayed:cluster',{x:axis.x+radius+.2,y:axis.y,z:axis.z});
  assert.ok(api.captureBeamLock(cluster,head));const before=api.dist(cluster.location,axis);api.system.currentTick++;api.tickBeamLocks();const live=api.makeBeamSource(head),projected=api.closestRayT(cluster.location,live.origin,live.direction),after=api.dist(cluster.location,api.pointOnRay(live.origin,live.direction,projected));
  assert.ok(after<before,'soft-captured cluster did not move inward');assert.equal(api.beamLocks.get(cluster.id).orbitX,undefined,'cluster began orbiting before entering the cone');
});
await test('beam orbit radius stays clamped inside the local cone',()=>{
  const {head,dim}=setup(),source=api.makeBeamSource(head),t=120,axis=api.pointOnRay(source.origin,source.direction,t),radius=api.beamRadiusAt(source,t),cluster=putEntity(dim,'orbit-clamp','decayed:cluster',{x:axis.x+radius*.6,y:axis.y,z:axis.z});
  assert.ok(api.captureBeamLock(cluster,head));for(let i=0;i<6;i++){api.system.currentTick++;api.tickBeamLocks()}
  const lock=api.beamLocks.get(cluster.id),live=api.makeBeamSource(head);assert.ok(lock);assert.ok(lock.orbitRadius<=api.beamRadiusAt(live,lock.beamT)*.72+1e-8,'orbit radius escaped local cone cap');
});
await test('shaking clusters stay unlocked and stationary until activation finishes',()=>{
  const {head,dim}=setup(),source=api.makeBeamSource(head),cluster=putEntity(dim,'shaking','decayed:cluster',api.pointOnRay(source.origin,source.direction,60)),before={...cluster.location};cluster.setProperty('decayed:pullable',false);cluster.addTag('beam_ground_cluster');
  assert.equal(api.captureBeamLock(cluster,head),false,'shaking cluster tractor-locked early');api.system.currentTick++;api.tickBeamLocks();
  near(api.dist(before,cluster.location),0);assert.equal(api.isBeamLocked(cluster),false);cluster.setProperty('decayed:pullable',true);
  assert.ok(api.captureBeamLock(cluster,head),'activated cluster was not accepted');api.system.currentTick++;api.tickBeamLocks();assert.ok(api.dist(before,cluster.location)>0,'activated cluster did not begin beam pull');
});
await test('beam-generated pending captures wait until shaking finishes',()=>{
  const {head,dim}=setup(),ground=block(dim,'minecraft:stone',0,64,60),target={x:.5,y:64.5,z:60.5};head.setRotation(api.beamAimRotation(head,head.location,target));dim.ray=()=>({block:ground});
  const random=Math.random;Math.random=()=>.99;try{assert.ok(api.summonGroundClusters(head)>0)}finally{Math.random=random}
  const entry=api.spawned.at(-1),cluster=entry?.entity;assert.ok(cluster);assert.equal(api.BEAM_CLUSTER_ACTIVATION_TICKS,Math.ceil(api.LIFECYCLE_CONFIG.activationTicks/3));assert.equal(entry.activationTicks,api.BEAM_CLUSTER_ACTIVATION_TICKS);cluster.setProperty('decayed:pullable',false);const before={...cluster.location};
  api.system.currentTick++;api.tickBeamClusters();assert.equal(api.isBeamLocked(cluster),false);near(api.dist(before,cluster.location),0);assert.ok(api.getBeamClusterWorkload().pendingCaptures>0);
  cluster.setProperty('decayed:pullable',true);api.system.currentTick+=4;api.tickBeamClusters();assert.equal(api.isBeamLocked(cluster),true);assert.equal(api.getBeamClusterWorkload().pendingCaptures,0);
});
await test('skin-10 heads no longer final-consume clusters; the main body does',()=>{
  const {storm,dim}=setup(),cluster=putEntity(dim,'body-consume','decayed:cluster',{x:0,y:81,z:0});cluster.setProperty('decayed:pullable',true);api.cache.shakingClusters=[cluster];
  api.consumeClustersForMainStorm([storm]);assert.equal(cluster.isValid,true,'head radius still consumed cluster');
  cluster.location=api.getAbsorbCenter(storm);api.consumeClustersForMainStorm([storm]);assert.equal(cluster.isValid,false,'body failed to consume cluster');
});
await test('commanded beam handoff keeps the cluster alive and assigns the commanded body',()=>{
  const {dim}=setup(),body=new api.Entity('commanded','decayed:commanded_wither',{x:0,y:80,z:0});body.dimension=dim;api.cache.commandedWithers=[body];const source=api.makeBeamSource(body),cluster=putEntity(dim,'commanded-cluster','decayed:cluster',api.pointOnRay(source.origin,source.direction,3));
  assert.ok(api.captureBeamLock(cluster,body));api.system.currentTick++;api.tickBeamLocks();assert.equal(cluster.isValid,true);assert.equal(api.isBeamLocked(cluster),false);assert.equal(api.owners.get(cluster.id).mode,'vortex');assert.equal(api.owners.get(cluster.id).id,body.id);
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
await test('one roof block is sufficient even with the beam off; heads share a fixed scan allowance',()=>{
  const {head,dim}=setup();api.tickHeadController();const state=api.headStates.get(head.id),roof=block(dim,'minecraft:brick_block');let roofReturned=false;
  dim.ray=(origin,direction)=>{if(direction.y===-1){roofReturned=true;return {block:roof}}return undefined};
  head.setProperty('decayed:has_beam',false);head.addTag('disabled_beam');
  state.structure={dimensionId:dim.id,expires:0,nextCheck:0,cursor:1};api.scanHeadStructure(state,api.system.currentTick);
  assert.ok(roofReturned);assert.deepEqual(api.getHeadStructureTarget(head),{x:.5,y:64.5,z:60.5});
  for(let i=0;i<8;i++){const extra=putEntity(dim,'head'+i,'minecraft:ender_dragon',head.location);extra.components['minecraft:skin_id']={value:10};api.headStates.set(extra.id,{...state,entity:extra,structure:undefined})}
  const before=dim.rays;api.system.currentTick+=21;api.tickHeadStructureTargets();assert.ok(dim.rays-before<=api.STRUCTURE_RAYS_PER_STEP);
});
await test('beam creation samples the actual thin wall hit and leaves natural neighbors alone',()=>{
  const {head,dim}=setup(),wall=block(dim,'minecraft:glass',0,64,60),dirt=block(dim,'minecraft:dirt',0,68,60);head.setRotation(api.beamAimRotation(head,head.location,{x:.5,y:64.5,z:60.5}));dim.ray=()=>({block:wall});
  const random=Math.random;Math.random=()=>.99;
  try{assert.ok(api.summonGroundClusters(head)>0)}finally{Math.random=random}
  assert.equal(api.spawned[0].typeId,'minecraft:glass');assert.equal(dirt.typeId,'minecraft:dirt');
});
await test('far beam contact uses the exact ray face and spawns at the contacted terrain',()=>{
  const {head,dim}=setup(),far=block(dim,'minecraft:stone',0,64,190),target={x:.5,y:64.5,z:190.5};head.setRotation(api.beamAimRotation(head,head.location,target));
  dim.ray=()=>({block:far,faceLocation:{x:.5,y:.75,z:.25}});const source=api.makeBeamSource(head),contact=api.getBeamTerrainContact(source),expected={x:.5,y:64.75,z:190.25};near(contact.distance,api.closestRayT(expected,source.origin,source.direction));
  const random=Math.random;Math.random=()=>.99;try{assert.ok(api.summonGroundClusters(head)>0)}finally{Math.random=random}
  assert.equal(api.spawned.at(-1)?.typeId,'minecraft:stone');assert.ok(api.dist(api.spawned.at(-1).point,far.location)<1);
});
await test('artificial block locks stay exact and clear when that block becomes a cluster',()=>{
  const {head,dim}=setup();api.tickHeadController();const state=api.headStates.get(head.id),wall=block(dim,'minecraft:glass',0,64,60),neighbor=block(dim,'minecraft:brick_block',2,64,60);head.setRotation(api.beamAimRotation(head,head.location,{x:.5,y:64.5,z:60.5}));dim.ray=()=>({block:wall});
  api.scanHeadStructure(state,api.system.currentTick);assert.deepEqual(api.getHeadStructureBlock(head),{x:0,y:64,z:60});api.system.currentTick+=api.STRUCTURE_SCAN_INTERVAL;api.scanHeadStructure(state,api.system.currentTick);assert.deepEqual(api.getHeadStructureBlock(head),{x:0,y:64,z:60});assert.equal(neighbor.typeId,'minecraft:brick_block');
  const random=Math.random;Math.random=()=>.99;try{api.tickBeamClusters();api.system.currentTick++;api.tickBeamClusters();for(let i=0;i<3;i++){api.system.currentTick++;api.tickBeamClusters()}}finally{Math.random=random}
  assert.equal(wall.typeId,'minecraft:air');assert.equal(api.getHeadStructureTarget(head),undefined);assert.equal(neighbor.typeId,'minecraft:brick_block');
});
await test('beam jobs follow live underwater terrain contact instead of a frozen starting point',()=>{
  api.system.currentTick+=100;
  const {head,dim}=setup(),first=block(dim,'minecraft:stone',0,64,60),second=block(dim,'minecraft:deepslate',4,63,64),water=block(dim,'minecraft:water',4,64,64);water.isLiquid=true;let hit=first;dim.ray=()=>({block:hit});head.setRotation(api.beamAimRotation(head,head.location,{x:.5,y:64.5,z:60.5}));
  const random=Math.random;Math.random=()=>.99;try{api.tickBeamClusters();hit=second;head.setRotation(api.beamAimRotation(head,head.location,{x:4.5,y:63.5,z:64.5}));api.system.currentTick++;api.tickBeamClusters()}finally{Math.random=random}
  assert.equal(api.spawned.at(-1)?.typeId,'minecraft:deepslate');assert.equal(first.typeId,'minecraft:stone');assert.equal(water.typeId,'minecraft:water');
});
await test('moving beam contact bypasses the stationary cooldown without exceeding the sliced job budget',()=>{
  api.system.currentTick+=100;const {head,dim}=setup(),first=block(dim,'minecraft:stone',0,64,60),second=block(dim,'minecraft:deepslate',8,64,90);let hit=first;
  dim.ray=()=>({block:hit,faceLocation:{x:.5,y:.5,z:.5}});head.setRotation(api.beamAimRotation(head,head.location,{x:.5,y:64.5,z:60.5}));const random=Math.random;Math.random=()=>.99;
  try{
    api.tickBeamClusters();for(let i=0;i<3;i++){api.system.currentTick++;api.tickBeamClusters()}
    assert.equal(api.getBeamClusterWorkload().jobs,0);hit=second;head.setRotation(api.beamAimRotation(head,head.location,{x:8.5,y:64.5,z:90.5}));api.system.currentTick++;api.tickBeamClusters();
    assert.equal(api.getBeamClusterWorkload().jobs,1,'moved contact did not bypass stationary cooldown');api.system.currentTick++;api.tickBeamClusters();assert.ok(api.spawned.some(entry=>entry.typeId==='minecraft:deepslate'));
  }finally{Math.random=random}
});
await test('beam visual distance reuses same-tick contact and smooths terrain changes',()=>{
  api.system.currentTick+=100;const {head,dim}=setup(),nearBlock=block(dim,'minecraft:stone',0,80,40);dim.ray=()=>({block:nearBlock});
  const source=api.makeBeamSource(head),before=dim.rays;api.tickBeamVisualLength();const first=head.getProperty('decayed:beam_distance');
  assert.ok(first>40&&first<42);assert.equal(dim.rays,before+1);api.getBeamTerrainContact(source);assert.equal(dim.rays,before+1,'same-tick contact was raycast twice');
  api.system.currentTick++;dim.ray=()=>undefined;api.tickBeamVisualLength();const extended=head.getProperty('decayed:beam_distance'),expected=first+(api.BEAM_CFG.stormMaxDistance-first)*api.BEAM_VISUAL_CFG.extendAlpha;near(extended,expected);
  api.system.currentTick++;dim.ray=()=>({block:nearBlock});api.tickBeamVisualLength();const shortened=head.getProperty('decayed:beam_distance'),contact=api.getBeamTerrainContact(api.makeBeamSource(head)).distance;near(shortened,extended+(contact-extended)*api.BEAM_VISUAL_CFG.shrinkAlpha);assert.ok(shortened<extended);
});
await test('fresh storms read missing evolution scores without identity errors; writes still bootstrap scores',()=>{
  setup();api.objectives.clear();api.scoreboardReads.length=0;
  const fresh=new api.Entity('new-storm','minecraft:ender_dragon');
  const objective=api.world.scoreboard.addObjective('ws_pe');assert.throws(()=>objective.getScore(fresh),/Failed to resolve identity/);
  api.scoreboardReads.length=0;
  assert.equal(api.sbGet(fresh,'ws_pe'),0);assert.equal(api.sbGet(fresh,'ws_ps'),0);assert.equal(api.scoreboardReads.length,0);assert.equal(api.errors.length,0);
  assert.equal(api.sbSet(fresh,'ws_ps',3),true);assert.equal(api.sbGet(fresh,'ws_ps'),3);assert.equal(api.sbGet(fresh,'ws_pe'),0);
  assert.equal(api.sbAdd(fresh,'ws_pe',1),true);assert.equal(api.sbGet(fresh,'ws_pe'),1);
  assert.equal(api.sbGet(fresh.scoreboardIdentity,'ws_ps'),3);assert.ok(api.scoreboardReads.every(p=>!(p instanceof api.Entity)));
  fresh.isValid=false;api.scoreboardReads.length=0;assert.equal(api.sbGet(fresh,'ws_ps'),0);assert.equal(api.scoreboardReads.length,0);
  assert.equal(api.sbGet({...fresh.scoreboardIdentity,isValid:false},'ws_ps'),0);assert.equal(api.sbGet(null,'ws_pe'),0);
  assert.equal(api.sbSet('fake-player','ws_pe',7),true);assert.equal(api.sbGet('fake-player','ws_pe'),7);
});
await test('unexpected scoreboard failures still produce actionable diagnostics',()=>{
  setup();api.scoreboardFailure.error=new Error('scoreboard storage unavailable');
  try{assert.equal(api.sbGet({id:'existing',isValid:true},'ws_pe'),0);assert.ok(api.errors.some(e=>e[1]==='read scoreboard objective ws_pe'&&e[2].message==='scoreboard storage unavailable'))}
  finally{api.scoreboardFailure.error=undefined}
});
await test('cluster beam travel keeps the five-percent slower shrink and hands off instead of consuming at the head',()=>{
  near(api.BEAM_CFG.clusterHandoffDistance,4.25);near(api.BEAM_CFG.clusterBeamShrinkFar,.68*.95);near(api.BEAM_CFG.clusterBeamShrinkNear,1.64*.95);
  for(const distance of [20,60,160]){
    const {head,storm,dim}=setup(),source=api.makeBeamSource(head),cluster=putEntity(dim,'speed-cluster:'+distance,'decayed:cluster',api.pointOnRay(source.origin,source.direction,distance));
    assert.ok(api.captureBeamLock(cluster,head));let ticks=0;
    while(api.isBeamLocked(cluster)&&ticks++<400){api.system.currentTick++;api.tickBeamLocks()}
    assert.equal(api.isBeamLocked(cluster),false,`distance ${distance}: no handoff`);assert.equal(cluster.isValid,true,`distance ${distance}: head consumed cluster`);assert.equal(api.owners.get(cluster.id).mode,'vortex');assert.equal(api.owners.get(cluster.id).id,storm.id);
  }
});
await test('vortex drive, ramp and acceleration ceilings double without changing intervals or compounding cached values',()=>{
  api.system.currentTick+=21;const cfg=api.getClusterPullConfig();
  for(const [key,value] of Object.entries({basePull:.58,maxPull:1.25,directPullSpeed:1.5,fastPullSpeed:2,pullAcceleration:.08,fastPullAcceleration:.12,vortexImpulseLimit:.34,verticalGain:.02,verticalMaxUp:.18,verticalMaxDown:-.12,verticalMaxAcceleration:.06}))near(cfg[key],value*2);
  assert.equal(cfg.moveInterval,2);assert.equal(cfg.velocityDamping,.07);assert.equal(api.getClusterPullConfig(),cfg);
  api.system.currentTick+=21;assert.deepEqual(api.getClusterPullConfig(),cfg);
});
await test('cruise stays higher for most of a flight cycle but still makes smooth lower passes',()=>{
  const {storm,dim}=setup(),ground=block(dim,'minecraft:stone',0,63,0),state={};let vertical=0,min=Infinity,high=0,count=0;
  dim.ray=()=>({block:ground});
  for(let tick=0;tick<4800;tick++){
    const f=api.resolveTerrainFlight(storm,state,{tick,mode:'chase',distance:60,dir:{x:0,z:1}});
    const vy=Math.max(-f.fallSpeed,Math.min(f.climbSpeed,(f.y-storm.location.y)*(f.emergency?.18:.075)));
    vertical+=(vy-vertical)*(f.emergency?.24:.1);storm.location.y+=vertical;storm.location.z+=.1;
    assert.ok(Math.abs(vertical)<=.34+1e-8);
    if(tick>=1200){const clearance=storm.location.y-63;min=Math.min(min,clearance);if(clearance>40)high++;count++;assert.ok(clearance<65)}
  }
  assert.ok(min<34,`no low pass: ${min}`);assert.ok(min>=27,`unsafe low pass: ${min}`);assert.ok(high/count>.6,`cruise was high only ${high/count}`);
  assert.equal(dim.rays,7*Math.ceil(4800/7));
});
await test('flight altitude remains inside dimension limits even during an emergency climb',()=>{
  const {storm,dim}=setup();dim.heightRange={min:0,max:128};storm.location.y=120;
  const floor=block(dim,'minecraft:stone',0,117,0);dim.ray=()=>({block:floor});
  const state={};for(let tick=0;tick<100;tick++){const f=api.resolveTerrainFlight(storm,state,{tick,mode:'roam'});assert.ok(f.y<=112);assert.ok(f.targetY<=112);assert.ok(Number.isFinite(f.y))}
});
await test('natural logs are ignored while nearby stripped construction is found within eight probes',()=>{
  const {head,dim}=setup();api.tickHeadController();const state=api.headStates.get(head.id),ground=block(dim,'minecraft:dirt',0,63,60);
  block(dim,'minecraft:oak_log',2,64,60);block(dim,'minecraft:stripped_oak_log',-2,64,60);dim.ray=()=>({block:ground});const before=dim.reads;
  api.scanHeadStructure(state,api.system.currentTick);assert.deepEqual(api.getHeadStructureTarget(head),{x:-1.5,y:64.5,z:60.5});assert.ok(dim.reads-before<=api.STRUCTURE_NEIGHBOR_PROBES);
});
await test('geometric raycasts discover a small build from cruising height without an active beam',()=>{
  const {head,storm,dim}=setup();head.location.y=storm.location.y=117;api.tickHeadController();head.setProperty('decayed:has_beam',false);
  for(let x=-6;x<=6;x++)for(let z=40;z<=52;z++)block(dim,'minecraft:red_terracotta',x,70,z);
  for(let x=-6;x<=6;x++)for(let y=64;y<70;y++)block(dim,x%3?'minecraft:glass':'minecraft:oak_log',x,y,40);
  dim.ray=(origin,direction,options)=>{
    for(let d=0;d<=options.maxDistance;d+=.5){
      const x=Math.floor(origin.x+direction.x*d),y=Math.floor(origin.y+direction.y*d),z=Math.floor(origin.z+direction.z*d),b=dim.blocks.get(`${x},${y},${z}`);
      if(b)return {block:b};if(y<=63)return {block:{x,y:63,z,typeId:'minecraft:dirt',location:{x,y:63,z}}};
    }
  };
  const state=api.headStates.get(head.id);let found;
  for(let i=0;i<24&&!found;i++){
    api.system.currentTick+=12;const rays=dim.rays,reads=dim.reads;api.scanHeadStructure(state,api.system.currentTick);
    assert.ok(dim.rays-rays<=3);assert.ok(dim.reads-reads<=9);found=api.getHeadStructureTarget(head);
  }
  assert.ok(found,'small build not found within a complete nearby sweep');assert.ok(api.constructionWeight(dim.getBlock(found).typeId)>0);
  const mob=putEntity(dim,'terrain-mob','minecraft:zombie',{x:30,y:64,z:20});api.attackTargets.set(head.id,mob);api.tickHeadController();assert.equal(state.mode,'tracking');
});
await test('headless commanded stages have radial cluster spawning and pull into a smaller absorption core',()=>{
  const {dim}=setup(),commanded=new api.Entity('headless-commanded','decayed:commanded_wither',{x:0,y:80,z:0}),cluster=putEntity(dim,'headless-cluster','decayed:cluster',{x:12,y:80,z:0}),outer=putEntity(dim,'headless-outer','minecraft:slime',{x:3,y:80,z:0}),inner=putEntity(dim,'headless-inner','minecraft:slime',{x:1.2,y:80,z:0});
  commanded.dimension=dim;commanded.components['minecraft:health']={currentValue:115};commanded.components['minecraft:variant']={value:1};commanded.components['minecraft:mark_variant']={value:1};
  assert.equal(api.commandedClusterRadius(1),18);assert.equal(api.commandedClusterRadius(4),22);assert.equal(api.commandedClusterRadius(7),28);assert.equal(api.commandedClusterRadius(15),36);
  assert.deepEqual(api.COMMANDED_CLUSTER_ABSORPTION,{eventHorizon:1.5,radius:1.5,centerYOffset:-.5});
  api.cache.commandedWithers=[commanded];api.cache.vortexSources=[commanded];api.cache.clusterEntities=[cluster];api.cache.clusterLikeEntities=[cluster,outer,inner];api.startClusterPullSystem();api.setSchedulerPressureForTesting(0);step(2);
  assert.ok(cluster.impulses>0,'headless Commanded Wither did not pull a cluster');assert.ok(outer.isValid&&outer.impulses>0,'1.5-block event horizon consumed a target outside the core');assert.equal(inner.isValid,false,'1.5-block Commanded event horizon did not consume a target inside the core');
});
await test('the body vortex cannot overwrite beam-owned targets or delete clusters before body progression',()=>{
  const {head,storm,dim}=setup(),cluster=putEntity(dim),slime=putEntity(dim,'slime','minecraft:slime'),free=putEntity(dim,'free','decayed:cluster',{x:10,y:70,z:10}),core=putEntity(dim,'core','decayed:cluster',{x:3,y:80,z:-15});
  api.cache.vortexSources=[storm];api.cache.clusterEntities=[cluster,free,core];api.cache.clusterLikeEntities=[cluster,slime];api.captureBeamLock(cluster,head);api.captureBeamLock(slime,head);
  api.startClusterPullSystem();api.setSchedulerPressureForTesting(0);step(4);
  assert.equal(cluster.impulses,0);assert.equal(slime.impulses,0);assert.equal(api.owners.get(cluster.id).mode,'beam');assert.ok(free.impulses>0,'vortex failed to process unlocked clusters: '+api.errors.map(e=>String(e[2]?.message??e[2])).join('; '));assert.equal(core.isValid,true,'generic vortex consumed cluster before progression tick');
});
