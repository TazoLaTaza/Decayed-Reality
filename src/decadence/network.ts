import {DECADENCE_CONFIG as C} from "./config.js";
export type Position={x:number;y:number;z:number};
export type FrontStatus="active"|"queued"|"unloaded"|"dormant";
export type NetworkNode={id:number;pos:Position;parent:number;cost:number;strength:number;dormant:boolean;links:number[];widened:number};
export type Front={id:number;pos:Position;previous:Position;node:number;cost:number;heading:Position;status:FrontStatus;failures:number;steps:number;nextTick:number;surfaceTravel?:number;terrain?:Terrain;target?:Position;planned?:Position};
export type ResourceSignal={pos:Position;value:number;expires:number;kind:"death"|"prey"|"xp"};
export type MemoryCell={key:string;seen:number;value:number;state:"explored"|"rich"|"depleted"|"dead"|"reinforced"|"dormant"};
export type Colony={id:number;dimension:string;origin:Position;energy:number;paused:boolean;seed:number;nextId:number;nodes:NetworkNode[];fronts:Front[];signals:ResourceSignal[];memory:MemoryCell[];anchored?:boolean;bootstrapCursor?:number;bootstrapNextTick?:number;starterMass?:boolean};
export type ConversionJob={colony:number;front:number;pos:Position;kind:"grow"|"widen";node:number;terrain?:Terrain;massCenter?:Position};
export type Terrain="surface"|"top"|"side"|"ceiling"|"interior";
export const isDecadenceTerrain=(sample:Sample):sample is Terrain=>["surface","top","side","ceiling","interior"].includes(sample);
export const isDecadenceExposed=(sample:Sample):boolean=>["surface","top","side","ceiling"].includes(sample);
export type Sample=Terrain|"obstacle"|"unloaded"|"budget";
export type ConversionResult="converted"|"existing"|"blocked"|"unloaded"|"budget";
export interface DecadenceEnvironment{sample:(dimension:string,pos:Position)=>Sample;convert:(dimension:string,pos:Position)=>ConversionResult;nearPlayer:(dimension:string,pos:Position)=>boolean;enabled:()=>boolean;anchor?:(dimension:string,origin:Position,cursor:number)=>{pos?:Position;cursor:number;done:boolean};decorate?:(dimension:string,pos:Position,strength:number)=>void;infected?:(dimension:string,pos:Position)=>boolean|"budget"|"unloaded";}
export type NetworkSave={version:1;nextColony:number;colonies:Colony[];jobs:ConversionJob[]};
const directions:Position[]=[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1},{x:0,y:1,z:0},{x:0,y:-1,z:0},...[-1,1].flatMap(a=>[-1,1].flatMap(b=>[{x:a,y:b,z:0},{x:a,y:0,z:b},{x:0,y:a,z:b}]))];
export const distanceSquared=(a:Position,b:Position):number=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
const add=(a:Position,b:Position):Position=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const cell=(p:Position):string=>`${Math.floor(p.x/C.memoryCellSize)},${Math.floor(p.y/C.memoryCellSize)},${Math.floor(p.z/C.memoryCellSize)}`;
const finitePosition=(p:unknown):p is Position=>!!p&&typeof p==="object"&&["x","y","z"].every(k=>Number.isInteger((p as Record<string,unknown>)[k])&&Math.abs(Number((p as Record<string,unknown>)[k]))<=30000000);
const natural=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>=0;
export class DecadenceNetwork{
 readonly colonies=new Map<number,Colony>();
 readonly jobs:ConversionJob[]=[];
 readonly metrics={converted:0,mobsConsumed:0,xpEstimated:0,xpConsumed:0,reinforcements:0,pruned:0,merged:0,queueRefusals:0,resourceRefusals:0,surfaceConversions:0,interiorConversions:0,surfaceBranches:0,interiorBranches:0,surfaceWidening:0,interiorWidening:0,patches:0,maxPatchSize:0};
 dirty=false;
 readonly patches=new Map<string,{terrain:Terrain;center:Position;cells:Set<string>;min:Position;max:Position}>();
 massDiagnostics=()=>{const patches=[...this.patches.values()],width=(p:typeof patches[number])=>{const spans=[p.max.x-p.min.x+1,p.max.y-p.min.y+1,p.max.z-p.min.z+1].sort((a,b)=>b-a);return spans[1]};return{surfaceMassDebt:this.jobs.filter(j=>j.kind==="widen"&&j.massCenter).length,averagePatchWidth:patches.length?patches.reduce((n,p)=>n+width(p),0)/patches.length:0,patchMeasurement:"bounded last 64 patches; width is second largest converted bounding span",trackedPatches:patches.length}};
 private nextColony=1;
 private cursor=0;
 private maintenanceCursor=0;
 private readonly index=new Map<string,Set<{colony:Colony;node:NetworkNode}>>();
 private readonly inbox:{dimension:string;signal:ResourceSignal}[]=[];
 private random=(colony:Colony):number=>{colony.seed=(Math.imul(colony.seed,1664525)+1013904223)>>>0;return colony.seed/4294967296};
 private rebuildIndex=():void=>{this.index.clear();for(const colony of this.colonies.values())for(const node of colony.nodes){const key=colony.dimension+":"+cell(node.pos),bucket=this.index.get(key)??new Set();bucket.add({colony,node});this.index.set(key,bucket)}};
 nearest=(dimension:string,pos:Position,radius=C.resourceRadius as number,excludeColony=0):{colony:Colony;node:NetworkNode}|undefined=>{
  let best:{colony:Colony;node:NetworkNode}|undefined,bestDistance=radius*radius;
  const span=Math.ceil(radius/C.memoryCellSize),base=pos;
  for(let x=-span;x<=span;x++)for(let y=-span;y<=span;y++)for(let z=-span;z<=span;z++)for(const entry of this.index.get(dimension+":"+cell({x:base.x+x*C.memoryCellSize,y:base.y+y*C.memoryCellSize,z:base.z+z*C.memoryCellSize}))??[]){if(entry.colony.id===excludeColony)continue;const d=distanceSquared(pos,entry.node.pos);if(d<=bestDistance&&(d<bestDistance||!best||entry.colony.id<best.colony.id)){best=entry;bestDistance=d}}
  return best;
 };
 start=(dimension:string,pos:Position):Colony=>{
  if(!dimension||dimension.length>128||!finitePosition(pos))throw new Error("Invalid Decadence origin.");
  for(const colony of this.colonies.values())if(colony.dimension===dimension&&distanceSquared(colony.origin,pos)===0)return colony;
  if(this.colonies.size>=C.maxColonies)throw new Error("Decadence colony limit reached.");
  const id=this.nextColony++,node:NetworkNode={id:1,pos:{...pos},parent:0,cost:0,strength:1,dormant:false,links:[],widened:0};
  const colony:Colony={id,dimension,origin:{...pos},energy:C.initialEnergy,paused:false,seed:(id*7919)>>>0,nextId:2,nodes:[node],fronts:[],signals:[],memory:[]};
  this.colonies.set(id,colony);
  for(const heading of directions.slice(0,3))this.addFront(colony,pos,1,heading);
  this.rebuildIndex();this.dirty=true;return colony;
 };
 private addFront=(colony:Colony,pos:Position,node:number,heading:Position):Front|undefined=>{
  if(colony.fronts.filter(f=>f.status!=="dormant").length>=C.maxActiveFronts)return;
  if(colony.fronts.length>=C.maxFronts){const dormant=colony.fronts.findIndex(f=>f.status==="dormant");if(dormant<0)return;colony.fronts.splice(dormant,1)}
  const front:Front={id:colony.nextId++,pos:{...pos},previous:{...pos},node,cost:0,heading:{...heading},status:"active",failures:0,steps:0,nextTick:0};colony.fronts.push(front);this.dirty=true;return front;
 };
 remove=(id:number):void=>{this.colonies.delete(id);for(let i=this.jobs.length-1;i>=0;i--)if(this.jobs[i].colony===id)this.jobs.splice(i,1);this.rebuildIndex();this.dirty=true};
 setPaused=(id:number,paused:boolean):void=>{const colony=this.colonies.get(id);if(!colony)throw new Error("Unknown colony.");colony.paused=paused;this.dirty=true};
 addEnergy=(id:number,amount:number):void=>{const colony=this.colonies.get(id);if(!colony||!Number.isFinite(amount)||amount<0||amount>C.maxEnergy)throw new Error("Invalid colony or energy amount.");colony.energy=Math.min(C.maxEnergy,colony.energy+amount);this.dirty=true};
 explore=(id:number):void=>{const colony=this.colonies.get(id);if(!colony)throw new Error("Unknown colony.");if(colony.fronts.filter(f=>f.status!=="dormant").length>=C.maxActiveFronts)return;for(const front of colony.fronts)if(front.status==="dormant"){front.status="active";front.steps=0;front.failures=0;front.nextTick=0;break}this.dirty=true};
 resource=(dimension:string,pos:Position,value:number,kind:ResourceSignal["kind"],tick:number):boolean=>{
  if(!this.colonies.size||!finitePosition(pos)||!Number.isFinite(value)||value<=0)return false;
  if(this.inbox.length>=C.maxSignals){this.metrics.resourceRefusals++;return false}
  this.inbox.push({dimension,signal:{pos:{...pos},value:Math.min(C.maxMobXp,value),kind,expires:tick+C.signalDuration}});return true;
 };
 private remember=(colony:Colony,pos:Position,tick:number,state:MemoryCell["state"],value=0):void=>{
  const key=cell(pos),previous=colony.memory.find(m=>m.key===key);if(previous){previous.seen=tick;previous.state=state;previous.value=value;return}
  if(colony.memory.length>=C.maxMemoryCells)colony.memory.shift();colony.memory.push({key,seen:tick,state,value});
 };
 private queue=(job:ConversionJob):boolean=>{if(this.jobs.length>=C.maxJobs){this.metrics.queueRefusals++;return false}if(this.jobs.some(j=>j.colony===job.colony&&distanceSquared(j.pos,job.pos)===0))return false;this.jobs.push(job);this.dirty=true;return true};
 private mass=(colony:Colony,pos:Position,node:number,terrain:Terrain,radius=1):void=>{
  if(terrain==="surface"||terrain==="interior")return;
  const offsets:Position[]=[];for(let x=-radius;x<=radius;x++)for(let y=-radius;y<=radius;y++)for(let z=-radius;z<=radius;z++)if(Math.abs(x)+Math.abs(y)+Math.abs(z)<=radius){if(Math.abs(x)+Math.abs(y)+Math.abs(z)===radius&&radius>1&&this.random(colony)<.18)continue;offsets.push({x,y,z})}
  offsets.sort((a,b)=>Math.abs(a.x)+Math.abs(a.y)+Math.abs(a.z)-Math.abs(b.x)-Math.abs(b.y)-Math.abs(b.z));
  for(const offset of offsets)this.queue({colony:colony.id,front:0,node,pos:add(pos,offset),kind:"widen",terrain,massCenter:{...pos}});
  this.metrics.patches++;
 };
 private reinforce=(colony:Colony,nodeId:number,value:number):void=>{
  let node=colony.nodes.find(n=>n.id===nodeId);
  for(let i=0;i<C.maxNodes&&node;i++){node.strength=Math.min(C.maxStrength,node.strength+C.reinforcementRate*value/(1+node.cost));node.dormant=false;this.metrics.reinforcements++;node=colony.nodes.find(n=>n.id===node!.parent)}
 };
 private feed=(colony:Colony,front:Front|undefined,signal:ResourceSignal):void=>{
  if(signal.kind==="prey")return;
  const routes=colony.fronts.filter(f=>distanceSquared(f.pos,signal.pos)<=C.attackRadius**2).sort((a,b)=>(colony.nodes.find(n=>n.id===a.node)?.cost??0)+a.cost-(colony.nodes.find(n=>n.id===b.node)?.cost??0)-b.cost);
  if(routes[0]&&front&&routes[0].id!==front.id){front.status="dormant";front.planned=undefined;for(let i=this.jobs.length-1;i>=0;i--)if(this.jobs[i].colony===colony.id&&this.jobs[i].front===front.id&&this.jobs[i].kind==="grow")this.jobs.splice(i,1);this.metrics.pruned++;front=routes[0]}
  colony.energy=Math.min(C.maxEnergy,colony.energy+signal.value*C.xpToEnergy);this.reinforce(colony,front?.node??colony.nodes[0].id,signal.value);
  if(front){front.steps=0;this.mass(colony,front.pos,front.node,front.terrain??"surface",2)}
  if(signal.kind==="death"){this.metrics.mobsConsumed++;this.metrics.xpEstimated+=signal.value}else this.metrics.xpConsumed+=signal.value;
  colony.signals.splice(colony.signals.indexOf(signal),1);this.dirty=true;
 };
 private processResources=(tick:number):void=>{
  for(let i=0;i<C.resourcesPerTick&&this.inbox.length;i++){const event=this.inbox.shift()!;if(event.signal.expires<tick)continue;const nearest=this.nearest(event.dimension,event.signal.pos);if(!nearest||nearest.colony.paused)continue;const {colony,node}=nearest;
   const existing=colony.signals.find(s=>s.kind===event.signal.kind&&distanceSquared(s.pos,event.signal.pos)<4);
   if(existing){if(existing.kind!=="prey")existing.value=Math.min(C.maxMobXp,existing.value+event.signal.value);existing.expires=event.signal.expires;existing.pos=event.signal.pos}
   else if(colony.signals.length<C.maxSignals)colony.signals.push(event.signal);else{this.metrics.resourceRefusals++;continue}
   this.remember(colony,event.signal.pos,tick,"rich",event.signal.value);
   if(!colony.fronts.some(f=>f.status==="active"||f.status==="queued"))this.addFront(colony,node.pos,node.id,{x:1,y:0,z:0});
   const signal=existing??event.signal;if(distanceSquared(signal.pos,node.pos)<=C.attackRadius**2&&signal.kind!=="prey")this.feed(colony,colony.fronts.find(f=>f.node===node.id),signal);
   this.dirty=true;
  }
 };
 private checkpoint=(colony:Colony,front:Front):void=>{
  const parent=colony.nodes.find(n=>n.id===front.node)!;if(distanceSquared(parent.pos,front.pos)<C.nodeSpacing**2)return;
  if(colony.nodes.length>=C.maxNodes){const victim=colony.nodes.find(n=>n.parent!==0&&!colony.fronts.some(f=>f.node===n.id));if(!victim){front.status="dormant";return}for(const node of colony.nodes){if(node.parent===victim.id)node.parent=victim.parent;node.links=node.links.filter(id=>id!==victim.id)}for(let i=this.jobs.length-1;i>=0;i--)if(this.jobs[i].colony===colony.id&&this.jobs[i].node===victim.id)this.jobs.splice(i,1);colony.nodes.splice(colony.nodes.indexOf(victim),1)}
  const node:NetworkNode={id:colony.nextId++,pos:{...front.pos},parent:parent.id,cost:parent.cost+front.cost,strength:parent.strength,dormant:false,links:[],widened:0};colony.nodes.push(node);front.node=node.id;front.cost=0;this.rebuildIndex();
 };
 private grow=(colony:Colony,front:Front,tick:number,env:DecadenceEnvironment):void=>{
  if(front.status==="dormant"||front.status==="queued"||front.nextTick>tick||colony.energy<C.growthCost)return;
  const near=env.nearPlayer(colony.dimension,front.pos),strength=colony.nodes.find(n=>n.id===front.node)?.strength??0;front.nextTick=tick+(near?Math.max(1,Math.floor(C.explorationInterval/(1+strength/C.reinforcedSpeedDivisor))):C.farInterval);
  let unknown=false,budget=false;
  const candidates:{pos:Position;heading:Position;score:number;terrain:Terrain}[]=[],signal=colony.signals.filter(s=>s.expires>=tick).sort((a,b)=>b.value/(1+distanceSquared(a.pos,front.pos))-a.value/(1+distanceSquared(b.pos,front.pos)))[0];
  front.target=signal?.pos;
  for(const heading of directions){const pos=add(front.pos,heading);if(distanceSquared(pos,front.previous)===0)continue;const sample=env.sample(colony.dimension,pos);if(sample==="budget"){budget=true;break}if(sample==="unloaded"){unknown=true;continue}if(!isDecadenceTerrain(sample))continue;
   if(heading.x&&heading.y||heading.x&&heading.z||heading.y&&heading.z){const bridges=[{x:heading.x,y:0,z:0},{x:0,y:heading.y,z:0},{x:0,y:0,z:heading.z}].filter(p=>p.x||p.y||p.z);if(!bridges.some(p=>isDecadenceTerrain(env.sample(colony.dimension,add(front.pos,p)))))continue}
   const memory=colony.memory.find(m=>m.key===cell(pos)&&tick-m.seen<C.memoryDuration),node=colony.nodes.find(n=>n.id===front.node)!,alignment=heading.x*front.heading.x+heading.y*front.heading.y+heading.z*front.heading.z;
   const attraction=signal?C.deathAttraction*signal.value*(Math.sqrt(distanceSquared(front.pos,signal.pos))-Math.sqrt(distanceSquared(pos,signal.pos)))/(1+Math.sqrt(distanceSquared(pos,signal.pos))):0;
   const crowded=colony.fronts.some(f=>f.id!==front.id&&f.status!=="dormant"&&distanceSquared(f.pos,pos)<2);
   const penalty=memory?(memory.state==="dead"?C.deadEndPenalty:memory.state==="depleted"?C.depletedPenalty:C.exploredPenalty):0;
   candidates.push({pos,heading,terrain:sample,score:(sample==="top"?6.0:sample==="side"?5.8:sample==="ceiling"?5.5:sample==="interior"?(front.id%6===4?7:-2):0)+attraction+alignment*C.headingBias*(sample!=="surface"&&isDecadenceExposed(sample)?1.8:1)+this.random(colony)*C.variation-penalty-(crowded?C.crowdingPenalty:0)-Math.abs(heading.y)*C.verticalPenalty+node.strength*C.strengthBias});
  }
  candidates.sort((a,b)=>b.score-a.score);
  if(!candidates.length){if(unknown||budget){front.status=unknown?"unloaded":"active";front.nextTick=tick+(unknown?C.chunkRetryInterval:C.explorationInterval)}else if(++front.failures>=C.maxFailures){front.status="dormant";this.metrics.pruned++;this.remember(colony,front.pos,tick,"dead")}this.dirty=true;return}
  front.status="active";
  const chosen=candidates[0];front.planned=chosen.pos;
  if(this.queue({colony:colony.id,front:front.id,node:front.node,pos:chosen.pos,kind:"grow",terrain:chosen.terrain})){front.status="queued";
   if(candidates.length>1&&colony.fronts.filter(f=>f.node===front.node&&f.status!=="dormant").length<C.maxBranchesPerNode&&this.random(colony)<C.branchProbability*(chosen.terrain==="interior"?.1:1)*(signal?C.resourceBranchMultiplier:1)){
    const sibling=candidates.find((candidate,i)=>i>0&&isDecadenceExposed(candidate.terrain))??candidates[1],branch=this.addFront(colony,front.pos,front.node,sibling.heading);if(branch&&this.queue({colony:colony.id,front:branch.id,node:branch.node,pos:sibling.pos,kind:"grow",terrain:sibling.terrain})){branch.status="queued";branch.planned=sibling.pos;if(isDecadenceExposed(sibling.terrain))this.metrics.surfaceBranches++;else this.metrics.interiorBranches++}
   }
  }
  this.dirty=true;
 };
 private convert=(tick:number,env:DecadenceEnvironment):void=>{
  const debt=this.jobs.filter(j=>j.massCenter).length;let growth=(debt>=8?1:C.conversionsPerTick) as number,widen=(debt>=8?2:C.wideningPerTick) as number;
  const count=this.jobs.length;
  for(let i=0;i<count&&this.jobs.length&&(growth>0||widen>0);i++){
   const job=this.jobs.shift()!,colony=this.colonies.get(job.colony),front=colony?.fronts.find(f=>f.id===job.front);
   if(!colony||job.kind==="grow"&&!front)continue;
   if(colony.paused||job.kind==="grow"&&(!growth||colony.energy<C.growthCost)||job.kind==="widen"&&(!widen||colony.energy<C.growthCost)){this.jobs.push(job);continue}
   if(job.kind==="grow")growth--;else widen--;
   if(job.kind==="widen"){
    const surface=env.sample(colony.dimension,job.pos);if(surface==="unloaded"||surface==="budget"){this.jobs.push(job);continue}if(!isDecadenceTerrain(surface))continue;if(job.massCenter&&!isDecadenceExposed(surface)&&!(surface==="interior"&&distanceSquared(job.massCenter,job.pos)===1))continue;job.terrain=surface;
   }
   if(job.massCenter&&distanceSquared(job.massCenter,job.pos)>0&&env.infected){let connected=false,defer=false;for(const d of directions.slice(0,6)){const result=env.infected(colony.dimension,add(job.pos,d));if(result===true){connected=true;break}if(result==="budget"||result==="unloaded")defer=true}if(!connected){if(defer)this.jobs.push(job);continue}}
   const result=env.convert(colony.dimension,job.pos);
   if(result==="budget"){this.jobs.push(job);continue}
   if(result==="unloaded"){if(front&&job.kind==="grow"){front.status="unloaded";front.nextTick=tick+C.chunkRetryInterval;front.planned=undefined}else this.jobs.push(job);this.dirty=true;continue}
   if(result==="converted"){this.metrics.converted++;colony.energy-=C.growthCost;
    if(isDecadenceExposed(job.terrain??"surface"))this.metrics.surfaceConversions++;else this.metrics.interiorConversions++;
    if(job.kind==="widen"){if(isDecadenceExposed(job.terrain??"surface"))this.metrics.surfaceWidening++;else this.metrics.interiorWidening++}
    if(job.massCenter){const key=colony.id+":"+job.massCenter.x+","+job.massCenter.y+","+job.massCenter.z;let patch=this.patches.get(key);if(!patch){if(this.patches.size>=64)this.patches.delete(this.patches.keys().next().value!);patch={terrain:job.terrain??"surface",center:job.massCenter,cells:new Set(),min:{...job.pos},max:{...job.pos}};this.patches.set(key,patch)}patch.cells.add([job.pos.x,job.pos.y,job.pos.z].join(","));for(const axis of ["x","y","z"] as const){patch.min[axis]=Math.min(patch.min[axis],job.pos[axis]);patch.max[axis]=Math.max(patch.max[axis],job.pos[axis])}this.metrics.maxPatchSize=Math.max(this.metrics.maxPatchSize,patch.cells.size)}
   }
   if(result==="converted")env.decorate?.(colony.dimension,job.pos,colony.nodes.find(n=>n.id===job.node)?.strength??1);
   if(job.kind==="grow"&&front){
    if(result==="blocked"){front.status="active";front.failures++;front.cost+=C.growthCost;front.planned=undefined;continue}
    const old=front.pos;front.previous=old;front.pos={...job.pos};front.cost+=Math.sqrt(distanceSquared(old,job.pos))+Math.abs(job.pos.y-old.y)*C.verticalPenalty;front.heading={x:job.pos.x-old.x,y:job.pos.y-old.y,z:job.pos.z-old.z};front.status="active";front.planned=undefined;front.failures=0;front.steps++;front.terrain=job.terrain??"surface";if(isDecadenceExposed(front.terrain)&&front.terrain!=="surface"){front.surfaceTravel=(front.surfaceTravel??0)+1;if(front.surfaceTravel>=6&&this.jobs.length<C.maxJobs-5){this.mass(colony,front.pos,front.node,front.terrain);front.surfaceTravel=0}}
    this.checkpoint(colony,front);this.remember(colony,front.pos,tick,"explored");
    for(const signal of [...colony.signals])if(signal.kind!=="prey"&&distanceSquared(signal.pos,front.pos)<=C.attackRadius**2){this.feed(colony,front,signal);this.remember(colony,signal.pos,tick,"reinforced")}
    const junction=colony.nodes.find(n=>n.id!==front.node&&distanceSquared(n.pos,front.pos)<2);if(junction){const node=colony.nodes.find(n=>n.id===front.node)!;if(node.links.length<C.maxBranchesPerNode&&!node.links.includes(junction.id))node.links.push(junction.id);this.reinforce(colony,junction.id,C.junctionReward);this.mass(colony,front.pos,front.node,front.terrain??"surface",2);front.status="dormant"}
    const overlap=this.nearest(colony.dimension,front.pos,C.mergeDistance,colony.id);if(overlap)this.merge(colony.id,overlap.colony.id);
    if(front.steps>=C.maxUnrewardedSteps){front.status="dormant";this.metrics.pruned++;this.remember(colony,front.pos,tick,"dormant")}
   }
   this.dirty=true;
  }
 };
 merge=(a:number,b:number):boolean=>{
  if(a===b)return false;const keep=this.colonies.get(Math.min(a,b)),retire=this.colonies.get(Math.max(a,b));if(!keep||!retire||keep.dimension!==retire.dimension||keep.paused!==retire.paused)return false;
  if(keep.nodes.length+retire.nodes.length>C.maxNodes||keep.fronts.length+retire.fronts.length>C.maxFronts||keep.fronts.filter(f=>f.status!=="dormant").length+retire.fronts.filter(f=>f.status!=="dormant").length>C.maxActiveFronts)return false;
  const ids=new Map<number,number>();for(const node of retire.nodes)ids.set(node.id,keep.nextId++);
  const nearest=keep.nodes.reduce((a,n)=>distanceSquared(n.pos,retire.origin)<distanceSquared(a.pos,retire.origin)?n:a,keep.nodes[0]);
  for(const node of retire.nodes)keep.nodes.push({...node,id:ids.get(node.id)!,parent:node.parent?ids.get(node.parent)!:nearest.id,cost:node.cost+nearest.cost+Math.sqrt(distanceSquared(nearest.pos,retire.origin)),links:node.links.map(id=>ids.get(id)!)});
  const fronts=new Map<number,number>();for(const front of retire.fronts){const id=keep.nextId++;fronts.set(front.id,id);keep.fronts.push({...front,id,node:ids.get(front.node)!})}
  for(const job of this.jobs)if(job.colony===retire.id){job.colony=keep.id;job.node=ids.get(job.node)!;if(job.kind==="grow")job.front=fronts.get(job.front)!}
  keep.energy=Math.min(C.maxEnergy,keep.energy+retire.energy);
  keep.signals.push(...retire.signals.slice(0,C.maxSignals-keep.signals.length));for(const memory of retire.memory)if(!keep.memory.some(m=>m.key===memory.key)&&keep.memory.length<C.maxMemoryCells)keep.memory.push(memory);
  this.colonies.delete(retire.id);this.rebuildIndex();this.metrics.merged++;this.dirty=true;return true;
 };
 private maintain=(tick:number):void=>{
  const colonies=[...this.colonies.values()];if(!colonies.length)return;
  const processed=new Set<string>();
  for(let i=0;i<C.maintenancePerTick;i++){const colony=colonies[this.maintenanceCursor++%colonies.length];if(colony.paused)continue;
   colony.signals=colony.signals.filter(s=>{if(s.expires>tick)return true;this.remember(colony,s.pos,tick,"depleted");return false});colony.memory=colony.memory.filter(m=>tick-m.seen<C.memoryDuration);
   const node=colony.nodes[Math.floor(this.maintenanceCursor/colonies.length)%colony.nodes.length],key=colony.id+":"+node.id;if(processed.has(key))continue;processed.add(key);node.strength=Math.max(0,node.strength-C.routeDecay);node.dormant=node.strength===0;
   const radius=Math.min(C.maxWideningRadius,Math.floor(node.strength/2));
   if(radius>node.widened&&this.jobs.length+6<C.maxJobs){const next=node.widened+1;for(const direction of directions.slice(0,6))this.queue({colony:colony.id,front:0,node:node.id,pos:add(node.pos,{x:direction.x*next,y:direction.y*next,z:direction.z*next}),kind:"widen"});node.widened=next}
   this.dirty=true;
  }
 };
 tick=(tick:number,env:DecadenceEnvironment,pressure=0):void=>{
  this.processResources(tick);
  if(tick%C.maintenanceInterval===0)this.maintain(tick);
  if(!env.enabled()||pressure>=3)return;
  if(env.anchor)for(const colony of this.colonies.values())if(!colony.paused&&colony.anchored!==true){
   if(colony.nodes.length>1||colony.fronts.some(f=>f.steps>0)){colony.anchored=true;continue}
   if(tick<(colony.bootstrapNextTick??0))continue;
   const result=env.anchor(colony.dimension,colony.origin,colony.bootstrapCursor??0);colony.bootstrapCursor=result.done?0:result.cursor;colony.bootstrapNextTick=result.done?tick+C.bootstrapRetryInterval:tick+1;
   if(result.pos){colony.nodes[0].pos={...result.pos};for(const front of colony.fronts){front.pos={...result.pos};front.previous={...result.pos};front.status="active";front.failures=0}colony.anchored=true;this.rebuildIndex()}
   this.dirty=true;break;
  }
  for(const colony of this.colonies.values())if(!colony.paused&&!colony.starterMass&&(!env.anchor||colony.anchored)){const pos=colony.nodes[0].pos,terrain=env.sample(colony.dimension,pos);if(terrain==="budget"||terrain==="unloaded")continue;if(isDecadenceTerrain(terrain))this.mass(colony,pos,colony.nodes[0].id,terrain,2);colony.starterMass=true;this.dirty=true}
  this.convert(tick,env);
  const fronts=[...this.colonies.values()].filter(c=>!c.paused&&(!env.anchor||c.anchored===true)).flatMap(colony=>colony.fronts.map(front=>({colony,front})));
  let work=0;for(let i=0;i<fronts.length&&work<(pressure>=2?1:C.explorationsPerTick);i++){const {colony,front}=fronts[this.cursor++%fronts.length];if(front.status==="active"||front.status==="unloaded"){if(front.nextTick>tick)continue;this.grow(colony,front,tick,env);work++}}
 };
 snapshot=():NetworkSave=>({version:1,nextColony:this.nextColony,colonies:[...this.colonies.values()],jobs:this.jobs});
 restore=(text:string):void=>{
  if(text.length>C.maxSaveChars)throw new Error("Decadence save exceeds size limit.");
  const data=JSON.parse(text) as NetworkSave;
  if(data.version!==1)throw new Error("Unsupported Decadence save schema. Original state retained.");
  if(!natural(data.nextColony)||data.nextColony<1||!Array.isArray(data.colonies)||data.colonies.length>C.maxColonies||!Array.isArray(data.jobs)||data.jobs.length>C.maxJobs)throw new Error("Malformed Decadence save.");
  const ids=new Set<number>();
  for(const c of data.colonies){
   if(c.starterMass!==undefined&&typeof c.starterMass!=="boolean")throw new Error("Malformed Decadence mass state.");
   if(c.anchored!==undefined&&typeof c.anchored!=="boolean"||c.bootstrapCursor!==undefined&&(!natural(c.bootstrapCursor)||c.bootstrapCursor>343)||c.bootstrapNextTick!==undefined&&!natural(c.bootstrapNextTick))throw new Error("Malformed Decadence bootstrap state.");
   if(!natural(c.id)||c.id<1||ids.has(c.id)||c.id>=data.nextColony||typeof c.dimension!=="string"||c.dimension.length>128||!finitePosition(c.origin)||!Number.isFinite(c.energy)||c.energy<0||c.energy>C.maxEnergy||typeof c.paused!=="boolean"||!natural(c.seed)||c.seed>4294967295||!natural(c.nextId)||!Array.isArray(c.nodes)||!c.nodes.length||c.nodes.length>C.maxNodes||!Array.isArray(c.fronts)||c.fronts.length>C.maxFronts||!Array.isArray(c.signals)||c.signals.length>C.maxSignals||!Array.isArray(c.memory)||c.memory.length>C.maxMemoryCells)throw new Error("Malformed Decadence colony.");ids.add(c.id);
   const local=new Set<number>();for(const n of c.nodes){if(!natural(n.id)||n.id<1||n.id>=c.nextId||local.has(n.id)||!finitePosition(n.pos)||!natural(n.parent)||!Number.isFinite(n.cost)||n.cost<0||!Number.isFinite(n.strength)||n.strength<0||n.strength>C.maxStrength||typeof n.dormant!=="boolean"||!natural(n.widened)||n.widened>C.maxWideningRadius||!Array.isArray(n.links)||n.links.length>C.maxBranchesPerNode)throw new Error("Malformed Decadence node.");local.add(n.id)}
   for(const n of c.nodes){if(n.parent&&!local.has(n.parent)||n.links.some(id=>!local.has(id)))throw new Error("Broken Decadence route.");let current=n;const visited=new Set<number>();while(current.parent){if(visited.has(current.id))throw new Error("Cyclic Decadence route.");visited.add(current.id);current=c.nodes.find(node=>node.id===current.parent)!}}
   const frontIds=new Set<number>();for(const f of c.fronts){if(f.surfaceTravel!==undefined&&(!natural(f.surfaceTravel)||f.surfaceTravel>C.maxUnrewardedSteps)||f.terrain!==undefined&&!isDecadenceTerrain(f.terrain))throw new Error("Malformed Decadence surface front.");if(!natural(f.id)||f.id<1||f.id>=c.nextId||local.has(f.id)||frontIds.has(f.id)||!local.has(f.node)||!finitePosition(f.pos)||!finitePosition(f.previous)||!finitePosition(f.heading)||!Number.isFinite(f.cost)||f.cost<0||!["active","queued","unloaded","dormant"].includes(f.status)||!natural(f.steps)||!natural(f.failures)||!natural(f.nextTick)||f.target&&!finitePosition(f.target)||f.planned&&!finitePosition(f.planned))throw new Error("Malformed Decadence front.");frontIds.add(f.id);f.nextTick=0}
   if(c.fronts.filter(f=>f.status!=="dormant").length>C.maxActiveFronts)throw new Error("Too many active Decadence fronts.");
   for(const s of c.signals)if(!finitePosition(s.pos)||!Number.isFinite(s.value)||s.value<=0||s.value>C.maxMobXp||!natural(s.expires)||!["death","prey","xp"].includes(s.kind))throw new Error("Malformed Decadence signal.");
   for(const m of c.memory)if(typeof m.key!=="string"||!/^(-?\d+),(-?\d+),(-?\d+)$/.test(m.key)||!natural(m.seen)||!Number.isFinite(m.value)||!["explored","rich","depleted","dead","reinforced","dormant"].includes(m.state))throw new Error("Malformed Decadence memory.");
  }
  for(const job of data.jobs){if(job.terrain!==undefined&&!isDecadenceTerrain(job.terrain)||job.massCenter!==undefined&&!finitePosition(job.massCenter))throw new Error("Malformed Decadence patch job.");const colony=data.colonies.find(c=>c.id===job.colony);if(!colony||!finitePosition(job.pos)||!["grow","widen"].includes(job.kind)||!colony.nodes.some(n=>n.id===job.node)||job.kind==="grow"&&!colony.fronts.some(f=>f.id===job.front&&f.status==="queued"))throw new Error("Malformed Decadence job.")}
  for(const colony of data.colonies)for(const front of colony.fronts)if(front.status==="queued"&&!data.jobs.some(j=>j.colony===colony.id&&j.front===front.id&&j.kind==="grow"))throw new Error("Missing queued Decadence job.");
  this.patches.clear();this.colonies.clear();for(const colony of data.colonies)this.colonies.set(colony.id,colony);this.jobs.splice(0,this.jobs.length,...data.jobs);this.nextColony=data.nextColony;this.inbox.length=0;this.rebuildIndex();this.dirty=false;
 };
}
