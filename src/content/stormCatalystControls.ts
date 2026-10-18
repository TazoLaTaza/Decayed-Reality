import type {Block,Entity,Player} from "@minecraft/server";
import {CATALYST_TARGET_MODES,configureStormCatalyst,stormCatalystStatus} from "../systems/stormCatalystAttraction.js";
const modes=["Nearest eligible","Main Storm only","Severed only","Commanded Wither only","Any Storm"];
export const useStormCatalystControls=(block:Block,entity:Entity,player:Player,action:"power"|"mode"|"range"|"lock"):void=>{
 if(!player.isValid||!entity.isValid||!block.isValid||block.typeId!=="decayed:super_beacon"||player.dimension.id!==entity.dimension.id||Math.hypot(player.location.x-block.x,player.location.y-block.y,player.location.z-block.z)>12)return;
 const current=stormCatalystStatus(entity),controls=current.controls;
 if(action==="power"){
  if(!current.available){player.onScreenDisplay.setActionBar("Storm Catalyst Beacon: inactive. Activate its beam with a complete 3×3 lapis or mineral-block base first.");return}
  configureStormCatalyst(entity,{enabled:!controls.enabled});
 }
 else if(action==="range")configureStormCatalyst(entity,{radius:controls.radius===0?1024:0});
 else if(action==="mode")configureStormCatalyst(entity,{mode:CATALYST_TARGET_MODES[(CATALYST_TARGET_MODES.indexOf(controls.mode)+1)%CATALYST_TARGET_MODES.length]});
 else if(controls.lockedId)configureStormCatalyst(entity,{},"release");
 else if(current.bodyId)configureStormCatalyst(entity,{},"lock");
 const status=stormCatalystStatus(entity);
 player.onScreenDisplay.setActionBar("Storm Catalyst Beacon: "+(status.active?"Enabled":status.controls.enabled?"Inactive":"Disabled")+" | "+(status.controls.radius===0?"Unlimited":"1024 blocks")+" | "+modes[CATALYST_TARGET_MODES.indexOf(status.controls.mode)]+(status.controls.lockedId?" | Locked":""));
};
