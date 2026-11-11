import { profileCallback } from "../core/RuntimePerformance.js";
import { MolangVariableMap, world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";

const CORE="decayed:command_block_bowels";

export const playBowelsCoreHitFeedback=(hurtEntity:Entity):void=>{
  if(!hurtEntity.isValid)return;
  try{
    hurtEntity.playAnimation("animation.decayed_content.command_blockbowels.hit");
    hurtEntity.dimension.playSound("decayed:bowels.hurt",hurtEntity.location);
    hurtEntity.dimension.playSound("decayed:command_block.hit",hurtEntity.location,{volume:1.0,pitch:1.05});
    hurtEntity.dimension.playSound("block.command_block_pulse",hurtEntity.location,{volume:1.0,pitch:1.2});
    const burstPos={
      x:hurtEntity.location.x,
      y:hurtEntity.location.y+0.5,
      z:hurtEntity.location.z
    };
    const vars=new MolangVariableMap();
    hurtEntity.dimension.spawnParticle("decayed:command_block_shockwave",burstPos,vars);
    hurtEntity.dimension.spawnParticle("decayed:falling_sparks",burstPos,vars);
    hurtEntity.dimension.spawnParticle("decayed:withered_wire_dust_particle",burstPos,vars);
  }catch{}
};

world.afterEvents.entityHurt.subscribe(profileCallback("content/bowels/event:EntityHurtAfterEventSignal",({hurtEntity})=>{
  if(hurtEntity.typeId!==CORE)return;
  playBowelsCoreHitFeedback(hurtEntity);
}));

world.afterEvents.entityDie.subscribe(profileCallback("content/bowels/event:EntityDieAfterEventSignal",({deadEntity})=>{
  if(deadEntity.typeId!==CORE)return;
  try{
    deadEntity.dimension.playSound("decayed:bowels.tremble",deadEntity.location);
    deadEntity.dimension.playSound("random.explode",deadEntity.location,{volume:1.0,pitch:0.8});
    deadEntity.dimension.spawnParticle("minecraft:huge_explosion_emitter",deadEntity.location,new MolangVariableMap());
  }catch{}
}));
