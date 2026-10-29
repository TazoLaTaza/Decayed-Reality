import {world} from "@minecraft/server";
import {profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";

world.afterEvents.entityHealthChanged.subscribe(profileCallback("biology/damagedState",({entity,oldValue,newValue})=>{
 if(!entity.isValid||!entity.typeId.startsWith("decayed:withered_")||newValue<=0)return;
 try{
  if(!entity.getComponent("minecraft:type_family")?.hasTypeFamily("withered"))return;
  const health=entity.getComponent("minecraft:health");if(!health||oldValue<=health.effectiveMax*.5||newValue>health.effectiveMax*.5)return;
  const dimension=entity.dimension,location=entity.location,position={x:location.x,y:location.y+.5,z:location.z};
  if(!dimension.isChunkLoaded(position))return;
  try{dimension.spawnParticle("decayed:withered_damage_break",position)}catch(error){reportCaughtError("biology/damagedState","spawn obsidian fragments",error)}
  try{dimension.playSound("random.break",position,{pitch:.6,volume:.8})}catch(error){reportCaughtError("biology/damagedState","play shell break",error)}
 }catch(error){reportCaughtError("biology/damagedState","read health transition",error)}
}));
