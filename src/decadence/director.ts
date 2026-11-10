import type {Colony,DecadenceNetwork,Position} from "./network.js";
import {corruptionHash,stampOffset} from "./stamps.js";
import type {CorruptionStamp} from "./stamps.js";
import {DECADENCE_CONFIG as C} from "./config.js";

export type OutbreakPlan={underground?:true;scanY?:number;id:number;center:Position;seed:number;width:number;retryAt:number;attempts:number};
export type CorruptionEpoch={growth?:number;focusSequence?:number;undergroundSkipped?:number;lastExpansion?:number;version:1;spacing:number;seed:number;sequence:number;completed:number;rejected:number;cursor:number;nextTick:number;plans:OutbreakPlan[]};
export type DirectorEnvironment={
 hosts:readonly {dimension:string;pos:Position;growth?:number}[];
 players?:readonly {dimension:string;pos:Position}[];
 planning?:boolean;
 register:(colony:Colony)=>void;
 surface:(dimension:string,pos:Position,plan:OutbreakPlan)=>Position|"unloaded"|"budget"|"blocked"|"searching";
 spacing:number;width:number;interval:number;
};
const integer=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>=0;
const position=(p:Position)=>!!p&&[p.x,p.y,p.z].every(Number.isSafeInteger)&&Math.abs(p.x)<=30000000&&Math.abs(p.z)<=30000000&&Math.abs(p.y)<2048;
export const validCorruptionEpoch=(e:CorruptionEpoch):boolean=>{
 if(e&&(e.growth!==undefined&&(!integer(e.growth)||e.growth<1||e.growth>4)||e.focusSequence!==undefined&&!integer(e.focusSequence)))return false;
 if(!e||e.version!==1||e.undergroundSkipped!==undefined&&!integer(e.undergroundSkipped)||!integer(e.spacing)||e.spacing<20||e.spacing>96||e.lastExpansion!==undefined&&!integer(e.lastExpansion)||![e.seed,e.sequence,e.completed,e.rejected,e.cursor,e.nextTick].every(integer)||e.seed>4294967295||e.completed+e.rejected>e.sequence||!Array.isArray(e.plans)||e.plans.length>C.directorPatches)return false;
 if(!e.plans.every(p=>!!p&&(p.underground===undefined||p.underground===true)&&position(p.center)&&(p.underground?Number.isSafeInteger(p.scanY)&&p.scanY!>=-2048&&p.scanY!<=p.center.y:p.scanY===undefined)&&integer(p.id)&&p.id<e.sequence&&integer(p.seed)&&p.seed<=4294967295&&integer(p.width)&&p.width>=16&&p.width<=32&&integer(p.retryAt)&&integer(p.attempts)&&p.attempts<=8))return false;
 return new Set(e.plans.map(p=>p.id)).size===e.plans.length;
};

export class DecadenceDirector{
 private cursor=0;
 private hostCursor=0;
 private detailCursor=0;
 private playerCursor=0;
 constructor(private readonly network:DecadenceNetwork){}
 step(tick:number,env:DirectorEnvironment):boolean{
  const growth=Math.max(0,...env.hosts.map(h=>h.growth??1),...[...this.network.colonies.values()].filter(c=>c.automatic&&!c.dissipating).map(c=>c.automatic!.growth??1));
  const players=env.players??[],player=players.length?players[this.playerCursor++%players.length]:undefined;
  const host=player&&growth?{...player,growth}:env.hosts.length?env.hosts[this.hostCursor++%env.hosts.length]:undefined;
  if(env.planning!==false&&host&&![...this.network.colonies.values()].some(c=>c.dimension===host.dimension&&c.automatic)){
   if([...this.network.colonies.values()].some(c=>c.dimension===host.dimension&&c.origin.x===host.pos.x&&c.origin.y===host.pos.y&&c.origin.z===host.pos.z))return false;
   if(this.network.colonies.size>=C.maxStoredColonies||[...this.network.colonies.values()].filter(c=>!c.paused&&!c.dissipating).length>=C.maxColonies)return false;
   const colony=this.network.start(host.dimension,host.pos);
   if(colony.automatic||colony.origin.x!==host.pos.x||colony.origin.y!==host.pos.y||colony.origin.z!==host.pos.z)return false;
   colony.automatic={version:1,...(env.players?{growth,focusSequence:0}:{}),spacing:env.spacing,seed:corruptionHash(host.pos.x,host.pos.y,host.pos.z,colony.id),sequence:0,completed:0,rejected:0,cursor:0,nextTick:tick,plans:[]};
   colony.anchored=true;colony.starterMass=true;colony.macro=true;colony.fronts=[];
   try{env.register(colony)}catch(error){this.network.remove(colony.id,true);throw error}
   this.network.dirty=true;return true;
  }
  const colonies=[...this.network.colonies.values()].filter(c=>c.automatic&&!c.paused&&!c.dissipating);
  if(!colonies.length)return false;
  const colony=colonies[this.cursor++%colonies.length],epoch=colony.automatic!,stamps=this.network.stamps.filter(s=>s.colony===colony.id&&s.outbreak!==undefined);
  if(env.players&&growth>(epoch.growth??0)){epoch.growth=growth;epoch.nextTick=Math.min(epoch.nextTick,tick);this.network.dirty=true;return true}
  const localPlayers=players.filter(p=>p.dimension===colony.dimension),focused=localPlayers.length>0;
  const nearby=(pos:Position)=>localPlayers.some(player=>Math.abs(player.pos.x-pos.x)<=epoch.spacing*3&&Math.abs(player.pos.z-pos.z)<=epoch.spacing*3);
  if(env.players){const distant=stamps.find(s=>!nearby(s.center));if(distant){colony.parked??={jobs:[],stamps:[]};colony.parked.stamps.push(distant);this.network.stamps.splice(this.network.stamps.indexOf(distant),1);this.network.dirty=true;return true}}
  if(colony.parked&&stamps.length+epoch.plans.length<C.directorPatches&&this.network.stamps.length<C.maxStamps-2){const index=colony.parked.stamps.findIndex(s=>!env.players||nearby(s.center));if(index>=0){const stamp=colony.parked.stamps.splice(index,1)[0];delete stamp.retryAt;this.network.stamps.push(stamp);if(!colony.parked.stamps.length&&!colony.parked.jobs.length)delete colony.parked;this.network.dirty=true;return true}}
  const level=epoch.growth??1,interval=Math.max(1,Math.floor(env.interval/[1,1.5,2,4][level-1]));
  if(epoch.nextTick>tick+interval){epoch.nextTick=tick+interval;this.network.dirty=true}
  if(focused){const stale=epoch.plans.findIndex(p=>!p.underground&&!nearby(p.center));if(stale>=0){epoch.plans.splice(stale,1);epoch.rejected++;epoch.nextTick=Math.min(epoch.nextTick,tick);this.network.dirty=true;return true}}
  // shortcut: retained patches share the node cap; use paged suspension if sustained travel exhausts it.
  if(env.planning!==false&&(env.players?focused:env.hosts.some(candidate=>candidate.dimension===colony.dimension))&&tick>=epoch.nextTick&&epoch.plans.length+stamps.length<C.directorPatches&&epoch.plans.length+colony.nodes.length<C.maxNodes){
   const id=epoch.sequence++,ringIndex=id<4?id*2+1:id<8?(id-4)*2+2:id+1;
   const focus=epoch.focusSequence??0,target=focused?localPlayers[focus%localPlayers.length]:undefined,index=target?(Math.floor(focus/localPlayers.length)%25+1)%25:ringIndex;
   if(target)epoch.focusSequence=focus+1;
   // Player cells repeat deterministically; persisted ownership rejects completed terrain.
   const radius=Math.ceil((Math.sqrt(index+1)-1)/2),slot=(index-(2*radius-1)**2+radius)%(radius*8),side=radius*2;
   const x=radius===0?0:slot<side?radius:slot<side*2?radius-(slot-side):slot<side*3?-radius:-radius+(slot-side*3);
   const z=radius===0?0:slot<side?-radius+slot:slot<side*2?radius:slot<side*3?radius-(slot-side*2):-radius;
   const spacing=epoch.spacing,anchor=target?{x:Math.floor(target.pos.x/spacing)*spacing,y:target.pos.y,z:Math.floor(target.pos.z/spacing)*spacing}:colony.origin;
   const seed=target?corruptionHash(anchor.x+x*spacing,0,anchor.z+z*spacing,epoch.seed):corruptionHash(id,0,0,epoch.seed);
   const center={x:anchor.x+x*spacing+(seed%5-2),y:anchor.y,z:anchor.z+z*spacing+((seed>>>8)%5-2)};
   if(!position(center)){epoch.rejected++;epoch.nextTick=tick+env.interval;this.network.dirty=true;return true}
   if([...epoch.plans,...stamps,...colony.parked?.stamps??[]].some(p=>!p.underground&&Math.abs(p.center.x-center.x)<spacing/2&&Math.abs(p.center.z-center.z)<spacing/2)){epoch.rejected++;epoch.nextTick=tick+4;this.network.dirty=true;return false}
   epoch.plans.push({id,center,seed,width:Math.max(16,Math.min(32,env.width+(level-1)*2+seed%5-2)),retryAt:tick,attempts:0});
   epoch.nextTick=tick+(epoch.sequence<4?Math.min(4,interval):interval);this.network.dirty=true;return true;
  }
  if(!epoch.plans.length||this.network.stamps.length>=C.maxStamps-2||colony.nodes.length>=C.maxNodes)return false;
  const surfacePlans=epoch.plans.filter(p=>!p.underground),eligible=surfacePlans.length&&epoch.cursor%4!==3?surfacePlans:epoch.plans;
  const plan=eligible[epoch.cursor++%eligible.length];if(plan.retryAt>tick)return false;
  const point=env.surface(colony.dimension,plan.center,plan);
  if(point==="budget")return false;
  if(point==="searching"){this.network.dirty=true;return false}
  if(point==="unloaded"){plan.retryAt=tick+C.chunkRetryInterval;this.network.dirty=true;return false}
  if(point==="blocked"){
   if(++plan.attempts>=8){epoch.plans.splice(epoch.plans.indexOf(plan),1);epoch.rejected++}else plan.retryAt=tick+C.chunkRetryInterval;
   this.network.dirty=true;return false;
  }
  const node=colony.nextId++;colony.nodes.push({id:node,pos:{...point},parent:1,cost:0,strength:1,dormant:false,links:[],widened:0});
  this.network.stamps.push({colony:colony.id,node,kind:"starter",outbreak:plan.id,...(plan.underground?{underground:true as const}:{}),center:{...point},heading:{x:1,y:0,z:0},width:plan.width,seed:plan.seed,cursor:0,queuedAt:tick});
  epoch.plans.splice(epoch.plans.indexOf(plan),1);this.network.dirty=true;return true;
 }
 details(tick:number,decorate:(colony:Colony,pos:Position,stamp:CorruptionStamp)=>boolean,underground=true):void{
  const stamps=this.network.stamps.filter(s=>s.detailCursor!==undefined);if(!stamps.length)return;
  const stamp=stamps[this.detailCursor++%stamps.length],colony=this.network.colonies.get(stamp.colony);if(!colony||colony.paused||colony.dissipating||(stamp.retryAt??0)>tick)return;
  for(let n=0;n<8&&stamp.detailCursor!<stamp.cursor;n++){
   const point=stampOffset(stamp,stamp.detailCursor!);
   if(point&&!decorate(colony,point,stamp)){stamp.retryAt=tick+20;return}
   stamp.detailCursor!++;this.network.dirty=true;
  }
  if(stamp.detailCursor!<stamp.cursor)return;
  if(underground&&!stamp.underground){const epoch=colony.automatic!,pending=epoch.plans.filter(p=>p.underground).length+this.network.stamps.filter(s=>s.colony===colony.id&&s.underground).length+(colony.parked?.stamps.filter(s=>s.underground).length??0);if(pending<4){const center={...stamp.center,y:stamp.center.y-8};epoch.plans.push({id:epoch.sequence++,center,seed:corruptionHash(center.x,center.y,center.z,stamp.seed),width:stamp.width,underground:true,scanY:center.y,retryAt:tick+100,attempts:0})}else epoch.undergroundSkipped=(epoch.undergroundSkipped??0)+1}
  this.network.stamps.splice(this.network.stamps.indexOf(stamp),1);
  colony.nodes=colony.nodes.filter(n=>n.id!==stamp.node);colony.automatic!.completed++;this.network.dirty=true;
 }
 diagnostics(){const epochs=[...this.network.colonies.values()].filter(c=>c.automatic);return{policy:"Persistent world decay after Phase 4; strongest observed growth spreads to player dimensions; admitted terrain waits survive host loss",capacity:C.directorPatches,retainedCapacity:C.maxNodes-1,growth:Math.max(0,...epochs.map(c=>c.automatic!.growth??1)),suspendedOutbreaks:epochs.reduce((n,c)=>n+(c.parked?.stamps.length??0),0),epochs:epochs.map(c=>({owner:c.id,dimension:c.dimension,paused:c.paused,suspended:c.parked?.stamps.length??0,...c.automatic})),activeOutbreaks:this.network.stamps.filter(s=>s.outbreak!==undefined&&s.detailCursor===undefined).length,detailOutbreaks:this.network.stamps.filter(s=>s.detailCursor!==undefined).length,completedPatches:epochs.reduce((n,c)=>n+c.automatic!.completed,0)}}
}
