import {DECADENCE_NATURAL_SOURCE_IDS} from "./palette.js";
import type {Position} from "./network.js";
import {VEIN_OFFSETS} from "./fleshVeins.js";
export const SOLIDIFIED_DECADENCE="decayed:solidified_decadence";
export const WITHERED_SHORT_GRASS="decayed:withered_short_grass";
export const WITHERED_TALL_GRASS="decayed:withered_tall_grass";
export const isCorruptibleFluid=(type:string):boolean=>/^minecraft:(?:flowing_)?(?:water|lava)$/.test(type);
export const vegetationKind=(type:string,states:Record<string,string|number|boolean>):"short"|"tall"|"vine"|undefined=>{
 if(type==="minecraft:vine")return "vine";
 if(["minecraft:tall_grass","minecraft:large_fern"].includes(type)||type==="minecraft:double_plant"&&["grass","fern"].includes(String(states.double_plant_type)))return "tall";
 if(["minecraft:short_grass","minecraft:fern","minecraft:deadbush","minecraft:dead_bush"].includes(type)||type==="minecraft:tallgrass")return "short";
};
export type EcologyCell={type:string;states:Record<string,string|number|boolean>;owner?:number};
type Job={dimension:string;pos:Position;anchor:Position;owner:number;depth:number;tries:number};
export type EcologyEnvironment={read:(dimension:string,pos:Position)=>EcologyCell|"defer"|undefined;valid:(owner:number)=>boolean|"defer";convert:(job:Job,cell:EcologyCell)=>"placed"|"blocked"|"defer"};
export class DecadenceEcology{
 private jobs=new Map<string,Job>();
 dirty=false;
 get pending():number{return this.jobs.size}
 private enqueue(job:Job):void{const key=job.dimension+":"+job.pos.x+","+job.pos.y+","+job.pos.z;if(!this.jobs.has(key)&&this.jobs.size<96){this.jobs.set(key,job);this.dirty=true}}
 save():string{const text=JSON.stringify([...this.jobs.values()]);if(text.length>24000)throw new Error("Decadence ecology queue exceeds its save limit");return text}
 load(raw:unknown):void{
  if(raw===undefined)return;if(typeof raw!=="string"||raw.length>24000)throw new Error("Malformed Decadence ecology queue");const jobs:Job[]=JSON.parse(raw),position=(p:Position)=>!!p&&[p.x,p.y,p.z].every(Number.isSafeInteger)&&Math.abs(p.x)<=30000000&&Math.abs(p.z)<=30000000&&p.y>=-2048&&p.y<2048;
  if(!Array.isArray(jobs)||jobs.length>96||jobs.some(job=>!job||typeof job.dimension!=="string"||!/^[-a-zA-Z0-9_:.]{1,128}$/.test(job.dimension)||!position(job.pos)||!position(job.anchor)||!Number.isSafeInteger(job.owner)||job.owner<1||!Number.isInteger(job.depth)||job.depth<1||job.depth>3||!Number.isInteger(job.tries)||job.tries<0||job.tries>=120||Math.abs(job.pos.x-job.anchor.x)+Math.abs(job.pos.y-job.anchor.y)+Math.abs(job.pos.z-job.anchor.z)>job.depth))throw new Error("Malformed Decadence ecology queue");
  const next=new Map<string,Job>();for(const job of jobs){const key=job.dimension+":"+job.pos.x+","+job.pos.y+","+job.pos.z;if(next.has(key))throw new Error("Duplicate Decadence ecology job");next.set(key,job)}this.jobs=next;this.dirty=false;
 }
 canSeed(dimension:string,pos:Position):boolean{return this.jobs.size+VEIN_OFFSETS.filter(offset=>!this.jobs.has(dimension+":"+(pos.x+offset.x)+","+(pos.y+offset.y)+","+(pos.z+offset.z))).length<=96}
 seed(dimension:string,pos:Position,owner:number):void{for(const offset of VEIN_OFFSETS)this.enqueue({dimension,pos:{x:pos.x+offset.x,y:pos.y+offset.y,z:pos.z+offset.z},anchor:{...pos},owner,depth:1,tries:0})}
 step(env:EcologyEnvironment,fluidDepth=2):void{
  for(let n=0;n<4&&this.jobs.size;n++){
   const [key,job]=this.jobs.entries().next().value!;this.jobs.delete(key);this.dirty=true;const valid=env.valid(job.owner);if(valid==="defer"){this.enqueue(job);continue}if(!valid)continue;
   const retry=()=>{if(++job.tries<120)this.enqueue(job)},cell=env.read(job.dimension,job.pos);if(cell==="defer"){retry();continue}if(!cell)continue;const soil=DECADENCE_NATURAL_SOURCE_IDS.has(cell.type)&&job.pos.x===job.anchor.x&&job.pos.z===job.anchor.z&&job.pos.y<job.anchor.y&&job.depth<=2;if(!soil&&!isCorruptibleFluid(cell.type)&&!vegetationKind(cell.type,cell.states))continue;
   if(isCorruptibleFluid(cell.type)&&job.depth>fluidDepth)continue;
   const anchor=env.read(job.dimension,job.anchor);if(anchor==="defer"){retry();continue}if(!anchor||anchor.owner!==job.owner||anchor.type===SOLIDIFIED_DECADENCE)continue;
   if(isCorruptibleFluid(cell.type)&&job.depth<fluidDepth&&!this.canSeed(job.dimension,job.pos)){retry();continue}
   const result=env.convert(job,cell);if(result==="defer"){retry();continue}
   if(result==="placed"&&soil&&job.depth<2)this.enqueue({...job,pos:{...job.pos,y:job.pos.y-1},depth:job.depth+1,tries:0});
   if(result==="placed"&&isCorruptibleFluid(cell.type)&&job.depth<fluidDepth)for(const offset of VEIN_OFFSETS)this.enqueue({...job,pos:{x:job.pos.x+offset.x,y:job.pos.y+offset.y,z:job.pos.z+offset.z},depth:job.depth+1,tries:0});
  }
 }
}
export class DecadenceContactLimits{
 private contacts=new Map<string,{damage:number;impact:number;seen:number}>();
 private particles=0;
 private tick=-1;
 contact(id:string,tick:number,damageInterval:number,impactInterval:number):{damage:boolean;impact:boolean}{
  const previous=this.contacts.get(id),damage=!previous||tick-previous.damage>=damageInterval,impact=!previous||tick-previous.impact>=impactInterval;
  this.contacts.delete(id);if(this.contacts.size>=256)this.contacts.delete(this.contacts.keys().next().value!);
  this.contacts.set(id,{damage:damage?tick:previous!.damage,impact:impact?tick:previous!.impact,seen:tick});return{damage,impact};
 }
 particle(tick:number,limit:number):boolean{if(this.tick!==tick){this.tick=tick;this.particles=0}return this.particles++<limit}
 prune(tick:number):void{for(const [id,value]of this.contacts){if(tick-value.seen<1200)break;this.contacts.delete(id)}}
}
