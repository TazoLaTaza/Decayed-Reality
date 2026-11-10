import {system} from "@minecraft/server";
import type {Player} from "@minecraft/server";
import {reportCaughtError} from "../core/diagnostics.js";
const active=new WeakMap<Player,{until:number}>(),property="decayed:sickness_reaction";
const clips=["shiver","headache","massive_headache"],durations=[2.1667,2.7917,5.75];
export const resetSicknessReaction=(player:Player):void=>{
 active.delete(player);if(player.isValid){const current=player.getProperty(property);if(current!==undefined&&current!==0)player.setProperty(property,0)}
};
export const tickSicknessReaction=(player:Player):boolean=>{
 const state=active.get(player);if(!state)return false;
 if(!player.isValid||system.currentTick>=state.until){resetSicknessReaction(player);return false}return true;
};
export const playSicknessReaction=(player:Player,kind:1|2|3):void=>{
 if(!player.isValid||tickSicknessReaction(player))return;
 try{
  const duration=durations[kind-1];
  if(player.getProperty(property)!==undefined)player.setProperty(property,kind);
  player.playAnimation("animation.decayed.sickness."+clips[kind-1],{stopExpression:"query.anim_time >= "+duration+" || (q.has_property('"+property+"') && q.property('"+property+"') == 0)",blendOutTime:.15,controller:"sickness_episode"});
  active.set(player,{until:system.currentTick+Math.ceil(duration*20)});
 }catch(error){reportCaughtError("biology/sickness","play sickness reaction",error,{cooldownTicks:100})}
};
