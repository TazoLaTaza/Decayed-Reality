import type {CorruptionOwnership,OwnedCell,OwnershipPage} from "./ownership.js";
import type {Position} from "./network.js";
import {DECADENCE_VEGETATION_SUPPORT} from "./vegetation.js";
import {FLESH_VEINS,isSurfaceLayer} from "./fleshVeins.js";
export const groundFoliage:ReadonlySet<string>=new Set(["decayed:decayed_eye","decayed:tentacle_foliage","decayed:flesh_sprout","decayed:decayed_root_grass","decayed:watcher_flower","decayed:withered_roots","decayed:withered_short_grass"]);
export class FoliageSupportRepair{
 private pages:Iterator<[string,OwnershipPage]>|undefined;
 private page:{key:string;span:number;index:number}|undefined;
 private pending=new Map<string,{dimension:string;pos:Position}>();
 removed=0;
 changed(dimension:string,pos:Position):void{if(this.pending.size<128)this.pending.set(dimension+":"+pos.x+","+pos.y+","+pos.z,{dimension,pos:{...pos,y:pos.y+1}})}
 step(ledger:CorruptionOwnership,env:{read:(dimension:string,pos:Position)=>string|undefined;remove:(cell:OwnedCell)=>boolean;refresh?:(dimension:string,pos:Position)=>void}):void{
  for(let n=0;n<4;n++){
   let candidate:{dimension:string;pos:Position}|undefined;
   const queued=this.pending.entries().next().value;if(queued){this.pending.delete(queued[0]);candidate=queued[1]}
   else{
    if(!this.page){this.pages??=ledger.pages.entries();const next=this.pages.next();if(next.done){this.pages=undefined;return}this.page={key:next.value[0],span:0,index:next.value[1].spans[0]??0}}
    const page=ledger.pages.get(this.page.key),state=this.page;if(!page||state.span>=page.spans.length){this.page=undefined;continue}
    const span=page.spans.slice(state.span,state.span+5);if(span[4]!==1||!groundFoliage.has(page.types[span[3]])&&!isSurfaceLayer(page.types[span[3]])){state.span+=5;state.index=page.spans[state.span]??0;continue}
    const index=Math.max(state.index,span[0]);state.index=index+1;if(state.index>span[1]){state.span+=5;state.index=page.spans[state.span]??0}
    const split=state.key.lastIndexOf("|"),[x,y,z]=state.key.slice(split+1).split(",").map(Number);candidate={dimension:state.key.slice(0,split),pos:{x:x*16+index%16,y,z:z*16+Math.floor(index/16)}};
   }
   const cell=ledger.get(candidate.dimension,candidate.pos);if(!cell||cell.kind!==1||!groundFoliage.has(cell.type)&&!isSurfaceLayer(cell.type))continue;
   const actual=env.read(cell.dimension,cell.pos);if(actual===undefined)continue;if(actual!==cell.type){ledger.release(cell.dimension,cell.pos);continue}
   if(isSurfaceLayer(cell.type)&&env.refresh){env.refresh(cell.dimension,cell.pos);continue}
   const below=env.read(cell.dimension,{...cell.pos,y:cell.pos.y-1});if(below===undefined)continue;
   if((cell.type===FLESH_VEINS?below==="minecraft:air"||DECADENCE_VEGETATION_SUPPORT.has(below):!DECADENCE_VEGETATION_SUPPORT.has(below))&&env.remove(cell))this.removed++;
  }
 }
}
