import { profileCallback } from "../core/RuntimePerformance.js";
import { world } from "@minecraft/server";
const CORE="decayed:command_block_bowels";
world.afterEvents.entityHurt.subscribe(profileCallback("content/bowels/event:EntityHurtAfterEventSignal",({hurtEntity})=>{
  if(hurtEntity.typeId!==CORE)return;
  hurtEntity.playAnimation("animation.decayed_content.command_blockbowels.hit");
  hurtEntity.dimension.playSound("decayed:bowels.hurt",hurtEntity.location);
}));
world.afterEvents.entityDie.subscribe(profileCallback("content/bowels/event:EntityDieAfterEventSignal",({deadEntity})=>{
  if(deadEntity.typeId!==CORE)return;
  deadEntity.dimension.playSound("decayed:bowels.tremble",deadEntity.location);
}));
