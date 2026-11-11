import type {Position} from "./network.js";
type Tile={x:number;z:number;cursor:number;y?:number;bottom?:number};
export type AmbientEnvironment={valid:(owner:number,pos:Position)=>boolean|"defer";top:(owner:number,pos:Position)=>number|"defer"|"blocked";cell:(owner:number,pos:Position)=>"next"|"column"|"defer";available:()=>boolean};
export class AmbientDecay{
 private pending=new Map<number,Map<string,Tile>>();
 private completed=new Set<string>();
 private count=0;
 columns=0;
 seed(owner:number,center:Position,radius:number):void{
  const tiles:{x:number;z:number;distance:number}[]=[];
  for(let z=Math.floor((center.z-radius)/8);z<=Math.floor((center.z+radius)/8);z++)for(let x=Math.floor((center.x-radius)/8);x<=Math.floor((center.x+radius)/8);x++){const distance=Math.hypot(x*8+3.5-center.x,z*8+3.5-center.z);if(distance<=radius+4)tiles.push({x,z,distance})}
  tiles.sort((a,b)=>a.distance-b.distance);
  const jobs=this.pending.get(owner)??new Map<string,Tile>();
  for(const {x,z}of tiles){const key=owner+":"+x+","+z;if(jobs.has(key)||this.completed.has(key))continue;if(this.count>=4096)break;jobs.set(key,{x:x*8,z:z*8,cursor:0});this.count++}
  if(jobs.size)this.pending.set(owner,jobs);
 }
 step(limit:number,env:AmbientEnvironment):void{
  const owners=this.pending.size;let reads=0;
  for(let turn=0;turn<owners&&reads<limit&&env.available();turn++){
   const [owner,jobs]=this.pending.entries().next().value!;this.pending.delete(owner);
   for(let burst=0;burst<32&&jobs.size&&reads<limit&&env.available();burst++){
    const [key,tile]=jobs.entries().next().value!,valid=env.valid(owner,{x:tile.x+4,y:tile.y??0,z:tile.z+4});
    if(!valid){jobs.delete(key);this.count--;continue}
    if(valid==="defer"){jobs.delete(key);jobs.set(key,tile);break}
    const pos={x:tile.x+tile.cursor%8,y:tile.y??0,z:tile.z+Math.floor(tile.cursor/8)};reads++;
    let result:"next"|"column"|"defer";
    if(tile.y===undefined){const top=env.top(owner,pos);if(typeof top==="number"){tile.y=top;tile.bottom=top-48;continue}result=top==="defer"?"defer":"column"}
    else result=env.cell(owner,pos);
    if(result==="defer"){jobs.delete(key);jobs.set(key,tile);break}
    if(result==="next"){tile.y=tile.y!-1;if(tile.y!<tile.bottom!)result="column"}
    if(result==="column"){tile.cursor++;tile.y=undefined;this.columns++}
    if(tile.cursor>=64){jobs.delete(key);this.count--;this.completed.add(key);if(this.completed.size>4096)this.completed.delete(this.completed.values().next().value!)}
   }
   if(jobs.size)this.pending.set(owner,jobs);
  }
 }
 get size():number{return this.count}
}
