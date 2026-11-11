import {withState} from "./blockState.js";
import {LocationOutOfWorldBoundariesError,world} from "@minecraft/server";
import {scheduleInterval} from "../core/Scheduler.js";
import type {Block,BlockCustomComponent,BlockPermutation,Dimension,Vector3} from "@minecraft/server";
import {withState} from "./blockState.js";

const LEAF_IDS=new Set(["decayed:decayed_leaves","decayed:withered_leaves"]);
const SUPPORT_IDS=new Set([
  "decayed:decayed_log","decayed:decayed_wood",
  "decayed:withered_log","decayed:withered_wood",
  "decayed:stripped_withered_log","decayed:stripped_withered_wood"
]);
const DISTANCE="decayed:leaf_distance",PERSISTENT="decayed:persistent",CHECKED="decayed:leaf_checked";
const MAX_DISTANCE=7,UPDATES_PER_TICK=64;
const NEIGHBOURS:readonly Vector3[]=[
  {x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},
  {x:0,y:-1,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}
];
type Pending={dimension:Dimension;location:Vector3};
type Survey={distance:number;leafNeighbours:Vector3[];unsettled:boolean};
const pending=new Map<string,Pending>();
const heightRanges=new Map<string,{min:number;max:number}>();
const key=(dimension:Dimension,location:Vector3):string=>dimension.id+":"+location.x+","+location.y+","+location.z;
const isLeaf=(block:Block):boolean=>LEAF_IDS.has(block.typeId);
const isSupport=(block:Block):boolean=>SUPPORT_IDS.has(block.typeId)||block.hasTag("log");
const affectsLeaves=(permutation:BlockPermutation):boolean=>
  LEAF_IDS.has(permutation.type.id)||SUPPORT_IDS.has(permutation.type.id)||permutation.hasTag("log");
const distanceOf=(states:Record<string,string|number|boolean>):number=>
  typeof states[DISTANCE]==="number"?states[DISTANCE] as number:MAX_DISTANCE;
const isChecked=(states:Record<string,string|number|boolean>):boolean=>states[CHECKED]===true;
const enqueue=(dimension:Dimension,location:Vector3):void=>{
  let range=heightRanges.get(dimension.id);
  if(!range){
    try{const {min,max}=dimension.heightRange;range={min,max};heightRanges.set(dimension.id,range)}catch{}
  }
  if(range&&(location.y<range.min||location.y>=range.max))return;
  pending.set(key(dimension,location),{dimension,location});
};
const enqueueNeighbours=(dimension:Dimension,location:Vector3):void=>{
  for(const offset of NEIGHBOURS)enqueue(dimension,{x:location.x+offset.x,y:location.y+offset.y,z:location.z+offset.z});
};
const survey=(block:Block):Survey|undefined=>{
  let distance=MAX_DISTANCE,unsettled=false;
  const leafNeighbours:Vector3[]=[];
  for(const offset of NEIGHBOURS){
    let neighbour:Block|undefined;
    try{neighbour=block.offset(offset)}catch(error){
      if(error instanceof LocationOutOfWorldBoundariesError)continue;
      return undefined;
    }
    if(!neighbour)return undefined;
    if(isSupport(neighbour)){distance=1;continue}
    if(!isLeaf(neighbour))continue;
    leafNeighbours.push(neighbour.location);
    const states=neighbour.permutation.getAllStates();
    if(!isChecked(states)){unsettled=true;continue}
    distance=Math.min(distance,distanceOf(states)+1);
  }
  return{distance,leafNeighbours,unsettled};
};
const writeDistance=(block:Block,distance:number):void=>{
  block.setPermutation(withState(withState(block.permutation,DISTANCE,distance),CHECKED,true));
};
const update=(entry:Pending):void=>{
  const block=entry.dimension.getBlock(entry.location);
  if(!block||!isLeaf(block))return;
  const states=block.permutation.getAllStates(),result=survey(block);
  if(!result)return;
  const changed=!isChecked(states)||distanceOf(states)!==result.distance;
  if(!changed)return;
  writeDistance(block,result.distance);
  for(const location of result.leafNeighbours)enqueue(entry.dimension,location);
  if(result.unsettled)enqueue(entry.dimension,entry.location);
};

scheduleInterval("content/leafDecay","gameplay",()=>{
  let remaining=UPDATES_PER_TICK;
  for(const [id,entry] of pending){
    if(remaining--<=0)break;
    pending.delete(id);
    try{update(entry)}catch{}
  }
},1);

export const leavesSupportComponent:BlockCustomComponent={
    beforeOnPlayerPlace(event){
      event.permutationToPlace=withState(event.permutationToPlace,PERSISTENT,true);
    },
    onPlace({block}){enqueue(block.dimension,block.location)},
    onBreak({block}){enqueueNeighbours(block.dimension,block.location)},
    onRandomTick({block}){
      const states=block.permutation.getAllStates();
      if(states[PERSISTENT]===true||states["decayed:should_decay"]===false)return;
      if(!isChecked(states)){
        enqueue(block.dimension,block.location);
        return;
      }
      if(distanceOf(states)<MAX_DISTANCE||pending.has(key(block.dimension,block.location)))return;
      const result=survey(block);
      if(!result)return;
      if(result.distance<MAX_DISTANCE){writeDistance(block,result.distance);enqueueNeighbours(block.dimension,block.location);return}
      if(result.unsettled){enqueue(block.dimension,block.location);return}
      if(result.leafNeighbours.some(location=>pending.has(key(block.dimension,location))))return;
      const dimension=block.dimension,location=block.location;
      block.setType("minecraft:air");
      dimension.playSound("dig.grass",{x:location.x+0.5,y:location.y+0.5,z:location.z+0.5});
    }
};
world.afterEvents.playerPlaceBlock.subscribe(({block,dimension})=>{
  if(affectsLeaves(block.permutation))enqueueNeighbours(dimension,block.location);
});
world.afterEvents.playerBreakBlock.subscribe(({block,dimension,brokenBlockPermutation})=>{
  if(affectsLeaves(brokenBlockPermutation))enqueueNeighbours(dimension,block.location);
});
world.afterEvents.blockExplode.subscribe(({block,dimension,explodedBlockPermutation})=>{
  if(affectsLeaves(explodedBlockPermutation))enqueueNeighbours(dimension,block.location);
});
