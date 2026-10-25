import {system} from "@minecraft/server";
import type {Player} from "@minecraft/server";
import {Config} from "../customComponents/config.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {configBookOpen,standaloneTentacleVictims} from "../core/HudPriority.js";
import {stormTentacleVictims} from "../systems/stormTentacleReservations.js";
import {shiftSicknessInventory} from "./sicknessInventory.js";
import {shedSicknessVein} from "../decadence/microColonies.js";
const episodes=new WeakMap<Player,{stage:number;next:number}>();
const interval=(key:string,fallback:number)=>{const value=Config.get(key,fallback);return typeof value==="number"&&Number.isInteger(value)&&value>=40&&value<=12000?value:fallback};
export const sicknessEpisodeDelay=(stage:number):number=>{
 let min=interval("sickness.episode_min_ticks",120),max=interval("sickness.episode_max_ticks",2400);if(max<min){min=120;max=2400;}
 const band=(max-min)/5;return Math.round(min+band*(5-Math.max(1,Math.min(5,stage))+Math.random()));
};
export const resetSicknessEpisodes=(player:Player)=>episodes.delete(player);
export const tickSicknessEpisode=(player:Player,stage:number):boolean=>{
 if(!player.isValid||stage<1||!["Survival","Adventure"].includes(player.getGameMode())||(player.getComponent("minecraft:health")?.currentValue??0)<=0){episodes.delete(player);return false;}
 let episode=episodes.get(player);if(!episode){episodes.set(player,{stage,next:system.currentTick+sicknessEpisodeDelay(stage)});return false;}
 if(episode.stage!==stage){episode.next=Math.min(episode.next,system.currentTick+sicknessEpisodeDelay(stage));episode.stage=stage;}
 if(system.currentTick<episode.next)return false;
 episode.next=system.currentTick+sicknessEpisodeDelay(stage);
 try{shiftSicknessInventory(player,stage);}catch(error){reportCaughtError("biology/sickness","shift inventory episode",error);return false;}
 try{player.playAnimation("animation.decayed_human.wither_shake",{stopExpression:"query.anim_time >= 0.8",blendOutTime:.15,controller:"sickness_episode"});}catch(error){reportCaughtError("biology/sickness","play sickness reaction",error,{cooldownTicks:100});}
 if(Config.get("sickness.camera_shake",true)===true&&!configBookOpen.has(player.id)&&!standaloneTentacleVictims.has(player.id)&&!stormTentacleVictims.has(player.id)&&!player.hasTag("decayed:tractor_locked"))try{player.runCommand("camerashake add @s "+(.025+stage*.01).toFixed(3)+" 0.8 positional");}catch(error){reportCaughtError("biology/sickness","shake sickness episode",error,{cooldownTicks:100});}
 try{shedSicknessVein(player);}catch(error){reportCaughtError("biology/sickness","shed infection seed",error,{cooldownTicks:100});}return true;
};
