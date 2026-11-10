import type {Position} from "../decadence/network.js";
import {FLESH_VEINS,isSurfaceLayer,VEIN_OFFSETS,veinMask,veinOffset,veinStates,veinStyle} from "../decadence/fleshVeins.js";
import {groundPlants,leaves,surfacePlants} from "./plantSupport.js";
export type ConnectedCell={type:string;states:Record<string,string|number|boolean>;solid:boolean;corrupted?:boolean;plantSupport?:boolean};
export type ConnectedEnvironment={read:(dimension:string,pos:Position)=>ConnectedCell|undefined;write:(dimension:string,pos:Position,type:string,states:Record<string,string|number|boolean>,remove?:boolean)=>boolean};
const key=(dimension:string,pos:Position)=>dimension+":"+pos.x+","+pos.y+","+pos.z;
export class ConnectedBlocks{
 private jobs=new Map<string,{dimension:string;pos:Position;decay:boolean}>();
 get pending():number{return this.jobs.size}
 enqueue(dimension:string,pos:Position,decay=false):void{const id=key(dimension,pos),old=this.jobs.get(id);if(old){old.decay||=decay;return}if(this.jobs.size<512)this.jobs.set(id,{dimension,pos:{...pos},decay})}
 changed(dimension:string,pos:Position):void{this.enqueue(dimension,pos);for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if(x||y||z)this.enqueue(dimension,{x:pos.x+x,y:pos.y+y,z:pos.z+z});for(const offset of VEIN_OFFSETS)this.enqueue(dimension,{x:pos.x+offset.x*2,y:pos.y+offset.y*2,z:pos.z+offset.z*2})}
 step(env:ConnectedEnvironment):{reads:number;writes:number}{
  let reads=0,writes=0;const cache=new Map<string,ConnectedCell|undefined>(),read=(dimension:string,pos:Position)=>{const id=key(dimension,pos);if(cache.has(id))return cache.get(id);if(reads>=64)return;reads++;const cell=env.read(dimension,pos);cache.set(id,cell);return cell};
  for(let n=0,count=Math.min(32,this.jobs.size);n<count&&reads<48&&writes<4;n++){
   const [id,job]=this.jobs.entries().next().value!;this.jobs.delete(id);const cell=read(job.dimension,job.pos);if(!cell){this.enqueue(job.dimension,job.pos,job.decay);continue}let states={...cell.states},remove=false;
   if(isSurfaceLayer(cell.type)){
    let mask=veinMask(states);for(let face=0;face<6;face++)if(mask&1<<face){const support=read(job.dimension,veinOffset(job.pos,face));if(!support){this.enqueue(job.dimension,job.pos);mask=-1;break}if(!support.solid)mask&=~(1<<face)}if(mask<0)continue;
    remove=!mask;states={...states,...veinStates(mask)};
    if(mask&&cell.type===FLESH_VEINS){const style=veinStyle(job.pos,mask,pos=>{const neighbor=read(job.dimension,pos);return neighbor?{type:neighbor.type,mask:isSurfaceLayer(neighbor.type)?veinMask(neighbor.states):0,solid:neighbor.solid,corrupted:!!neighbor.corrupted}:"defer"});if(style==="defer"){this.enqueue(job.dimension,job.pos);continue}states["decayed:style"]=style}
   }else if(surfacePlants.has(cell.type)){
    const faces=["down","up","north","south","east","west"],face=faces.indexOf(String(states["minecraft:block_face"]??"up")),support=read(job.dimension,veinOffset(job.pos,Math.max(0,face)^1));if(!support){this.enqueue(job.dimension,job.pos);continue}remove=!(support.plantSupport??support.solid);
   }else if(cell.type==="decayed:withered_tall_grass"){
    const half=Number(states["decayed:half"]??0),lower={...job.pos,y:job.pos.y-half},other=read(job.dimension,{...job.pos,y:job.pos.y+(half?-1:1)}),support=read(job.dimension,{...lower,y:lower.y-1});
    if(!other||!support){this.enqueue(job.dimension,job.pos);continue}remove=other.type!==cell.type||Number(other.states["decayed:half"]??0)!==1-half||!(support.plantSupport??support.solid);
   }else if(groundPlants.has(cell.type)){
    const below=read(job.dimension,{...job.pos,y:job.pos.y-1});if(!below){this.enqueue(job.dimension,job.pos);continue}remove=!(below.plantSupport??below.solid)&&!(/^decayed:withered_bush_(middle|top)$/.test(cell.type)&&/^decayed:withered_bush_(bottom|middle)$/.test(below.type));
   }else if(leaves.has(cell.type)){
    const persistent=states["decayed:persistent"]===true||states["decayed:should_decay"]===false;let distance=7,unsettled=false,unknown=false;
    for(const offset of VEIN_OFFSETS){const pos={x:job.pos.x+offset.x,y:job.pos.y+offset.y,z:job.pos.z+offset.z},neighbor=read(job.dimension,pos);if(!neighbor){unknown=true;break}if(/(?:_log|_wood|_stem|_hyphae)$/.test(neighbor.type))distance=1;else if(leaves.has(neighbor.type)){distance=Math.min(distance,Number(neighbor.states["decayed:leaf_distance"]??7)+1);unsettled||=neighbor.states["decayed:leaf_checked"]!==true||this.jobs.has(key(job.dimension,pos))}}
    if(unknown){this.enqueue(job.dimension,job.pos,job.decay);continue}states["decayed:leaf_distance"]=distance;states["decayed:leaf_checked"]=true;remove=!persistent&&job.decay&&cell.states["decayed:leaf_checked"]===true&&distance===7&&!unsettled;
   }else continue;
   if(!remove&&JSON.stringify(states)===JSON.stringify(cell.states))continue;
   if(!env.write(job.dimension,job.pos,cell.type,states,remove)){this.enqueue(job.dimension,job.pos,job.decay);continue}writes++;cache.clear();this.changed(job.dimension,job.pos);
  }
  return{reads,writes};
 }
}
export const connectedBlocks=new ConnectedBlocks();
