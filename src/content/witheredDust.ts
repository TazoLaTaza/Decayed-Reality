import {BlockPermutation,ItemStack,system,world} from "@minecraft/server";
import type {Block,Dimension,Vector3} from "@minecraft/server";
import {scheduleInterval} from "../core/Scheduler.js";
import {profileBlockComponent,profileCallback,countRuntimeOperation,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {state} from "./blockState.js";
import {dustPower} from "./dustPower.js";
import type {DustInput} from "./dustPower.js";
const ID="decayed:withered_dust",pending=new Map<string,{dimension:Dimension;pos:Vector3}>();
const directions=[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}],offset=(p:Vector3,d:Vector3)=>({x:p.x+d.x,y:p.y+d.y,z:p.z+d.z});
const enqueue=(dimension:Dimension,pos:Vector3):void=>{if(pending.size<1024)pending.set(`${dimension.id}:${pos.x},${pos.y},${pos.z}`,{dimension,pos:{...pos}})};
const wake=(block:Block):void=>{enqueue(block.dimension,block.location);for(const d of directions)for(const y of [-1,0,1])enqueue(block.dimension,offset(block.location,{...d,y}))};
const read=(dimension:Dimension,pos:Vector3):Block|undefined=>{if(pos.y<dimension.heightRange.min||pos.y>=dimension.heightRange.max)return;countRuntimeOperation("blockQueries");if(!dimension.isChunkLoaded(pos))return;return dimension.getBlock(pos)};
const step=(dimension:Dimension,pos:Vector3):void=>{
 const block=read(dimension,pos);if(block?.typeId!==ID)return;
 const below=read(dimension,{...pos,y:pos.y-1});if(!below)return;
 if(below.isAir||below.isLiquid){block.setPermutation(BlockPermutation.resolve("minecraft:air"));dimension.spawnItem(new ItemStack(ID),pos);wake(block);return}
 const inputs:DustInput[]=[];
 for(const d of [...directions,{x:0,y:-1,z:0}]){
  const neighbor=read(dimension,offset(pos,d));if(!neighbor)return;
  if(neighbor.typeId===ID){inputs.push({power:Number(state(neighbor.permutation,"decayed:power"))||0,wire:true,source:false});continue}
  const wire=neighbor.typeId==="minecraft:redstone_wire",producer=neighbor.getComponent("minecraft:redstone_producer"),source=!!producer||/:(?:redstone_block|redstone_torch|lit_redstone_torch|unpowered_repeater|powered_repeater|powered_comparator|lever|.*button|.*pressure_plate|daylight_detector)$/.test(neighbor.typeId);
  if(producer&&!producer.getConnectedFaces().some(face=>face.toLowerCase()===(d.x===1?"west":d.x===-1?"east":d.z===1?"north":d.z===-1?"south":"up")))continue;
  const power=wire?Number(state(neighbor.permutation,"redstone_signal"))||0:producer?.power??neighbor.getRedstonePower()??0;
  inputs.push({power,wire,source});
  if(d.y===0){const high=read(dimension,{...neighbor.location,y:pos.y+1}),low=read(dimension,{...neighbor.location,y:pos.y-1});
   const above=read(dimension,{...pos,y:pos.y+1});if(!high||!low||!above)return;
   for(const candidate of [above.isAir?high:undefined,neighbor.isAir?low:undefined])if(candidate?.typeId===ID)inputs.push({power:Number(state(candidate.permutation,"decayed:power"))||0,wire:true,source:false});
  }
 }
 const power=dustPower(inputs);if(state(block.permutation,"decayed:power")===power)return;
 block.setPermutation(BlockPermutation.resolve(ID,{"decayed:power":power}));wake(block);
};
system.beforeEvents.startup.subscribe(({blockComponentRegistry})=>blockComponentRegistry.registerCustomComponent(ID,profileBlockComponent("content/withered-dust",{onPlace:({block})=>wake(block),onTick:({block})=>enqueue(block.dimension,block.location),onBreak:({block})=>wake(block),onRedstoneUpdate:({block})=>wake(block)})));
world.afterEvents.playerPlaceBlock.subscribe(profileCallback("content/dust/place",({block})=>wake(block)));
world.afterEvents.playerBreakBlock.subscribe(profileCallback("content/dust/break",({block})=>wake(block)));
scheduleInterval("content/withered-dust","gameplay",()=>{
 const batch:Array<[string,{dimension:Dimension;pos:Vector3}]>=[];for(const entry of pending){batch.push(entry);if(batch.length===64)break}for(const [key,{dimension,pos}]of batch){pending.delete(key);try{step(dimension,pos)}catch(error){reportCaughtError("content/withered-dust","update power",error)}}
 setRuntimeGauge("content/withered-dust","retainedEntries",pending.size);
},1);
